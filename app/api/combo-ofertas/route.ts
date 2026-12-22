// Ofertas do combo: as camisas de enredo antigo (2026, 2025, 2024...) e o perfume que valem vaga de combo.
//
// Serve o bump do checkout (components/checkout/BumpCombo.tsx). Devolve a VARIAÇÃO de cada
// tamanho, porque a sacola guarda o id da variação e é por ele que /api/checkout confere preço
// e estoque. O desconto em si NÃO vem daqui: quem aplica é lib/combo.ts, na sacola e no servidor.
import { NextResponse } from 'next/server';
import { wc } from '../../../lib/automacao/woocommerce';
import { ehAntiga, ehPerfume, precoVitrine, PRECO_COMBO_ANTIGA, PRECO_COMBO_PERFUME } from '../../../lib/combo';
import { config } from '../../../lib/automacao/config';

export const dynamic = 'force-dynamic';

/** Preco de combo de um produto, ou null quando ele nao entra em combo nenhum. */
function precoDeCombo(nome: string): number | null {
  if (ehPerfume({ name: nome })) return PRECO_COMBO_PERFUME;
  if (ehAntiga({ name: nome })) return PRECO_COMBO_ANTIGA;
  return null;
}
const MAX_OFERTAS = 8;

type WcProduto = {
  id: number;
  type?: string;
  name: string;
  slug: string;
  price: string;
  regular_price: string;
  stock_status: string;
  images?: { src: string }[];
};

type WcVariacao = {
  id: number;
  price: string;
  stock_status: string;
  stock_quantity?: number | null;
  attributes: { name: string; option: string }[];
  image?: { src: string };
};

export type OfertaCombo = {
  /** antiga: vaga por camisa 2027; perfume: vaga por qualquer camisa. */
  tipo: 'antiga' | 'perfume';
  nome: string;
  link: string;
  imagem: string;
  /** Preço cheio mais baixo do produto, só para mostrar o "de / por". */
  precoCheio: number;
  precoCombo: number;
  modelos: {
    modelo: string;
    /** estoque: null quando o produto nao controla estoque. */
    tamanhos: { id: number; tamanho: string; preco: number; estoque: number | null }[];
  }[];
};

const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const ORDEM = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'XGG', 'EXG', 'EXGG'];
const ordenar = (a: string, b: string) => {
  const ia = ORDEM.indexOf(a.toUpperCase());
  const ib = ORDEM.indexOf(b.toUpperCase());
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
};

let cache: { em: number; ofertas: OfertaCombo[] } | null = null;

async function montarOfertas(): Promise<OfertaCombo[]> {
  const lista = await wc<WcProduto[]>('/products?status=publish&per_page=100');

  const elegiveis = lista
    .filter((p) => precoDeCombo(p.name) !== null)
    .filter((p) => p.stock_status !== 'outofstock')
    .filter((p) => precoVitrine(Number(p.price || p.regular_price || 0), p.name) > (precoDeCombo(p.name) as number))
    // O perfume rende mais margem que as camisas antigas, entao abre a lista.
    .sort((a, b) => Number(ehPerfume(b)) - Number(ehPerfume(a)))
    .slice(0, MAX_OFERTAS);

  const ofertas = await Promise.all(
    elegiveis.map(async (p): Promise<OfertaCombo | null> => {
      const precoCombo = precoDeCombo(p.name) as number;
      const tipo: OfertaCombo['tipo'] = ehPerfume(p) ? 'perfume' : 'antiga';
      // "– VARIAÇÕES" é organização interna do Woo; na loja o cliente não precisa ver.
      const nome = p.name.replace(/\s*[-–]\s*VARIAÇÕES\s*$/i, '').trim();
      const imagem = p.images?.[0]?.src || '';
      const link = `${config.siteUrl}/produto/${p.slug}`;

      // Produto simples: não tem variação, então não entra no bump (a sacola precisa de um id
      // que o checkout saiba conferir, e aqui o id do próprio produto serve).
      if (p.type !== 'variable') {
        const preco = precoVitrine(Number(p.price || p.regular_price || 0), p.name);
        return {
          tipo,
          nome,
          link,
          imagem,
          precoCheio: preco,
          precoCombo,
          modelos: [{ modelo: 'Único', tamanhos: [{ id: p.id, tamanho: 'Único', preco, estoque: null }] }],
        };
      }

      let vs: WcVariacao[];
      try {
        vs = await wc<WcVariacao[]>(`/products/${p.id}/variations?per_page=100`);
      } catch {
        return null; // sem variações não dá para adicionar à sacola com segurança
      }

      const attr = (v: WcVariacao, re: RegExp) =>
        v.attributes.find((a) => re.test(normalizar(a.name)))?.option || '';

      const grupos = new Map<string, { id: number; tamanho: string; preco: number; estoque: number | null }[]>();
      for (const v of vs) {
        if (v.stock_status === 'outofstock') continue;
        const preco = precoVitrine(Number(v.price || 0), p.name);
        if (!(preco > precoCombo)) continue;
        const modelo = attr(v, /modelo|tipo|model/) || 'Único';
        const tamanho = attr(v, /tamanho|size/) || 'Único';
        const estoque = typeof v.stock_quantity === 'number' ? v.stock_quantity : null;
        if (estoque !== null && estoque <= 0) continue;
        grupos.set(modelo, [...(grupos.get(modelo) || []), { id: v.id, tamanho, preco, estoque }]);
      }

      const modelos = [...grupos.entries()]
        .map(([modelo, tamanhos]) => ({
          modelo,
          tamanhos: tamanhos.sort((a, b) => ordenar(a.tamanho, b.tamanho)),
        }))
        .filter((m) => m.tamanhos.length > 0);

      if (!modelos.length) return null;

      const precos = modelos.flatMap((m) => m.tamanhos.map((t) => t.preco));
      return {
        tipo,
        nome,
        link,
        imagem,
        precoCheio: Math.min(...precos),
        precoCombo,
        modelos,
      };
    })
  );

  return ofertas.filter((o): o is OfertaCombo => o !== null);
}

export async function GET() {
  try {
    if (cache && Date.now() - cache.em < 5 * 60_000) {
      return NextResponse.json({ ok: true, ofertas: cache.ofertas });
    }
    const ofertas = await montarOfertas();
    cache = { em: Date.now(), ofertas };
    return NextResponse.json({ ok: true, ofertas });
  } catch (e) {
    // O bump é um extra: se o Woo falhar, o checkout segue sem ele.
    console.error('[combo-ofertas]', (e as Error).message);
    return NextResponse.json({ ok: false, ofertas: [] });
  }
}
