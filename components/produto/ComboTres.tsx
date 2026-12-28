'use client';

// Combo das 3 camisas 2027 (Beija-Flor, Grande Rio e Viradouro) por R$ 329,90, que é o degrau de 3
// da escada (lib/combo.ts). Pedido do Felipe, 23/12/2026: "aqui tem que mostrar o combo das 3
// camisas" e "Tem que ter card do combo e já puxar as camisas".
//
// - Home (sem camisaAtual): mostra as três camisas 2027, cada uma com modelo e tamanho, e
//   "Levar as 3" põe as três na sacola e vai para o pagamento.
// - Página da camisa (camisaAtual = nome da camisa aberta): mostra as outras duas; "Levar as 3"
//   chama onLevar com as duas e a página junta a camisa dela.
// O card NÃO aplica desconto: tudo entra no preço cheio e quem abate é calcularCombo (escada),
// na sacola e no servidor.
import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { PRECO_ESCADA_3, precoPixCombo3 } from '../../lib/combo';
import { descontoPixAtual } from '../../lib/pix';
import { podeOtimizar } from '../../lib/imagem';
import { useCartStore, type CartItem } from '../../store/cartStore';
import type { OfertaCombo } from '../../app/api/combo-ofertas/route';

const reais = (v: number) => v.toFixed(2).replace('.', ',');
const mesmoTamanho = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();
/** "CAMISA BEIJA-FLOR ENREDO 2027- ZENEIDA" -> "BEIJA-FLOR ENREDO 2027 - ZENEIDA" */
const nomeCurto = (n: string) => n.replace(/^camisa\s+(masculina\s+)?/i, '').replace(/(\d{4})\s*[-–]\s*/, '$1 - ').trim();
const normal = (n: string) => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

type Escolha = { modelo: string; tamanho: string };

/**
 * Foto só da camisa para o card (Felipe, 23/12/2026: "só a foto das camisas sem essa mulher aí no
 * meio"). A 1ª foto da Beija-Flor 2027 no WooCommerce é com modelo vestindo.
 */
const FOTO_SO_CAMISA: { nome: RegExp; foto: string }[] = [
  { nome: /beija-?\s*flor.*2027/i, foto: '/products/beija-flor-2027-zeneida.webp' },
];
const fotoDoCard = (o: OfertaCombo) => FOTO_SO_CAMISA.find((f) => f.nome.test(o.nome))?.foto || o.imagem;

