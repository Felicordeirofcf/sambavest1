// Central social: lê comentários e mensagens do Instagram e da Página pela Graph API e manda a
// resposta que o Felipe escreveu e enviou. Sem webhook: lê quando a tela abre.
//
// Usa a mesma conexão do botão "Conectar Meta" (token da Página, cifrado no KV). Responder exige a
// trava geral SOCIAL_PUBLICAR=true, a mesma de publicar. Nada responde sozinho.
//
// Permissões: comentários funcionam com Acesso padrão para contas da própria empresa (app em
// desenvolvimento). Conversas com clientes que não têm papel no app exigem Acesso avançado da Meta
// (revisão do app e verificação da empresa); até lá a leitura de mensagens volta com erro de acesso.
import { appMeta, credenciais, resumoConexao, VERSAO_GRAPH } from './metaConexao';
import {
  comentariosDoFacebook,
  comentariosDoInstagram,
  conversasDe,
  explicarErroMeta,
  type Comentario,
  type Conversa,
  type ConversaBruta,
  type FbPost,
  type IgMidia,
  type RedeSocial,
} from './socialLogica';

class ErroMeta extends Error {
  codigo?: number;
  constructor(msg: string, codigo?: number) {
    super(msg);
    this.codigo = codigo;
  }
}

type ComErro = { error?: { message?: string; code?: number } };

