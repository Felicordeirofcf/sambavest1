// Combo "1 camisa de enredo 2027 + 1 Clássica (enredo antigo) por R$ 199,90" e perfume
// por R$ 44,90 levando camisa.
//
// Regra unica, usada pelo servidor (que e quem cobra, app/api/checkout/route.ts) e pelas
// telas. Politica do Felipe (22/12/2026):
//   - todas as camisas a R$ 149,90 (o preco mora no WooCommerce: lib/automacao/precosCamisas.ts);
//   - 1 camisa 2027 + 1 camisa de enredo antigo (2026, 2025, 2024, 2023...) = R$ 199,90 as duas.
//     A Retro (Viradouro Retro 80 anos) NAO e "antiga": e linha a parte e fica fora do combo;
//   - perfume oficial Grande Rio por R$ 44,90 para quem leva camisa (um por camisa);
//   - desconto do Pix (10%) continua valendo em cima desses precos, combo incluido.
//     O perfume segue sem Pix (lib/pix.ts). O minimo do frete gratis conta o valor antes do Pix.
//
// Como o combo e cobrado: a camisa 2027 sai no preco dela e a antiga sai por
// PRECO_COMBO_ANTIGA = 199,90 - 149,90. Uma antiga por camisa 2027 levada.

/** Preco unico das camisas, definido pelo Felipe em 22/12/2026. */
export const PRECO_CAMISA = 149.9;

/** Preco das duas camisas do combo (2027 + enredo antigo). */
export const PRECO_COMBO_PAR = 199.9;

/** A camisa antiga dentro do combo: R$ 199,90 - R$ 149,90 = R$ 50,00. */
export const PRECO_COMBO_ANTIGA = Math.round((PRECO_COMBO_PAR - PRECO_CAMISA) * 100) / 100;

/** Perfume oficial da Grande Rio levado junto com uma camisa (qualquer uma): R$ 44,90 (Felipe, 22/12/2026). Avulso: R$ 69,90. */
export const PRECO_COMBO_PERFUME = 44.9;

/** O nome do produto carrega o ano do enredo; e o unico dado que a sacola guarda alem de id e preco. */
const RE_NOVA = /\b2027\b/;
/** Enredos de 2000 a 2026. */
const RE_ANTIGA = /\b20(0\d|1\d|2[0-6])\b/;
const RE_PERFUME = /perfume|col[oô]nia/i;
const RE_RETRO = /retr[oô]/i;

export type ItemCombo = {
  name?: string | null;
  price: number;
  quantity: number;
};

export function ehPerfume(item: { name?: string | null }): boolean {
  return RE_PERFUME.test(item.name || '');
}

function ehRetroItem(item: { name?: string | null }): boolean {
  return RE_RETRO.test(item.name || '');
}

export function ehNova(item: { name?: string | null }): boolean {
  return RE_NOVA.test(item.name || '') && !ehPerfume(item);
}

/** Camisa de enredo de ano anterior. A Retro nao conta, mesmo que o nome traga um ano. */
export function ehAntiga(item: { name?: string | null }): boolean {
  const nome = item.name || '';
  return RE_ANTIGA.test(nome) && !RE_NOVA.test(nome) && !ehPerfume(item) && !ehRetroItem(item);
}

/** Qualquer camisa (tudo o que nao e perfume): libera o perfume a R$ 29,90. */
export function ehCamisa(item: { name?: string | null }): boolean {
  return !!(item.name || '').trim() && !ehPerfume(item);
}

export type LinhaCombo = {
  /** Quantas unidades daquela linha entram no preco de combo. */
  unidades: number;
  /** Preco unitario cobrado nessas unidades (antes do Pix). */
  preco: number;
};

/**
 * Para cada item da sacola, quantas unidades entram no combo e por quanto.
 * Devolve um array na mesma ordem dos itens recebidos.
 */
export function calcularCombo(itens: ItemCombo[]): LinhaCombo[] {
  const contar = (f: (i: ItemCombo) => boolean) => itens.reduce((s, i) => s + (f(i) ? i.quantity : 0), 0);
  const novas = contar(ehNova);
  const camisas = contar(ehCamisa);
  const linhas: LinhaCombo[] = itens.map((item) => ({ unidades: 0, preco: item.price }));

  /**
   * Preenche as vagas de um tipo de item; nada acontece se nao houver vaga.
   * Cada tipo tem a SUA cota: antiga = uma por camisa 2027; perfume = um por camisa levada.
   * A trava `item.price > precoCombo` impede o "combo" de sair mais caro que o avulso.
   */
  const preencher = (elegivel: (item: ItemCombo) => boolean, precoCombo: number, cota: number) => {
    let vagas = cota;
    itens.forEach((item, i) => {
      if (vagas <= 0) return;
      if (!elegivel(item) || !(item.price > precoCombo)) return;
      const unidades = Math.min(vagas, item.quantity);
      vagas -= unidades;
      linhas[i] = { unidades, preco: precoCombo };
    });
  };

  preencher(ehAntiga, PRECO_COMBO_ANTIGA, novas);
  preencher(ehPerfume, PRECO_COMBO_PERFUME, camisas);

  return linhas;
}

/** Vagas de combo ainda livres na sacola, por tipo (para as ofertas do checkout). */
export function vagasCombo(itens: ItemCombo[]): { antiga: number; perfume: number } {
  const linhas = calcularCombo(itens);
  const soma = (f: (i: ItemCombo) => boolean) => itens.reduce((s, i) => s + (f(i) ? i.quantity : 0), 0);
  const usadas = (f: (i: ItemCombo) => boolean) =>
    linhas.reduce((s, l, i) => s + (f(itens[i]) ? l.unidades : 0), 0);
  return {
    antiga: soma(ehNova) - usadas(ehAntiga),
    perfume: soma(ehCamisa) - usadas(ehPerfume),
  };
}

/** Quanto a sacola inteira economiza com o combo (sem contar Pix nem frete). */
export function economiaCombo(itens: ItemCombo[]): number {
  return calcularCombo(itens).reduce(
    (s, linha, i) => s + linha.unidades * (itens[i].price - linha.preco),
    0
  );
}
