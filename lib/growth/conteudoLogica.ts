// Conteúdo e redes sociais (Sprint 2): regras puras do calendário editorial, sem banco.
//
// Cada peça (reel, carrossel, post, stories, mensagem do canal do WhatsApp) passa pelos status
// rascunho → revisão → aprovado → programado → publicado (ou falha / arquivado).
// A aprovação mora na Central de aprovações (módulo "conteudo"): enviar para revisão abre um pedido,
// e a decisão tomada lá muda o status da peça (sincronizarComAprovacao).
// Editar uma peça já aprovada volta para rascunho: o que foi aprovado é o que vai ao ar.
// Nada aqui publica. Publicar pela API da Meta fica em metaPublicar.ts, atrás de uma chave desligada.

import { normalizarProducao, pendenciasDaModalidade, PUBLICAR_COMO, type Geracao, type Producao, type PublicarComo } from './modalidadesLogica.ts';
import { bloqueiosDeQualidade } from './qualidadeLogica.ts';

export const FORMATOS = {
  reel: 'Reel',
  carrossel: 'Carrossel',
  post: 'Post',
  stories: 'Stories',
  canal: 'Mensagem do canal',
  youtube: 'Vídeo do YouTube',
} as const;
export type Formato = keyof typeof FORMATOS;

export const PLATAFORMAS = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  canal: 'Canal do WhatsApp',
  youtube: 'YouTube',
} as const;
export type Plataforma = keyof typeof PLATAFORMAS;

export const STATUS_CONTEUDO = {
  rascunho: 'Rascunho',
  revisao: 'Em revisão',
  aprovado: 'Aprovado',
  programado: 'Programado',
  publicado: 'Publicado',
  falha: 'Falhou',
  arquivado: 'Arquivado',
} as const;
export type StatusConteudo = keyof typeof STATUS_CONTEUDO;

/** Quadros editoriais da seção 13 do Projeto Master, mais a vitrine da loja e o canal. */
export const QUADROS = {
  por_dentro: 'Por Dentro do Carnaval',
  papo: 'Papo de Samba',
  expresso: 'Expresso do Carnaval',
  bateria: 'Na Batida da Bateria',
  barracao: 'De Olho no Barracão',
  historia: 'História do Samba',
  agenda: 'Agenda da Semana',
  torcedor: 'Torcedor Repórter',
  vitrine: 'Vitrine Samba Vest',
  canal: 'Canal e benefícios',
  data: 'Data especial',
} as const;
export type Quadro = keyof typeof QUADROS;

/** Pilares da distribuição inicial (50/20/20/10), ajustáveis depois pelos resultados. */
export const PILARES = {
  noticia: 'Notícias, história e bastidores',
  interacao: 'Interação e comunidade',
  produto: 'Produtos',
  canal: 'Canal e benefícios',
} as const;
export type Pilar = keyof typeof PILARES;
export const MIX_ALVO: Record<Pilar, number> = { noticia: 0.5, interacao: 0.2, produto: 0.2, canal: 0.1 };

export const DIREITOS = {
  propria: 'Gravação ou arte própria',
  licenciada: 'Licenciada (camisa oficial, banco de imagens)',
  autorizada: 'Autorizada por escrito',
  verificar: 'Verificar antes de usar',
} as const;
export type Direito = keyof typeof DIREITOS;

export type Midia = { descricao: string; url?: string; direitos: Direito };
export type Fonte = { nome: string; url?: string; data?: string };
export type Metricas = { visualizacoes?: number; interacoes?: number; seguidores?: number; cliques?: number; atualizadoEm: number };
export type EventoConteudo = { em: number; acao: string; nota?: string };

export type FalhaPublicacao = { plataforma: Plataforma; erro: string };

export type Conteudo = {
  id: string;
  /** Evita importar a mesma peça duas vezes. */
  chave?: string;
  titulo: string;
  formato: Formato;
  plataformas: Plataforma[];
  pilar: Pilar;
  quadro?: Quadro;
  escola?: string;
  /** Nome ou link do produto relacionado, quando houver. */
  produto?: string;
  legenda: string;
  hashtags: string[];
  /** Roteiro do reel ou da sequência de stories, um passo por linha. */
  roteiro: string[];
  /** Telas do carrossel, uma por linha. */
  telas: string[];
  midias: Midia[];
  fontes: Fonte[];
  /** Horário planejado (ms). */
  quando?: number;
  status: StatusConteudo;
  /** Pedido aberto na Central de aprovações para a versão atual. */
  aprovacaoId?: string;
  /** Sobe a cada envio para revisão: cada versão tem o seu pedido. */
  versao: number;
  /** Link do post depois de publicado. */
  link?: string;
  /** Publicada em parte: plataformas em que falhou (as outras já saíram). */
  faltou?: FalhaPublicacao[];
  /** Última observação da revisão ("trocar a foto", motivo da recusa…). */
  notaRevisao?: string;
  metricas?: Metricas;
  origem: 'painel' | 'importado';
  /** Pontos para conferir antes de aprovar, vindos de fora (ex.: REVISAO_HUMANA.md do motor de vídeo). */
  revisao?: string[];
  /** Modalidade e campos de produção do vídeo (modalidadesLogica.ts). */
  producao?: Producao;
  /** Pedidos de vídeo ao motor e de imagens ao gerador. */
  geracao?: Geracao;
  /** Reel: sai como vídeo (padrão) ou como imagem. */
  publicarComo?: PublicarComo;
  criadoEm: number;
  atualizadoEm: number;
  historico: EventoConteudo[];
};

