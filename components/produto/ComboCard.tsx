'use client';

// Card do Combo 2027 + Clássica na página da camisa, perto do botão de comprar (pedido do
// Roberto e do Felipe, 23/12/2026: "Tem que ter card do combo e já puxar as camisas").
//
// - Numa camisa 2027: lista as Clássicas (enredos antigos) para escolher ali mesmo.
// - Numa Clássica: lista as camisas 2027.
// "Levar as duas" põe a camisa escolhida no card na sacola, junto com a desta página, e vai para
// o pagamento. O card NÃO aplica desconto: as duas entram no preço cheio e quem abate é
// calcularCombo (lib/combo.ts), na sacola e no servidor. Assim o card nunca promete um valor
// diferente do que o checkout cobra.
import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { PRECO_COMBO_PAR } from '../../lib/combo';
import { descontoPixAtual } from '../../lib/pix';
import { podeOtimizar } from '../../lib/imagem';
import type { CartItem } from '../../store/cartStore';
import type { OfertaCombo } from '../../app/api/combo-ofertas/route';

const reais = (v: number) => v.toFixed(2).replace('.', ',');
const mesmoTamanho = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();
/** "CAMISA BEIJA-FLOR ENREDO 2025 - LAILA..." -> "BEIJA-FLOR ENREDO 2025 - LAILA..." */
const nomeCurto = (n: string) => n.replace(/^camisa\s+/i, '').trim();

