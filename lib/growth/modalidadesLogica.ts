// Modalidades de conteúdo e produção de vídeo e imagem a partir do roteiro (etapa 1). Regras puras, sem banco.
//
// Cada peça pode ter uma modalidade (notícia, memória, entrevista/corte, bastidores, camisas, "Você Sabia?")
// e os campos de produção que o motor de vídeo do PC do Felipe usa para montar o Reel: assunto, objetivo,
// público, duração, modelo visual, tipo de áudio, estilo de legenda e autorização de reutilização.
// "Gerar vídeo" põe um pedido na fila; o motor pega quando estiver ligado e devolve o vídeo. A fila fica
// guardada no painel, então nada se perde se o PC estiver desligado.
// Nada aqui publica. Bastidores restritos ou embargados não saem de jeito nenhum; camisa indisponível também não.

import type { Conteudo, Midia, Pilar, Quadro } from './conteudoLogica.ts';
import { normalizarCorteDaPeca, type CorteDaPeca, type PedidoCortes } from './cortesLogica.ts';

// Duração em segundos: o mínimo é de cada modalidade; o teto é 90 s para todas, o limite de Reel que a API da Meta
// aceita no Facebook e na aba Reels do Instagram. Dentro disso o motor segue o conteúdo e ajusta o tempo das telas.
export const MODALIDADES = {
  noticia: { rotulo: 'Notícia de Carnaval', duracao: [20, 90], etapa: 1, pilar: 'noticia', quadro: 'expresso', assinatura: 'Notícia · SambaVest' },
  memoria: { rotulo: 'Memória histórica', duracao: [30, 90], etapa: 1, pilar: 'noticia', quadro: 'historia', assinatura: 'Memórias do Carnaval — SambaVest' },
  curiosidade: { rotulo: 'Você Sabia?', duracao: [15, 90], etapa: 1, pilar: 'interacao', quadro: 'por_dentro', assinatura: 'Você Sabia? — SambaVest' },
  camisas: { rotulo: 'Divulgação de camisas', duracao: [10, 90], etapa: 1, pilar: 'produto', quadro: 'vitrine', assinatura: 'Vitrine SambaVest' },
  entrevista: { rotulo: 'Entrevista ou corte', duracao: [15, 90], etapa: 2, pilar: 'noticia', quadro: 'papo', assinatura: 'Papo de Samba — SambaVest' },
  bastidores: { rotulo: 'Bastidores', duracao: [15, 90], etapa: 2, pilar: 'noticia', quadro: 'barracao', assinatura: 'Bastidores — SambaVest' },
} as const satisfies Record<string, { rotulo: string; duracao: readonly [number, number]; etapa: 1 | 2; pilar: Pilar; quadro: Quadro; assinatura: string }>;
export type Modalidade = keyof typeof MODALIDADES;

export const AUDIOS = {
  original: 'Áudio original do vídeo',
  texto_trilha: 'Texto na tela + trilha autorizada',
  voz_gratis: 'Voz de IA grátis (só para comparar)',
  voz_premium: 'Voz de IA premium (não contratada)',
} as const;
export type Audio = keyof typeof AUDIOS;

export const ESTILOS_LEGENDA = {
  dinamica: 'Dinâmica (palavra a palavra)',
  classica: 'Clássica (frase inteira)',
  manchete: 'Manchete fixa + legenda',
  sem: 'Sem legenda',
} as const;
export type EstiloLegenda = keyof typeof ESTILOS_LEGENDA;

/** Material de bastidores: só "liberado" pode ser publicado, e mesmo assim com a aprovação dele. */
export const SIGILOS = {
  liberado: 'Liberado para publicar',
  exclusivo: 'Exclusivo (publicar só com o seu sim, sem repasse)',
  restrito: 'Restrito (não publicar)',
  embargado: 'Embargado até a data',
} as const;
export type Sigilo = keyof typeof SIGILOS;

export const PUBLICAR_COMO = { video: 'Vídeo (Reel)', imagem: 'Imagem (post ou carrossel)' } as const;
export type PublicarComo = keyof typeof PUBLICAR_COMO;

