// Conexão do painel com a Meta (Página do Facebook + Instagram profissional), pelo botão "Conectar Meta".
//
// Fluxo: /api/meta/conectar leva ao login da Meta com as permissões abaixo; a Meta volta em
// /api/meta/retorno com um código; trocamos por um token de longa duração e guardamos o token da
// Página cifrado no KV (growth:meta:conexao). Nada de senha: o Felipe entra e concede na própria Meta.
//
// Precisa de META_APP_ID e META_APP_SECRET na Vercel (app criado por ele em developers.facebook.com).
// Opcional: META_CONFIG_ID, quando o app usa "Login do Facebook para Empresas" (configuração no lugar
// da lista de permissões), com token de usuário ou de usuário do sistema. Desconectar aqui só apaga o token do painel; tirar o acesso do app na
// Meta é em Configurações > Integrações comerciais, pelo próprio Felipe.
import crypto from 'node:crypto';
import { kvDel, kvGet, kvSet } from '../automacao/kv';
import { modoTeste } from '../automacao/config';
import { cifrarCom, decifrarCom, escolherPagina, precisaTrocarToken, type PaginaCandidata } from './metaLogica';
import { PERMISSOES_SOCIAL } from './socialLogica';

export { escolherPagina, type PaginaCandidata };

export const VERSAO_GRAPH = 'v21.0';

/** Permissões pedidas e o que cada uma libera (mostrado na tela antes de conectar). */
export const PERMISSOES: { escopo: string; libera: string }[] = [
  { escopo: 'pages_show_list', libera: 'Ver a lista das suas Páginas, para escolher a da Samba Vest.' },
  { escopo: 'pages_read_engagement', libera: 'Ler os posts e o engajamento da Página.' },
  { escopo: 'pages_manage_posts', libera: 'Publicar na Página os posts que você aprovou.' },
  { escopo: 'instagram_basic', libera: 'Ver o perfil e os posts do Instagram da loja.' },
  { escopo: 'instagram_content_publish', libera: 'Publicar no Instagram os posts que você aprovou.' },
];

export type Conexao = {
  paginaId: string;
  paginaNome: string;
  igId?: string;
  igUsuario?: string;
  token: string;
  conectadoEm: number;
};

type Guardada = Omit<Conexao, 'token'> & { tokenCifrado: string };

const K = {
  conexao: 'growth:meta:conexao',
  estado: (n: string) => `growth:meta:oauth:${n}`,
  candidatas: 'growth:meta:candidatas',
  auto: 'growth:social:auto',
};

export function appMeta(): { id: string; segredo: string; configId?: string } | null {
  // Ambiente de testes nunca conecta à Meta: nada pode ser publicado daqui.
  if (modoTeste()) return null;
  const id = (process.env.META_APP_ID || '').trim();
  const segredo = (process.env.META_APP_SECRET || '').trim();
  if (!id || !segredo) return null;
  return { id, segredo, configId: (process.env.META_CONFIG_ID || '').trim() || undefined };
}

const site = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://sambavest.com').replace(/\/$/, '');
export const urlRetorno = () => `${site()}/api/meta/retorno`;

// ---------- Cifra do token (AES-256-GCM, chave derivada do segredo do app) ----------

function chave(): Buffer {
  const app = appMeta();
  if (!app) throw new Error('META_APP_SECRET não configurado');
  return crypto.createHash('sha256').update(`sambavest-meta-token-v1|${app.segredo}`).digest();
}

export const cifrar = (texto: string, k = chave()) => cifrarCom(texto, k);
export const decifrar = (guardado: string, k = chave()) => decifrarCom(guardado, k);

// ---------- Login na Meta ----------

/** Endereço do login da Meta, com um "state" de uso único guardado por 10 minutos. */
export async function urlDeLogin(): Promise<string> {
  const app = appMeta();
  if (!app) throw new Error('Falta META_APP_ID e META_APP_SECRET na Vercel.');
  const estado = crypto.randomBytes(16).toString('hex');
  await kvSet(K.estado(estado), 1, 600);
  const u = new URL(`https://www.facebook.com/${VERSAO_GRAPH}/dialog/oauth`);
  u.searchParams.set('client_id', app.id);
  u.searchParams.set('redirect_uri', urlRetorno());
  u.searchParams.set('state', estado);
  u.searchParams.set('response_type', 'code');
  if (app.configId) u.searchParams.set('config_id', app.configId);
  else u.searchParams.set('scope', [...PERMISSOES, ...PERMISSOES_SOCIAL].map((p) => p.escopo).join(','));
  return u.toString();
}

export async function consumirEstado(estado: string): Promise<boolean> {
  if (!/^[a-f0-9]{32}$/.test(estado)) return false;
  const ok = await kvGet<number>(K.estado(estado));
  if (ok) await kvDel(K.estado(estado));
  return !!ok;
}

type Erro = { error?: { message?: string; code?: number } };

