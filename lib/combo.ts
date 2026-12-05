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

/**
 * Perfume oficial da Grande Rio levado junto com uma camisa de 2027. Preco cheio R$ 99
 * (o mesmo da loja oficial da escola), R$ 79,90 dentro do combo.
 */
export const PRECO_COMBO_PERFUME = 79.9;

/** O nome do produto carrega o ano do enredo; e o unico dado que a sacola guarda alem de id e preco. */
const RE_NOVA = /\b2027\b/;
const RE_ANTIGA = /\b20(25|26)\b/;
const RE_PERFUME = /perfume|col[oô]nia/i;

export type ItemCombo = {
  name?: string | null;
  price: number;
  quantity: number;
};

export function ehNova(item: { name?: string | null }): boolean {
  return RE_NOVA.test(item.name || '');
}

export function ehAntiga(item: { name?: string | null }): boolean {
  return RE_ANTIGA.test(item.name || '') && !ehPerfume(item);
}

export function ehPerfume(item: { name?: string | null }): boolean {
  return RE_PERFUME.test(item.name || '');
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
  const linhas: LinhaCombo[] = itens.map((item) => ({ unidades: 0, preco: item.price }));

  /** Preenche as vagas com um tipo de item; nada acontece se nao houver vaga. */
  const preencher = (
    elegivel: (item: ItemCombo) => boolean,
    precoCombo: number
  ) => {
    itens.forEach((item, i) => {
      if (vagas <= 0 || ehNova(item)) return;
      if (!elegivel(item) || !(item.price > precoCombo)) return;
      const unidades = Math.min(vagas, item.quantity);
      vagas -= unidades;
      linhas[i] = { unidades, preco: precoCombo };
    });
  };

  // As antigas primeiro: economizam mais por vaga (R$ 40 contra R$ 19,10 do perfume), entao,
  // com os dois na sacola, quem fica com a vaga e quem da o maior desconto ao cliente.
  preencher(ehAntiga, PRECO_COMBO_ANTIGA);
  preencher(ehPerfume, PRECO_COMBO_PERFUME);

  return linhas;
}

/** Quanto a sacola inteira economiza com o combo (sem contar Pix nem frete). */
export function economiaCombo(itens: ItemCombo[]): number {
  return calcularCombo(itens).reduce(
    (s, linha, i) => s + linha.unidades * (itens[i].price - linha.preco),
    0
  );
}