export default function ComboCard({
  paginaDe2027,
  tamanhoPreferido = '',
  escuro = false,
  onLevar,
}: {
  /** A camisa desta página é de 2027? Então o card oferece as Clássicas; senão, as 2027. */
  paginaDe2027: boolean;
  /** Tamanho já escolhido nesta página: as camisas que o têm vêm primeiro, já marcadas nele. */
  tamanhoPreferido?: string;
  escuro?: boolean;
  /** Põe a camisa do card na sacola junto com a desta página e segue para o pagamento. */
  onLevar: (item: CartItem) => void;
}) {
  const [ofertas, setOfertas] = useState<OfertaCombo[]>([]);
  const [aberta, setAberta] = useState<string>('');
  const [escolha, setEscolha] = useState<Record<string, { modelo: string; tamanho: string }>>({});

  useEffect(() => {
    let vivo = true;
    fetch(paginaDe2027 ? '/api/combo-ofertas' : '/api/combo-ofertas?tipo=nova')
      .then((r) => r.json())
      .then((d) => {
        if (!vivo || !d?.ok || !Array.isArray(d.ofertas)) return;
        const alvo = paginaDe2027 ? 'antiga' : 'nova';
        setOfertas((d.ofertas as OfertaCombo[]).filter((o) => o.tipo === alvo));
      })
      .catch(() => undefined); // o card é um extra: falhou, a página segue sem ele
    return () => {
      vivo = false;
    };
  }, [paginaDe2027]);

  const temPreferido = (o: OfertaCombo) =>
    !!tamanhoPreferido && o.modelos.some((m) => m.tamanhos.some((t) => mesmoTamanho(t.tamanho, tamanhoPreferido)));

  // Quem tem o tamanho da pessoa aparece primeiro: o combo só fecha se as duas servirem.
  const visiveis = useMemo(
    () => [...ofertas].sort((a, b) => Number(temPreferido(b)) - Number(temPreferido(a))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ofertas, tamanhoPreferido]
  );

  if (!visiveis.length) return null;

  const atual = visiveis.find((o) => o.nome === aberta) || null;

  function selecao(oferta: OfertaCombo) {
    const sel = escolha[oferta.nome];
    const modelo = oferta.modelos.find((m) => m.modelo === sel?.modelo) || oferta.modelos[0];
    if (sel?.tamanho) return { modelo, tamanho: sel.tamanho };
    const sugerido = modelo.tamanhos.find((t) => mesmoTamanho(t.tamanho, tamanhoPreferido));
    const unico = modelo.tamanhos.length === 1 && modelo.tamanhos[0].tamanho === 'Único';
    return { modelo, tamanho: sugerido?.tamanho || (unico ? 'Único' : '') };
  }

  function levar(oferta: OfertaCombo) {
    const { modelo, tamanho: nomeTamanho } = selecao(oferta);
    const tamanho = modelo.tamanhos.find((t) => t.tamanho === nomeTamanho);
    if (!tamanho) return;
    const temModelo = modelo.modelo !== 'Único';
    const temTamanho = tamanho.tamanho !== 'Único';
    onLevar({
      id: tamanho.id,
      name: `${oferta.nome} (${[temModelo ? modelo.modelo : '', temTamanho ? tamanho.tamanho : '']
        .filter(Boolean)
        .join(' - ')})`.replace(' ()', ''),
      price: tamanho.preco, // preço cheio; o combo abate depois
      image: oferta.imagem,
      size: temModelo && temTamanho ? `${modelo.modelo} / ${tamanho.tamanho}` : tamanho.tamanho,
      quantity: 1,
    });
  }

  const pix = descontoPixAtual();
  const outra = paginaDe2027 ? 'Clássica' : '2027';
  const sel = atual ? selecao(atual) : null;
  const estoqueSel = sel ? sel.modelo.tamanhos.find((t) => t.tamanho === sel.tamanho) : undefined;

  return (
    <section
      id="combo-da-camisa"
      aria-label="Combo 2027 + Clássica"
      className={`mb-4 overflow-hidden rounded-2xl border-2 border-[#C8102E] ${
        escuro ? 'bg-white/5 text-white' : 'bg-white text-[#0B1B34]'
      }`}
    >
      <div className="flex items-center justify-between gap-3 bg-[#C8102E] px-4 py-3 text-white">
        <div>
          <p className="text-[11px] font-black uppercase tracking-widest">Combo 2027 + Clássica</p>
          <p className="text-2xl font-black leading-tight">As duas por R$ {reais(PRECO_COMBO_PAR)}</p>
          {pix > 0 && (
            <p className="text-xs font-bold text-white/90">no Pix R$ {reais(PRECO_COMBO_PAR * (1 - pix))}</p>
          )}
        </div>
        <span className="shrink-0 rounded-full bg-white px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#C8102E]">
          Leve as duas
        </span>
      </div>

      <div className="px-4 pb-4 pt-3">
        <p className={`mb-3 text-xs ${escuro ? 'text-white/80' : 'text-gray-600'}`}>
          {paginaDe2027
            ? 'Esta camisa 2027 + 1 Clássica, de enredo de anos anteriores. Escolha a sua Clássica:'
            : 'Esta Clássica + 1 camisa do Carnaval 2027. Escolha a sua 2027:'}
        </p>

        {/* Camisas do combo lado a lado; no celular rola para o lado */}
        <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
          {visiveis.map((o) => {
            const ativa = o.nome === aberta;
            return (
              <button
                key={o.nome}
                type="button"
                onClick={() => setAberta(ativa ? '' : o.nome)}
                aria-pressed={ativa}
                className={`relative w-28 shrink-0 snap-start rounded-xl border-2 p-1.5 text-left transition ${
                  ativa
                    ? 'border-[#C8102E] bg-[#C8102E]/5'
                    : escuro
                      ? 'border-white/15 hover:border-white/50'
                      : 'border-gray-200 hover:border-[#0B1B34]/40'
                }`}
              >
                <div className="relative aspect-square w-full rounded-lg bg-[#FAF7EF]">
                  {o.imagem && (
                    <Image
                      src={o.imagem}
                      alt={o.nome}
                      fill
                      sizes="112px"
                      unoptimized={!podeOtimizar(o.imagem)}
                      className="object-contain p-1"
                    />
                  )}
                  {temPreferido(o) && (
                    <span className="absolute left-1 top-1 rounded bg-[#0B1B34] px-1 py-0.5 text-[8px] font-bold uppercase text-white">
                      Tem {tamanhoPreferido}
                    </span>
                  )}
                </div>
                <p className="mt-1 line-clamp-2 text-[10px] font-bold uppercase leading-tight">{nomeCurto(o.nome)}</p>
              </button>
            );
          })}
        </div>

        {atual && sel && (
          <div className={`mt-3 rounded-xl p-3 ${escuro ? 'bg-white/10' : 'bg-[#FAF7EF]'}`}>
            <p className="line-clamp-2 text-xs font-bold uppercase leading-snug">{atual.nome}</p>

            {atual.modelos.length > 1 && (
              <select
                aria-label={`Modelo da ${atual.nome}`}
                value={sel.modelo.modelo}
                onChange={(e) => setEscolha((x) => ({ ...x, [atual.nome]: { modelo: e.target.value, tamanho: '' } }))}
                className="mt-2 w-full rounded border border-gray-300 px-2 py-1.5 text-xs text-[#0B1B34]"
              >
                {atual.modelos.map((m) => (
                  <option key={m.modelo} value={m.modelo}>
                    {m.modelo}
                  </option>
                ))}
              </select>
            )}

            {sel.modelo.tamanhos.length > 1 || sel.modelo.tamanhos[0]?.tamanho !== 'Único' ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {sel.modelo.tamanhos.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setEscolha((x) => ({ ...x, [atual.nome]: { modelo: sel.modelo.modelo, tamanho: t.tamanho } }))
                    }
                    aria-pressed={sel.tamanho === t.tamanho}
                    className={`min-w-10 rounded-lg border px-2 py-1.5 text-xs font-bold transition ${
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

            {/* A escassez aqui é real: há tamanhos com uma peça só. */}
            {estoqueSel && estoqueSel.estoque != null && estoqueSel.estoque <= 3 && (
              <p className="mt-1.5 text-[10px] font-bold uppercase tracking-wide text-[#C8102E]">
                {estoqueSel.estoque === 1 ? 'Última peça neste tamanho' : `Restam ${estoqueSel.estoque} neste tamanho`}
              </p>
            )}

            <button
              type="button"
              onClick={() => levar(atual)}
              disabled={!sel.tamanho}
              className="mt-3 w-full rounded-xl bg-[#C8102E] px-3 py-3 text-xs font-extrabold uppercase tracking-widest text-white shadow-md transition hover:bg-[#a60d26] disabled:cursor-not-allowed disabled:bg-gray-300"
            >
              {sel.tamanho ? `Levar as duas por R$ ${reais(PRECO_COMBO_PAR)}` : `Escolha o tamanho da ${outra}`}
            </button>
            <p className={`mt-1.5 text-center text-[10px] ${escuro ? 'text-white/70' : 'text-gray-500'}`}>
              O desconto entra sozinho na sacola, sem cupom.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