export default function ComboTres({
  camisaAtual,
  tamanhoPreferido = '',
  escuro = false,
  onLevar,
}: {
  /** Nome da camisa aberta na página (ela sai da lista). Sem isto, é a versão da home. */
  camisaAtual?: string;
  tamanhoPreferido?: string;
  escuro?: boolean;
  /** Só na página da camisa: põe as outras duas na sacola junto com a desta página. */
  onLevar?: (itens: CartItem[]) => void;
}) {
  const [ofertas, setOfertas] = useState<OfertaCombo[]>([]);
  const [escolha, setEscolha] = useState<Record<string, Escolha>>({});
  const [indo, setIndo] = useState(false);
  const naHome = !camisaAtual;

  useEffect(() => {
    let vivo = true;
    fetch('/api/combo-ofertas?tipo=nova')
      .then((r) => r.json())
      .then((d) => {
        if (vivo && d?.ok && Array.isArray(d.ofertas)) setOfertas(d.ofertas as OfertaCombo[]);
      })
      .catch(() => undefined); // o card é um extra: falhou, a página segue sem ele
    return () => {
      vivo = false;
    };
  }, []);

  const visiveis = useMemo(() => {
    const atual = camisaAtual ? normal(camisaAtual) : '';
    return ofertas.filter((o) => !atual || normal(o.nome) !== atual).slice(0, naHome ? 3 : 2);
  }, [ofertas, camisaAtual, naHome]);

  // Na home as 3 camisas; na página, as outras 2 (com a da página fecham 3).
  if (visiveis.length < (naHome ? 3 : 2)) return null;

  // Com mais de um modelo, nada vem marcado: o cliente escolhe o modelo e depois o tamanho
  // (Felipe, 27/12/2026: "corrija o card"; a Viradouro abria em Feminino e dava para levar o
  // modelo errado sem perceber). Com um modelo só, ele já vem escolhido.
  function selecao(o: OfertaCombo) {
    const sel = escolha[o.nome];
    const modelo = o.modelos.find((m) => m.modelo === sel?.modelo) || (o.modelos.length === 1 ? o.modelos[0] : undefined);
    if (!modelo) return { modelo: undefined, tamanho: '' };
    if (sel?.tamanho) return { modelo, tamanho: sel.tamanho };
    const sugerido = modelo.tamanhos.find((t) => mesmoTamanho(t.tamanho, tamanhoPreferido));
    const unico = modelo.tamanhos.length === 1 && modelo.tamanhos[0].tamanho === 'Único';
    return { modelo, tamanho: sugerido?.tamanho || (unico ? 'Único' : '') };
  }

  function item(o: OfertaCombo): CartItem | null {
    const { modelo, tamanho: nomeTamanho } = selecao(o);
    if (!modelo) return null;
    const tamanho = modelo.tamanhos.find((t) => t.tamanho === nomeTamanho);
    if (!tamanho) return null;
    const temModelo = modelo.modelo !== 'Único';
    const temTamanho = tamanho.tamanho !== 'Único';
    return {
      id: tamanho.id,
      name: `${o.nome} (${[temModelo ? modelo.modelo : '', temTamanho ? tamanho.tamanho : '']
        .filter(Boolean)
        .join(' - ')})`.replace(' ()', ''),
      price: tamanho.preco, // preço cheio; a escada abate depois
      image: fotoDoCard(o),
      size: temModelo && temTamanho ? `${modelo.modelo} / ${tamanho.tamanho}` : tamanho.tamanho,
      quantity: 1,
    };
  }

  const itens = visiveis.map(item);
  const prontos = itens.every(Boolean);

  function levar() {
    if (!prontos || indo) return;
    const lista = itens as CartItem[];
    if (onLevar) {
      onLevar(lista);
      return;
    }
    setIndo(true);
    const { addItem, items } = useCartStore.getState();
    for (const it of lista) {
      if (!items.some((i) => i.id === it.id && i.size === it.size)) addItem(it);
    }
    // Mesmo jeito da página da camisa: dá tempo de a sacola gravar antes de sair da página.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    setTimeout(() => window.location.assign('/checkout'), 300);
  }

  const pix = descontoPixAtual();
  const faltam = itens.filter((x) => !x).length;
  const faltaModelo = visiveis.some((o) => !selecao(o).modelo);

  return (
    <section
      id={naHome ? undefined : 'combo-da-camisa'}
      aria-label="Combo 3 camisas"
      className={`overflow-hidden rounded-2xl border-2 border-[#F4A024] ${naHome ? 'shadow-xl' : 'mb-4'} ${
        escuro ? 'bg-white/5 text-white' : 'bg-white text-[#0B1B34]'
      }`}
    >
      <div className="flex items-center justify-between gap-3 bg-[#F4A024] px-4 py-3 text-[#0B1B34] md:px-6">
        <div>
          <p className="text-[11px] font-black uppercase tracking-widest">Combo 3 camisas 2027</p>
          <p className="text-2xl font-black leading-tight md:text-3xl">As 3 por R$ {reais(PRECO_ESCADA_3)}</p>
          <p className="text-xs font-bold">
            R$ {reais(PRECO_ESCADA_3 / 3)} cada{pix > 0 && <> · no Pix R$ {reais(precoPixCombo3(pix))}</>}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-[#0B1B34] px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#F4A024]">
          Melhor preço
        </span>
      </div>

      <div className="px-4 pb-4 pt-3 md:px-6 md:pb-6">
        <p className={`mb-3 text-xs md:text-sm ${escuro ? 'text-white/80' : 'text-gray-600'}`}>
          {naHome
            ? 'Beija-Flor, Grande Rio e Viradouro: escolha o modelo e o tamanho de cada uma.'
            : 'Leve esta e as outras duas camisas 2027. Escolha o modelo e o tamanho de cada uma:'}
        </p>

        <div className={`grid gap-3 ${naHome ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
          {visiveis.map((o) => {
            const sel = selecao(o);
            const estoque = sel.modelo?.tamanhos.find((t) => t.tamanho === sel.tamanho);
            return (
              <article
                key={o.nome}
                className={`flex gap-3 rounded-xl border p-2.5 ${naHome ? 'md:flex-col' : ''} ${
                  escuro ? 'border-white/15' : 'border-gray-200'
                }`}
              >
                <div
                  className={`relative shrink-0 rounded-lg bg-[#FAF7EF] ${naHome ? 'h-28 w-24 md:aspect-square md:h-auto md:w-full' : 'h-24 w-20'}`}
                >
                  {fotoDoCard(o) && (
                    <Image
                      src={fotoDoCard(o)}
                      alt={o.nome}
                      fill
                      sizes={naHome ? '(max-width: 768px) 96px, 30vw' : '80px'}
                      unoptimized={!podeOtimizar(fotoDoCard(o))}
                      className="object-contain p-1"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[11px] font-bold uppercase leading-snug">{nomeCurto(o.nome)}</p>

                  {o.modelos.length > 1 && (
                    <select
                      aria-label={`Modelo da ${o.nome}`}
                      value={sel.modelo?.modelo ?? ''}
                      onChange={(e) => setEscolha((x) => ({ ...x, [o.nome]: { modelo: e.target.value, tamanho: '' } }))}
                      className={`mt-2 w-full rounded border px-2 py-1.5 text-xs text-[#0B1B34] ${
                        sel.modelo ? 'border-gray-300' : 'border-[#C8102E] font-bold'
                      }`}
                    >
                      <option value="" disabled>
                        Escolha o modelo
                      </option>
                      {o.modelos.map((m) => (
                        <option key={m.modelo} value={m.modelo}>
                          {m.modelo}
                        </option>
                      ))}
                    </select>
                  )}

                  {!sel.modelo ? null : sel.modelo.tamanhos.length > 1 || sel.modelo.tamanhos[0]?.tamanho !== 'Único' ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {sel.modelo.tamanhos.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setEscolha((x) => ({ ...x, [o.nome]: { modelo: sel.modelo!.modelo, tamanho: t.tamanho } }))
                          }
                          aria-pressed={sel.tamanho === t.tamanho}
                          className={`min-w-9 rounded-lg border px-2 py-1 text-xs font-bold transition ${
                            sel.tamanho === t.tamanho
                              ? 'border-[#0B1B34] bg-[#0B1B34] text-white'
                              : 'border-gray-300 bg-white text-gray-700 hover:border-[#0B1B34]'
                          }`}
                        >
                          {t.tamanho}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {/* A escassez aqui é real: há tamanhos com poucas peças. */}
                  {estoque && estoque.estoque != null && estoque.estoque <= 3 && (
                    <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-[#C8102E]">
                      {estoque.estoque === 1 ? 'Última peça neste tamanho' : `Restam ${estoque.estoque} neste tamanho`}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <button
          type="button"
          onClick={levar}
          disabled={!prontos || indo}
          className="mt-4 w-full rounded-xl bg-[#C8102E] px-3 py-3.5 text-xs font-extrabold uppercase tracking-widest text-white shadow-md transition hover:bg-[#a60d26] disabled:cursor-not-allowed disabled:bg-gray-300 md:text-sm"
        >
          {prontos
            ? `Levar as 3 por R$ ${reais(PRECO_ESCADA_3)}`
            : faltaModelo
              ? 'Escolha o modelo e o tamanho de cada camisa'
              : faltam === 1
              ? 'Escolha o tamanho da camisa que falta'
              : 'Escolha o tamanho de cada camisa'}
        </button>
        <p className={`mt-1.5 text-center text-[10px] md:text-xs ${escuro ? 'text-white/70' : 'text-gray-500'}`}>
          O desconto entra sozinho na sacola, sem cupom.
        </p>
      </div>
    </section>
  );
}
