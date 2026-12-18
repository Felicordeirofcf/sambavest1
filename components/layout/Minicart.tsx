'use client';

import { useEffect } from 'react';
import { useCartStore } from '../../store/cartStore';
import Link from 'next/link';
import Image from 'next/image';
import { podeOtimizar } from '../../lib/imagem';
import { faltaParaFreteGratis, ganhaFreteGratis, subtotalFreteGratis } from '../../lib/shipping';
import { useLimiteFrete } from '../frete/LimiteFrete';

export default function Minicart() {
  const limiteFrete = useLimiteFrete();
  const { items, isOpen, closeCart, removeItem, alterarQuantidade } = useCartStore();

  const subtotal = items.reduce((acc, item) => acc + (item.price * item.quantity), 0);
  const pecas = items.reduce((acc, item) => acc + item.quantity, 0);

  // Ao abrir a sacola, confere o preço atual de cada item (promoção que começou ou acabou)
  useEffect(() => {
    if (!isOpen) return;
    const atuais = useCartStore.getState().items;
    if (atuais.length === 0) return;
    let cancelado = false;
    fetch('/api/carrinho', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: atuais.map((i) => i.id) }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelado || !data?.success) return;
        const precos: Record<string, number> = {};
        for (const item of atuais) {
          const info = data.itens?.[String(item.id)];
          if (info?.disponivel && Math.abs(info.preco - item.price) > 0.009) precos[String(item.id)] = info.preco;
        }
        if (Object.keys(precos).length) useCartStore.getState().atualizarPrecos(precos);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div data-area="sacola" className="fixed inset-0 z-[60] overflow-hidden">
      <div className="absolute inset-0 bg-black/50 transition-opacity" onClick={closeCart} />

      <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white shadow-xl flex flex-col">
          <div className="flex items-center justify-between px-6 py-4 border-b">
            <h2 className="font-heading text-lg font-bold uppercase tracking-widest text-[#0B1B34]">Sua Sacola</h2>
            <button onClick={closeCart} aria-label="Fechar sacola" className="text-gray-400 hover:text-gray-600 text-xl font-bold">&times;</button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {items.length === 0 ? (
              <p className="text-center text-gray-500 py-12 text-sm uppercase tracking-wider">Sua sacola está vazia</p>
            ) : (
              items.map((item) => (
                <div key={`${item.id}-${item.size}`} className="flex gap-4 py-4 border-b last:border-0">
                  <Image src={item.image} width={64} height={80} unoptimized={!podeOtimizar(item.image)} alt={item.name} className="w-16 h-20 object-contain bg-[#FAF7EF] p-1" />
                  <div className="flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex justify-between">
                        <h4 className="text-xs font-bold uppercase text-[#1E2233]">{item.name}</h4>
                        <button onClick={() => removeItem(item.id, item.size)} className="text-[10px] text-red-500 hover:underline">Remover</button>
                      </div>
                      <p className="text-[11px] text-gray-500 mt-1">Tam: {item.size}</p>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <div className="flex items-center rounded-lg border border-gray-300">
                        <button
                          type="button"
                          onClick={() => alterarQuantidade(item.id, item.size, -1)}
                          aria-label={item.quantity === 1 ? 'Tirar da sacola' : 'Diminuir quantidade'}
                          className="h-8 w-8 text-base font-bold text-[#0B1B34] hover:bg-gray-100"
                        >
                          −
                        </button>
                        <span className="min-w-[28px] text-center text-xs font-bold text-[#0B1B34]" aria-live="polite">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => alterarQuantidade(item.id, item.size, 1)}
                          disabled={item.quantity >= 10}
                          aria-label="Aumentar quantidade"
                          className="h-8 w-8 text-base font-bold text-[#0B1B34] hover:bg-gray-100 disabled:opacity-30"
                        >
                          +
                        </button>
                      </div>
                      <p className="text-xs font-bold text-[#1E2233]">R$ {(item.price * item.quantity).toFixed(2).replace('.', ',')}</p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {items.length > 0 && (
            <div className="border-t p-6 bg-[#FAF7EF] space-y-4">
              <div className="flex justify-between text-sm font-bold text-[#1E2233]">
                <span>Subtotal</span>
                <span>R$ {subtotal.toFixed(2).replace('.', ',')}</span>
              </div>
              {ganhaFreteGratis(subtotalFreteGratis(items), pecas, items.map((i) => i.name), limiteFrete) ? (
                <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
                  ✅ Você ganhou FRETE GRÁTIS (a opção mais barata, no checkout)
                </p>
              ) : (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 ring-1 ring-amber-200">
                  🎁 Faltam R$ {faltaParaFreteGratis(subtotalFreteGratis(items), items.map((i) => i.name), limiteFrete).toFixed(2).replace('.', ',')} para ganhar FRETE GRÁTIS
                </p>
              )}

              {/* Botão que direciona para a página completa de checkout/endereço */}
              <Link
                href="/checkout"
                // O "Iniciar finalização" do pixel dispara na própria página do checkout
                onClick={closeCart}
                className="block w-full py-4 bg-[#C9A227] text-[#0B1B34] text-center font-bold uppercase tracking-widest text-xs hover:bg-[#0B1B34] hover:text-white transition-colors shadow-md"
              >
                Ir para o Checkout
              </Link>

              <button
                onClick={() => {
                  closeCart();
                  // Na página de um produto, "continuar comprando" leva à vitrine para escolher outra camisa
                  if (window.location.pathname.startsWith('/produto/')) window.location.assign('/categoria/todos');
                }}
                className="block w-full text-center text-[10px] text-gray-500 uppercase tracking-widest hover:text-[#0B1B34] underline"
              >
                Continuar Comprando
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}