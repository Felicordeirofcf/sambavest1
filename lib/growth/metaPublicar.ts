// Publicação no Instagram e na Página do Facebook pela Graph API. DESLIGADA.
//
// Só funciona com as quatro variáveis abaixo e a chave SOCIAL_PUBLICAR=true. Nenhuma existe hoje:
// criar o app da Meta e pedir as permissões (instagram_basic, instagram_content_publish,
// pages_manage_posts, pages_read_engagement) depende do sim do Felipe. Até lá a tela mostra
// "Aguardando integração" e o caminho manual (copiar o texto e agendar no Business Suite).
//
// Mesmo ligada, nada publica sozinho: só o botão "Publicar agora" numa peça aprovada, apertado
// por ele. Não há tarefa no cron que publique.
//
//   SOCIAL_PUBLICAR=true
//   META_SOCIAL_TOKEN   token de página (longa duração) com as permissões acima
//   META_IG_ID          id da conta profissional do Instagram ligada à Página
//   META_PAGE_ID        id da Página do Facebook
import type { Conteudo, Plataforma } from './conteudoLogica';

const VERSAO = 'v21.0';

export type EstadoPublicacao = { ligada: boolean; faltando: string[] };

export function estadoPublicacao(): EstadoPublicacao {
  const faltando: string[] = [];
  if (process.env.SOCIAL_PUBLICAR !== 'true') faltando.push('SOCIAL_PUBLICAR=true');
  if (!process.env.META_SOCIAL_TOKEN) faltando.push('META_SOCIAL_TOKEN');
  if (!process.env.META_IG_ID) faltando.push('META_IG_ID');
  if (!process.env.META_PAGE_ID) faltando.push('META_PAGE_ID');
  return { ligada: faltando.length === 0, faltando };
}

/** O que a API aceita publicar desta peça. Stories e mensagem do canal ficam no manual. */
export function podePublicarPelaApi(c: Conteudo): string | null {
  if (c.status !== 'aprovado' && c.status !== 'programado' && c.status !== 'falha') return 'Só peça aprovada pode ser publicada.';
  if (c.formato === 'canal') return 'O canal do WhatsApp não tem API de publicação: envie pelo celular.';
  if (c.formato === 'stories') return 'Stories ficam no agendamento manual do Business Suite.';
  const urls = c.midias.map((m) => m.url).filter(Boolean);
  if (!urls.length) return 'Falta o link público (https) da imagem ou do vídeo.';
  if (c.midias.some((m) => m.direitos === 'verificar')) return 'Há mídia com direitos a verificar.';
  if (c.formato === 'carrossel' && urls.length < 2) return 'Carrossel pela API precisa de 2 ou mais imagens com link.';
  return null;
}

type Resposta = { id?: string; status_code?: string; error?: { message?: string; code?: number } };

async function graph(caminho: string, params: Record<string, string>, metodo: 'GET' | 'POST' = 'POST'): Promise<Resposta> {
  const token = process.env.META_SOCIAL_TOKEN!;
  const url = new URL(`${process.env.META_GRAPH_URL || 'https://graph.facebook.com'}/${VERSAO}/${caminho}`);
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

async function publicarInstagram(c: Conteudo, legenda: string): Promise<string> {
  const ig = process.env.META_IG_ID!;
  const urls = c.midias.map((m) => m.url!).filter(Boolean);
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

async function publicarFacebook(c: Conteudo, legenda: string): Promise<string> {
  const pagina = process.env.META_PAGE_ID!;
  const u = c.midias.map((m) => m.url!).find(Boolean)!;
  if (/\.(mp4|mov)(\?|$)/i.test(u)) return (await graph(`${pagina}/videos`, { file_url: u, description: legenda })).id!;
  return (await graph(`${pagina}/photos`, { url: u, caption: legenda })).id!;
}

/** Publica nas plataformas da peça. Devolve o que deu certo e o que falhou, por plataforma. */
export async function publicarAgora(c: Conteudo, legenda: string): Promise<{ ok: Plataforma[]; falhas: { plataforma: Plataforma; erro: string }[] }> {
  const estado = estadoPublicacao();
  if (!estado.ligada) return { ok: [], falhas: [{ plataforma: c.plataformas[0], erro: 'Publicação automática desligada (aguardando integração com a Meta).' }] };
  const bloqueio = podePublicarPelaApi(c);
  if (bloqueio) return { ok: [], falhas: [{ plataforma: c.plataformas[0], erro: bloqueio }] };
  const ok: Plataforma[] = [];
  const falhas: { plataforma: Plataforma; erro: string }[] = [];
  for (const p of c.plataformas) {
    try {
      if (p === 'instagram') await publicarInstagram(c, legenda);
      else if (p === 'facebook') await publicarFacebook(c, legenda);
      else continue;
      ok.push(p);
    } catch (e) {
      falhas.push({ plataforma: p, erro: e instanceof Error ? e.message : String(e) });
    }
  }
  return { ok, falhas };
}