export type NovoConteudo = Pick<Conteudo, 'titulo' | 'formato' | 'plataformas' | 'pilar'> &
  Partial<Pick<Conteudo, 'chave' | 'quadro' | 'escola' | 'produto' | 'legenda' | 'hashtags' | 'roteiro' | 'telas' | 'midias' | 'fontes' | 'quando' | 'origem' | 'revisao' | 'producao' | 'publicarComo'>>;

export type EdicaoConteudo = Partial<Omit<NovoConteudo, 'chave' | 'origem'>>;

// ---------- Limites das plataformas ----------

export const LIMITE_LEGENDA_IG = 2200;
export const LIMITE_HASHTAGS_IG = 30;
export const LIMITE_TELAS_CARROSSEL = 20;

// ---------- Texto ----------

const limpar = (t: unknown, max: number) => (typeof t === 'string' ? t.replace(/[<>]/g, '').replace(/\r\n/g, '\n').trim().slice(0, max) : '');
const linhas = (v: unknown, maxLinhas: number, maxCada: number): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : [])
    .map((l) => limpar(l, maxCada))
    .filter(Boolean)
    .slice(0, maxLinhas);
const urlOk = (u: unknown): string | undefined => {
  if (typeof u !== 'string') return undefined;
  const t = u.trim();
  return /^https:\/\/[^\s<>"]+$/i.test(t) ? t.slice(0, 500) : undefined;
};

/** "#GrandeRio carnaval2027, #Sapucaí" → ["#GrandeRio", "#carnaval2027", "#Sapucaí"], sem repetir (maiúsculas não importam). */
export function normalizarHashtags(entrada: string | string[]): string[] {
  const brutas = (Array.isArray(entrada) ? entrada.join(' ') : entrada || '').split(/[\s,;]+/);
  const vistas = new Set<string>();
  const r: string[] = [];
  for (const b of brutas) {
    const palavra = b.replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '');
    if (!palavra) continue;
    const k = palavra.toLocaleLowerCase('pt-BR');
    if (vistas.has(k)) continue;
    vistas.add(k);
    r.push(`#${palavra.slice(0, 60)}`);
  }
  return r;
}

