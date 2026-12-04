// Combo "Leve a nova + leve uma antiga mais barata".
//
// Regra unica, usada pelo servidor (que e quem cobra, app/api/checkout/route.ts) e
// pelas telas: levando uma camisa de enredo 2027, cada camisa de enredo antiga
// (2025/2026) da sacola sai por PRECO_COMBO_ANTIGA --- uma antiga por 2027 levada.
//
// O preco do combo ja e promocional, entao a unidade que entra no combo NAO acumula
// o desconto do Pix. As unidades que sobram (sem vaga de combo) seguem no preco cheio
// e continuam com o Pix normalmente.

export const PRECO_COMBO_ANTIGA = 59.9;

/** O nome do produto carrega o ano do enredo; e o unico dado que a sacola guarda alem de id e preco. */
const RE_NOVA = /\b2027\b/;
const RE_ANTIGA = /\b20(25|26)\b/;

export type ItemCombo = {
  name?: string | null;
  price: number;
  quantity: number;
};

export function ehNova(item: { name?: string | null }): boolean {
  return RE_NOVA.test(item.name || '');
}

export function ehAntiga(item: { name?: string | null }): boolean {
  return RE_ANTIGA.test(item.name || '');
}

export type LinhaCombo = {
  /** Quantas unidades daquela linha entram no preco de combo. */
  unidades: number;
  /** Preco unitario cobrado nessas unidades. */
  preco: number;
};

/**
 * Para cada item da sacola, quantas unidades entram no combo e por quanto.
 * Devolve um array na mesma ordem dos itens recebidos.
 */
export function calcularCombo(itens: ItemCombo[]): LinhaCombo[] {
  let vagas = itens.reduce((s, i) => s + (ehNova(i) ? i.quantity : 0), 0);

  return itens.map((item) => {
    const vale = ehAntiga(item) && !ehNova(item) && item.price > PRECO_COMBO_ANTIGA;
    if (!vale || vagas <= 0) return { unidades: 0, preco: item.price };
    const unidades = Math.min(vagas, item.quantity);
    vagas -= unidades;
    return { unidades, preco: PRECO_COMBO_ANTIGA };
  });
}

/** Quanto a sacola inteira economiza com o combo (sem contar Pix nem frete). */
export function economiaCombo(itens: ItemCombo[]): number {
  return calcularCombo(itens).reduce(
    (s, linha, i) => s + linha.unidades * (itens[i].price - linha.preco),
    0
  );
}
