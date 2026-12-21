// Entrada dos vídeos do motor no painel (rotas /api/motor/video e /api/motor/video/token).
// O motor se identifica com MOTOR_VIDEO_TOKEN (chave longa gerada no PC dele e copiada por ele para a
// Vercel). Sem a chave, as rotas respondem 503 e nada entra. O vídeo vai direto do PC para o Vercel
// Blob com um token curto, só para aquele arquivo; o painel nunca recebe o arquivo inteiro.
// A peça criada já vai para aprovação: ele só aprova (ou pede ajuste) na página da peça.
import crypto from 'node:crypto';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { modoTeste } from '../automacao/config';
import { criarPecaUnica, enviarParaAprovacao, listarConteudo } from './conteudo';
import { caminhoDoVideo, pecaDoMotor, proximoHorarioReel, validarEnvio, VIDEO_MAX_BYTES, VIDEO_TTL_DIAS } from './motorVideoLogica';

export type RespostaMotor = { status: number; corpo: Record<string, unknown> };

/** Confere o cabeçalho Authorization: Bearer <MOTOR_VIDEO_TOKEN>. */
export function motorAutorizado(cabecalho: string | null): 'ok' | 'sem_chave' | 'negado' {
  const chave = process.env.MOTOR_VIDEO_TOKEN || '';
  if (chave.length < 32) return 'sem_chave';
  const veio = (cabecalho || '').replace(/^Bearer\s+/i, '');
  const a = crypto.createHash('sha256').update(veio).digest();
  const b = crypto.createHash('sha256').update(chave).digest();
  return crypto.timingSafeEqual(a, b) ? 'ok' : 'negado';
}

export async function tokenDeEnvio(body: unknown): Promise<RespostaMotor> {
  const rw = process.env.BLOB_READ_WRITE_TOKEN;
  if (!rw) return { status: 503, corpo: { erro: 'Armazenamento de vídeo (Vercel Blob) ainda não ligado ao projeto.' } };
  const c = caminhoDoVideo(body);
  if ('erro' in c) return { status: 400, corpo: c };
  // Ambiente de testes: os arquivos ficam marcados (motor/teste-...) para a limpeza achar fácil.
  if (modoTeste()) c.pathname = c.pathname.replace(/^motor\//, 'motor/teste-');
  const clientToken = await generateClientTokenFromReadWriteToken({
    token: rw,
    pathname: c.pathname,
    allowedContentTypes: ['video/mp4'],
    maximumSizeInBytes: VIDEO_MAX_BYTES,
    validUntil: Date.now() + 60 * 60 * 1000,
    addRandomSuffix: true,
    ttlDays: VIDEO_TTL_DIAS,
  });
  return { status: 200, corpo: { clientToken, pathname: c.pathname, validoPorMinutos: 60, apagaEmDias: VIDEO_TTL_DIAS } };
}

const fmtQuando = (ms: number) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));

export async function receberVideo(body: unknown, agora = Date.now()): Promise<RespostaMotor> {
  const e = validarEnvio(body);
  if ('erro' in e) return { status: 400, corpo: e };
  const lista = await listarConteudo();
  const formato = e.tipo === 'youtube' ? 'youtube' : 'reel';
  const ocupados = lista.filter((c) => c.formato === formato && c.quando && c.status !== 'arquivado').map((c) => c.quando!);
  const quando = proximoHorarioReel(ocupados, agora);
  const nova = pecaDoMotor(e, quando);
  const r = await criarPecaUnica({ ...nova, chave: nova.chave! });
  if (!r.ok) return { status: 400, corpo: { erro: r.erro } };
  const link = `/painel/conteudo/${r.conteudo.id}`;
  if (r.jaExistia) return { status: 200, corpo: { id: r.conteudo.id, link, jaExistia: true, status: r.conteudo.status } };
  const env = await enviarParaAprovacao(r.conteudo.id, fmtQuando(quando));
  if (!env.ok) {
    // A peça fica como rascunho com o motivo à vista; ele resolve na página.
    return { status: 201, corpo: { id: r.conteudo.id, link, status: 'rascunho', aviso: `Criada como rascunho: ${env.erro}` } };
  }
  return { status: 201, corpo: { id: r.conteudo.id, link, status: env.conteudo.status, quando } };
}
