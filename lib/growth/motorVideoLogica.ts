// Vídeos do motor de vídeo (PC do Felipe) entrando no painel como Reel. Regras puras, sem banco.
//
// O motor edita vídeos de fontes com licença livre (Wikimedia Commons) no modelo V3, aprovado pelo
// Felipe como padrão em 18/12/2026, e nunca publica. Quando o QC aprova, ele sobe o mp4 para o
// Vercel Blob (token curto dado por /api/motor/video/token) e manda os dados para /api/motor/video.
// Aqui o envio vira uma peça de Reel: legenda com o crédito que a licença exige, mídia "licenciada",
// fonte com o link do arquivo e os pontos do REVISAO_HUMANA.md como avisos para ele conferir.
// Aprovar continua sendo dele, na página da peça. Depois de aprovada, a peça sai sozinha no horário
// como os posts e Stories (autoPublicar.ts), se as três travas estiverem ligadas.
import { QUADROS, type Midia, type NovoConteudo, type Quadro } from './conteudoLogica.ts';

/** Licenças aceitas: domínio público, CC0, CC BY e CC BY-SA (qualquer versão). NC e ND ficam de fora. */
const LICENCA_LIVRE = /^(cc0|cc[\s-]?zero|public domain|dom[ií]nio p[uú]blico|pd(-[\w.]+)?|cc[\s-]by(-sa)?([\s-]\d(\.\d)?)?([\s-][a-z]{2,3})?)$/i;
export const licencaLivre = (l: string) => LICENCA_LIVRE.test(l.trim()) && !/\b(nc|nd)\b/i.test(l);
export const pedeMesmaLicenca = (l: string) => /by-sa/i.test(l.replace(/\s+/g, '-'));

export const VIDEO_MAX_BYTES = 200 * 1024 * 1024;
export const DURACAO_MIN_S = 5;
export const DURACAO_MAX_S = 90;
/** Vídeo longo do YouTube (deitado, 16:9): de 1 minuto a 1 hora. O painel não publica no YouTube. */
export const YT_DURACAO_MIN_S = 60;
export const YT_DURACAO_MAX_S = 3600;
/** Limite da descrição do YouTube. */
export const YT_DESCRICAO_MAX = 5000;
/** Vídeo guardado no Blob some sozinho depois disso (cabe no 1 GB grátis do plano Hobby). */
export const VIDEO_TTL_DIAS = 45;
/** Horário dos reels do motor (São Paulo): o mesmo das peças que mais engajam. */
export const HORARIO_REEL = '18:30';

export type FonteMotor = { titulo: string; autor: string; licenca: string; licencaUrl: string; paginaUrl: string };
export type TipoEnvio = 'reel' | 'youtube';
export type EnvioMotor = {
  tipo: TipoEnvio;
  jobId: string;
  modelo: string;
  titulo: string;
  legenda: string;
  hashtags: string[];
  roteiro: string[];
  escola?: string;
  quadro?: Quadro;
  videoUrl: string;
  duracaoSeg: number;
  largura: number;
  altura: number;
  /** Primeira fonte (Reel tem uma só). */
  fonte: FonteMotor;
  /** Todas as fontes (vídeo do YouTube montado com várias fotos). */
  fontes: FonteMotor[];
  pendencias: string[];
};

