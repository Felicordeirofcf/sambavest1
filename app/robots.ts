import type { MetadataRoute } from 'next';

const SITE = 'https://sambavest.com';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Áreas sem valor de busca ou privadas. O painel e o checkout nunca devem
        // aparecer no Google, e as páginas de pagamento carregam a chave do pedido.
        disallow: ['/painel', '/painel/', '/ir/', '/checkout', '/pagamento/', '/minha-conta', '/meus-pedidos', '/api/'],
      },
    ],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
