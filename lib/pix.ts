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
  { sku: 'GR27', nome: /grande\s*rio/i },
];

export function ficaDeForaDoPix(item: { sku?: string | null; name?: string | null }): boolean {
  const sku = (item.sku || '').toUpperCase();
  const nome = item.name || '';
  return SEM_DESCONTO_PIX.some(
    (r) => (sku && (sku === r.sku || sku.startsWith(r.sku + '-'))) || (!sku && r.nome.test(nome))
  );
}

/** Desconto do Pix para um item especifico. 0 para os produtos da lista acima. */
export function descontoPixItem(
  item: { sku?: string | null; name?: string | null },
  agora = Date.now()
): number {
  return ficaDeForaDoPix(item) ? 0 : descontoPixAtual(agora);
}
