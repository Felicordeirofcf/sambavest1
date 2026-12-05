'use client';

// Oferta do combo. Roda em dois lugares:
//
// - checkout: embaixo de "3. Seus Produtos", quando a sacola tem uma camisa de 2027 e ainda
//   sobra vaga de combo;
// - página do produto (modo="produto"): embaixo do botão de comprar, numa camisa 2027, mesmo
//   com a sacola vazia — quem desiste antes do checkout nunca chegava a ver a oferta.
//
// O card NÃO aplica desconto nenhum: ele adiciona a camisa pelo preço CHEIO, igual à página do
// produto. Quem abate é calcularCombo (lib/combo.ts), na sacola e no servidor — assim a vitrine
// nunca promete um valor diferente do que o checkout cobra.
import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { useCartStore } from '../../store/cartStore';
import { calcularCombo, ehNova, PRECO_COMBO_ANTIGA } from '../../lib/combo';
import { podeOtimizar } from '../../lib/imagem';
import type { OfertaCombo } from '../../app/api/combo-ofertas/route';

const reais = (v: number) => v.toFixed(2).replace('.', ',');
const mesmoTamanho = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

type ItemSacola = { id: number | string; name: string; price: number; quantity: number };

export default function BumpCombo({
  itens,
  modo = 'checkout',
  tamanhoPreferido = '',
}: {
  itens: ItemSacola[];
  modo?: 'checkout' | 'produto';
  /** Tamanho que a pessoa já escolheu na 2027: as antigas que o têm vêm primeiro. */
  tamanhoPreferido?: string;
}) {
  const { addItem } = useCartStore();
  const [ofertas, setOfertas] = useState<OfertaCombo[]>([]);
  const [escolha, setEscolha] = useState<Record<string, { modelo: string; tamanho: string }>>({});

  // Vagas de combo ainda livres: uma por camisa 2027, menos as antigas que já pegaram vaga.
  const vagas = useMemo(() => {
    const novas = itens.reduce((s, i) => s + (ehNova(i) ? i.quantity : 0), 0);
    const usadas = calcularCombo(itens).reduce((s, l) => s + l.unidades, 0);
    return novas - usadas;
  }, [itens]);

  // Na página do produto a sacola costuma estar vazia: a vaga é a camisa que ela está prestes
  // a levar, então a oferta aparece de todo jeito.
  const temVaga = modo === 'produto' ? true : vagas > 0;

  useEffect(() => {
    if (!temVaga || ofertas.length) return;
    let vivo = true;
    fetch('/api/combo-ofertas')
      .then((r) => r.json())
      .then((d) => {
        if (vivo && d?.ok && Array.isArray(d.ofertas)) setOfertas(d.ofertas);
      })
      .catch(() => undefined); // a oferta é extra: falhou, a página segue sem ela
    return () => {
      vivo = false;
    };
  }, [temVaga, ofertas.length]);

  const naSacola = useMemo(() => new Set(itens.map((i) => String(i.id))), [itens]);

  /** Tem o tamanho que a pessoa já escolheu, em algum modelo e com estoque? */
  const temPreferido = (o: OfertaCombo) =>
    !!tamanhoPreferido &&
    o.modelos.some((m) => m.tamanhos.some((t) => mesmoTamanho(t.tamanho, tamanhoPreferido)));

  // O combo só fecha se a antiga existir no tamanho da pessoa, e o estoque das antigas é
  // desigual. Então quem tem o tamanho dela aparece primeiro.
  const visiveis = useMemo(() => {
    const disponiveis = ofertas.filter((o) =>
      o.modelos.some((m) => m.tamanhos.some((t) => !naSacola.has(String(t.id))))
    );
    return [...disponiveis].sort((a, b) => Number(temPreferido(b)) - Number(temPreferido(a)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ofertas, naSacola, tamanhoPreferido]);

  if (!temVaga || !visiveis.length) return null;

  /** Modelo e tamanho em foco: o que a pessoa clicou ou, na falta, o tamanho que ela já escolheu. */
  function selecao(oferta: OfertaCombo) {
    const sel = escolha[oferta.nome];
    const modelo = oferta.modelos.find((m) => m.modelo === sel?.modelo) || oferta.modelos[0];
    if (sel?.tamanho) return { modelo, tamanho: sel.tamanho };
    const sugerido = modelo.tamanhos.find((t) => mesmoTamanho(t.tamanho, tamanhoPreferido));
    const unico = modelo.tamanhos.length === 1 && modelo.tamanhos[0].tamanho === 'Único';
    return { modelo, tamanho: sugerido?.tamanho || (unico ? 'Único' : '') };
  }

  function adicionar(oferta: OfertaCombo) {
    const { modelo, tamanho: nomeTamanho } = selecao(oferta);
    const tamanho = modelo.tamanhos.find((t) => t.tamanho === nomeTamanho);
    if (!tamanho) return;

    const temModelo = modelo.modelo !== 'Único';
    const temTamanho = tamanho.tamanho !== 'Único';
    addItem({
      id: tamanho.id,
      name: `${oferta.nome} (${[temModelo ? modelo.modelo : '', temTamanho ? tamanho.tamanho : '']
        .filter(Boolean)
        .join(' - ')})`.replace(' ()', ''),
      price: tamanho.preco, // preço cheio; o combo abate depois
      image: oferta.imagem,
      size: temModelo && temTamanho ? `${modelo.modelo} / ${tamanho.tamanho}` : tamanho.tamanho,
      quantity: 1,
    });
    setEscolha((e) => ({ ...e, [oferta.nome]: { modelo: modelo.modelo, tamanho: '' } }));
  }

  const noProduto = modo === 'produto';

  return (
    <div className={noProduto ? 'mt-6 rounded-lg border border-[#0B1B34]/15 bg-[#FAF7EF] p-5' : 'bg-white p-6 shadow-sm rounded-sm mt-6'}>
      <div className="mb-1 flex items-center gap-2">
        <span className="rounded bg-[#C8102E] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-white">
          {noProduto ? 'Leve junto' : 'Combo liberado'}
        </span>
        <h3 className="text-sm font-bold uppercase tracking-widest text-[#0B1B34]">
          Camisa de campeã por R$ {reais(PRECO_COMBO_ANTIGA)}
        </h3>
      </div>
      <p className="mb-5 text-xs text-gray-500">
        {noProduto ? (
          <>
            Levando esta camisa do Carnaval 2027, uma camisa de enredo campeã sai por R${' '}
            {reais(PRECO_COMBO_ANTIGA)} no lugar do preço cheio.
          </>
        ) : (
          <>
            Pela sua camisa do Carnaval 2027,{' '}
            {vagas === 1 ? 'mais uma camisa de enredo antiga sai' : `mais ${vagas} camisas de enredo antigas saem`} por
            R$ {reais(PRECO_COMBO_ANTIGA)} no lugar do preço cheio.
          </>
        )}{' '}
        O desconto entra sozinho — não precisa de cupom. E com duas camisas o frete sai grátis.
      </p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {visiveis.map((oferta) => {
          const { modelo: modeloAtual, tamanho: tamanhoAtual } = selecao(oferta);
          const economia = oferta.precoCheio - oferta.precoCombo;
          const casaComOTamanho = temPreferido(oferta);
          const estoqueDoTamanho = modeloAtual.tamanhos.find((t) => t.tamanho === tamanhoAtual);

          return (
            <article
              key={oferta.nome}
              className={`flex gap-3 rounded-lg border p-3 transition ${
                casaComOTamanho ? 'border-[#0B1B34]/40 bg-white' : 'border-gray-200 hover:border-[#0B1B34]/40'
              }`}
            >
              {oferta.imagem && (
                <Image
                  src={oferta.imagem}
                  width={72}
                  height={88}
                  unoptimized={!podeOtimizar(oferta.imagem)}
                  alt={oferta.nome}
                  className="h-22 w-18 shrink-0 bg-[#FAF7EF] object-contain p-1"
                />
              )}

              <div className="flex min-w-0 flex-1 flex-col">
                {casaComOTamanho && (
                  <span className="mb-1 w-fit rounded bg-[#0B1B34] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                    Tem no seu {tamanhoPreferido}
                  </span>
                )}

                <p className="line-clamp-2 text-xs font-bold uppercase leading-snug text-[#1E2233]">
                  {oferta.nome}
                </p>

                <p className="mt-1 text-sm font-bold text-[#1E2233]">
                  <span className="mr-2 text-xs font-normal text-gray-400 line-through">
                    R$ {reais(oferta.precoCheio)}
                  </span>
                  R$ {reais(oferta.precoCombo)}
                  {economia > 0 && (
                    <span className="ml-1 text-[10px] font-bold text-[#C8102E]">(-R$ {reais(economia)})</span>
                  )}
                </p>

                {oferta.modelos.length > 1 && (
                  <select
                    aria-label={`Modelo da ${oferta.nome}`}
                    value={modeloAtual.modelo}
                    onChange={(e) =>
                      setEscolha((x) => ({ ...x, [oferta.nome]: { modelo: e.target.value, tamanho: '' } }))
                    }
                    className="mt-2 w-full rounded border border-gray-300 px-2 py-1 text-xs"
                  >
                    {oferta.modelos.map((m) => (
                      <option key={m.modelo} value={m.modelo}>
                        {m.modelo}
                      </option>
                    ))}
                  </select>
                )}

                {modeloAtual.tamanhos.length > 1 || modeloAtual.tamanhos[0]?.tamanho !== 'Único' ? (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {modeloAtual.tamanhos.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setEscolha((x) => ({
                            ...x,
                            [oferta.nome]: { modelo: modeloAtual.modelo, tamanho: t.tamanho },
                          }))
                        }
                        aria-pressed={tamanhoAtual === t.tamanho}
                        className={`min-w-9 rounded border px-2 py-1 text-[11px] font-bold transition ${
                          tamanhoAtual === t.tamanho
                            ? 'border-[#0B1B34] bg-[#0B1B34] text-white'
                            : 'border-gray-300 text-gray-700 hover:border-[#0B1B34]'
                        }`}
                      >
                        {t.tamanho}
                      </button>
                    ))}
                  </div>
                ) : null}

                {/* A escassez aqui é real: há tamanhos com uma peça só. */}
                {estoqueDoTamanho && estoqueDoTamanho.estoque != null && estoqueDoTamanho.estoque <= 3 && (
                  <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-[#C8102E]">
                    {estoqueDoTamanho.estoque === 1
                      ? 'Última peça neste tamanho'
                      : `Restam ${estoqueDoTamanho.estoque} neste tamanho`}
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => adicionar(oferta)}
                  disabled={!tamanhoAtual}
                  className="mt-3 rounded-lg bg-[#C8102E] px-3 py-2 text-[11px] font-extrabold uppercase tracking-wide text-white transition hover:bg-[#a60d26] disabled:cursor-not-allowed disabled:bg-gray-300"
                >
                  {tamanhoAtual ? 'Adicionar ao combo' : 'Escolha o tamanho'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