const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[<>]/g, '').replace(/\r\n/g, '\n').trim().slice(0, max) : '');
const lista = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.map((x) => txt(x, max)).filter(Boolean).slice(0, n) : []);
const https = (v: unknown) => (typeof v === 'string' && /^https:\/\/[^\s<>"]+$/i.test(v.trim()) ? v.trim().slice(0, 500) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);

/** Só aceita vídeo guardado na loja pública do Vercel Blob (o endereço que o token do painel gera). */
export const urlDoBlob = (u: string) => {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && x.hostname.endsWith('.public.blob.vercel-storage.com') && /^\/motor\/[\w.-]+\.mp4$/i.test(x.pathname);
  } catch {
    return false;
  }
};

/** jobId vira parte do nome do arquivo e da chave da peça: só letras, números, ponto, hífen e sublinhado. */
export const jobIdOk = (v: unknown): v is string => typeof v === 'string' && /^[\w.-]{3,80}$/.test(v);

/** Pedido de token para subir o vídeo: valida o tamanho e devolve o caminho no Blob. */
export function caminhoDoVideo(body: unknown): { pathname: string } | { erro: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  if (!jobIdOk(b.jobId)) return { erro: 'jobId inválido (3 a 80 caracteres: letras, números, ponto, hífen, sublinhado).' };
  const bytes = num(b.bytes);
  if (!(bytes > 0)) return { erro: 'Informe o tamanho do vídeo em bytes.' };
  if (bytes > VIDEO_MAX_BYTES) return { erro: `O vídeo passa de ${VIDEO_MAX_BYTES / 1024 / 1024} MB.` };
  return { pathname: `motor/${b.jobId}.mp4` };
}

/** Confere o que o motor mandou. Qualquer erro recusa o envio inteiro: nada entra pela metade. */
export function validarEnvio(body: unknown): EnvioMotor | { erro: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  if (!jobIdOk(b.jobId)) return { erro: 'jobId inválido.' };
  if (b.qc !== 'pass') return { erro: 'Só entra vídeo com QC aprovado.' };
  if (b.publish !== undefined || b.publicar !== undefined) return { erro: 'O motor não publica: envio com pedido de publicação foi recusado.' };
  const titulo = txt(b.titulo, 140);
  if (!titulo) return { erro: 'Falta o título.' };
  const tipo: TipoEnvio = b.tipo === 'youtube' ? 'youtube' : 'reel';
  const yt = tipo === 'youtube';
  const legenda = txt(b.legenda, yt ? YT_DESCRICAO_MAX : 1800);
  if (!legenda) return { erro: yt ? 'Falta a descrição do vídeo.' : 'Falta a legenda.' };
  const roteiro = lista(b.roteiro, yt ? 60 : 30, 400);
  if (!roteiro.length) return { erro: yt ? 'Falta o roteiro (capítulos ou uma linha por cena).' : 'Falta o roteiro (uma linha por cena ou fala).' };
  const videoUrl = https(b.videoUrl);
  if (!videoUrl || !urlDoBlob(videoUrl)) return { erro: 'O vídeo precisa estar no Blob do painel (use o token de /api/motor/video/token).' };
  const duracaoSeg = num(b.duracaoSeg);
  const [min, max] = yt ? [YT_DURACAO_MIN_S, YT_DURACAO_MAX_S] : [DURACAO_MIN_S, DURACAO_MAX_S];
  if (!(duracaoSeg >= min && duracaoSeg <= max))
    return { erro: yt ? `O vídeo do YouTube precisa ter de ${min / 60} a ${max / 60} minutos.` : `O Reel precisa ter de ${min} a ${max} segundos.` };
  const largura = num(b.largura);
  const altura = num(b.altura);
  if (!(largura > 0 && altura > 0)) return { erro: 'Informe largura e altura do vídeo.' };
  if (yt ? Math.abs(largura / altura - 16 / 9) > 0.02 : Math.abs(largura / altura - 9 / 16) > 0.02)
    return { erro: yt ? 'O vídeo do YouTube precisa ser deitado 16:9.' : 'O Reel precisa ser vertical 9:16.' };

  const brutas = yt && Array.isArray(b.fontes) ? (b.fontes as unknown[]).slice(0, 40) : [b.fonte];
  if (!brutas.length) return { erro: 'Falta a fonte das imagens.' };
  const fontes: FonteMotor[] = [];
  for (const bruta of brutas) {
    const f = (bruta && typeof bruta === 'object' ? bruta : {}) as Record<string, unknown>;
    const fonte: FonteMotor = {
      titulo: txt(f.titulo, 200),
      autor: txt(f.autor, 120),
      licenca: txt(f.licenca, 40),
      licencaUrl: https(f.licencaUrl),
      paginaUrl: https(f.paginaUrl),
    };
    if (!fonte.autor) return { erro: 'Fonte sem autor: a licença exige o crédito.' };
    if (!fonte.licenca || !licencaLivre(fonte.licenca)) return { erro: `Licença não aceita: "${fonte.licenca || 'vazia'}". Só domínio público, CC0, CC BY ou CC BY-SA.` };
    if (!fonte.licencaUrl) return { erro: 'Fonte sem o link da licença.' };
    if (!fonte.paginaUrl) return { erro: 'Fonte sem o link da página do arquivo.' };
    fontes.push(fonte);
  }
  const fonte = fontes[0];

  const quadro = typeof b.quadro === 'string' && b.quadro in QUADROS ? (b.quadro as Quadro) : undefined;
  return {
    tipo,
    jobId: b.jobId,
    modelo: txt(b.modelo, 20) || 'V3',
    titulo,
    legenda,
    hashtags: lista(b.hashtags, 30, 61),
    roteiro,
    escola: txt(b.escola, 60) || undefined,
    quadro,
    videoUrl,
    duracaoSeg,
    largura,
    altura,
    fonte,
    fontes,
    pendencias: lista(b.pendencias, 15, 300),
  };
}

/** Crédito que vai no fim da legenda (CC BY e CC BY-SA exigem autor, licença e link). */
export function creditoDaFonte(f: FonteMotor): string {
  const base = `🎥 Vídeo: ${f.autor}${f.titulo ? `, "${f.titulo}"` : ''}, ${f.licenca} (${f.licencaUrl}), via Wikimedia Commons. Editado pela Samba Vest.`;
  return pedeMesmaLicenca(f.licenca) ? `${base} Esta versão editada também é ${f.licenca}.` : base;
}

/** Próximo dia (a partir de amanhã, em São Paulo) sem outro reel, às 18:30. */
export function proximoHorarioReel(ocupados: number[], agora: number): number {
  const dias = new Set(ocupados.map((ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(ms))));
  for (let i = 1; i <= 60; i++) {
    const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(agora + i * 86_400_000));
    if (!dias.has(dia)) return Date.parse(`${dia}T${HORARIO_REEL}:00-03:00`);
  }
  return Date.parse(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(agora + 86_400_000))}T${HORARIO_REEL}:00-03:00`);
}

/** Pontos de revisão que valem para todo vídeo de terceiros, mesmo com licença livre. */
export const REVISAO_PADRAO = [
  'Assista com som antes de aprovar: confira o áudio e se não há samba-enredo protegido.',
  'Confira quem aparece e marcas ao fundo (direito de imagem de terceiros).',
];

/** Créditos das imagens de um vídeo do YouTube, um por linha (autor, título, licença e link). */
export function creditosDoYoutube(fontes: FonteMotor[]): string {
  return fontes
    .map((f) => `- ${f.autor}${f.titulo ? `, "${f.titulo}"` : ''}, ${f.licenca} (${f.licencaUrl}), via Wikimedia Commons: ${f.paginaUrl}`)
    .join('\n');
}

/** Pontos de revisão do vídeo do YouTube (o painel não publica lá: ele sobe pelo Studio). */
export const REVISAO_YOUTUBE = [
  'Assista inteiro com som antes de aprovar.',
  'Samba-enredo no fundo: o YouTube pode reivindicar a música mesmo com a licença.',
  'Depois de aprovar, baixe o vídeo e suba pelo YouTube Studio com a descrição desta peça.',
];

/** Transforma o envio do motor numa peça de vídeo do YouTube (16:9, não publica sozinha). */
function pecaDoYoutube(e: EnvioMotor, quando: number): NovoConteudo {
  const creditos = creditosDoYoutube(e.fontes);
  const base = `${e.legenda}\n\nCréditos das imagens:\n`;
  const legenda = (base + creditos).slice(0, YT_DESCRICAO_MAX);
  const min = Math.floor(e.duracaoSeg / 60);
  const seg = Math.round(e.duracaoSeg % 60);
  return {
    chave: `motor:${e.jobId}`,
    titulo: e.titulo,
    formato: 'youtube',
    plataformas: ['youtube'],
    pilar: 'noticia',
    quadro: e.quadro ?? 'por_dentro',
    escola: e.escola,
    legenda,
    hashtags: e.hashtags.slice(0, 15),
    roteiro: e.roteiro,
    midias: [
      {
        descricao: `Vídeo do YouTube do motor, ${min}min${String(seg).padStart(2, '0')}, ${e.largura}x${e.altura}, com ${e.fontes.length} imagens do Commons`.slice(0, 200),
        url: e.videoUrl,
        direitos: 'licenciada',
      },
    ],
    fontes: e.fontes.slice(0, 10).map((f) => ({ nome: `Wikimedia Commons: ${f.autor} (${f.licenca})`.slice(0, 120), url: f.paginaUrl })),
    quando,
    origem: 'importado',
    revisao: [...new Set([...e.pendencias, ...REVISAO_YOUTUBE])].slice(0, 15),
  };
}

/** Transforma o envio do motor numa peça nova: Reel (padrão) ou vídeo do YouTube. */
export function pecaDoMotor(e: EnvioMotor, quando: number): NovoConteudo {
  if (e.tipo === 'youtube') return pecaDoYoutube(e, quando);
  const midia: Midia = {
    descricao: `Vídeo do motor (${e.modelo}), ${Math.round(e.duracaoSeg)} s, a partir de "${e.fonte.titulo || 'arquivo do Commons'}" de ${e.fonte.autor} (${e.fonte.licenca})`.slice(0, 200),
    url: e.videoUrl,
    direitos: 'licenciada',
  };
  const revisao = [...new Set([...e.pendencias, ...REVISAO_PADRAO])].slice(0, 15);
  return {
    chave: `motor:${e.jobId}`,
    titulo: e.titulo,
    formato: 'reel',
    plataformas: ['instagram', 'facebook'],
    pilar: 'noticia',
    quadro: e.quadro ?? 'por_dentro',
    escola: e.escola,
    legenda: `${e.legenda}\n\n${creditoDaFonte(e.fonte)}`,
    hashtags: e.hashtags,
    roteiro: e.roteiro,
    midias: [midia],
    fontes: [{ nome: `Wikimedia Commons: ${e.fonte.autor} (${e.fonte.licenca})`.slice(0, 120), url: e.fonte.paginaUrl }],
    quando,
    origem: 'importado',
    revisao,
  };
}
