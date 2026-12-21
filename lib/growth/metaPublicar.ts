// Publicação no Instagram e na Página do Facebook pela Graph API.
//
// Precisa de duas coisas ao mesmo tempo:
//   1. a conta da Meta conectada pelo botão "Conectar Meta" do painel (lib/growth/metaConexao.ts),
//      ou, no modo antigo, META_SOCIAL_TOKEN + META_IG_ID + META_PAGE_ID;
//   2. a chave geral SOCIAL_PUBLICAR=true na Vercel (desligar é tirar a variável: para tudo na hora).
//
// Só peça aprovada publica. Publicar no horário sozinho é outra chave, no painel (autoPublicar.ts).
// Carrossel, post e stories sem link de mídia usam as imagens geradas pelo painel (telas.ts).
// Stories: a API não põe figurinha; a tela com enquete, caixinha ou link fica para ele postar.
import type { Conteudo, Plataforma } from './conteudoLogica';
import { credenciais, VERSAO_GRAPH } from './metaConexao';
import { enderecoPublico, telasDaPeca } from './telas';
import { listaTelas, MAX_TELAS_STORIES, ordemStories } from './telasLogica';
import { bloqueioDePublicacaoDaModalidade, comoPublicar, videoDaPeca } from './modalidadesLogica';

/** Formato que vai para a Meta: Reel escolhido como imagem sai como post (1 tela) ou carrossel. */
export function formatoQueSai(c: Conteudo): Conteudo['formato'] {
  if (c.formato !== 'reel' || comoPublicar(c) !== 'imagem') return c.formato;
  return telasDaPeca(c).telas.length >= 2 ? 'carrossel' : 'post';
}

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
  if (c.formato === 'reel') {
    // Reel: o vídeo gerado (ou o .mp4 da peça); escolhido como imagem, as telas geradas.
    if (comoPublicar(c) === 'imagem') return telasDaPeca(c).caminhos.map(enderecoPublico);
    const v = videoDaPeca(c);
    return v ? [v] : [];
  }
  const proprias = c.midias.map((m) => m.url).filter((u): u is string => !!u);
  if (proprias.length) return proprias;
  if (c.formato === 'carrossel' || c.formato === 'post') return telasDaPeca(c).caminhos.map(enderecoPublico);
  if (c.formato === 'stories') {
    const t = telasDaPeca(c);
    const { automaticas } = ordemStories(t.telas);
    return automaticas.map((n) => t.caminhos[n - 1]).filter(Boolean).map(enderecoPublico);
  }
  return [];
}

/** Stories gerados pelo painel com figurinha: telas que ficam para ele postar pelo Instagram. */
export function storiesManuais(c: Conteudo): number[] {
  if (c.formato !== 'stories' || c.midias.some((m) => m.url)) return [];
  return ordemStories(telasDaPeca(c).telas).manuais;
}

export function avisoStoriesManuais(c: Conteudo): string | undefined {
  const m = storiesManuais(c);
  if (!m.length) return undefined;
  return m.length === 1 ? `A tela ${m[0]} tem figurinha: poste pelo Instagram, logo depois das outras.` : `As telas ${listaTelas(m)} têm figurinha: poste pelo Instagram, logo depois das outras.`;
}

/** O que a API aceita publicar desta peça. Mensagem do canal fica no manual. */
export function podePublicarPelaApi(c: Conteudo): string | null {
  const completar = c.status === 'publicado' && !!c.faltou?.length;
  if (c.status !== 'aprovado' && c.status !== 'programado' && c.status !== 'falha' && !completar) return 'Só peça aprovada pode ser publicada.';
  if (c.formato === 'canal') return 'O canal do WhatsApp não tem API de publicação: envie pelo celular.';
  if (c.formato === 'youtube') return 'O painel não publica no YouTube: baixe o vídeo e suba pelo YouTube Studio.';
  if (c.midias.some((m) => m.direitos === 'verificar')) return 'Há mídia com direitos a verificar.';
  const modalidade = bloqueioDePublicacaoDaModalidade(c, Date.now());
  if (modalidade) return modalidade;
  if (c.formato === 'stories' && !c.midias.some((m) => m.url)) {
    const t = telasDaPeca(c);
    if (!t.caminhos.length) return t.motivo ?? 'Defina PAINEL_SENHA na Vercel para gerar as imagens.';
    const erro = ordemStories(t.telas).erro;
    if (erro) return erro;
  }
  const urls = midiasParaPublicar(c);
  if (!urls.length) return c.formato === 'reel' && comoPublicar(c) === 'video' ? 'Falta o link público (https) do vídeo do reel.' : 'Falta o link público (https) da imagem.';
  if (formatoQueSai(c) === 'carrossel' && urls.length < 2) return 'Carrossel pela API precisa de 2 ou mais imagens.';
  return null;
}

type Resposta = { id?: string; post_id?: string; status_code?: string; error?: { message?: string; code?: number } };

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

