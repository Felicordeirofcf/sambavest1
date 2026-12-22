'use client';

// Escada das camisas atuais (lib/combo.ts): 1 por R$ 149,90, 2 por R$ 249,90, 3 por R$ 329,90.
// Só mostra o preço: quem abate é calcularCombo, na sacola e no servidor.
//
// - página do produto (modo="produto"): tabela dos três degraus, numa camisa 2027 ou Retrô;
// - checkout: "leve mais uma por R$ X" conforme o que já está na sacola.
import { useMemo, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { PRECO_CAMISA, PRECO_ESCADA_2, PRECO_ESCADA_3, escadaAtiva, proximoDegrau } from '../../lib/combo';
import { descontoPixAtual } from '../../lib/pix';

const reais = (v: number) => v.toFixed(2).replace('.', ',');

const semInscricao = () => () => undefined;

type ItemSacola = { name: string; price: number; quantity: number };

export default function EscadaAviso({
  modo = 'checkout',
  itens = [],
  escuro = false,
}: {
  modo?: 'checkout' | 'produto';
  itens?: ItemSacola[];
  escuro?: boolean;
}) {
  // A página do produto é gerada estática no build: a data só é conferida no navegador, depois
  // de hidratar (no servidor sai sempre sem o quadro), para não haver conflito de HTML.
  const ativa = useSyncExternalStore(semInscricao, () => escadaAtiva(), () => false);
  const degrau = useMemo(() => (modo === 'checkout' ? proximoDegrau(itens) : null), [modo, itens]);
  if (!ativa) return null;
  const pix = descontoPixAtual();

  if (modo === 'produto') {
    const linhas = [
      { qtd: 1, valor: PRECO_CAMISA },
      { qtd: 2, valor: PRECO_ESCADA_2 },
      { qtd: 3, valor: PRECO_ESCADA_3 },
    ];
    return (
      <div
        className={`mb-4 rounded-xl border p-3 ${
          escuro ? 'border-[#F4A024]/40 bg-white/5 text-white' : 'border-[#F4A024]/60 bg-[#FFF8EC] text-[#0B1B34]'
        }`}
      >
        <p className="text-xs font-black uppercase tracking-widest">Leve mais, pague menos</p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          {linhas.map((l) => (
            <div key={l.qtd} className={`rounded-lg py-2 ${escuro ? 'bg-white/10' : 'bg-white'}`}>
              <p className="text-[11px] font-semibold opacity-80">{l.qtd === 1 ? '1 camisa' : `${l.qtd} camisas`}</p>
              <p className="text-base font-black">R$ {reais(l.valor)}</p>
              {l.qtd > 1 && <p className="text-[10px] opacity-70">R$ {reais(l.valor / l.qtd)} cada</p>}
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] opacity-80">
          Vale para as camisas 2027 e a Retrô 80, pode misturar escolas e tamanhos.
          {pix > 0 && <> No Pix, mais {Math.round(pix * 100)}% de desconto.</>}
        </p>
      </div>
    );
  }

  // Só empurra até o pacote de 3; com 3 ou mais o próximo degrau volta a R$ 149,90.
  if (!degrau || degrau.naEscada < 1 || degrau.naEscada >= 3) return null;
  const total = degrau.naEscada + 1;
  return (
    <div className="mt-3 rounded-xl border border-[#F4A024]/60 bg-[#FFF8EC] p-3 text-[#0B1B34]">
      <p className="text-sm font-bold">
        Leve a {total}ª camisa por mais R$ {reais(degrau.proxima)}
      </p>
      <p className="mt-1 text-xs text-gray-600">
        {total === 2 ? `2 camisas saem por R$ ${reais(PRECO_ESCADA_2)}` : `3 camisas saem por R$ ${reais(PRECO_ESCADA_3)}`}. Vale
        para as camisas 2027 e a Retrô 80.{' '}
        <Link href="/categoria/todos" className="font-bold underline">
          Escolher outra camisa
        </Link>
      </p>
    </div>
  );
}