async function graph<T>(token: string, caminho: string, params: Record<string, string>, metodo: 'GET' | 'POST' = 'GET'): Promise<T> {
  const url = new URL(`${process.env.META_GRAPH_URL || 'https://graph.facebook.com'}/${VERSAO_GRAPH}/${caminho}`);
  const corpo = new URLSearchParams(params);
  const res = await fetch(metodo === 'GET' ? `${url}?${corpo}` : url, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, ...(metodo === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body: metodo === 'POST' ? corpo : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await res.json().catch(() => null)) as (T & ComErro) | null;
  if (!res.ok || !j || j.error) throw new ErroMeta(j?.error?.message || `HTTP ${res.status}`, j?.error?.code);
  return j;
}

const motivo = (e: unknown, parte: 'comentarios' | 'mensagens') => {
  // Só a mensagem e o código da Meta (sem token nem conteúdo de cliente), para achar a causa nos logs.
  console.error('[social] leitura recusada', parte, e instanceof ErroMeta ? e.codigo : '', e instanceof Error ? e.message : String(e));
  return e instanceof ErroMeta ? explicarErroMeta(e.message, e.codigo, parte) : `Não deu para ler: ${e instanceof Error ? e.message : String(e)}`;
};

export type EstadoSocial = {
  conectada: boolean;
  paginaNome?: string;
  igUsuario?: string;
  /** Escopos que o token da Página tem; null quando a consulta falhou. */
  escopos: string[] | null;
  /** Por que a consulta dos escopos falhou (texto para a tela). */
  erroEscopos?: string;
  responderLigado: boolean;
};

export async function estadoSocial(): Promise<EstadoSocial> {
  const responderLigado = process.env.SOCIAL_PUBLICAR === 'true';
  const [cred, resumo] = await Promise.all([credenciais().catch(() => null), resumoConexao().catch(() => null)]);
  if (!cred) return { conectada: false, escopos: null, responderLigado };
  const app = appMeta();
  let escopos: string[] | null = null;
  let erroEscopos: string | undefined;
  if (app) {
    try {
      const r = await graph<{ data?: { scopes?: string[] } }>(`${app.id}|${app.segredo}`, 'debug_token', { input_token: cred.token });
      escopos = r.data?.scopes ?? null;
      if (!escopos) erroEscopos = 'A Meta não devolveu a lista de permissões do token.';
    } catch (e) {
      escopos = null;
      console.error('[social] debug_token recusado', e instanceof ErroMeta ? e.codigo : '', e instanceof Error ? e.message : String(e));
      erroEscopos = e instanceof ErroMeta ? explicarErroMeta(e.message, e.codigo) : `Não deu para conferir: ${e instanceof Error ? e.message : String(e)}`;
    }
  } else {
    erroEscopos = 'Falta META_APP_ID e META_APP_SECRET na Vercel.';
  }
  return { conectada: true, paginaNome: resumo?.paginaNome, igUsuario: resumo?.igUsuario, escopos, erroEscopos, responderLigado };
}

export type Leitura<T> = { itens: T[]; erro?: string };

const CAMPOS_IG =
  'id,caption,permalink,timestamp,media_type,media_url,thumbnail_url,comments_count,comments.limit(30){id,text,username,from,timestamp,hidden,replies.limit(10){id,text,username,from,timestamp}}';
const CAMPOS_FB =
  'id,message,permalink_url,created_time,full_picture,comments.limit(30).filter(toplevel).order(reverse_chronological){id,message,from,created_time,comments.limit(10){id,message,from,created_time}}';
const CAMPOS_CONVERSA = 'id,updated_time,participants,messages.limit(10){id,message,created_time,from}';

/** Comentários dos 12 posts mais novos de cada rede. */
export async function lerComentarios(): Promise<{ instagram: Leitura<Comentario>; facebook: Leitura<Comentario> }> {
  const cred = await credenciais().catch(() => null);
  const resumo = await resumoConexao().catch(() => null);
  if (!cred) {
    const erro = 'Conecte a Meta em Conectar Meta.';
    return { instagram: { itens: [], erro }, facebook: { itens: [], erro } };
  }
  const ig: Promise<Leitura<Comentario>> = cred.igId
    ? graph<{ data: IgMidia[] }>(cred.token, `${cred.igId}/media`, { fields: CAMPOS_IG, limit: '12' }).then(
        (r) => ({ itens: comentariosDoInstagram(r.data, resumo?.igUsuario) }),
        (e) => ({ itens: [], erro: motivo(e, 'comentarios') }),
      )
    : Promise.resolve({ itens: [], erro: 'A Página conectada não tem Instagram profissional ligado.' });
  const fb: Promise<Leitura<Comentario>> = cred.paginaId
    ? graph<{ data: FbPost[] }>(cred.token, `${cred.paginaId}/posts`, { fields: CAMPOS_FB, limit: '12' }).then(
        (r) => ({ itens: comentariosDoFacebook(r.data, cred.paginaId) }),
        (e) => ({ itens: [], erro: motivo(e, 'comentarios') }),
      )
    : Promise.resolve({ itens: [], erro: 'Sem Página na conexão.' });
  const [instagram, facebook] = await Promise.all([ig, fb]);
  return { instagram, facebook };
}

/** Conversas mais recentes do Instagram e do Messenger. */
export async function lerConversas(): Promise<{ instagram: Leitura<Conversa>; facebook: Leitura<Conversa> }> {
  const cred = await credenciais().catch(() => null);
  if (!cred?.paginaId) {
    const erro = cred ? 'Sem Página na conexão.' : 'Conecte a Meta em Conectar Meta.';
    return { instagram: { itens: [], erro }, facebook: { itens: [], erro } };
  }
  const meus = [cred.paginaId, cred.igId || ''];
  const ler = (rede: RedeSocial): Promise<Leitura<Conversa>> =>
    graph<{ data: ConversaBruta[] }>(cred.token, `${cred.paginaId}/conversations`, {
      platform: rede === 'instagram' ? 'instagram' : 'messenger',
      fields: CAMPOS_CONVERSA,
      limit: '15',
    }).then(
      (r) => ({ itens: conversasDe(r.data, rede, meus) }),
      (e) => ({ itens: [], erro: motivo(e, 'mensagens') }),
    );
  const [instagram, facebook] = await Promise.all([cred.igId ? ler('instagram') : Promise.resolve({ itens: [], erro: 'Sem Instagram ligado à Página.' }), ler('facebook')]);
  return { instagram, facebook };
}

// ---------- Números públicos das redes (para o resumo dos agentes, só leitura) ----------

const msDe = (t?: string) => {
  const n = t ? Date.parse(t) : NaN;
  return Number.isFinite(n) ? n : 0;
};
const curto = (t: string | undefined, n: number) => {
  const x = (t || '').replace(/\s+/g, ' ').trim();
  if (!x) return '(sem legenda)';
  return x.length > n ? `${x.slice(0, n - 1)}…` : x;
};

export type PostNumeros = { id: string; resumo: string; em: number; curtidas: number | null; comentarios: number | null; tipo?: string };
export type NumerosRedes = {
  instagram: Leitura<PostNumeros> & { seguidores?: number };
  facebook: { seguidores?: number; erro?: string };
  mencoes: Leitura<{ id: string; em: number }>;
};

/** Seguidores e curtidas/comentários dos 12 posts mais novos do Instagram (instagram_basic). Alcance e salvamentos pedem outra permissão. */
export async function lerNumerosRedes(): Promise<NumerosRedes> {
  const cred = await credenciais().catch(() => null);
  if (!cred) {
    const erro = 'Conecte a Meta em Conectar Meta.';
    return { instagram: { itens: [], erro }, facebook: { erro }, mencoes: { itens: [], erro } };
  }
  type IgPerfilNum = { followers_count?: number };
  type IgPost = { id: string; caption?: string; timestamp?: string; like_count?: number; comments_count?: number; media_type?: string };
  const ig: Promise<NumerosRedes['instagram']> = cred.igId
    ? Promise.all([
        graph<IgPerfilNum>(cred.token, cred.igId, { fields: 'followers_count' }),
        graph<{ data: IgPost[] }>(cred.token, `${cred.igId}/media`, { fields: 'id,caption,timestamp,like_count,comments_count,media_type', limit: '12' }),
      ]).then(
        ([perfil, midias]) => ({
          seguidores: perfil.followers_count,
          itens: midias.data.map((m) => ({
            id: m.id,
            resumo: curto(m.caption, 60),
            em: msDe(m.timestamp),
            curtidas: typeof m.like_count === 'number' ? m.like_count : null,
            comentarios: typeof m.comments_count === 'number' ? m.comments_count : null,
            tipo: m.media_type,
          })),
        }),
        (e) => ({ itens: [], erro: motivo(e, 'comentarios') }),
      )
    : Promise.resolve({ itens: [], erro: 'A Página conectada não tem Instagram profissional ligado.' });
  const fb: Promise<NumerosRedes['facebook']> = cred.paginaId
    ? graph<{ followers_count?: number; fan_count?: number }>(cred.token, cred.paginaId, { fields: 'followers_count,fan_count' }).then(
        (r) => ({ seguidores: r.followers_count ?? r.fan_count }),
        (e) => ({ erro: motivo(e, 'comentarios') }),
      )
    : Promise.resolve({ erro: 'Sem Página na conexão.' });
  const mencoes: Promise<NumerosRedes['mencoes']> = cred.igId
    ? graph<{ data: { id: string; timestamp?: string }[] }>(cred.token, `${cred.igId}/tags`, { fields: 'id,timestamp', limit: '15' }).then(
        (r) => ({ itens: r.data.map((m) => ({ id: m.id, em: msDe(m.timestamp) })) }),
        (e) => ({ itens: [], erro: motivo(e, 'comentarios') }),
      )
    : Promise.resolve({ itens: [], erro: 'Sem Instagram ligado à Página.' });
  const [instagram, facebook, m] = await Promise.all([ig, fb, mencoes]);
  return { instagram, facebook, mencoes: m };
}

// ---------- Responder (só com o clique do Felipe) ----------

const ID_VALIDO = /^[0-9_]{5,80}$/;
const ID_CONTATO = /^[0-9]{5,40}$/;

async function credParaResponder() {
  if (process.env.SOCIAL_PUBLICAR !== 'true') throw new Error('A trava geral SOCIAL_PUBLICAR=true está desligada na Vercel: nada sai.');
  const cred = await credenciais();
  if (!cred) throw new Error('Conecte a Meta em Conectar Meta.');
  return cred;
}

const traduzir = (e: unknown, parte: 'comentarios' | 'mensagens') => {
  if (e instanceof ErroMeta) return new Error(explicarErroMeta(e.message, e.codigo, parte));
  return e instanceof Error ? e : new Error(String(e));
};

/** Responde um comentário como a loja. Devolve o id da resposta. */
export async function responderComentario(rede: RedeSocial, comentarioId: string, texto: string): Promise<string> {
  if (!ID_VALIDO.test(comentarioId)) throw new Error('Comentário inválido.');
  const cred = await credParaResponder();
  try {
    const r = await graph<{ id?: string }>(cred.token, rede === 'instagram' ? `${comentarioId}/replies` : `${comentarioId}/comments`, { message: texto }, 'POST');
    return r.id || '';
  } catch (e) {
    throw traduzir(e, 'comentarios');
  }
}

/** Responde uma conversa (dentro das 24 horas da última mensagem do cliente). */
export async function responderMensagem(contatoId: string, texto: string): Promise<string> {
  if (!ID_CONTATO.test(contatoId)) throw new Error('Contato inválido.');
  const cred = await credParaResponder();
  if (!cred.paginaId) throw new Error('Sem Página na conexão.');
  try {
    const r = await graph<{ message_id?: string }>(
      cred.token,
      `${cred.paginaId}/messages`,
      { recipient: JSON.stringify({ id: contatoId }), message: JSON.stringify({ text: texto }), messaging_type: 'RESPONSE' },
      'POST',
    );
    return r.message_id || '';
  } catch (e) {
    throw traduzir(e, 'mensagens');
  }
}
