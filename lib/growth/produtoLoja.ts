/**
 * Lê um produto real da loja (WooCommerce, só leitura) para a modalidade Camisas.
 * Nome, preço, link, estoque e fotos vêm do catálogo no momento do pedido:
 * o vídeo nunca mostra produto esgotado nem preço inventado.
 */
import { config } from '../automacao/config';
import { wc } from '../automacao/woocommerce';
import type { ProdutoLoja } from './modalidadesLogica';

type WcProduto = {
  name: string;
  slug: string;
  price: string;
  regular_price: string;
  on_sale: boolean;
  stock_status: string;
  status: string;
  images?: { src: string }[];
};

const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
const normalizar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Acha o produto pelo nome escrito na peça. Devolve null se nada no catálogo bate. */
export async function lerProdutoDaLoja(nome: string, agora = Date.now()): Promise<ProdutoLoja | null> {
  const busca = nome.trim();
  if (!busca) return null;
  const lista = await wc<WcProduto[]>(`/products?status=publish&per_page=20&search=${encodeURIComponent(busca)}`);
  if (!lista.length) return null;
  const alvo = normalizar(busca);
  const p = lista.find((x) => normalizar(x.name) === alvo) || lista.find((x) => normalizar(x.name).includes(alvo)) || lista[0];
  const preco = Number(p.price || p.regular_price || 0);
  return {
    nome: p.name,
    preco: preco > 0 ? brl(preco) : undefined,
    link: `${config.siteUrl}/produto/${p.slug}`,
    disponivel: p.status === 'publish' && p.stock_status !== 'outofstock',
    fotos: (p.images || []).map((i) => i.src).filter((s) => /^https:\/\//.test(s)).slice(0, 6),
    lidoEm: agora,
  };
}
