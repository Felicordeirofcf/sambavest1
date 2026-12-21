import type { MetadataRoute } from 'next';

const SITE = 'https://sambavest.com';
const WC = process.env.NEXT_PUBLIC_WC_URL || 'https://api.sambavest.com';

/** Páginas fixas da loja. */
const ESTATICAS: { rota: string; prioridade: number; frequencia: MetadataRoute.Sitemap[0]['changeFrequency'] }[] = [
  { rota: '', prioridade: 1.0, frequencia: 'daily' },
  { rota: '/categoria/todos', prioridade: 0.9, frequencia: 'daily' },
  { rota: '/categoria/carnaval-2027', prioridade: 0.9, frequencia: 'daily' },
  { rota: '/categoria/camisas-de-escola-de-samba', prioridade: 0.9, frequencia: 'daily' },
  { rota: '/quem-somos', prioridade: 0.4, frequencia: 'yearly' },
  { rota: '/contato', prioridade: 0.4, frequencia: 'yearly' },
  { rota: '/trocas-e-devolucoes', prioridade: 0.3, frequencia: 'yearly' },
  { rota: '/politica-de-privacidade', prioridade: 0.2, frequencia: 'yearly' },
  { rota: '/exclusao-de-dados', prioridade: 0.1, frequencia: 'yearly' },
  { rota: '/rastrear-pedido', prioridade: 0.3, frequencia: 'monthly' },
];

/** Busca os produtos publicados para listar cada um no sitemap. */
async function produtos(): Promise<{ slug: string; modificado?: string }[]> {
  const key = process.env.WC_CONSUMER_KEY;
  const secret = process.env.WC_CONSUMER_SECRET;
  if (!key || !secret) return [];
  try {
    const auth = 'Basic ' + Buffer.from(`${key}:${secret}`).toString('base64');
    const res = await fetch(`${WC}/wp-json/wc/v3/products?status=publish&per_page=100&_fields=slug,date_modified_gmt`, {
      headers: { Authorization: auth },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const lista = (await res.json()) as { slug: string; date_modified_gmt?: string }[];
    return lista.filter((p) => p?.slug).map((p) => ({ slug: p.slug, modificado: p.date_modified_gmt }));
  } catch {
    // Sitemap nunca deve derrubar o build: sem os produtos, publica só as páginas fixas.
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const agora = new Date();
  const fixas: MetadataRoute.Sitemap = ESTATICAS.map((p) => ({
    url: `${SITE}${p.rota}`,
    lastModified: agora,
    changeFrequency: p.frequencia,
    priority: p.prioridade,
  }));

  const itens = await produtos();
  const dosProdutos: MetadataRoute.Sitemap = itens.map((p) => ({
    url: `${SITE}/produto/${p.slug}`,
    lastModified: p.modificado ? new Date(p.modificado + 'Z') : agora,
    changeFrequency: 'weekly',
    priority: 0.8,
  }));

  return [...fixas, ...dosProdutos];
}
