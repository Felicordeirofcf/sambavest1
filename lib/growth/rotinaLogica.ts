// Minha rotina: gera o plano do dia do dono a partir do estado REAL da loja.
//
// Regras simples e explicáveis (sem IA, custo zero): cada tarefa nasce de um fato que o painel
// já sabe (pedidos a postar, clientes esperando, Pix parado, aprovação na fila...). Cada tarefa
// diz o que fazer, por que, quanto tempo leva e o que se ganha. Nada aqui executa ação na loja.
//
// Funções puras, sem banco: lib/growth/rotina.ts guarda e lê; tests/ testa.

export const CATEGORIAS = {
  eu: 'O que eu faço',
  ia: 'O sistema executa',
  aprovacao: 'Depende da minha aprovação',
  delegavel: 'Posso delegar',
  nao_agora: 'Não agora',
} as const;
export type Categoria = keyof typeof CATEGORIAS;

export const PRIORIDADES = { alta: 'Alta', media: 'Média', baixa: 'Baixa' } as const;
export type Prioridade = keyof typeof PRIORIDADES;

export type StatusTarefa = 'pendente' | 'feita' | 'remarcada' | 'pulada';

export type Tarefa = {
  /** Estável por regra (ex.: "postar-pedidos"): ao gerar de novo no mesmo dia, o status é mantido. */
  id: string;
  titulo: string;
  descricao: string;
  motivo: string;
  beneficio: string;
  instrucoes: string[];
  horario: string; // HH:MM
  duracaoMin: number;
  prioridade: Prioridade;
  categoria: Categoria;
  status: StatusTarefa;
  /** Tela do painel onde a tarefa se resolve. */
  link?: string;
  resultado?: string;
  remarcadaPara?: string; // AAAA-MM-DD
  feitaEm?: number;
  /** Veio remarcada de outro dia. */
  deDia?: string;
};

export type Perfil = {
  horaInicio: string; // HH:MM
  horaFim: string; // HH:MM
  minutosPorDia: number;
  /** 0 = domingo ... 6 = sábado */
  diasDeFolga: number[];
  compromissos: string;
  coberturasPorSemana?: number;
  metaFaturamentoMes?: number;
  orcamentoMaxMes?: number;
  respondidoEm: number;
};

export const PERFIL_PADRAO: Omit<Perfil, 'respondidoEm'> = {
  horaInicio: '09:00',
  horaFim: '18:00',
  minutosPorDia: 120,
  diasDeFolga: [],
  compromissos: '',
};

export type Automacao = { nome: string; ligada: boolean; detalhe: string };

export type Contexto = {
  dia: string; // AAAA-MM-DD (São Paulo)
  diaSemana: number; // 0 = domingo
  pedidosComErro: number;
  aDespachar: number;
  conversasEsperando: number;
  pixParados: { qtd: number; valor: number };
  carrinhosAbandonados: { qtd: number; valor: number };
  listaEspera: number;
  aprovacoesPendentes: number;
  estoqueAcabando: string[];
  /** Camisa mais vendida dos últimos 14 dias, com a página dela. */
  campea?: { nome: string; link?: string };
  vendasOntem: { pedidos: number; faturamento: number };
  metaDoDia?: { alvo: number; atual: number };
  automacoes: Automacao[];
  /** Peças do calendário de conteúdo marcadas para hoje (Sprint 2). */
  conteudoHoje?: { canal: number; aprovar: number; agendar: number; atrasadas: number };
};

export type Rotina = {
  dia: string;
  geradaEm: number;
  tarefas: Tarefa[];
  resumo: string;
  /** Falso enquanto o dono não respondeu as perguntas iniciais. */
  comPerfil: boolean;
  analise?: AnaliseDia;
};

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const PESO: Record<Prioridade, number> = { alta: 0, media: 1, baixa: 2 };

type Base = Omit<Tarefa, 'horario' | 'status'>;

