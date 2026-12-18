// Central de comando: diagnóstico do funil, simulação do frete grátis e recomendações.
// Funções puras: recebem os números já levantados e devolvem texto e conta, sem banco.
// Toda recomendação traz a evidência (o número que a motivou). Nada aqui é executado.

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (v: number) => `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

export type Funil = { visita: number; produto: number; sacola: number; checkout: number; pago: number };

export type Passo = { de: keyof Funil; para: keyof Funil; rotulo: string; entrou: number; passou: number; taxa: number | null; perdidos: number };

const PASSOS: { de: keyof Funil; para: keyof Funil; rotulo: string }[] = [
  { de: 'visita', para: 'produto', rotulo: 'Visita → página do produto' },
  { de: 'produto', para: 'sacola', rotulo: 'Página do produto → sacola' },
  { de: 'sacola', para: 'checkout', rotulo: 'Sacola → checkout' },
  { de: 'checkout', para: 'pago', rotulo: 'Checkout → pedido pago' },
];

/** Taxa de cada passo do funil e quantas pessoas ficaram pelo caminho. */
export function passosDoFunil(f: Funil): Passo[] {
  return PASSOS.map((p) => {
    const entrou = f[p.de];
    const passou = f[p.para];
    return { ...p, entrou, passou, taxa: entrou > 0 ? Math.min(1, passou / entrou) : null, perdidos: Math.max(0, entrou - passou) };
  });
}

/**
 * O gargalo é o passo com a menor taxa, entre os que tiveram movimento suficiente para
 * a taxa querer dizer algo (pelo menos 20 pessoas entrando).
 */
export function gargaloPrincipal(f: Funil, minimo = 20): Passo | null {
  const validos = passosDoFunil(f).filter((p) => p.taxa !== null && p.entrou >= minimo);
  if (!validos.length) return null;
  return validos.sort((a, b) => (a.taxa as number) - (b.taxa as number))[0];
}

// ---------- Frete grátis: o caso das 2 camisas de R$ 99 ----------

export type PedidoFrete = { base: number; fretePago: number };

export type SimulacaoFrete = {
  limiarAtual: number;
  limiarNovo: number;
  /** Pedidos pagos no período que passariam a ganhar frete grátis. */
  pedidosAfetados: number;
  /** Frete que esses clientes pagaram e a loja deixaria de receber. */
  freteQueDeixariaDeReceber: number;
  /** Frete que a loja passaria a pagar do bolso nesses pedidos (frete médio da premissa). */
  custoParaLoja: number;
  /** Carrinhos abandonados no período com valor entre o novo limiar e o atual. */
  carrinhosNaFaixa: number;
  texto: string;
};

/**
 * Quanto custaria baixar o mínimo do frete grátis. Conta só o que já aconteceu; o ganho
 * (mais gente fechando duas camisas) é hipótese e aparece como tal.
 */
export function simularLimiarFrete(pagos: PedidoFrete[], carrinhos: number[], limiarAtual: number, limiarNovo: number, freteMedio: number): SimulacaoFrete {
  const naFaixa = (v: number) => v >= limiarNovo && v < limiarAtual;
  const afetados = pagos.filter((p) => naFaixa(p.base) && p.fretePago > 0);
  const freteQueDeixariaDeReceber = afetados.reduce((s, p) => s + p.fretePago, 0);
  const custoParaLoja = afetados.length * freteMedio;
  const carrinhosNaFaixa = carrinhos.filter(naFaixa).length;
  const partes = [
    `Com o frete grátis a partir de ${brl(limiarNovo)}, ${afetados.length} ${afetados.length === 1 ? 'pedido pago' : 'pedidos pagos'} do período teriam saído sem frete.`,
    afetados.length ? `A loja teria pago cerca de ${brl(custoParaLoja)} de frete nesses pedidos (frete médio de ${brl(freteMedio)}).` : 'Nenhum pedido pago caiu nessa faixa.',
    carrinhosNaFaixa ? `${carrinhosNaFaixa} ${carrinhosNaFaixa === 1 ? 'carrinho abandonado ficou' : 'carrinhos abandonados ficaram'} nessa faixa: é quem a mudança pode convencer.` : 'Nenhum carrinho abandonado ficou nessa faixa.',
    'Se mais gente passa a levar 2 camisas é uma hipótese: só um teste mostra.',
  ];
  return { limiarAtual, limiarNovo, pedidosAfetados: afetados.length, freteQueDeixariaDeReceber, custoParaLoja, carrinhosNaFaixa, texto: partes.join(' ') };
}

// ---------- Recomendações ----------

export type Recomendacao = { id: string; titulo: string; evidencia: string; acao: string; link?: string; prioridade: 'alta' | 'media' | 'baixa'; precisaAprovacao?: boolean };

export type ContextoComando = {
  funil: Funil | null;
  pedidosComErro: number;
  aDespachar: number;
  conversasEsperando: number;
  pixParados: { qtd: number; valor: number };
  anuncios: { gasto: number; noPrejuizo: boolean; roas: number | null; roasEquilibrio: number | null } | null;
  /** Pedidos e carrinhos que ficaram até R$ 15 abaixo do frete grátis. */
  quaseFreteGratis: { pedidos: number; carrinhos: number };
  limiarFrete: number;
  metasAtrasadas: string[];
  campeaAcabando?: string;
};

export function recomendacoes(c: ContextoComando): Recomendacao[] {
  const r: Recomendacao[] = [];
  if (c.pedidosComErro) {
    r.push({ id: 'erro', titulo: 'Resolver pedidos com erro', evidencia: `${c.pedidosComErro} com erro na automação.`, acao: 'Abrir os pedidos e rodar as automações de novo.', link: '/painel/pedidos', prioridade: 'alta' });
  }
  if (c.aDespachar) {
    r.push({ id: 'envio', titulo: 'Postar pedidos atrasados', evidencia: `${c.aDespachar} pagos há mais de 2 dias sem rastreio.`, acao: 'Embalar, gerar etiqueta e postar.', link: '/painel/pedidos', prioridade: 'alta' });
  }
  if (c.conversasEsperando) {
    r.push({ id: 'whats', titulo: 'Responder quem está esperando no WhatsApp', evidencia: `${c.conversasEsperando} conversas com a última mensagem do cliente.`, acao: 'Responder as mais antigas primeiro.', link: '/painel/crm', prioridade: 'alta' });
  }
  if (c.pixParados.qtd) {
    r.push({ id: 'pix', titulo: 'Recuperar Pix não pago', evidencia: `${c.pixParados.qtd} Pix gerados e não pagos, ${brl(c.pixParados.valor)}.`, acao: 'Chamar cada cliente pelo WhatsApp.', link: '/painel/vendas#recuperar', prioridade: 'media' });
  }
  const g = c.funil ? gargaloPrincipal(c.funil) : null;
  if (g && g.taxa !== null) {
    const dica: Record<string, string> = {
      'visita→produto': 'Destacar a camisa campeã na página inicial e nos links das redes.',
      'produto→sacola': 'Revisar fotos, tabela de medidas e prova social na página da camisa.',
      'sacola→checkout': 'Mostrar o frete e quanto falta para o frete grátis já na sacola.',
      'checkout→pago': 'Chamar quem gerou Pix e não pagou; conferir se o pagamento por cartão está passando.',
    };
    r.push({
      id: 'gargalo',
      titulo: `Maior perda do funil: ${g.rotulo.toLowerCase()}`,
      evidencia: `Só ${pct(g.taxa)} passam desse passo (${g.passou} de ${g.entrou}) nos últimos 7 dias.`,
      acao: dica[`${g.de}→${g.para}`] || 'Rever esse passo.',
      prioridade: 'media',
    });
  }
  if (c.quaseFreteGratis.pedidos + c.quaseFreteGratis.carrinhos > 0) {
    r.push({
      id: 'frete-198',
      titulo: 'Clientes ficando logo abaixo do frete grátis',
      evidencia: `${c.quaseFreteGratis.pedidos} pedidos e ${c.quaseFreteGratis.carrinhos} carrinhos ficaram até R$ 15 abaixo dos ${brl(c.limiarFrete)} (2 camisas Grande Rio somam R$ 198).`,
      acao: 'Decidir na Central de aprovações se o mínimo muda. A simulação de custo está lá.',
      link: '/painel/aprovacoes',
      prioridade: 'media',
      precisaAprovacao: true,
    });
  }
  if (c.anuncios && c.anuncios.gasto > 0 && c.anuncios.noPrejuizo) {
    r.push({
      id: 'anuncios',
      titulo: 'Anúncios abaixo do ponto de equilíbrio',
      evidencia: `ROAS de ${c.anuncios.roas?.toFixed(2) ?? '—'} contra ${c.anuncios.roasEquilibrio?.toFixed(2) ?? '—'} para empatar, nos últimos 7 dias.`,
      acao: 'Olhar a aba Anúncios. Qualquer mudança de verba ou campanha só com o seu sim.',
      link: '/painel/anuncios',
      prioridade: 'media',
      precisaAprovacao: true,
    });
  }
  if (c.campeaAcabando) {
    r.push({ id: 'estoque', titulo: 'Camisa campeã com estoque baixo', evidencia: `${c.campeaAcabando} com poucas unidades.`, acao: 'Ver reposição no Estoque.', link: '/painel/produtos', prioridade: 'media' });
  }
  for (const m of c.metasAtrasadas.slice(0, 2)) {
    r.push({ id: `meta-${m}`, titulo: `Meta atrás do ritmo: ${m}`, evidencia: 'O progresso está abaixo do esperado para este ponto do período.', acao: 'Ver Minha rotina para as ações de venda de hoje.', link: '/painel/rotina', prioridade: 'baixa' });
  }
  const peso = { alta: 0, media: 1, baixa: 2 };
  return r.sort((a, b) => peso[a.prioridade] - peso[b.prioridade]);
}
