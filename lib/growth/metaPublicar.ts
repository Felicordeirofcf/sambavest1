// Publicação no Instagram e na Página do Facebook pela Graph API.
//
// Precisa de duas coisas ao mesmo tempo:
//   1. a conta da Meta conectada pelo botão "Conectar Meta" do painel (lib/growth/metaConexao.ts),
//      ou, no modo antigo, META_SOCIAL_TOKEN + META_IG_ID + META_PAGE_ID;
//   2. a chave geral SOCIAL_PUBLICAR=true na Vercel (desligar é tirar a variável: para tudo na hora).
//
// Só peça aprovada publica. Publicar no horário sozinho é outra chave, no painel (autoPublicar.ts).
// Carrossel e post sem link de mídia usam as imagens geradas pelo painel (telas.ts).
import type { Conteudo, Plataforma } from './conteudoLogica';
import { credenciais, VERSAO_GRAPH } from './metaConexao';
import { enderecoPublico, telasDaPeca } from './telas';

export type EstadoPublicacao = { ligada: boolean; faltando: string[]; conectada: boolean };

export async function estadoPublicacao(): Promise<EstadoPublicacao> {
  const faltando: string[] = [];
  const cred = await credenciais().catch(() => null);
  if (!cred) faltando.push('conectar a Meta pelo painel');
  else if (!cred.igId && !cred.paginaId) faltando.push('Página ou Instagram na conexão');
  if (process.env.SOCIAL_PUBLICAR !== 'true') faltando.push('SOCIAL_PUBLICAR=true na Vercel');
  return { ligada: faltando.length === 0, faltando, conectada: !!cred };
}

/** Links das mídias que vão para a Meta: os da peça ou, em carrossel e post, as imagens geradas. */
export function midiasParaPublicar(c: Conteudo): string[] {
  const proprias = c.midias.map((m) => m.url).filter((u): u is string => !!u);
  if (proprias.length) return proprias;
  if (c.formato === 'carrossel' || c.formato === 'post') return telasDaPeca(c).caminhos.map(enderecoPublico);
  return [];
}

/** O que a API aceita publicar desta peça. Stories e mensagem do canal ficam no manual. */
export function podePublicarPelaApi(c: Conteudo): string | null {
  if (c.status !== 'aprovado' && c.status !== 'programado' && c.status !== 'falha') return 'Só peça aprovada pode ser publicada.';
  if (c.formato === 'canal') return 'O canal do WhatsApp não tem API de publicação: envie pelo celular.';
  if (c.formato === 'stories') return 'Stories com enquete, pergunta ou link ficam no agendamento manual do Business Suite.';
  if (c.midias.some((m) => m.direitos === 'verificar')) return 'Há mídia com direitos a verificar.';
  const urls = midiasParaPublicar(c);
  if (!urls.length) return c.formato === 'reel' ? 'Falta o link público (https) do vídeo do reel.' : 'Falta o link público (https) da imagem.';
  if (c.formato === 'carrossel' && urls.length < 2) return 'Carrossel pela API precisa de 2 ou mais imagens.';
  return null;
}

type Resposta = { id?: string; status_code?: string; error?: { message?: string; code?: number } };

let tokenAtual = '';