/** Nome curto da camisa para o roteiro ("CAMISA GRANDE RIO ENREDO 2027 - SANKOFA" → "Camisa Grande Rio 2027"). */
export function nomeCurto(nome: string): string {
  const semVariacao = nome.replace(/\s+-\s+.*$/, '').trim();
  const t = semVariacao.toLowerCase().replace(/\benredo\b\s*/g, '').replace(/\s+/g, ' ').trim();
  return t.replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

/** Roteiro de stories com a camisa e a chamada para ação. */
export function roteiroStories(camisa: string): string[] {
  return [
    `Story 1 (abertura, 5 s): você vestindo a ${camisa}. Texto na tela: "Chegou a camisa do carnaval 2027".`,
    `Story 2 (detalhe, 10 s): mostre de perto o tecido, a estampa e a etiqueta da ${camisa}.`,
    'Story 3 (prova, 10 s): tamanhos disponíveis e o print de um cliente que já recebeu, se tiver autorização dele.',
    `Story 4 (chamada, 5 s): figurinha de link para a página da ${camisa} e o texto "Garanta a sua: toque no link ou me chame no WhatsApp".`,
  ];
}

/** Monta as tarefas a partir do estado da loja. */
export function regrasDoDia(c: Contexto): Base[] {
  const t: Base[] = [];

  if (c.pedidosComErro > 0) {
    t.push({
      id: 'pedidos-erro',
      titulo: `Resolver ${plural(c.pedidosComErro, 'pedido com erro', 'pedidos com erro')} na automação`,
      descricao: 'Pedido com erro pode ficar sem nota, sem etiqueta ou sem aviso ao cliente.',
      motivo: `O painel marcou ${plural(c.pedidosComErro, 'pedido', 'pedidos')} com erro nos últimos 15 dias.`,
      beneficio: 'Evita atraso de envio e reclamação.',
      instrucoes: ['Abra Pedidos e filtre os que têm erro.', 'Leia o erro no pedido.', 'Clique em "Rodar automações de novo". Se repetir, me chame.'],
      duracaoMin: 10,
      prioridade: 'alta',
      categoria: 'eu',
      link: '/painel/pedidos',
    });
  }

  if (c.aDespachar > 0) {
    t.push({
      id: 'postar-pedidos',
      titulo: `Postar ${plural(c.aDespachar, 'pedido pago', 'pedidos pagos')}`,
      descricao: 'Pedidos pagos há mais de 2 dias ainda sem código de rastreio.',
      motivo: 'Cliente que espera sem rastreio costuma chamar no WhatsApp ou pedir reembolso.',
      beneficio: 'Cliente tranquilo e avaliação boa.',
      instrucoes: ['Separe e embale as peças.', 'Imprima as etiquetas no Melhor Envio.', 'Leve ao ponto de postagem.'],
      duracaoMin: Math.min(60, 15 + c.aDespachar * 5),
      prioridade: 'alta',
      categoria: 'delegavel',
      link: '/painel/pedidos',
    });
  }

  if (c.conversasEsperando > 0) {
    t.push({
      id: 'responder-whatsapp',
      titulo: `Responder ${plural(c.conversasEsperando, 'cliente', 'clientes')} no WhatsApp`,
      descricao: 'Conversas em que a última mensagem é do cliente e ninguém respondeu.',
      motivo: 'Quem pergunta preço ou tamanho está perto de comprar.',
      beneficio: 'Venda que não se perde por demora.',
      instrucoes: ['Abra WhatsApp no painel.', 'Comece pelas conversas mais antigas.', 'Se for dúvida de tamanho, mande a tabela de medidas.'],
      duracaoMin: Math.min(45, 5 + c.conversasEsperando * 3),
      prioridade: 'alta',
      categoria: 'eu',
      link: '/painel/crm',
    });
  }

  if (c.pixParados.qtd > 0) {
    t.push({
      id: 'recuperar-pix',
      titulo: `Chamar ${plural(c.pixParados.qtd, 'cliente', 'clientes')} com Pix gerado e não pago`,
      descricao: `Somam ${brl(c.pixParados.valor)} em pedidos esperando pagamento (últimas 48 h).`,
      motivo: 'Pix parado é a venda mais fácil de recuperar: a pessoa já escolheu a camisa.',
      beneficio: `Até ${brl(c.pixParados.valor)} em vendas, se todos pagarem.`,
      instrucoes: ['Abra Vendas e vá em "Recuperar vendas".', 'Chame cada cliente pelo botão de WhatsApp.', 'Marque como chamado para não repetir.'],
      duracaoMin: Math.min(30, 5 + c.pixParados.qtd * 3),
      prioridade: 'media',
      categoria: 'eu',
      link: '/painel/vendas#recuperar',
    });
  }

  if (c.carrinhosAbandonados.qtd > 0) {
    t.push({
      id: 'carrinhos',
      titulo: `Olhar ${plural(c.carrinhosAbandonados.qtd, 'carrinho abandonado', 'carrinhos abandonados')}`,
      descricao: `Pessoas que chegaram ao checkout e não finalizaram nas últimas 72 h (${brl(c.carrinhosAbandonados.valor)}).`,
      motivo: 'O e-mail automático já sai; um contato pessoal recupera mais.',
      beneficio: 'Vendas recuperadas sem gastar com anúncio.',
      instrucoes: ['Abra Vendas e veja a lista de carrinhos.', 'Chame primeiro quem deixou mais de uma peça.'],
      duracaoMin: 10,
      prioridade: 'media',
      categoria: 'eu',
      link: '/painel/vendas#recuperar',
    });
  }

  if (c.aprovacoesPendentes > 0) {
    t.push({
      id: 'aprovacoes',
      titulo: `Decidir ${plural(c.aprovacoesPendentes, 'pedido', 'pedidos')} na Central de aprovações`,
      descricao: 'Ações que só você pode liberar (preço, frete, publicação, gasto).',
      motivo: 'Enquanto não houver decisão, essas melhorias ficam paradas.',
      beneficio: 'As melhorias aprovadas andam.',
      instrucoes: ['Abra Aprovações.', 'Leia motivo, impacto e risco de cada pedido.', 'Aprove, recuse, adie ou peça nova versão.'],
      duracaoMin: 5 + c.aprovacoesPendentes * 3,
      prioridade: 'media',
      categoria: 'aprovacao',
      link: '/painel/aprovacoes',
    });
  }

  const ch = c.conteudoHoje;
  if (ch && ch.canal + ch.aprovar + ch.agendar + ch.atrasadas > 0) {
    const partes: string[] = [];
    if (ch.canal) partes.push(plural(ch.canal, 'mensagem do canal para mandar', 'mensagens do canal para mandar'));
    if (ch.aprovar) partes.push(plural(ch.aprovar, 'peça para aprovar', 'peças para aprovar'));
    if (ch.agendar) partes.push(plural(ch.agendar, 'peça aprovada para agendar', 'peças aprovadas para agendar'));
    if (ch.atrasadas) partes.push(plural(ch.atrasadas, 'peça atrasada', 'peças atrasadas'));
    t.push({
      id: 'conteudo-hoje',
      titulo: 'Cuidar do conteúdo de hoje',
      descricao: `Hoje: ${partes.join(', ')}.`,
      motivo: 'O calendário só funciona se cada peça sair no horário; nada é publicado sozinho.',
      beneficio: 'Constância no Instagram, no Facebook e no canal do WhatsApp.',
      instrucoes: [
        'Abra Conteúdo e veja a semana.',
        'Aprove ou peça ajuste nas peças em revisão.',
        'Agende as aprovadas no Meta Business Suite e marque como programadas.',
        'Mensagens do canal: copie o texto e mande pelo celular, depois marque como publicada.',
      ],
      duracaoMin: 5 + ch.canal * 2 + ch.aprovar * 3 + ch.agendar * 4 + ch.atrasadas * 3,
      prioridade: ch.atrasadas > 0 || ch.canal > 0 ? 'alta' : 'media',
      categoria: 'eu',
      link: '/painel/conteudo',
    });
  }

  const camisa = c.campea ? nomeCurto(c.campea.nome) : 'camisa mais vendida da semana';
  t.push({
    id: 'stories',
    titulo: `Gravar 4 stories com a ${camisa}`,
    descricao: 'Sequência curta mostrando a peça e chamando para a compra.',
    motivo: c.campea ? `É a camisa que mais vendeu nos últimos 14 dias.` : 'Conteúdo diário mantém a loja lembrada sem gastar com anúncio.',
    beneficio: 'Venda orgânica, que é a prioridade agora.',
    instrucoes: roteiroStories(camisa),
    duracaoMin: 15,
    prioridade: 'media',
    categoria: 'eu',
    link: c.campea?.link,
  });

  t.push({
    id: 'canal-whatsapp',
    titulo: 'Postar uma novidade de carnaval no canal do WhatsApp',
    descricao: 'Uma notícia curta sobre a escola ou o enredo, com a camisa no fim.',
    motivo: 'O canal "Carnaval na Veia" cresce com conteúdo frequente, não só com oferta.',
    beneficio: 'Mais seguidores no canal para as próximas vendas.',
    instrucoes: ['Escolha uma notícia do dia de uma escola que você vende.', 'Escreva 3 linhas e uma foto.', `Termine com: "A ${camisa} está no site".`],
    duracaoMin: 10,
    prioridade: 'baixa',
    categoria: 'eu',
  });

  if (c.listaEspera > 0) {
    t.push({
      id: 'lista-espera',
      titulo: `Conferir a lista de espera (${plural(c.listaEspera, 'pessoa', 'pessoas')})`,
      descricao: 'Clientes que pediram para ser avisados quando chegar um modelo ou tamanho.',
      motivo: 'Mostra o que o público quer antes de você comprar estoque.',
      beneficio: 'Compra de estoque com mais certeza.',
      instrucoes: ['Abra WhatsApp no painel e veja a lista de espera.', 'Avise quem pediu um modelo que já chegou.'],
      duracaoMin: 10,
      prioridade: 'baixa',
      categoria: 'eu',
      link: '/painel/crm',
    });
  }

  if (c.estoqueAcabando.length > 0) {
    t.push({
      id: 'estoque',
      titulo: `Ver reposição: ${c.estoqueAcabando.slice(0, 3).join(', ')}${c.estoqueAcabando.length > 3 ? ' e outros' : ''}`,
      descricao: 'Tamanhos com poucas unidades no estoque.',
      motivo: 'Tamanho esgotado na camisa que vende é venda perdida.',
      beneficio: 'Não perder venda por falta de tamanho.',
      instrucoes: ['Abra Estoque.', 'Veja quantas unidades sobram dos tamanhos que mais vendem.', 'Decida se vale repor.'],
      duracaoMin: 10,
      prioridade: 'baixa',
      categoria: 'delegavel',
      link: '/painel/produtos',
    });
  }

  if (c.diaSemana === 1) {
    t.push({
      id: 'revisao-semanal',
      titulo: 'Fazer a revisão da semana',
      descricao: 'O que vendeu, o que ficou para trás e as metas da semana nova.',
      motivo: 'É segunda-feira: começo de semana.',
      beneficio: 'Semana planejada em 15 minutos.',
      instrucoes: ['Abra Minha rotina e leia a revisão da semana.', 'Ajuste as metas da semana em Metas.'],
      duracaoMin: 15,
      prioridade: 'media',
      categoria: 'eu',
      link: '/painel/metas',
    });
  }

  for (const a of c.automacoes) {
    t.push({
      id: `auto-${a.nome.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      titulo: a.nome,
      descricao: a.detalhe,
      motivo: a.ligada ? 'Roda sozinho no servidor da loja.' : 'Está desligado na configuração.',
      beneficio: a.ligada ? 'Você não precisa fazer.' : 'Pode ser ligado nas Configurações.',
      instrucoes: [],
      duracaoMin: 0,
      prioridade: 'baixa',
      categoria: 'ia',
      link: '/painel/configuracoes',
    });
  }

  // O que você pediu para deixar de lado (palavras do dono em 16 e 17/12)
  t.push(
    {
      id: 'nao-trafego-novo',
      titulo: 'Novas campanhas de anúncio',
      descricao: 'Planejamento de tráfego novo suspenso. A campanha que já roda fica como está.',
      motivo: 'Você pediu prioridade para venda orgânica.',
      beneficio: 'Foco no que não custa.',
      instrucoes: [],
      duracaoMin: 0,
      prioridade: 'baixa',
      categoria: 'nao_agora',
    },
    {
      id: 'nao-tiktok',
      titulo: 'TikTok Shop',
      descricao: 'Fica para depois.',
      motivo: 'Você pediu para deixar o TikTok de lado.',
      beneficio: 'Menos frentes abertas ao mesmo tempo.',
      instrucoes: [],
      duracaoMin: 0,
      prioridade: 'baixa',
      categoria: 'nao_agora',
    }
  );

  return t;
}

const paraMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
};
const paraHora = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Categorias que ocupam o tempo do dono. */
const USA_MEU_TEMPO: Categoria[] = ['eu', 'aprovacao', 'delegavel'];

/**
 * Encaixa as tarefas no horário do dono: prioridade alta primeiro, intervalo de 5 min entre elas.
 * O que não cabe no tempo do dia vira "Não agora" com o motivo, em vez de sumir.
 */
export function encaixar(tarefas: Base[], perfil: Omit<Perfil, 'respondidoEm'>, folga: boolean): Tarefa[] {
  const inicio = paraMin(perfil.horaInicio);
  const fim = Math.max(inicio + 30, paraMin(perfil.horaFim));
  const limite = folga ? Math.min(30, perfil.minutosPorDia) : perfil.minutosPorDia;
  let relogio = inicio;
  let usado = 0;
  const ordenadas = [...tarefas].sort((a, b) => PESO[a.prioridade] - PESO[b.prioridade]);
  return ordenadas.map((b) => {
    if (!USA_MEU_TEMPO.includes(b.categoria)) return { ...b, horario: b.categoria === 'ia' ? 'auto' : '—', status: 'pendente' as const };
    const cabe = usado + b.duracaoMin <= limite && relogio + b.duracaoMin <= fim;
    // Prioridade alta entra mesmo estourando o tempo: é o que não pode esperar.
    if (!cabe && b.prioridade !== 'alta') {
      return {
        ...b,
        categoria: 'nao_agora' as const,
        motivo: `${b.motivo} Não coube no seu tempo de hoje (${perfil.minutosPorDia} min).`,
        horario: '—',
        status: 'pendente' as const,
      };
    }
    const horario = paraHora(relogio);
    relogio += b.duracaoMin + 5;
    usado += b.duracaoMin;
    return { ...b, horario, status: 'pendente' as const };
  });
}

/** Tarefas remarcadas para `dia` em rotinas anteriores. */
export function remarcadasPara(anteriores: Rotina[], dia: string): Base[] {
  const vistas = new Set<string>();
  const saida: Base[] = [];
  for (const r of anteriores) {
    for (const x of r.tarefas) {
      if (x.status === 'remarcada' && x.remarcadaPara === dia && !vistas.has(x.id)) {
        vistas.add(x.id);
        const { horario: _h, status: _s, resultado: _r, remarcadaPara: _p, feitaEm: _f, ...base } = x;
        void _h; void _s; void _r; void _p; void _f;
        saida.push({ ...base, id: `${x.id}@${r.dia}`, deDia: r.dia, prioridade: x.prioridade === 'baixa' ? 'media' : x.prioridade });
      }
    }
  }
  return saida;
}

/** Gera a rotina do dia. Se já havia uma para o mesmo dia, mantém o status das tarefas iguais. */
export function gerarRotina(c: Contexto, perfil: Perfil | null, agora: number, anterior?: Rotina | null, remarcadas: Base[] = []): Rotina {
  const p = perfil || { ...PERFIL_PADRAO, respondidoEm: 0 };
  const folga = p.diasDeFolga.includes(c.diaSemana);
  const bases = [...remarcadas, ...regrasDoDia(c)];
  const novas = encaixar(bases, p, folga);
  const porId = new Map((anterior?.tarefas || []).map((x) => [x.id, x]));
  const tarefas = novas.map((n) => {
    const velha = porId.get(n.id);
    if (!velha || velha.status === 'pendente') return n;
    return { ...n, status: velha.status, resultado: velha.resultado, remarcadaPara: velha.remarcadaPara, feitaEm: velha.feitaEm };
  });
  // Tarefa já feita hoje que a regra não gera mais (ex.: pedidos já postados) continua na lista.
  for (const v of anterior?.tarefas || []) {
    if (v.status !== 'pendente' && !tarefas.some((x) => x.id === v.id)) tarefas.push(v);
  }
  return { dia: c.dia, geradaEm: agora, tarefas, resumo: resumoDoDia(c, tarefas, folga), comPerfil: !!perfil };
}

export function resumoDoDia(c: Contexto, tarefas: Tarefa[], folga: boolean): string {
  const minhas = tarefas.filter((x) => USA_MEU_TEMPO.includes(x.categoria) && x.status === 'pendente');
  const minutos = minhas.reduce((s, x) => s + x.duracaoMin, 0);
  const altas = minhas.filter((x) => x.prioridade === 'alta').length;
  const partes: string[] = [];
  if (folga) partes.push('Hoje é seu dia de folga: só o que não pode esperar.');
  partes.push(`${plural(minhas.length, 'tarefa', 'tarefas')} para você, cerca de ${minutos} min${altas ? `, ${altas} de prioridade alta` : ''}.`);
  partes.push(c.vendasOntem.pedidos ? `Ontem: ${plural(c.vendasOntem.pedidos, 'pedido pago', 'pedidos pagos')}, ${brl(c.vendasOntem.faturamento)} de faturamento.` : 'Ontem não houve pedido pago.');
  if (c.metaDoDia && c.metaDoDia.alvo > 0) {
    const falta = Math.max(0, c.metaDoDia.alvo - c.metaDoDia.atual);
    partes.push(falta > 0 ? `Faltam ${brl(falta)} para a meta de hoje.` : 'A meta de hoje já foi batida.');
  }
  return partes.join(' ');
}

// ---------- Ações nas tarefas ----------

export function marcarTarefa(
  r: Rotina,
  id: string,
  acao: 'feita' | 'pulada' | 'remarcar' | 'desfazer',
  opcoes: { resultado?: string; para?: string },
  agora: number
): Rotina | { erro: string } {
  const i = r.tarefas.findIndex((x) => x.id === id);
  if (i < 0) return { erro: 'Tarefa não encontrada. Atualize a página.' };
  const t = { ...r.tarefas[i] };
  if (acao === 'feita') {
    t.status = 'feita';
    t.feitaEm = agora;
    t.resultado = (opcoes.resultado || '').replace(/[<>]/g, '').trim().slice(0, 300) || undefined;
  } else if (acao === 'pulada') {
    t.status = 'pulada';
  } else if (acao === 'remarcar') {
    if (!opcoes.para || !/^\d{4}-\d{2}-\d{2}$/.test(opcoes.para) || opcoes.para <= r.dia) return { erro: 'Escolha um dia depois de hoje.' };
    t.status = 'remarcada';
    t.remarcadaPara = opcoes.para;
  } else {
    t.status = 'pendente';
    t.resultado = undefined;
    t.remarcadaPara = undefined;
    t.feitaEm = undefined;
  }
  const tarefas = [...r.tarefas];
  tarefas[i] = t;
  return { ...r, tarefas };
}

// ---------- Análise do dia e da semana ----------

export type AnaliseDia = {
  feitas: number;
  total: number;
  altasPendentes: string[];
  vendas: { pedidos: number; faturamento: number; lucro: number | null };
  texto: string;
};

export function analisarDia(r: Rotina, vendas: { pedidos: number; faturamento: number; lucro: number | null }): AnaliseDia {
  const minhas = r.tarefas.filter((x) => USA_MEU_TEMPO.includes(x.categoria));
  const feitas = minhas.filter((x) => x.status === 'feita').length;
  const altasPendentes = minhas.filter((x) => x.prioridade === 'alta' && x.status === 'pendente').map((x) => x.titulo);
  const partes = [`Você concluiu ${feitas} de ${minhas.length} tarefas.`];
  partes.push(
    vendas.pedidos
      ? `O dia teve ${plural(vendas.pedidos, 'pedido pago', 'pedidos pagos')} e ${brl(vendas.faturamento)} de faturamento${vendas.lucro !== null ? `, com lucro estimado de ${brl(vendas.lucro)} antes dos anúncios` : ''}.`
      : 'O dia não teve pedido pago.'
  );
  if (altasPendentes.length) partes.push(`Ficou em aberto: ${altasPendentes.join('; ')}.`);
  return { feitas, total: minhas.length, altasPendentes, vendas, texto: partes.join(' ') };
}

export type Revisao = {
  dias: number;
  feitas: number;
  total: number;
  maisPuladas: { titulo: string; vezes: number }[];
  melhorDia: { dia: string; faturamento: number } | null;
  faturamento: number;
  pedidos: number;
  texto: string;
};

export function revisaoSemanal(rotinas: Rotina[], vendasPorDia: { dia: string; pedidos: number; faturamento: number }[]): Revisao {
  let feitas = 0;
  let total = 0;
  const pulos = new Map<string, { titulo: string; vezes: number }>();
  for (const r of rotinas) {
    for (const x of r.tarefas.filter((t) => USA_MEU_TEMPO.includes(t.categoria))) {
      total++;
      if (x.status === 'feita') feitas++;
      if (x.status === 'pulada' || x.status === 'pendente') {
        const chave = x.id.split('@')[0];
        const atual = pulos.get(chave) || { titulo: x.titulo, vezes: 0 };
        atual.vezes++;
        pulos.set(chave, atual);
      }
    }
  }
  const maisPuladas = [...pulos.values()].filter((p) => p.vezes >= 2).sort((a, b) => b.vezes - a.vezes).slice(0, 3);
  const faturamento = vendasPorDia.reduce((s, d) => s + d.faturamento, 0);
  const pedidos = vendasPorDia.reduce((s, d) => s + d.pedidos, 0);
  const melhor = [...vendasPorDia].sort((a, b) => b.faturamento - a.faturamento)[0];
  const melhorDia = melhor && melhor.faturamento > 0 ? { dia: melhor.dia, faturamento: melhor.faturamento } : null;
  const partes = [
    rotinas.length ? `Nos últimos ${rotinas.length} dias com rotina, você concluiu ${feitas} de ${total} tarefas.` : 'Ainda não há rotinas salvas nesta semana.',
    `A semana teve ${plural(pedidos, 'pedido pago', 'pedidos pagos')} e ${brl(faturamento)} de faturamento.`,
  ];
  if (melhorDia) partes.push(`O melhor dia foi ${melhorDia.dia.split('-').reverse().slice(0, 2).join('/')}, com ${brl(melhorDia.faturamento)}.`);
  if (maisPuladas.length) partes.push(`Ficaram para trás mais de uma vez: ${maisPuladas.map((p) => p.titulo).join('; ')}.`);
  return { dias: rotinas.length, feitas, total, maisPuladas, melhorDia, faturamento, pedidos, texto: partes.join(' ') };
}

export function validarPerfil(p: Partial<Perfil>): string | null {
  const hora = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!p.horaInicio || !hora.test(p.horaInicio)) return 'Informe a hora de começar (ex.: 09:00).';
  if (!p.horaFim || !hora.test(p.horaFim)) return 'Informe a hora de parar (ex.: 18:00).';
  if (paraMin(p.horaFim) <= paraMin(p.horaInicio)) return 'A hora de parar precisa ser depois da hora de começar.';
  if (!(Number(p.minutosPorDia) >= 15 && Number(p.minutosPorDia) <= 720)) return 'O tempo por dia precisa ficar entre 15 min e 12 h.';
  if (p.metaFaturamentoMes !== undefined && !(p.metaFaturamentoMes >= 0)) return 'A meta de faturamento precisa ser um valor em reais.';
  if (p.orcamentoMaxMes !== undefined && !(p.orcamentoMaxMes >= 0)) return 'O orçamento precisa ser um valor em reais.';
  return null;
}
