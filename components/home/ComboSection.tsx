import Image from 'next/image';
import Link from 'next/link';
import { PRECO_COMBO_ANTIGA, PRECO_COMBO_PAR, precoVitrine } from '../../lib/combo';
import { LimiteFrete, TextoFreteGratis } from '../frete/LimiteFrete';

/**
 * Combos "camisa 2027 + camisa de enredo antigo" (as duas por R$ 199,90 com a 2027 a R$ 149,90).
 * Os pares sao fixos (curadoria), mas preco, nome e foto vem do WooCommerce, pra vitrine
 * nunca anunciar um valor diferente do que o checkout cobra. A regra de preco em si mora
 * em lib/combo.ts e e aplicada sozinha na sacola --- nao existe cupom.
 */
const PARES: { nova: number; antiga: number }[] = [
  { nova: 1195, antiga: 873 }, // Grande Rio 2027  +  Viradouro 2025
  { nova: 823, antiga: 631 },  // Beija-Flor 2027  +  Salgueiro 2025 (Laila)
  { nova: 804, antiga: 873 },  // Viradouro 2027   +  Viradouro 2025 (mesma escola)
];

type Prod = { id: number; name: string; slug: string; price: number; imagem: string };

async function buscarProdutos(): Promise<Map<number, Prod>> {
  const mapa = new Map<number, Prod>();
  try {
    const wcUrl = process.env.NEXT_PUBLIC_WC_URL || 'https://api.sambavest.com';
    const key = process.env.WC_CONSUMER_KEY;
    const secret = process.env.WC_CONSUMER_SECRET;
    if (!key || !secret) return mapa;

    const ids = PARES.flatMap((p) => [p.nova, p.antiga]).join(',');
    const res = await fetch(`${wcUrl}/wp-json/wc/v3/products?include=${ids}&per_page=20&status=publish`, {
      headers: { Authorization: 'Basic ' + Buffer.from(`${key}:${secret}`).toString('base64') },
      next: { revalidate: 300 },
    });
    if (!res.ok) return mapa;

    for (const p of (await res.json()) as any[]) {
      const preco = precoVitrine(Number(p.price || p.regular_price || 0), p.name);
      if (!(preco > 0)) continue;
      mapa.set(Number(p.id), {
        id: Number(p.id),
        name: String(p.name || '').replace(/\s*[-–]\s*VARIAÇÕES\s*$/i, '').trim(),
        slug: String(p.slug || p.id),
        price: preco,
        imagem: p.images?.[0]?.src || '',
      });
    }
  } catch {
    // Silencioso de proposito: a home nao pode quebrar por causa da secao de combos.
  }
  return mapa;
}

const reais = (v: number) => v.toFixed(2).replace('.', ',');

export default async function ComboSection() {
  const produtos = await buscarProdutos();

  const combos = PARES.map(({ nova, antiga }) => {
    const a = produtos.get(nova);
    const b = produtos.get(antiga);
    if (!a || !b || b.price <= PRECO_COMBO_ANTIGA) return null;
    return {
      a,
      b,
      cheio: a.price + b.price,
      combo: a.price + PRECO_COMBO_ANTIGA,
      economia: b.price - PRECO_COMBO_ANTIGA,
    };
  }).filter(Boolean) as {
    a: Prod; b: Prod; cheio: number; combo: number; economia: number;
  }[];

  if (combos.length === 0) return null;

  return (
    <section id="combo" className="relative w-full scroll-mt-20 bg-[#0B1B34] py-12 md:py-16">
      {/* Faixa kente separando a seção do banner, que também é escuro */}
      <div
        className="absolute inset-x-0 top-0 h-1.5"
        style={{
          backgroundImage:
            'repeating-linear-gradient(90deg,#C8102E 0 14px,#F4A024 14px 28px,#1B7A3E 28px 42px)',
        }}
      />
      <div className="mx-auto max-w-7xl px-4">
        <div className="mb-8 text-center md:mb-10">
          <span className="inline-block rounded-full bg-[#C8102E] px-4 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-white">
            Leve as duas
          </span>
          <h2 className="mt-4 text-2xl font-extrabold uppercase tracking-tight text-white md:text-4xl">
            Combo 2027 + Clássica por R$ {reais(PRECO_COMBO_PAR)}
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-white/70 md:text-base">
            Uma camisa do Carnaval 2027 e uma Clássica, de enredo de anos anteriores (2026, 2025, 2024...), saem por{' '}
            <strong className="text-[#F4A024]">R$ {reais(PRECO_COMBO_PAR)} as duas</strong>, com 10% a menos no
            Pix. O desconto entra sozinho na sacola, sem cupom, e o frete é grátis a partir de R$ <LimiteFrete />.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {combos.map(({ a, b, cheio, combo, economia }) => (
            <article
              key={a.id}
              className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-black/5"
            >
              <div className="relative grid grid-cols-2 gap-px bg-[#EDE9E0]">
                <span className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#C8102E] px-3 py-1 text-xs font-extrabold text-white shadow-md">
                  +
                </span>
                {[a, b].map((p, i) => (
                  <div key={p.id} className="relative aspect-square bg-white">
                    {p.imagem && (
                      <Image
                        src={p.imagem}
                        alt={p.name}
                        fill
                        sizes="(max-width: 768px) 50vw, 20vw"
                        className="object-contain p-3"
                      />
                    )}
                    <span className="absolute left-2 top-2 rounded bg-[#0B1B34]/85 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                      {i === 0 ? '2027' : 'Clássica'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-1 flex-col p-4">
                <p className="text-[11px] font-bold uppercase leading-snug text-[#0B1B34]">{a.name}</p>
                <p className="mt-1 text-[11px] font-medium uppercase leading-snug text-gray-500">
                  + {b.name}
                </p>

                <div className="mt-4 flex items-end gap-3">
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-widest text-gray-400 line-through">
                      R$ {reais(cheio)}
                    </span>
                    <span className="block text-2xl font-extrabold leading-none text-[#0B1B34]">
                      R$ {reais(combo)}
                    </span>
                  </div>
                  <span className="mb-0.5 rounded bg-[#C8102E]/10 px-2 py-1 text-[11px] font-extrabold text-[#C8102E]">
                    Economize R$ {reais(economia)}
                  </span>
                </div>

                <p className="mt-2 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                  🚚 <TextoFreteGratis />
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Link
                    href={`/produto/${a.slug}`}
                    className="rounded-lg bg-[#0B1B34] px-3 py-2.5 text-center text-[11px] font-extrabold uppercase tracking-wide text-white transition hover:bg-[#15294b]"
                  >
                    Escolher a 2027
                  </Link>
                  <Link
                    href={`/produto/${b.slug}`}
                    className="rounded-lg border-2 border-[#0B1B34] px-3 py-2.5 text-center text-[11px] font-extrabold uppercase tracking-wide text-[#0B1B34] transition hover:bg-[#0B1B34] hover:text-white"
                  >
                    Escolher a Clássica
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
