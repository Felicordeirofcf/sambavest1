// Envio pelo celular (etapa 2): fotos, vídeos e entrevistas que o Felipe grava nos bastidores. Regras puras.
//
// O arquivo vai direto do celular para o Vercel Blob (plano grátis), numa pasta só de envios, e apaga
// sozinho depois de ENVIO_TTL_DIAS. O painel cria um rascunho com o material, a autorização e o sigilo.
// Restrito e embargado nunca saem (o painel trava); exclusivo e liberado só saem com a aprovação dele.

import type { Midia, NovoConteudo } from './conteudoLogica.ts';
import { escolherModalidade } from './distribuicaoLogica.ts';
import { MODALIDADES, SIGILOS, type Modalidade, type Sigilo } from './modalidadesLogica.ts';

export const ENVIO_MAX_BYTES = 250 * 1024 * 1024;
export const ENVIO_MAX_ARQUIVOS = 10;
export const ENVIO_TTL_DIAS = 30;
/** Teto da pasta de envios para não estourar o 1 GB grátis do Blob (o resto fica para os vídeos do motor). */
export const ENVIOS_TETO_BYTES = 600 * 1024 * 1024;

export const TIPOS_ENVIO: Record<string, { ext: string; video: boolean }> = {
  'video/mp4': { ext: 'mp4', video: true },
  'video/quicktime': { ext: 'mov', video: true },
  'video/webm': { ext: 'webm', video: true },
  'image/jpeg': { ext: 'jpg', video: false },
  'image/png': { ext: 'png', video: false },
  'image/webp': { ext: 'webp', video: false },
  'image/heic': { ext: 'heic', video: false },
};

export const pastaDeEnvios = (teste: boolean) => (teste ? 'teste/envios' : 'envios');

/** Confere o caminho pedido pelo celular antes de gerar o token de envio. */
export function caminhoDeEnvio(pathname: string, teste: boolean): { ok: true } | { erro: string } {
  const pasta = pastaDeEnvios(teste);
  const ext = Object.values(TIPOS_ENVIO).map((t) => t.ext).join('|');
  const rx = new RegExp(`^${pasta}/[a-z0-9-]{1,60}\\.(${ext})$`, 'i');
  return rx.test(pathname) ? { ok: true } : { erro: 'Caminho de envio inválido.' };
}

/** Nome seguro para o arquivo no Blob, a partir do nome do celular. */
export function nomeDoArquivo(nome: string, tipo: string): string | null {
  const t = TIPOS_ENVIO[tipo];
  if (!t) return null;
  const base =
    nome
      .replace(/\.[^.]+$/, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'arquivo';
  return `${base}.${t.ext}`;
}

export type ArquivoEnviado = { url: string; pathname: string; tipo: string; bytes: number; nome: string };

export type FormEnvio = {
  arquivos: ArquivoEnviado[];
  titulo: string;
  descricao: string;
  escola?: string;
  local?: string;
  gravadoEm?: string;
  modalidade?: string;
  ehEntrevista?: boolean;
  entrevistado?: string;
  duracaoSeg?: number;
  autorizacao: string;
  sigilo: string;
  /** AAAA-MM-DDTHH:MM, horário de Brasília. */
  embargoAte?: string;
};

const limpar = (t: unknown, max: number) => (typeof t === 'string' ? t.replace(/[<>]/g, '').replace(/\r\n/g, '\n').trim().slice(0, max) : '');

/** Data e hora de Brasília (sem fuso no texto) para ms. */
export function horaDeBrasilia(v: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v || '');
  if (!m) return undefined;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]);
  return Number.isFinite(ms) ? ms : undefined;
}

