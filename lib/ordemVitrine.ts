/**
 * Ordem da vitrine "Carnaval 2027" da página inicial (Felipe, 22/12/2026):
 * o perfume vai para o fim da grade e as camisas mantêm a ordem que vem do WooCommerce.
 */
const ehPerfume = (p: { name?: string | null; slug?: string | null }) =>
  /perfume|col[oô]nia/i.test(`${p.name || ''} ${p.slug || ''}`);

export function perfumeNoFim<T extends { name?: string | null; slug?: string | null }>(lista: T[]): T[] {
  return [...lista.filter((p) => !ehPerfume(p)), ...lista.filter(ehPerfume)];
}