/** A mídia leva um tempo para processar (vídeo mais); espera até ~2 min. */
async function esperarContainer(id: string) {
  for (let i = 0; i < 24; i++) {
    let r: Resposta;
    try {
      r = await graph(id, { fields: 'status_code' }, 'GET');
    } catch (e) {
      // Logo depois de criado, o contêiner às vezes ainda "não existe" para a Meta.
      if (!/does not exist/i.test(e instanceof Error ? e.message : '')) throw e;
      await esperar(5000);
      continue;
    }
    if (r.status_code === 'FINISHED' || !r.status_code) return;
    if (r.status_code === 'ERROR' || r.status_code === 'EXPIRED') throw new Error('a Meta não conseguiu processar a mídia');
    await esperar(5000);
  }
  throw new Error('a mídia demorou demais para processar; tente de novo');
}

async function publicarInstagram(c: Conteudo, legenda: string, ig: string, urls: string[]): Promise<string> {
  const video = (u: string) => /\.(mp4|mov)(\?|$)/i.test(u);
  if (c.formato === 'stories') return publicarStoriesInstagram(ig, urls);
  const formato = formatoQueSai(c);
  let container: string;
  if (formato === 'carrossel') {
    const filhos: string[] = [];
    for (const u of urls.slice(0, 10)) {
      const r = await graph(`${ig}/media`, video(u) ? { media_type: 'VIDEO', video_url: u, is_carousel_item: 'true' } : { image_url: u, is_carousel_item: 'true' });
      if (video(u)) await esperarContainer(r.id!);
      filhos.push(r.id!);
    }
    container = (await graph(`${ig}/media`, { media_type: 'CAROUSEL', children: filhos.join(','), caption: legenda })).id!;
  } else if (formato === 'reel' || video(urls[0])) {
    container = (await graph(`${ig}/media`, { media_type: 'REELS', video_url: urls[0], caption: legenda })).id!;
    await esperarContainer(container);
  } else {
    container = (await graph(`${ig}/media`, { image_url: urls[0], caption: legenda })).id!;
  }
  const pub = await graph(`${ig}/media_publish`, { creation_id: container });
  return pub.id!;
}

/** Cada story é um post à parte e sai na ordem publicada. Se um falhar no meio, diz quantos já saíram. */
async function emSequencia(urls: string[], um: (u: string) => Promise<string>): Promise<string> {
  const lista = urls.slice(0, MAX_TELAS_STORIES);
  let ultimo = '';
  for (let i = 0; i < lista.length; i++) {
    try {
      ultimo = await um(lista[i]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!i) throw e;
      throw new Error(`saíram ${i} de ${lista.length} stories e parou no ${i + 1} (${msg}). Poste o resto pelo Instagram; publicar de novo repetiria os que já saíram`);
    }
  }
  return ultimo;
}

/** Publica o contêiner. Logo depois de criado ele pode não estar pronto ("does not exist"): espera e tenta de novo. */
async function publicarContainer(ig: string, id: string): Promise<string> {
  for (let i = 0; ; i++) {
    try {
      return (await graph(`${ig}/media_publish`, { creation_id: id })).id!;
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (i >= 3 || !/does not exist|not ready|not available|não está pronta/i.test(msg)) throw e;
      await esperar(5000);
    }
  }
}

async function publicarStoriesInstagram(ig: string, urls: string[]): Promise<string> {
  return emSequencia(urls, async (u) => {
    const video = /\.(mp4|mov)(\?|$)/i.test(u);
    const r = await graph(`${ig}/media`, video ? { media_type: 'STORIES', video_url: u } : { media_type: 'STORIES', image_url: u });
    // Story em imagem também passa por processamento: publicar antes de terminar dá "does not exist".
    await esperarContainer(r.id!);
    return publicarContainer(ig, r.id!);
  });
}

/** Story da Página: sobe a foto sem publicar e publica como story (photo_stories). */
async function publicarStoriesFacebook(pagina: string, urls: string[]): Promise<string> {
  return emSequencia(urls, async (u) => {
    if (/\.(mp4|mov)(\?|$)/i.test(u)) throw new Error('story em vídeo na Página ainda não sai pelo painel');
    const foto = await graph(`${pagina}/photos`, { url: u, published: 'false' });
    const r = await graph(`${pagina}/photo_stories`, { photo_id: foto.id! });
    return r.post_id || r.id || '';
  });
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
export async function publicarAgora(c: Conteudo, legenda: string, so?: Plataforma[]): Promise<{ ok: Plataforma[]; falhas: { plataforma: Plataforma; erro: string }[] }> {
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
  for (const p of so ?? c.plataformas) {
    try {
      if (p === 'instagram') {
        if (!cred.igId) throw new Error('nenhum Instagram profissional ligado à Página conectada');
        await publicarInstagram(c, legenda, cred.igId, urls);
      } else if (p === 'facebook') {
        if (!cred.paginaId) throw new Error('nenhuma Página na conexão');
        if (c.formato === 'stories') await publicarStoriesFacebook(cred.paginaId, urls);
        else await publicarFacebook(legenda, cred.paginaId, urls);
      } else continue;
      ok.push(p);
    } catch (e) {
      falhas.push({ plataforma: p, erro: e instanceof Error ? e.message : String(e) });
    }
  }
  return { ok, falhas };
}
