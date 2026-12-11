// Desconto do Pix. Durante a Black Friday não há desconto no Pix (o preço já é o da Black);
// fora dela, 10%. Usado pelo checkout no servidor (que é quem vale) e pelas telas.
import { faseBF } from './blackfridayPeriodo';
import { freteGratisNaPeca } from './shipping';

export const DESCONTO_PIX_PADRAO = 0.1;

export function descontoPixAtual(agora = Date.now()): number {
  return faseBF(agora) === 'durante' ? 0 : DESCONTO_PIX_PADRAO;
}

/**
 * Produtos que nao entram no desconto do Pix, porque o preco anunciado ja e promocional.
 * Casa pelo SKU (no servidor, que e quem cobra) ou pelo nome (nas telas, onde o SKU
 * nem sempre esta disponivel --- a sacola guarda so id, nome, preco e tamanho).
 */
export const SEM_DESCONTO_PIX: { sku: string; nome: RegExp }[] = [
  { sku: 'GR27', nome: /grande\s*rio/i },
  // Perfume: e item de bump promocional (R$ 49,90 junto com uma camisa 2027). Dar 10% em
  // cima disso deixava R$ 4,01 liquidos. Ate 08/12 ele ficava de fora so nas telas (casava
  // pelo nome "GRANDE RIO") e o servidor cobrava 10% a menos pelo SKU GR-PERFUME-100 --- o
  // cliente nao via desconto nenhum e a loja pagava por ele assim mesmo.
  { sku: 'GR-PERFUME-100', nome: /perfume|col[oô]nia/i },
];

export function ficaDeForaDoPix(item: { sku?: string | null; name?: string | null }): boolean {
  const sku = (item.sku || '').toUpperCase();
  const nome = item.name || '';
  // O nome vale mesmo quando ha SKU: antes era `!sku && ...`, e um produto cujo SKU nao
  // estivesse na lista (o perfume) passava no servidor e nao passava na tela.
  // Desde 11/12 a Beija-Flor 2027, a Viradouro 2027 e a Retrô saem por R$ 150 com frete
  // grátis, e esse é o preço final: sem desconto no Pix.
  if (freteGratisNaPeca(nome)) return true;
  return SEM_DESCONTO_PIX.some(
    (r) => (sku && (sku === r.sku || sku.startsWith(r.sku + '-'))) || r.nome.test(nome)
  );
}

/** Desconto do Pix para um item especifico. 0 para os produtos da lista acima. */
export function descontoPixItem(
  item: { sku?: string | null; name?: string | null },
  agora = Date.now()
): number {
  return ficaDeForaDoPix(item) ? 0 : descontoPixAtual(agora);
}