async function graph(caminho: string, params: Record<string, string>, metodo: 'GET' | 'POST' = 'POST'): Promise<Resposta> {
  const token = tokenAtual;
  const url = new URL(`${process.env.META_GRAPH_URL || 'https://graph.facebook.com'}/${VERSAO_GRAPH}/${caminho}`);
  const corpo = new URLSearchParams(params);
  const res = await fetch(metodo === 'GET' ? `${url}?${corpo}` : url, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, ...(metodo === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body: metodo === 'POST' ? corpo : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  });
  const j = (await res.json().catch(() => null)) as Resposta | null;
  if (!res.ok || j?.error) {
    const msg = j?.error?.message || `HTTP ${res.status}`;
    throw new Error(j?.error?.code === 190 ? `token da Meta inválido ou vencido (${msg})` : `Meta: ${msg}`);
  }
  return j || {};
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Vídeo leva um tempo para processar; espera até ~2 min. */
async function esperarContainer(id: string) {
  for (let i = 0; i < 24; i++) {
    const r = await graph(id, { fields: 'status_code' }, 'GET');
    if (r.status_code === 'FINISHED') return;
    if (r.status_code === 'ERROR' || r.status_code === 'EXPIRED') throw new Error('a Meta não conseguiu processar a mídia');
    await esperar(5000);
  }
  throw new Error('a mídia demorou demais para processar; tente de novo');
}

async function publicarInstagram(c: Conteudo, legenda: string, ig: string, urls: string[]): Promise<string> {
  const video = (u: string) => /\.(mp4|mov)(\?|$)/i.test(u);
  let container: string;
  if (c.formato === 'carrossel') {
    const filhos: string[] = [];
    for (const u of urls.slice(0, 10)) {
      const r = await graph(`${ig}/media`, video(u) ? { media_type: 'VIDEO', video_url: u, is_carousel_item: 'true' } : { image_url: u, is_carousel_item: 'true' });
      if (video(u)) await esperarContainer(r.id!);
      filhos.push(r.id!);
    }
    container = (await graph(`${ig}/media`, { media_type: 'CAROUSEL', children: filhos.join(','), caption: legenda })).id!;
  } else if (c.formato === 'reel' || video(urls[0])) {
    container = (await graph(`${ig}/media`, { media_type: 'REELS', video_url: urls[0], caption: legenda })).id!;
    await esperarContainer(container);
  } else {
    container = (await graph(`${ig}/media`, { image_url: urls[0], caption: legenda })).id!;
  }
  const pub = await graph(`${ig}/media_publish`, { creation_id: container });
  return pub.id!;
}

async function publicarFacebook(legenda: string, pagina: string, urls: string[]): Promise<string> {
  const u = urls[0];
  if (/\.(mp4|mov)(\?|$)/i.test(u)) return (await graph(`${pagina}/videos`, { file_url: u, description: legenda })).id!;
  if (urls.length === 1) return (await graph(`${pagina}/photos`, { url: u, caption: legenda })).id!;
  // Várias imagens: sobe cada foto sem publicar e faz um post com todas.
  const fotos: string[] = [];
  for (const x of urls.slice(0, 10)) fotos.push((await graph(`${pagina}/photos`, { url: x, published: 'false' })).id!);
  const anexos: Record<string, string> = { message: legenda };
  fotos.forEach((id, i) => (anexos[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })));
  return (await graph(`${pagina}/feed`, anexos)).id!;
}

/** Publica nas plataformas da peça. Devolve o que deu certo e o que falhou, por plataforma. */
export async function publicarAgora(c: Conteudo, legenda: string): Promise<{ ok: Plataforma[]; falhas: { plataforma: Plataforma; erro: string }[] }> {
  const estado = await estadoPublicacao();
  if (!estado.ligada) return { ok: [], falhas: [{ plataforma: c.plataformas[0], erro: `Publicação pela Meta desligada: falta ${estado.faltando.join(' e ')}.` }] };
  const bloqueio = podePublicarPelaApi(c);
  if (bloqueio) return { ok: [], falhas: [{ plataforma: c.plataformas[0], erro: bloqueio }] };
  const cred = await credenciais();
  if (!cred) return { ok: [], falhas: [{ plataforma: c.plataformas[0], erro: 'Conexão com a Meta não encontrada.' }] };
  tokenAtual = cred.token;
  const urls = midiasParaPublicar(c);
  const ok: Plataforma[] = [];
  const falhas: { plataforma: Plataforma; erro: string }[] = [];
  for (const p of c.plataformas) {
    try {
      if (p === 'instagram') {
        if (!cred.igId) throw new Error('nenhum Instagram profissional ligado à Página conectada');
        await publicarInstagram(c, legenda, cred.igId, urls);
      } else if (p === 'facebook') {
        if (!cred.paginaId) throw new Error('nenhuma Página na conexão');
        await publicarFacebook(legenda, cred.paginaId, urls);
      } else continue;
      ok.push(p);
    } catch (e) {
      falhas.push({ plataforma: p, erro: e instanceof Error ? e.message : String(e) });
    }
  }
  return { ok, falhas };
}
