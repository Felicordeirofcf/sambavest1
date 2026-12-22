// Desconto do Pix. Durante a Black Friday não há desconto no Pix (o preço já é o da Black);
// fora dela, 10%. Usado pelo checkout no servidor (que é quem vale) e pelas telas.
import { faseBF } from './blackfridayPeriodo';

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
  // A Grande Rio 2027 (SKU GR27) ficou aqui enquanto custava R$ 99 de lancamento. Com todas as
  // camisas a R$ 149,90 (Felipe, 22/12/2026: "sim todas"), ela volta a ter os 10% do Pix.
  // Perfume: e item de bump promocional (R$ 44,90 junto com uma camisa; era R$ 49,90). Dar 10% em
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