/** Hashtags que a legenda já carrega no próprio texto. */
export function hashtagsDoTexto(texto: string): string[] {
  return normalizarHashtags((texto.match(/#[\p{L}\p{N}_]+/gu) || []).join(' '));
}

/** Hashtags sugeridas a partir da escola, do quadro e do formato. Sempre poucas e do nicho. */
export function sugerirHashtags(c: Pick<Conteudo, 'escola' | 'quadro' | 'formato' | 'pilar'>): string[] {
  const base = ['#Carnaval2027', '#CarnavalRJ', '#EscolaDeSamba'];
  const escola = c.escola ? [`#${c.escola.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '')}`] : [];
  const porQuadro: Partial<Record<Quadro, string[]>> = {
    historia: ['#HistoriaDoSamba'],
    agenda: ['#AgendaDoCarnaval', '#Sapucai'],
    bateria: ['#Bateria', '#Ritmistas'],
    barracao: ['#Barracao', '#Bastidores'],
    expresso: ['#NoticiasDoCarnaval'],
    vitrine: ['#CamisaDeEscolaDeSamba'],
  };
  const extra = c.quadro ? porQuadro[c.quadro] || [] : [];
  return normalizarHashtags([...escola, ...base, ...extra, '#SambaVest']);
}

/** Texto final para copiar e colar no Planner: legenda + hashtags que ainda não estão nela. */
export function textoParaCopiar(c: Pick<Conteudo, 'legenda' | 'hashtags' | 'formato'>): string {
  if (c.formato === 'canal') return c.legenda;
  const jaTem = new Set(hashtagsDoTexto(c.legenda).map((h) => h.toLocaleLowerCase('pt-BR')));
  const faltam = c.hashtags.filter((h) => !jaTem.has(h.toLocaleLowerCase('pt-BR')));
  return faltam.length ? `${c.legenda}\n\n${faltam.join(' ')}` : c.legenda;
}

// ---------- Validação ----------

export function validarNovo(n: Partial<NovoConteudo>): string | null {
  if (!limpar(n.titulo, 140)) return 'Dê um título à peça.';
  if (!n.formato || !(n.formato in FORMATOS)) return 'Escolha o formato.';
  if (!n.pilar || !(n.pilar in PILARES)) return 'Escolha o pilar (notícia, interação, produto ou canal).';
  const pl = (n.plataformas || []).filter((p) => p in PLATAFORMAS);
  if (!pl.length) return 'Escolha ao menos uma plataforma.';
  if (n.formato === 'canal' && pl.some((p) => p !== 'canal')) return 'Mensagem do canal vai só para o canal do WhatsApp.';
  if (n.formato !== 'canal' && pl.includes('canal')) return 'O canal do WhatsApp recebe só peças do formato "Mensagem do canal".';
  if (n.formato === 'youtube' && pl.some((p) => p !== 'youtube')) return 'Vídeo do YouTube vai só para o YouTube.';
  if (n.formato !== 'youtube' && pl.includes('youtube')) return 'O YouTube recebe só peças do formato "Vídeo do YouTube".';
  if (n.quadro !== undefined && !(n.quadro in QUADROS)) return 'Quadro editorial desconhecido.';
  if (n.quando !== undefined && !Number.isFinite(n.quando)) return 'Horário inválido.';
  return null;
}

function normalizarCampos(n: EdicaoConteudo): EdicaoConteudo {
  const r: EdicaoConteudo = {};
  if (n.titulo !== undefined) r.titulo = limpar(n.titulo, 140);
  if (n.formato !== undefined) r.formato = n.formato;
  if (n.plataformas !== undefined) r.plataformas = [...new Set(n.plataformas.filter((p) => p in PLATAFORMAS))];
  if (n.pilar !== undefined) r.pilar = n.pilar;
  if (n.quadro !== undefined) r.quadro = n.quadro && n.quadro in QUADROS ? n.quadro : undefined;
  if (n.escola !== undefined) r.escola = limpar(n.escola, 60) || undefined;
  if (n.produto !== undefined) r.produto = limpar(n.produto, 300) || undefined;
  if (n.legenda !== undefined) r.legenda = limpar(n.legenda, 5000);
  if (n.hashtags !== undefined) r.hashtags = normalizarHashtags(n.hashtags).slice(0, 40);
  if (n.roteiro !== undefined) r.roteiro = linhas(n.roteiro, 30, 400);
  if (n.telas !== undefined) r.telas = linhas(n.telas, LIMITE_TELAS_CARROSSEL + 5, 400);
  if (n.midias !== undefined)
    r.midias = (n.midias || [])
      .map((m) => ({ descricao: limpar(m.descricao, 200), url: urlOk(m.url), direitos: m.direitos in DIREITOS ? m.direitos : ('verificar' as Direito) }))
      .filter((m) => m.descricao || m.url)
      .slice(0, 20);
  if (n.fontes !== undefined)
    r.fontes = (n.fontes || [])
      .map((f) => ({ nome: limpar(f.nome, 120), url: urlOk(f.url), data: limpar(f.data, 20) || undefined }))
      .filter((f) => f.nome)
      .slice(0, 10);
  if (n.quando !== undefined) r.quando = Number.isFinite(n.quando) ? n.quando : undefined;
  if (n.revisao !== undefined) r.revisao = linhas(n.revisao, 15, 300);
  if (n.producao !== undefined) r.producao = normalizarProducao(n.producao);
  if (n.publicarComo !== undefined) r.publicarComo = n.publicarComo && n.publicarComo in PUBLICAR_COMO ? n.publicarComo : undefined;
  return r;
}

export function criarConteudo(n: NovoConteudo, id: string, agora: number): Conteudo {
  const c = normalizarCampos(n);
  return {
    id,
    chave: n.chave ? limpar(n.chave, 120) : undefined,
    titulo: c.titulo!,
    formato: c.formato!,
    plataformas: c.plataformas!,
    pilar: c.pilar!,
    quadro: c.quadro,
    escola: c.escola,
    produto: c.produto,
    legenda: c.legenda || '',
    hashtags: c.hashtags || [],
    roteiro: c.roteiro || [],
    telas: c.telas || [],
    midias: c.midias || [],
    fontes: c.fontes || [],
    quando: c.quando,
    ...(c.revisao?.length ? { revisao: c.revisao } : {}),
    ...(c.producao ? { producao: c.producao } : {}),
    ...(c.publicarComo ? { publicarComo: c.publicarComo } : {}),
    status: 'rascunho',
    versao: 0,
    origem: n.origem || 'painel',
    criadoEm: agora,
    atualizadoEm: agora,
    historico: [{ em: agora, acao: 'criado' }],
  };
}

const TRAVADOS: StatusConteudo[] = ['publicado'];
/** Status em que o conteúdo já passou pela aprovação; editar faz voltar a rascunho. */
const APROVADOS: StatusConteudo[] = ['aprovado', 'programado', 'falha'];

/**
 * Edita a peça. Publicada não muda (só métricas e link). Em revisão, aprovada ou programada,
 * a edição tira da fila: volta para rascunho e precisa ser enviada de novo.
 */
export function editarConteudo(c: Conteudo, ed: EdicaoConteudo, agora: number): Conteudo | { erro: string } {
  if (TRAVADOS.includes(c.status)) return { erro: 'Peça publicada não muda. Duplique para fazer outra versão.' };
  if (c.status === 'arquivado') return { erro: 'Restaure a peça antes de editar.' };
  const campos = normalizarCampos(ed);
  const proximo: Conteudo = { ...c, ...campos, historico: [...c.historico], atualizadoEm: agora };
  const erro = validarNovo(proximo);
  if (erro) return { erro };
  const voltou = c.status === 'revisao' || APROVADOS.includes(c.status);
  if (voltou) {
    proximo.status = 'rascunho';
    proximo.aprovacaoId = undefined;
  }
  proximo.historico.push({ em: agora, acao: 'editado', nota: voltou ? 'Saiu da aprovação: precisa ser enviada de novo.' : undefined });
  return proximo;
}

/** O que falta para a peça poder ir para aprovação. Lista vazia = pode enviar. */
export function pendenciasParaRevisao(c: Conteudo, agora: number): string[] {
  const p: string[] = [];
  if (!c.quando) p.push('Defina dia e horário.');
  else if (c.quando < agora - 60 * 60_000) p.push('O horário já passou. Escolha outro.');
  const temTexto = c.legenda.trim().length > 0;
  if (c.formato === 'stories') {
    if (!c.roteiro.length && !temTexto) p.push('Escreva a sequência dos stories.');
  } else if (!temTexto) {
    p.push(c.formato === 'canal' ? 'Escreva a mensagem do canal.' : 'Escreva a legenda.');
  }
  if (c.formato === 'reel' && !c.roteiro.length) p.push('Escreva o roteiro do reel.');
  if (c.formato === 'youtube' && !c.midias.some((m) => /^https:\/\/\S+\.mp4(\?|$)/i.test(m.url || ''))) p.push('Falta o vídeo (link https do mp4).');
  if (c.formato === 'carrossel') {
    if (c.telas.length < 2) p.push('Carrossel precisa de pelo menos 2 telas.');
    if (c.telas.length > LIMITE_TELAS_CARROSSEL) p.push(`O Instagram aceita até ${LIMITE_TELAS_CARROSSEL} telas.`);
  }
  if (c.plataformas.includes('instagram')) {
    if (textoParaCopiar(c).length > LIMITE_LEGENDA_IG) p.push(`A legenda passa de ${LIMITE_LEGENDA_IG} caracteres, limite do Instagram.`);
    const total = new Set([...c.hashtags, ...hashtagsDoTexto(c.legenda)].map((h) => h.toLocaleLowerCase('pt-BR'))).size;
    if (total > LIMITE_HASHTAGS_IG) p.push(`São ${total} hashtags; o Instagram aceita até ${LIMITE_HASHTAGS_IG}.`);
  }
  // Direitos de imagem e música: nada "a verificar" vai para aprovação.
  if (c.midias.some((m) => m.direitos === 'verificar')) p.push('Há mídia com direitos "a verificar". Confirme a autorização ou troque por gravação própria.');
  p.push(...pendenciasDaModalidade(c, agora));
  p.push(...bloqueiosDeQualidade(c, agora));
  return p;
}

/** Avisos que não impedem o envio, mas valem a leitura. */
export function avisos(c: Conteudo): string[] {
  const a: string[] = [...(c.revisao || []).map((x) => `Conferir: ${x}`)];
  // Nunca inventar fato, fala ou data (seção 14): sem fonte não trava o envio, mas fica marcado para conferir na aprovação.
  if (c.pilar === 'noticia' && !c.fontes.length) a.push('Notícia sem fonte: confira os fatos antes de aprovar.');
  if (/R\$\s?\d/.test(c.legenda) && c.pilar !== 'produto') a.push('A legenda cita preço. Confira se o valor está certo antes de publicar.');
  if (/\[link[^\]]*\]/i.test(c.legenda)) a.push('A legenda tem um [link] para trocar pelo endereço real.');
  if (c.formato === 'canal' && c.legenda.length > 1000) a.push('Mensagens longas no canal costumam ser menos lidas.');
  if (c.plataformas.includes('instagram') && c.legenda && !/\?/.test(c.legenda) && c.pilar === 'interacao') a.push('Peça de interação sem pergunta na legenda.');
  return a;
}

// ---------- Mudanças de status ----------

export const ACOES_CONTEUDO = ['enviar', 'programar', 'publicado', 'completou', 'pendente', 'falhou', 'arquivar', 'restaurar', 'voltar_rascunho'] as const;
export type AcaoConteudo = (typeof ACOES_CONTEUDO)[number];

/**
 * Muda o status por uma ação do dono no painel. A aprovação em si NÃO passa por aqui:
 * vem da Central de aprovações (sincronizarComAprovacao).
 */
export function aplicarAcao(
  c: Conteudo,
  acao: AcaoConteudo,
  op: { aprovacaoId?: string; link?: string; nota?: string; faltou?: FalhaPublicacao[]; plataforma?: Plataforma },
  agora: number
): Conteudo | { erro: string } {
  const n: Conteudo = { ...c, historico: [...c.historico], atualizadoEm: agora };
  const nota = limpar(op.nota, 500) || undefined;
  switch (acao) {
    case 'enviar': {
      if (c.status !== 'rascunho') return { erro: 'Só rascunho vai para aprovação.' };
      const falta = pendenciasParaRevisao(c, agora);
      if (falta.length) return { erro: falta[0] };
      if (!op.aprovacaoId) return { erro: 'O pedido de aprovação não foi criado.' };
      n.status = 'revisao';
      n.aprovacaoId = op.aprovacaoId;
      n.versao = c.versao + 1;
      n.notaRevisao = undefined;
      break;
    }
    case 'programar':
      if (c.status !== 'aprovado' && c.status !== 'falha') return { erro: 'Só peça aprovada pode ser programada.' };
      n.status = 'programado';
      break;
    case 'publicado': {
      if (c.status !== 'aprovado' && c.status !== 'programado' && c.status !== 'falha') return { erro: 'Só peça aprovada pode ser marcada como publicada.' };
      const link = op.link ? urlOk(op.link) : undefined;
      if (op.link && !link) return { erro: 'O link do post precisa começar com https://' };
      n.status = 'publicado';
      n.link = link;
      n.faltou = op.faltou?.length ? op.faltou : undefined;
      break;
    }
    case 'pendente': {
      // Ele viu que não saiu numa rede (ex.: falha antes do painel registrar): deixa pendente para publicar só lá.
      const plat = op.plataforma;
      if (c.status !== 'publicado') return { erro: 'Só peça publicada pode ter rede pendente.' };
      if (!plat || !c.plataformas.includes(plat)) return { erro: 'Escolha uma rede desta peça.' };
      if (c.faltou?.some((x) => x.plataforma === plat)) return { erro: 'Essa rede já está pendente.' };
      n.faltou = [...(c.faltou || []), { plataforma: plat, erro: 'marcada por você como não publicada' }];
      break;
    }
    case 'completou':
      // Publicou depois na plataforma que tinha falhado.
      if (c.status !== 'publicado' || !c.faltou?.length) return { erro: 'Não há plataforma pendente nesta peça.' };
      n.faltou = op.faltou?.length ? op.faltou : undefined;
      break;
    case 'falhou':
      if (c.status !== 'programado' && c.status !== 'aprovado') return { erro: 'Só peça aprovada ou programada pode falhar.' };
      n.status = 'falha';
      break;
    case 'arquivar':
      if (c.status === 'publicado') return { erro: 'Peça publicada fica no histórico.' };
      if (c.status === 'arquivado') return { erro: 'Já está arquivada.' };
      n.status = 'arquivado';
      n.aprovacaoId = undefined;
      break;
    case 'restaurar':
      if (c.status !== 'arquivado') return { erro: 'Só peça arquivada pode ser restaurada.' };
      n.status = 'rascunho';
      break;
    case 'voltar_rascunho':
      if (!(c.status === 'revisao' || APROVADOS.includes(c.status))) return { erro: 'Esta peça já é rascunho ou não pode voltar.' };
      n.status = 'rascunho';
      n.aprovacaoId = undefined;
      break;
    default:
      return { erro: 'Ação desconhecida.' };
  }
  n.historico.push({ em: agora, acao, nota });
  return n;
}

/** Status de um pedido da Central de aprovações, só os campos que importam aqui. */
export type AprovacaoResumo = { id: string; status: 'pendente' | 'aprovada' | 'recusada' | 'adiada' | 'nova_versao'; historico: { nota?: string }[] };

/**
 * Leva a decisão da Central de aprovações para a peça. Só mexe em peça "em revisão"
 * ligada àquele pedido: o que já foi programado ou publicado não volta atrás.
 */
export function sincronizarComAprovacao(c: Conteudo, a: AprovacaoResumo | undefined, agora: number): Conteudo {
  if (c.status !== 'revisao' || !c.aprovacaoId) return c;
  if (!a) {
    // Pedido sumiu da fila (limpeza de antigos): volta para rascunho, sem perder o texto.
    return { ...c, status: 'rascunho', aprovacaoId: undefined, atualizadoEm: agora, historico: [...c.historico, { em: agora, acao: 'sem_pedido', nota: 'O pedido de aprovação não existe mais. Envie de novo.' }] };
  }
  if (a.id !== c.aprovacaoId) return c;
  const ultimaNota = [...a.historico].reverse().find((h) => h.nota)?.nota;
  if (a.status === 'aprovada') return { ...c, status: 'aprovado', notaRevisao: ultimaNota, atualizadoEm: agora, historico: [...c.historico, { em: agora, acao: 'aprovado', nota: ultimaNota }] };
  if (a.status === 'recusada' || a.status === 'nova_versao') {
    return {
      ...c,
      status: 'rascunho',
      aprovacaoId: undefined,
      notaRevisao: ultimaNota || (a.status === 'recusada' ? 'Recusada na Central de aprovações.' : 'Pediu nova versão.'),
      atualizadoEm: agora,
      historico: [...c.historico, { em: agora, acao: a.status === 'recusada' ? 'recusado' : 'nova_versao', nota: ultimaNota }],
    };
  }
  return c;
}

export function salvarMetricas(c: Conteudo, m: Omit<Metricas, 'atualizadoEm'>, agora: number): Conteudo | { erro: string } {
  if (c.status !== 'publicado') return { erro: 'Métricas só depois de publicada.' };
  const ok = (v: unknown) => v === undefined || (Number.isFinite(v) && (v as number) >= 0);
  if (!ok(m.visualizacoes) || !ok(m.interacoes) || !ok(m.seguidores) || !ok(m.cliques)) return { erro: 'Use números inteiros, sem negativo.' };
  return { ...c, metricas: { ...m, atualizadoEm: agora }, atualizadoEm: agora, historico: [...c.historico, { em: agora, acao: 'metricas' }] };
}

/** Texto do pedido que vai para a Central de aprovações. */
export function pedidoDeAprovacao(c: Conteudo, quandoTexto: string) {
  const plataformas = c.plataformas.map((p) => PLATAFORMAS[p]).join(', ');
  const corpo = [
    `${FORMATOS[c.formato]} para ${plataformas}, ${quandoTexto}.`,
    c.legenda ? `Texto:\n${textoParaCopiar(c).slice(0, 1200)}` : '',
    c.roteiro.length ? `Roteiro:\n${c.roteiro.slice(0, 8).join('\n')}` : '',
    c.telas.length ? `Telas:\n${c.telas.slice(0, 8).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  return {
    chave: `conteudo:${c.id}:v${c.versao + 1}`,
    titulo: `Liberar para agendar: ${c.titulo}`.slice(0, 140),
    modulo: 'conteudo' as const,
    descricao: corpo.slice(0, 2000),
    motivo: `${PILARES[c.pilar]}${c.quadro ? ` · ${QUADROS[c.quadro]}` : ''}${c.fontes.length ? ` · Fonte: ${c.fontes.map((f) => f.nome).join(', ')}` : ''}`,
    impacto: 'Aprovar libera a peça para você agendar no Meta Business Suite. Nada é publicado sozinho.',
    risco: c.midias.length ? `Mídias: ${c.midias.map((m) => `${m.descricao || 'arquivo'} (${DIREITOS[m.direitos]})`).join('; ')}` : undefined,
    origem: 'painel' as const,
  };
}

// ---------- Calendário ----------

const FUSO = 'America/Sao_Paulo';
const DIA_MS = 86_400_000;

/** AAAA-MM-DD em São Paulo. */
export function diaSP(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
}

/** "2026-12-19T18:30" (campo datetime-local, horário de São Paulo, sem horário de verão) → ms. */
export function msDoCampo(v: string): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return undefined;
  const ms = Date.parse(`${v}:00-03:00`);
  return Number.isFinite(ms) ? ms : undefined;
}

/** ms → "2026-12-19T18:30" para o campo datetime-local. */
export function campoDoMs(ms: number): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const g = (t: string) => p.find((x) => x.type === t)?.value || '00';
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`;
}

/** Segunda-feira 00:00 (São Paulo) da semana do dia dado. */
export function inicioDaSemana(ms: number): number {
  const dia = diaSP(ms);
  const meiaNoite = Date.parse(`${dia}T00:00:00-03:00`);
  const w = new Date(Date.parse(`${dia}T12:00:00Z`)).getUTCDay(); // 0 = domingo
  return meiaNoite - ((w + 6) % 7) * DIA_MS;
}

export type FiltroConteudo = { status?: StatusConteudo; plataforma?: Plataforma; formato?: Formato; pilar?: Pilar; escola?: string; quadro?: Quadro };

export function filtrar(lista: Conteudo[], f: FiltroConteudo): Conteudo[] {
  const escola = f.escola?.toLocaleLowerCase('pt-BR');
  return lista.filter(
    (c) =>
      (!f.status || c.status === f.status) &&
      (!f.plataforma || c.plataformas.includes(f.plataforma)) &&
      (!f.formato || c.formato === f.formato) &&
      (!f.pilar || c.pilar === f.pilar) &&
      (!f.quadro || c.quadro === f.quadro) &&
      (!escola || (c.escola || '').toLocaleLowerCase('pt-BR') === escola)
  );
}

/** Peças por dia (AAAA-MM-DD), de `inicio` por `dias` dias, em ordem de horário. Arquivadas ficam de fora. */
export function porDia(lista: Conteudo[], inicio: number, dias: number): { dia: string; itens: Conteudo[] }[] {
  const r = Array.from({ length: dias }, (_, i) => ({ dia: diaSP(inicio + i * DIA_MS + 12 * 3_600_000), itens: [] as Conteudo[] }));
  const indice = new Map(r.map((d, i) => [d.dia, i]));
  for (const c of lista) {
    if (!c.quando || c.status === 'arquivado') continue;
    const i = indice.get(diaSP(c.quando));
    if (i !== undefined) r[i].itens.push(c);
  }
  for (const d of r) d.itens.sort((a, b) => (a.quando || 0) - (b.quando || 0));
  return r;
}

/** Peças sem horário (ideias) e as atrasadas: aprovadas cujo horário passou sem marcar publicado. */
export function semHorario(lista: Conteudo[]): Conteudo[] {
  return lista.filter((c) => !c.quando && c.status !== 'arquivado');
}
export function atrasadas(lista: Conteudo[], agora: number): Conteudo[] {
  return lista.filter((c) => c.quando && c.quando < agora - 2 * 3_600_000 && (c.status === 'aprovado' || c.status === 'programado'));
}

/** O que o calendário pede hoje, para a Minha Rotina. Canal é mandado à mão pelo celular. */
export function resumoDoDia(lista: Conteudo[], agora: number): { canal: number; aprovar: number; agendar: number; atrasadas: number } {
  const hoje = diaSP(agora);
  const doDia = lista.filter((c) => c.quando && diaSP(c.quando) === hoje);
  return {
    canal: doDia.filter((c) => c.formato === 'canal' && (c.status === 'aprovado' || c.status === 'programado')).length,
    aprovar: doDia.filter((c) => c.status === 'rascunho' || c.status === 'revisao').length,
    agendar: doDia.filter((c) => c.formato !== 'canal' && c.status === 'aprovado').length,
    atrasadas: atrasadas(lista, agora).length,
  };
}

/** Distribuição da semana por pilar contra o alvo 50/20/20/10. Mensagens do canal contam também. */
export function mixDaSemana(itens: Conteudo[]): { pilar: Pilar; qtd: number; pct: number; alvo: number }[] {
  const validos = itens.filter((c) => c.status !== 'arquivado');
  const total = validos.length;
  return (Object.keys(PILARES) as Pilar[]).map((pilar) => {
    const qtd = validos.filter((c) => c.pilar === pilar).length;
    return { pilar, qtd, pct: total ? qtd / total : 0, alvo: MIX_ALVO[pilar] };
  });
}

/** Contagem por status (para o resumo da tela e da Central de comando). */
export function contarPorStatus(lista: Conteudo[]): Record<StatusConteudo, number> {
  const r = Object.fromEntries(Object.keys(STATUS_CONTEUDO).map((k) => [k, 0])) as Record<StatusConteudo, number>;
  for (const c of lista) r[c.status]++;
  return r;
}

// ---------- Exportação para o Business Suite ----------

const csvCampo = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * Planilha (separador ";", para abrir direto no Excel em português) com o que precisa para
 * agendar no Planner do Business Suite. O Planner não importa arquivo: é um roteiro de copiar e colar.
 */
export function paraCsv(lista: Conteudo[]): string {
  const cab = ['Dia', 'Hora', 'Plataformas', 'Formato', 'Status', 'Título', 'Texto para colar', 'Roteiro ou telas', 'Mídias', 'Fontes'];
  const fmt = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric' });
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const linhasCsv = [...lista]
    .sort((a, b) => (a.quando || Infinity) - (b.quando || Infinity))
    .map((c) =>
      [
        c.quando ? fmt.format(new Date(c.quando)) : '',
        c.quando ? hora.format(new Date(c.quando)) : '',
        c.plataformas.map((p) => PLATAFORMAS[p]).join(' + '),
        FORMATOS[c.formato],
        STATUS_CONTEUDO[c.status],
        c.titulo,
        textoParaCopiar(c),
        (c.formato === 'carrossel' ? c.telas : c.roteiro).join('\n'),
        c.midias.map((m) => `${m.descricao}${m.url ? ` (${m.url})` : ''}`).join('\n'),
        c.fontes.map((f) => `${f.nome}${f.url ? ` ${f.url}` : ''}`).join('\n'),
      ]
        .map(csvCampo)
        .join(';')
    );
  // BOM para o Excel ler os acentos
  return `\uFEFF${[cab.join(';'), ...linhasCsv].join('\r\n')}`;
}

// ---------- Origem dos links ----------

export const ORIGENS = {
  bio: 'Link da bio',
  story: 'Story com link',
  reel: 'Reel',
  post: 'Post ou carrossel',
  facebook: 'Facebook',
  canal: 'Canal do WhatsApp',
  site: 'Site',
  checkout: 'Página de pedido confirmado',
  embalagem: 'QR code na embalagem',
  atendimento: 'Atendimento no WhatsApp',
  evento: 'Cobertura ou evento',
} as const;
export type OrigemLink = keyof typeof ORIGENS;

export const origemLinkValida = (o: unknown): o is OrigemLink => typeof o === 'string' && o in ORIGENS;

const fonteDaOrigem: Record<OrigemLink, string> = {
  bio: 'instagram',
  story: 'instagram',
  reel: 'instagram',
  post: 'instagram',
  facebook: 'facebook',
  canal: 'whatsapp',
  site: 'site',
  checkout: 'site',
  embalagem: 'qrcode',
  atendimento: 'whatsapp',
  evento: 'evento',
};

/** Só letras, números e hífen, minúsculo e sem acento. */
export function slugCurto(t: string, max = 40): string {
  return t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

/**
 * Link da loja com UTM. O site já guarda a origem no pedido (_sv_origem_*), então a venda
 * aparece com utm_source/medium/campaign no painel.
 */
export function linkComOrigem(base: string, origem: OrigemLink, campanha: string, conteudo?: string): string {
  const u = new URL(base);
  u.searchParams.set('utm_source', fonteDaOrigem[origem]);
  u.searchParams.set('utm_medium', origem);
  u.searchParams.set('utm_campaign', slugCurto(campanha) || 'organico');
  if (conteudo) u.searchParams.set('utm_content', slugCurto(conteudo));
  return u.toString();
}

/** Link curto do canal do WhatsApp que conta o clique por origem (/ir/canal?o=bio). */
export function linkDoCanal(siteBase: string, origem: OrigemLink): string {
  return `${siteBase.replace(/\/+$/, '')}/ir/canal?o=${origem}`;
}

export type PedidoComOrigem = { total: number; pago: number | null; origem?: { source: string; medium?: string; campaign?: string } };

/** Vendas pagas agrupadas pela origem salva no pedido. Sem origem conhecida = "Sem origem". */
export function vendasPorOrigem(pedidos: PedidoComOrigem[]): { origem: string; pedidos: number; faturamento: number }[] {
  const m = new Map<string, { pedidos: number; faturamento: number }>();
  for (const p of pedidos) {
    if (!p.pago) continue;
    const k = p.origem ? [p.origem.source, p.origem.medium].filter(Boolean).join(' · ') : 'Sem origem';
    const v = m.get(k) || { pedidos: 0, faturamento: 0 };
    v.pedidos++;
    v.faturamento += p.total;
    m.set(k, v);
  }
  return [...m.entries()].map(([origem, v]) => ({ origem, ...v })).sort((a, b) => b.faturamento - a.faturamento);
}