export type Producao = {
  modalidade?: Modalidade;
  assunto?: string;
  objetivo?: string;
  publico?: string;
  duracaoSeg?: number;
  /** Modelo visual do motor (V3 é o padrão aprovado em 18/12/2026). */
  template?: string;
  audio?: Audio;
  estiloLegenda?: EstiloLegenda;
  /** De onde vem a autorização para reutilizar o material (licença, termo, gravação própria). */
  autorizacao?: string;
  sigilo?: Sigilo;
  /** Embargado: a partir de quando pode sair (ms). */
  embargoAte?: number;
  /** Camisas: o que o painel leu da loja na hora de pedir o vídeo. */
  produtoLoja?: ProdutoLoja;
  /** Peça que nasceu de um corte de entrevista (cortesLogica.ts). */
  corte?: CorteDaPeca;
  /** Material enviado pelo celular (página Enviar). */
  envio?: { em: number; local?: string; gravadoEm?: string };
};

export type ProdutoLoja = { nome: string; preco?: string; link?: string; disponivel: boolean; fotos: string[]; lidoEm: number };

export const STATUS_GERACAO = { na_fila: 'Na fila do motor', gerando: 'Motor gerando', pronto: 'Pronto', falhou: 'Falhou' } as const;
export type StatusGeracao = keyof typeof STATUS_GERACAO;

export type GeracaoVideo = {
  status: StatusGeracao;
  /** Sobe a cada "Gerar vídeo" ou "Nova versão": o motor responde sempre sobre a versão que pegou. */
  versao: number;
  pedidoEm: number;
  pegoEm?: number;
  prontoEm?: number;
  audio?: Audio;
  url?: string;
  duracaoSeg?: number;
  erro?: string;
  pendencias?: string[];
  /** Checagem do motor no vídeo pronto: enquadramento, sincronia, sobreposição de textos, continuidade. */
  qc?: ItemQcMotor[];
};

export const ITENS_QC_MOTOR = {
  enquadramento: 'Enquadramento',
  sincronizacao: 'Sincronização da legenda',
  sobreposicao: 'Sobreposição de textos',
  continuidade: 'Continuidade narrativa',
  legendas: 'Legendas',
  identidade: 'Identidade visual',
} as const;
export type ItemMotor = keyof typeof ITENS_QC_MOTOR;
export type ItemQcMotor = { item: ItemMotor; estado: 'ok' | 'aviso' | 'falha'; nota?: string };

export type Geracao = {
  video?: GeracaoVideo;
  /** Pedido de cortes de uma entrevista longa (cortesLogica.ts). */
  cortes?: PedidoCortes;
  /** "Gerar imagem": quando foi pedida (as imagens são desenhadas na hora, a partir do texto). */
  imagemEm?: number;
};

export const TEMPLATE_PADRAO = 'V3';

// ---------- Texto ----------

