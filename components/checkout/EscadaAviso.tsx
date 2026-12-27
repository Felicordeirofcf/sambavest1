'use client';

// Escada das camisas atuais (lib/combo.ts): 1 por R$ 149,90, 2 por R$ 249,90, 3 por R$ 329,90.
// Só mostra o preço: quem abate é calcularCombo, na sacola e no servidor.
//
// - página do produto (modo="produto"): tabela dos três degraus, numa camisa 2027 ou Retrô;
// - checkout: "leve mais uma por R$ X" conforme o que já está na sacola.
import { useMemo, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { PRECO_CAMISA, PRECO_ESCADA_2, PRECO_ESCADA_3, escadaAtiva, precoEscada as precoEscadaAtual, proximoDegrau, precoPixCombo3 } from '../../lib/combo';
import { descontoPixAtual } from '../../lib/pix';

const reais = (v: number) => v.toFixed(2).replace('.', ',');
const r2 = (v: number) => Math.round(v * 100) / 100;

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
    const economia3 = r2(3 * PRECO_CAMISA - PRECO_ESCADA_3);
    const economia2 = r2(2 * PRECO_CAMISA - PRECO_ESCADA_2);
    return (
      <div
        className={`mb-4 overflow-hidden rounded-2xl border-2 ${
          escuro ? 'border-[#F4A024] bg-white/5 text-white' : 'border-[#F4A024] bg-[#FFF8EC] text-[#0B1B34]'
        }`}
      >
        {/* O pacote de 3 vem primeiro e maior: é a oferta que mais esvazia o estoque. */}
        <div className="flex items-center justify-between gap-3 bg-[#F4A024] px-4 py-3 text-[#0B1B34]">
          <div>
            <p className="text-[11px] font-black uppercase tracking-widest">Leve 3 e economize R$ {reais(economia3)}</p>
            <p className="text-2xl font-black leading-tight">3 camisas por R$ {reais(PRECO_ESCADA_3)}</p>
            <p className="text-xs font-bold">R$ {reais(PRECO_ESCADA_3 / 3)} cada{pix > 0 && <> · no Pix R$ {reais(precoPixCombo3(pix))}</>}</p>
          </div>
          <span className="shrink-0 rounded-full bg-[#0B1B34] px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#F4A024]">
            Melhor preço
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 px-4 py-3 text-center">
          <div className={`rounded-lg py-2 ${escuro ? 'bg-white/10' : 'bg-white'}`}>
            <p className="text-[11px] font-semibold opacity-80">2 camisas</p>
            <p className="text-base font-black">R$ {reais(PRECO_ESCADA_2)}</p>
            <p className="text-[10px] opacity-70">economize R$ {reais(economia2)}</p>
          </div>
          <div className={`rounded-lg py-2 ${escuro ? 'bg-white/10' : 'bg-white'}`}>
            <p className="text-[11px] font-semibold opacity-80">1 camisa</p>
            <p className="text-base font-black">R$ {reais(PRECO_CAMISA)}</p>
            <p className="text-[10px] opacity-70">preço normal</p>
          </div>
        </div>
        <p className="px-4 pb-3 text-[11px] opacity-80">
          Vale para as camisas 2027 e a Retrô 80: misture escolas e tamanhos, o desconto entra sozinho na sacola.
          Escolha esta e toque em &quot;Adicionar e escolher outra camisa&quot;.
        </p>
      </div>
    );
  }

  // Só empurra até o pacote de 3; com 3 ou mais o próximo degrau volta a R$ 149,90.
  if (!degrau || degrau.naEscada < 1 || degrau.naEscada >= 3) return null;
  const faltam = 3 - degrau.naEscada;
  const aMais = r2(PRECO_ESCADA_3 - precoEscadaAtual(degrau.naEscada));
  return (
    <div className="mt-3 rounded-xl border-2 border-[#F4A024] bg-[#FFF8EC] p-3 text-[#0B1B34]">
      <p className="text-sm font-black">
        {faltam === 2
          ? `Leve mais 2 e pague R$ ${reais(PRECO_ESCADA_3)} nas 3 camisas`
          : `Leve a 3ª camisa por mais R$ ${reais(aMais)}`}
      </p>
      <p className="mt-1 text-xs text-gray-700">
        Sai R$ {reais(PRECO_ESCADA_3 / 3)} cada, só R$ {reais(aMais)} a mais
        {faltam === 2 && <> (ou leve só mais 1: as 2 por R$ {reais(PRECO_ESCADA_2)})</>}. Vale para as camisas 2027 e a
        Retrô 80.{' '}
        <Link href="/categoria/todos" className="font-bold underline">
          Escolher mais camisas
        </Link>
      </p>
    </div>
  );
}