async function graphGet<T>(caminho: string, params: Record<string, string>): Promise<T> {
  const u = new URL(`${process.env.META_GRAPH_URL || 'https://graph.facebook.com'}/${VERSAO_GRAPH}/${caminho}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const res = await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  const j = (await res.json().catch(() => null)) as (T & Erro) | null;
  if (!res.ok || !j || j.error) throw new Error(`Meta: ${j?.error?.message || `HTTP ${res.status}`}`);
  return j;
}

/** Troca o código por token de longa duração e lista as Páginas (com o Instagram ligado a cada uma). */
export async function trocarCodigo(codigo: string): Promise<PaginaCandidata[]> {
  const app = appMeta();
  if (!app) throw new Error('Falta META_APP_ID e META_APP_SECRET na Vercel.');
  const curto = await graphGet<{ access_token: string }>('oauth/access_token', {
    client_id: app.id,
    client_secret: app.segredo,
    redirect_uri: urlRetorno(),
    code: codigo,
  });
  // Token de usuário do sistema (Login para Empresas) já não vence: usa como veio. Token de usuário comum
  // é trocado pelo de longa duração.
  const info = await graphGet<{ data?: { type?: string; expires_at?: number } }>('debug_token', {
    input_token: curto.access_token,
    access_token: `${app.id}|${app.segredo}`,
  }).then((r) => r.data, () => null);
  const longo = precisaTrocarToken(info)
    ? await graphGet<{ access_token: string }>('oauth/access_token', {
        grant_type: 'fb_exchange_token',
        client_id: app.id,
        client_secret: app.segredo,
        fb_exchange_token: curto.access_token,
      })
    : curto;
  // Token de Página tirado de um token de longa duração (ou de usuário do sistema) não vence sozinho.
  // Para usuário do sistema, "me" é ele mesmo e me/accounts lista as Páginas liberadas na configuração.
  const r = await graphGet<{ data: { id: string; name: string; access_token: string; instagram_business_account?: { id: string; username?: string } }[] }>(
    'me/accounts',
    { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: '50', access_token: longo.access_token },
  );
  return r.data.map((p) => ({ id: p.id, nome: p.name, token: p.access_token, igId: p.instagram_business_account?.id, igUsuario: p.instagram_business_account?.username }));
}

export async function salvarConexao(p: PaginaCandidata, agora = Date.now()): Promise<Conexao> {
  const g: Guardada = { paginaId: p.id, paginaNome: p.nome, igId: p.igId, igUsuario: p.igUsuario, tokenCifrado: cifrar(p.token), conectadoEm: agora };
  await kvSet(K.conexao, g);
  await kvDel(K.candidatas);
  return { paginaId: p.id, paginaNome: p.nome, igId: p.igId, igUsuario: p.igUsuario, token: p.token, conectadoEm: agora };
}

/** Guarda as Páginas para ele escolher na tela (tokens cifrados, 15 minutos). */
export async function guardarCandidatas(lista: PaginaCandidata[]): Promise<void> {
  await kvSet(K.candidatas, lista.map((p) => ({ ...p, token: cifrar(p.token) })), 900);
}

export async function lerCandidatas(): Promise<PaginaCandidata[]> {
  const l = (await kvGet<PaginaCandidata[]>(K.candidatas)) || [];
  try {
    return l.map((p) => ({ ...p, token: decifrar(p.token) }));
  } catch {
    return [];
  }
}

/** Conexão guardada, sem o token (para a tela). */
export async function resumoConexao(): Promise<Omit<Conexao, 'token'> | null> {
  const g = await kvGet<Guardada>(K.conexao);
  if (!g) return null;
  const { tokenCifrado: _t, ...resto } = g;
  void _t;
  return resto;
}

/** Credenciais para publicar: a conexão do painel; sem ela, as variáveis antigas (se existirem). */
export async function credenciais(): Promise<{ token: string; igId?: string; paginaId?: string } | null> {
  const g = await kvGet<Guardada>(K.conexao).catch(() => null);
  if (g && appMeta()) {
    try {
      return { token: decifrar(g.tokenCifrado), igId: g.igId, paginaId: g.paginaId };
    } catch {
      return null;
    }
  }
  if (process.env.META_SOCIAL_TOKEN) return { token: process.env.META_SOCIAL_TOKEN, igId: process.env.META_IG_ID, paginaId: process.env.META_PAGE_ID };
  return null;
}

export async function desconectar(): Promise<void> {
  await kvDel(K.conexao);
  await kvDel(K.candidatas);
  await kvSet(K.auto, false);
}

/** Chave do painel para publicar sozinho no horário (começa desligada). */
export async function autoLigado(): Promise<boolean> {
  return (await kvGet<boolean>(K.auto)) === true;
}

export async function ligarAuto(ligar: boolean): Promise<void> {
  await kvSet(K.auto, ligar);
}