const limpar = (t: unknown, max: number) => (typeof t === 'string' ? t.replace(/[<>]/g, '').replace(/\r\n/g, '\n').trim().slice(0, max) : '');
const https = (v: unknown) => (typeof v === 'string' && /^https:\/\/[^\s<>"]+$/i.test(v.trim()) ? v.trim().slice(0, 500) : undefined);

export const ehModalidade = (v: unknown): v is Modalidade => typeof v === 'string' && v in MODALIDADES;
export const ehAudio = (v: unknown): v is Audio => typeof v === 'string' && v in AUDIOS;

/** Áudio que a modalidade usa quando ninguém escolhe: original se houver vídeo-fonte, senão texto + trilha. */
export function audioPadrao(c: Pick<Conteudo, 'midias'>): Audio {
  return c.midias.some((m) => m.url && /\.(mp4|webm|mov)(\?|$)/i.test(m.url)) ? 'original' : 'texto_trilha';
}

export function normalizarProducao(p: Partial<Producao> | undefined): Producao | undefined {
  if (!p) return undefined;
  const r: Producao = {};
  if (ehModalidade(p.modalidade)) r.modalidade = p.modalidade;
  const assunto = limpar(p.assunto, 200);
  if (assunto) r.assunto = assunto;
  const objetivo = limpar(p.objetivo, 200);
  if (objetivo) r.objetivo = objetivo;
  const publico = limpar(p.publico, 120);
  if (publico) r.publico = publico;
  if (typeof p.duracaoSeg === 'number' && Number.isFinite(p.duracaoSeg) && p.duracaoSeg > 0) r.duracaoSeg = Math.round(Math.min(p.duracaoSeg, 180));
  const template = limpar(p.template, 20);
  if (template) r.template = template;
  if (ehAudio(p.audio)) r.audio = p.audio;
  if (typeof p.estiloLegenda === 'string' && p.estiloLegenda in ESTILOS_LEGENDA) r.estiloLegenda = p.estiloLegenda;
  const autorizacao = limpar(p.autorizacao, 300);
  if (autorizacao) r.autorizacao = autorizacao;
  if (typeof p.sigilo === 'string' && p.sigilo in SIGILOS) r.sigilo = p.sigilo;
  if (r.sigilo === 'embargado' && typeof p.embargoAte === 'number' && Number.isFinite(p.embargoAte)) r.embargoAte = p.embargoAte;
  if (p.produtoLoja) r.produtoLoja = p.produtoLoja;
  const corte = normalizarCorteDaPeca(p.corte);
  if (corte) r.corte = corte;
  if (p.envio && typeof p.envio.em === 'number') r.envio = { em: p.envio.em, local: limpar(p.envio.local, 120) || undefined, gravadoEm: limpar(p.envio.gravadoEm, 40) || undefined };
  return Object.keys(r).length ? r : undefined;
}

// ---------- O que falta e o que bloqueia ----------

/** Pendências da modalidade antes de enviar para aprovação (somam às pendências gerais da peça). */
export function pendenciasDaModalidade(c: Conteudo, agora: number): string[] {
  const p: string[] = [];
  const prod = c.producao;
  const m = prod?.modalidade;
  if (m) {
    const [min, max] = MODALIDADES[m].duracao;
    if (prod?.duracaoSeg && (prod.duracaoSeg < min || prod.duracaoSeg > max)) p.push(`${MODALIDADES[m].rotulo} vai de ${min} a ${max} segundos.`);
    if ((m === 'noticia' || m === 'memoria' || m === 'curiosidade') && !c.fontes.length) p.push(`${MODALIDADES[m].rotulo} precisa de fonte: nenhum fato sai sem fonte.`);
    if (m === 'camisas') {
      if (!c.produto) p.push('Diga qual camisa (produto relacionado).');
      if (prod?.produtoLoja && !prod.produtoLoja.disponivel) p.push('A camisa está sem estoque na loja: não divulgar produto indisponível.');
    }
  }
  if ((m === 'entrevista' || m === 'bastidores') && !prod?.autorizacao) p.push(`${MODALIDADES[m].rotulo}: diga de onde vem a autorização para usar o material.`);
  if (m === 'entrevista' && !prod?.corte && c.formato === 'reel') p.push('Entrevista longa não vai inteira: use Sugerir cortes e crie as peças dos cortes.');
  if (prod?.audio === 'voz_premium') p.push('A voz premium não está contratada. Escolha outro áudio.');
  if (m === 'bastidores' || prod?.sigilo) {
    if (!prod?.sigilo) p.push('Material de bastidores: defina se está liberado, exclusivo, restrito ou embargado.');
    const b = bloqueioDeSigilo(c, agora);
    if (b) p.push(b);
  }
  if (c.publicarComo === 'video' && c.formato === 'reel' && !videoDaPeca(c)) p.push('Gere o vídeo antes de enviar (botão Gerar vídeo).');
  if (c.publicarComo === 'imagem' && !c.geracao?.imagemEm && !c.telas.length) p.push('Gere as imagens antes de enviar (botão Gerar imagem).');
  return p;
}

/** Bastidores restritos ou embargados não podem sair. Devolve o motivo ou null. */
export function bloqueioDeSigilo(c: Pick<Conteudo, 'producao'>, agora: number): string | null {
  const s = c.producao?.sigilo;
  if (s === 'restrito') return 'Material de bastidores restrito: não pode ser publicado.';
  if (s === 'embargado') {
    const ate = c.producao?.embargoAte;
    if (!ate) return 'Material embargado sem data de liberação: não pode ser publicado.';
    if (ate > agora) return 'Material embargado: só pode sair depois da data de liberação.';
  }
  return null;
}

/** Bloqueios que valem também na hora de publicar (pela Meta ou no horário). */
export function bloqueioDePublicacaoDaModalidade(c: Conteudo, agora: number): string | null {
  const sig = bloqueioDeSigilo(c, agora);
  if (sig) return sig;
  if (c.producao?.modalidade === 'camisas' && c.producao.produtoLoja && !c.producao.produtoLoja.disponivel) return 'A camisa ficou sem estoque: não divulgar produto indisponível.';
  return null;
}

// ---------- Vídeo da peça ----------

const ehVideo = (u?: string) => !!u && /^https:\/\/[^/]+\/.+\.mp4(\?.*)?$/i.test(u);

/** O vídeo que vai para o Reel: o gerado mais recente, senão a primeira mídia .mp4. */
export function videoDaPeca(c: Pick<Conteudo, 'midias' | 'geracao'>): string | undefined {
  const g = c.geracao?.video;
  if (g?.status === 'pronto' && ehVideo(g.url)) return g.url;
  return c.midias.find((m) => ehVideo(m.url))?.url;
}

/** Imagem ou vídeo, na hora de publicar. Reel sem escolha publica como vídeo. */
export function comoPublicar(c: Pick<Conteudo, 'formato' | 'publicarComo'>): PublicarComo {
  if (c.formato !== 'reel') return 'imagem';
  return c.publicarComo ?? 'video';
}

// ---------- Fila do motor ----------

type Mudanca = Conteudo | { erro: string };

/** "Gerar vídeo" / "Nova versão": põe (ou repõe) o pedido na fila. */
export function pedirVideo(c: Conteudo, agora: number): Mudanca {
  if (c.status === 'publicado' || c.status === 'arquivado') return { erro: 'Peça publicada ou arquivada não gera vídeo novo.' };
  const m = c.producao?.modalidade;
  if (!m) return { erro: 'Escolha a modalidade da peça antes de gerar o vídeo (Editar > Produção).' };
  if (m === 'entrevista' && !c.producao?.corte) return { erro: 'Entrevista gera vídeo a partir de um corte: use Sugerir cortes e crie as peças dos cortes.' };
  if ((m === 'entrevista' || m === 'bastidores') && !c.producao?.autorizacao) return { erro: 'Diga de onde vem a autorização para usar o material antes de gerar o vídeo.' };
  if (m === 'bastidores') {
    if (!c.producao?.sigilo) return { erro: 'Defina se o material está liberado, exclusivo, restrito ou embargado.' };
    if (!c.midias.some((x) => x.url && x.direitos !== 'verificar')) return { erro: 'Bastidores precisa das fotos ou vídeos enviados (página Enviar do celular).' };
  }
  if (!c.roteiro.length) return { erro: 'Escreva o roteiro (um passo por linha) antes de gerar o vídeo.' };
  if (c.producao?.audio === 'voz_premium') return { erro: 'A voz premium não está contratada. Escolha outro áudio.' };
  const sig = bloqueioDeSigilo(c, agora);
  if (sig && c.producao?.sigilo === 'restrito') return { erro: sig };
  const atual = c.geracao?.video;
  if (atual && (atual.status === 'na_fila' || atual.status === 'gerando')) return { erro: 'Já tem um vídeo desta peça na fila do motor.' };
  const versao = (atual?.versao ?? 0) + 1;
  // Entrevista e bastidores: áudio original, sem narração artificial por padrão.
  const audio = m === 'entrevista' ? 'original' : (c.producao?.audio ?? audioPadrao(c));
  return {
    ...c,
    geracao: { ...c.geracao, video: { status: 'na_fila', versao, pedidoEm: agora, audio } },
    atualizadoEm: agora,
    historico: [...c.historico, { em: agora, acao: 'video_pedido', nota: `Versão ${versao}, ${AUDIOS[audio].toLowerCase()}` }],
  };
}

/** "Gerar imagem": marca o pedido; as imagens são desenhadas na hora pela rota /api/midia. */
export function pedirImagem(c: Conteudo, agora: number): Mudanca {
  if (c.status === 'publicado' || c.status === 'arquivado') return { erro: 'Peça publicada ou arquivada não muda.' };
  if (!c.telas.length && !c.roteiro.length && !c.titulo) return { erro: 'Escreva as Telas ou o roteiro para gerar as imagens.' };
  return { ...c, geracao: { ...c.geracao, imagemEm: agora }, atualizadoEm: agora, historico: [...c.historico, { em: agora, acao: 'imagem_pedida' }] };
}

export function escolherPublicarComo(c: Conteudo, como: PublicarComo, agora: number): Mudanca {
  if (!(como in PUBLICAR_COMO)) return { erro: 'Escolha imagem ou vídeo.' };
  if (c.formato !== 'reel') return { erro: 'Só o Reel escolhe entre imagem e vídeo.' };
  if (c.status === 'publicado' || c.status === 'arquivado') return { erro: 'Peça publicada ou arquivada não muda.' };
  if ((c.publicarComo ?? 'video') === como) return c;
  // Muda o que vai ao ar: o que foi aprovado era outra coisa, então volta para rascunho.
  const saiDaAprovacao = c.status !== 'rascunho';
  return {
    ...c,
    publicarComo: como,
    ...(saiDaAprovacao ? { status: 'rascunho' as const, aprovacaoId: undefined } : {}),
    atualizadoEm: agora,
    historico: [...c.historico, { em: agora, acao: 'publicar_como', nota: `${PUBLICAR_COMO[como]}${saiDaAprovacao ? '. Saiu da aprovação: envie de novo.' : ''}` }],
  };
}

/** Pedido que o motor recebe na fila. Só peças com vídeo na fila ou gerando. */
export type PedidoMotor = {
  tipo: 'video';
  id: string;
  versao: number;
  status: StatusGeracao;
  modalidade: Modalidade;
  regras: { duracao: readonly [number, number]; assinatura: string };
  titulo: string;
  escola?: string;
  identidade?: { nome: string; cores: string[]; escudoUrl?: string };
  assunto?: string;
  objetivo?: string;
  publico?: string;
  duracaoSeg?: number;
  template: string;
  audio: Audio;
  estiloLegenda: EstiloLegenda;
  roteiro: string[];
  legenda: string;
  fontes: Conteudo['fontes'];
  midias: Midia[];
  autorizacao?: string;
  produto?: ProdutoLoja;
  plataformas: Conteudo['plataformas'];
  sigilo?: Sigilo;
  /** Entrevista: trecho exato da fonte e onde está a pessoa para o reenquadramento 9:16. */
  corte?: { fonteUrl: string; inicioSeg: number; fimSeg: number; citacao: string; falante?: string };
  reenquadrar?: { formato: '9:16'; foco: 'rosto' | { x: number; y: number } };
  /** Itens que o motor confere e devolve em qcItens. */
  qcItens: ItemMotor[];
};

export function pedidoDoMotor(c: Conteudo, identidade?: PedidoMotor['identidade']): PedidoMotor | null {
  const g = c.geracao?.video;
  const m = c.producao?.modalidade;
  if (!g || !m || (g.status !== 'na_fila' && g.status !== 'gerando')) return null;
  const corte = c.producao?.corte;
  return {
    tipo: 'video',
    id: c.id,
    versao: g.versao,
    status: g.status,
    modalidade: m,
    regras: { duracao: MODALIDADES[m].duracao, assinatura: MODALIDADES[m].assinatura },
    titulo: c.titulo,
    escola: c.escola,
    identidade,
    assunto: c.producao?.assunto,
    objetivo: c.producao?.objetivo,
    publico: c.producao?.publico,
    duracaoSeg: c.producao?.duracaoSeg,
    template: c.producao?.template || TEMPLATE_PADRAO,
    audio: g.audio ?? c.producao?.audio ?? audioPadrao(c),
    estiloLegenda: c.producao?.estiloLegenda ?? 'dinamica',
    roteiro: c.roteiro,
    legenda: c.legenda,
    fontes: c.fontes,
    // Mídia "a verificar" não vai para o motor: só entra o que tem direito de uso.
    midias: c.midias.filter((x) => x.direitos !== 'verificar'),
    autorizacao: c.producao?.autorizacao,
    produto: m === 'camisas' ? c.producao?.produtoLoja : undefined,
    plataformas: c.plataformas,
    sigilo: c.producao?.sigilo,
    corte: corte ? { fonteUrl: corte.fonteUrl, inicioSeg: corte.inicioSeg, fimSeg: corte.fimSeg, citacao: corte.citacao, falante: corte.falante } : undefined,
    reenquadrar: corte ? { formato: '9:16', foco: corte.foco ?? 'rosto' } : undefined,
    qcItens: Object.keys(ITENS_QC_MOTOR) as ItemMotor[],
  };
}

export type RespostaPronto = {
  versao: number;
  videoUrl: string;
  duracaoSeg: number;
  largura: number;
  altura: number;
  audio?: string;
  pendencias: string[];
  creditos: string[];
  qc: 'pass';
  qcItens: ItemQcMotor[];
};

/** Confere o "pronto" do motor. `urlOk` diz se o endereço é do Blob do painel. */
export function lerPronto(body: Record<string, unknown>, urlOk: (u: string) => boolean): RespostaPronto | { erro: string } {
  const versao = Number(body.versao);
  if (!Number.isInteger(versao) || versao < 1) return { erro: 'versao inválida.' };
  if (body.qc !== 'pass') return { erro: 'Só entra vídeo com QC aprovado.' };
  if (body.publish !== undefined || body.publicar !== undefined) return { erro: 'O motor não publica.' };
  const videoUrl = https(body.videoUrl);
  if (!videoUrl || !urlOk(videoUrl)) return { erro: 'O vídeo precisa estar no Blob do painel.' };
  const duracaoSeg = Number(body.duracaoSeg);
  if (!(duracaoSeg >= 5 && duracaoSeg <= 90)) return { erro: 'O vídeo precisa ter de 5 a 90 segundos.' };
  const largura = Number(body.largura);
  const altura = Number(body.altura);
  if (!(largura > 0 && altura > 0) || Math.abs(largura / altura - 9 / 16) > 0.02) return { erro: 'O vídeo precisa ser vertical 9:16.' };
  const lista = (v: unknown, n: number) => (Array.isArray(v) ? v.map((x) => limpar(x, 300)).filter(Boolean).slice(0, n) : []);
  const qcItens = lerQcItens(body.qcItens);
  if (qcItens.some((i) => i.estado === 'falha')) return { erro: 'O próprio motor reprovou um item da checagem: o vídeo não entra.' };
  return {
    versao,
    videoUrl,
    duracaoSeg,
    largura,
    altura,
    audio: limpar(body.audio, 30) || undefined,
    pendencias: lista(body.pendencias, 15),
    creditos: lista(body.creditos, 8),
    qc: 'pass',
    qcItens,
  };
}

/** Itens da checagem que o motor manda junto do vídeo: { enquadramento: 'ok', ... } ou [{ item, estado, nota }]. */
export function lerQcItens(v: unknown): ItemQcMotor[] {
  const estados = new Set(['ok', 'aviso', 'falha']);
  const saida: ItemQcMotor[] = [];
  const pares: [string, unknown, unknown][] = Array.isArray(v)
    ? v.map((x) => [String((x as Record<string, unknown>)?.item ?? ''), (x as Record<string, unknown>)?.estado, (x as Record<string, unknown>)?.nota])
    : v && typeof v === 'object'
      ? Object.entries(v as Record<string, unknown>).map(([k, x]) => (x && typeof x === 'object' ? [k, (x as Record<string, unknown>).estado, (x as Record<string, unknown>).nota] : [k, x, undefined]))
      : [];
  for (const [item, estado, nota] of pares) {
    if (!(item in ITENS_QC_MOTOR) || typeof estado !== 'string' || !estados.has(estado)) continue;
    if (saida.some((s) => s.item === item)) continue;
    saida.push({ item: item as ItemMotor, estado: estado as ItemQcMotor['estado'], nota: limpar(nota, 200) || undefined });
  }
  return saida;
}

/** Motor avisa: pegou, terminou ou falhou. Responde sempre sobre a versão que pegou. */
export function respostaDoMotor(
  c: Conteudo,
  acao: 'pegar' | 'pronto' | 'falhou',
  dados: { versao: number; pronto?: RespostaPronto; erro?: string },
  agora: number
): Mudanca {
  const g = c.geracao?.video;
  if (!g) return { erro: 'Esta peça não pediu vídeo.' };
  if (dados.versao !== g.versao) return { erro: `Versão ${dados.versao} já foi trocada pela ${g.versao}.` };
  const hist = (acao_: string, nota?: string) => [...c.historico, { em: agora, acao: acao_, nota }];
  if (acao === 'pegar') {
    if (g.status !== 'na_fila') return { erro: 'Este pedido não está na fila.' };
    return { ...c, geracao: { ...c.geracao, video: { ...g, status: 'gerando', pegoEm: agora } }, atualizadoEm: agora, historico: hist('video_gerando') };
  }
  if (g.status !== 'na_fila' && g.status !== 'gerando') return { erro: 'Este pedido já foi encerrado.' };
  if (acao === 'falhou') {
    const erro = limpar(dados.erro, 300) || 'O motor não conseguiu montar o vídeo.';
    return { ...c, geracao: { ...c.geracao, video: { ...g, status: 'falhou', erro } }, atualizadoEm: agora, historico: hist('video_falhou', erro) };
  }
  const p = dados.pronto;
  if (!p) return { erro: 'Faltam os dados do vídeo.' };
  const video: GeracaoVideo = { ...g, status: 'pronto', prontoEm: agora, url: p.videoUrl, duracaoSeg: p.duracaoSeg, pendencias: p.pendencias, qc: p.qcItens?.length ? p.qcItens : undefined, erro: undefined };
  // Crédito que a licença exige entra no fim da legenda, uma vez só.
  const faltaCredito = p.creditos.filter((cr) => !c.legenda.includes(cr));
  const legenda = faltaCredito.length ? `${c.legenda}${c.legenda ? '\n\n' : ''}${faltaCredito.join('\n')}` : c.legenda;
  const midia: Midia = { descricao: `Vídeo gerado pelo motor (versão ${g.versao})`, url: p.videoUrl, direitos: p.creditos.length ? 'licenciada' : 'propria' };
  const midias = [midia, ...c.midias.filter((m) => !/^Vídeo gerado pelo motor/.test(m.descricao))].slice(0, 20);
  const revisao = [...new Set([...(c.revisao || []), ...p.pendencias])].slice(0, 15);
  // Vídeo novo muda o que vai ao ar: se já estava enviada ou aprovada, volta para rascunho.
  const saiDaAprovacao = c.status !== 'rascunho' && c.status !== 'publicado' && c.status !== 'arquivado';
  return {
    ...c,
    legenda,
    midias,
    revisao,
    geracao: { ...c.geracao, video },
    publicarComo: c.publicarComo ?? 'video',
    ...(saiDaAprovacao ? { status: 'rascunho' as const, aprovacaoId: undefined } : {}),
    atualizadoEm: agora,
    historico: hist('video_pronto', `Versão ${g.versao}, ${Math.round(p.duracaoSeg)} s${saiDaAprovacao ? '. Saiu da aprovação: assista e envie de novo.' : ''}`),
  };
}

/** Telas para "Gerar imagem" num Reel: as Telas da peça, ou a manchete e os passos do roteiro. */
export function telasDoReel(c: Pick<Conteudo, 'titulo' | 'telas' | 'roteiro' | 'producao'>): string[] {
  if (c.telas.length) return c.telas;
  const m = c.producao?.modalidade;
  const chamada = m ? MODALIDADES[m].assinatura.replace(/\s*[—·-]\s*SambaVest$/, '') : '';
  const capa = chamada ? `${chamada}: ${c.titulo}` : c.titulo;
  // Passos do roteiro viram cartelas; tira marcações de cena ("[0-3s]", "Cena 2:").
  const passos = c.roteiro
    .map((l) => l.replace(/^\s*\[[^\]]*\]\s*/, '').replace(/^(cena|passo|tela)\s*\d+\s*[:.\-–]\s*/i, '').trim())
    .filter((l) => l && !/grava[çc][ãa]o pr[óo]pria|apresentador/i.test(l));
  return [capa, ...passos].slice(0, 10);
}