/** Monta o rascunho do envio. `urlOk` confere se o arquivo está no Blob do painel, na pasta de envios. */
export function pecaDoEnvio(f: FormEnvio, agora: number, urlOk: (u: string) => boolean): (NovoConteudo & { chave: string }) | { erro: string } {
  if (!f.arquivos.length) return { erro: 'Envie pelo menos um arquivo.' };
  if (f.arquivos.length > ENVIO_MAX_ARQUIVOS) return { erro: `No máximo ${ENVIO_MAX_ARQUIVOS} arquivos por envio.` };
  for (const a of f.arquivos) {
    if (!urlOk(a.url)) return { erro: 'Um dos arquivos não está no armazenamento do painel.' };
    if (!TIPOS_ENVIO[a.tipo]) return { erro: `Tipo de arquivo não aceito: ${a.nome}.` };
    if (a.bytes > ENVIO_MAX_BYTES) return { erro: `${a.nome} passa de ${ENVIO_MAX_BYTES / 1024 / 1024} MB.` };
  }
  const autorizacao = limpar(f.autorizacao, 300);
  if (!autorizacao) return { erro: 'Diga de onde vem a autorização (ex.: credencial LIESA, termo assinado, gravação própria).' };
  if (!(f.sigilo in SIGILOS)) return { erro: 'Escolha se o material está liberado, exclusivo, restrito ou embargado.' };
  const sigilo = f.sigilo as Sigilo;
  let embargoAte: number | undefined;
  if (sigilo === 'embargado') {
    embargoAte = f.embargoAte ? horaDeBrasilia(f.embargoAte) : undefined;
    if (!embargoAte) return { erro: 'Material embargado: diga até quando (data e hora).' };
    if (embargoAte <= agora) return { erro: 'A data do embargo já passou. Se já pode sair, marque como liberado ou exclusivo.' };
  }
  const titulo = limpar(f.titulo, 160) || limpar(f.descricao, 80) || 'Envio do celular';
  const descricao = limpar(f.descricao, 1000);
  const temVideo = f.arquivos.some((a) => TIPOS_ENVIO[a.tipo].video);
  const duracaoSeg = typeof f.duracaoSeg === 'number' && f.duracaoSeg > 0 ? Math.round(f.duracaoSeg) : undefined;
  let modalidade: Modalidade;
  if (f.modalidade === 'entrevista' || f.modalidade === 'bastidores') modalidade = f.modalidade;
  else modalidade = escolherModalidade({ texto: `${titulo}\n${descricao}`, enviadoPeloCelular: true, ehEntrevista: f.ehEntrevista, videoSeg: temVideo ? duracaoSeg : undefined }, agora).modalidade;
  if (modalidade !== 'entrevista' && modalidade !== 'bastidores') modalidade = 'bastidores';
  const entrevistado = limpar(f.entrevistado, 80);
  const midias: Midia[] = f.arquivos.map((a) => ({ descricao: `${TIPOS_ENVIO[a.tipo].video ? 'Vídeo' : 'Foto'} enviado pelo celular: ${limpar(a.nome, 60)}`, url: a.url, direitos: 'propria' }));
  const info = MODALIDADES[modalidade];
  return {
    chave: `envio:${f.arquivos[0].pathname}`,
    titulo,
    formato: 'reel',
    plataformas: ['instagram', 'facebook'],
    pilar: info.pilar,
    quadro: modalidade === 'bastidores' ? 'barracao' : 'papo',
    escola: limpar(f.escola, 80) || undefined,
    legenda: '',
    roteiro:
      modalidade === 'bastidores'
        ? ['Abertura com o momento mais forte do material.', 'Sequência de cenas com som ambiente e cortes dinâmicos.', 'Fechamento com chamada para o canal do WhatsApp.']
        : [],
    midias,
    producao: {
      modalidade,
      assunto: descricao.slice(0, 200) || undefined,
      autorizacao,
      sigilo,
      embargoAte,
      audio: 'original',
      estiloLegenda: 'dinamica',
      duracaoSeg: modalidade === 'bastidores' ? 30 : undefined,
      envio: { em: agora, local: limpar(f.local, 120) || undefined, gravadoEm: limpar(f.gravadoEm, 40) || undefined },
    },
    revisao: [
      ...(entrevistado ? [`Entrevistado: ${entrevistado}. Confira o nome antes de aprovar.`] : []),
      ...(sigilo === 'exclusivo' ? ['Material exclusivo: só sai com o seu sim, sem repasse.'] : []),
      'Confira na autorização da LIESA se este material pode ser divulgado.',
    ],
    publicarComo: temVideo ? 'video' : 'imagem',
  };
}

/** Quanto a pasta de envios já ocupa e se o próximo arquivo cabe no teto. */
export function cabeNoTeto(usadoBytes: number, novoBytes: number): { ok: true } | { erro: string } {
  if (usadoBytes + novoBytes > ENVIOS_TETO_BYTES) {
    const livre = Math.max(0, ENVIOS_TETO_BYTES - usadoBytes);
    return { erro: `O armazenamento grátis de envios está quase cheio (${Math.round(livre / 1024 / 1024)} MB livres). Apague envios antigos ou me peça o custo de mais espaço.` };
  }
  return { ok: true };
}

/** Endereço público do Vercel Blob do painel, dentro de uma das pastas e com uma das extensões. */
export function noBlobDoPainel(u: string, pastas: string[], exts: string[]): boolean {
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:' || !x.hostname.endsWith('.public.blob.vercel-storage.com')) return false;
    const caminho = decodeURIComponent(x.pathname);
    if (caminho.includes('..')) return false;
    const ext = caminho.split('.').pop()?.toLowerCase() || '';
    return pastas.some((p) => caminho.startsWith(`/${p}/`)) && exts.includes(ext);
  } catch {
    return false;
  }
}

/** Arquivo enviado pelo celular, na pasta de envios. */
export const urlDeEnvio = (u: string, teste: boolean) => noBlobDoPainel(u, [pastaDeEnvios(teste)], Object.values(TIPOS_ENVIO).map((t) => t.ext));
/** Transcrição que o motor sobe junto dos cortes. */
export const urlDeTranscricao = (u: string) => noBlobDoPainel(u, ['motor'], ['txt', 'json', 'vtt', 'srt']);
