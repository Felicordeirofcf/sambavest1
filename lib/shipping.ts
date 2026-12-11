// Configuração de Tipagem e Integração de Frete (Melhor Envio / Sistema)

/** Frete grátis a partir deste subtotal de produtos (a opção mais barata sai grátis). */
export const FREE_SHIPPING_THRESHOLD = 200;

/** Camisa Retrô: a margem aguenta o frete, então sai com frete grátis mesmo sozinha. */
export const ehRetro = (nome?: string) => /retr[oô]/i.test(nome || '');

const semAcento = (nome?: string | null) =>
  (nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Camisas de enredo 2027 da Beija-Flor e da Viradouro: frete grátis mesmo sozinhas, desde 11/12,
 * a R$ 150 sem desconto no Pix (lib/pix.ts). Com custo de R$ 45 e frete médio de R$ 18, sobram
 * cerca de R$ 78 antes do anúncio. A Grande Rio (R$ 99) fica de fora: o frete comeria quase toda a margem.
 * A Viradouro 2027 pode vir só como "Griô" no nome, sem o ano; as antigas têm 2025/2026.
 */
export function ehEnredo2027FreteGratis(nome?: string | null): boolean {
  const n = semAcento(nome);
  if (n.includes('beija') && n.includes('2027')) return true;
  return n.includes('viradouro') && (n.includes('2027') || /\bgrio\b/.test(n)) && !/2025|2026/.test(n);
}

/** Peça que sai com frete grátis mesmo sozinha na sacola. */
export const freteGratisNaPeca = (nome?: string | null) =>
  ehRetro(nome || '') || ehEnredo2027FreteGratis(nome);

/**
 * Itens que NÃO somam para o mínimo do frete grátis.
 *
 * O perfume é bump promocional: a margem dele (R$ 29,90 cheio, R$ 9,90 a R$ 49,90) não paga
 * um frete de R$ 19 a R$ 21. Quando ele contava para os R$ 200, era justamente ele que
 * empurrava o pedido para dentro da faixa gratuita e o bump passava a dar prejuízo — duas
 * camisas Grande Rio (R$ 198) + perfume rendiam R$ 12 a MENOS que as duas camisas sozinhas.
 * Fora da base, o cliente segue vendo o mesmo preço e o mesmo "frete grátis acima de R$ 200".
 */
export const contaParaMinimoFrete = (nome?: string | null) => !/perfume|col[oô]nia/i.test(nome || '');

/** Subtotal que vale para o mínimo do frete grátis (ignora os itens acima). */
export function subtotalFreteGratis(
  itens: { name?: string | null; price: number; quantity: number }[]
): number {
  return itens.reduce(
    (s, i) => s + (contaParaMinimoFrete(i.name) ? i.price * i.quantity : 0),
    0
  );
}

/**
 * Regra única do frete grátis (site, checkout e servidor): R$ 200+ em produtos, ou pelo menos
 * uma camisa Retrô, Beija-Flor 2027 ou Viradouro 2027 na sacola (nomes dos itens).
 *
 * Até 05/12 valia também "2 camisas ou mais", a qualquer valor. Saiu porque o frete grátis
 * comia a margem justamente nos pedidos de duas peças mais baratas — o combo de R$ 158,90, por
 * exemplo, rendia menos que vender uma camisa sozinha.
 *
 * `pecas` continua no argumento porque as telas ainda passam, e para não quebrar chamada antiga.
 */
export function ganhaFreteGratis(subtotal: number, _pecas: number, nomes: string[] = []): boolean {
  return subtotal >= FREE_SHIPPING_THRESHOLD || nomes.some(freteGratisNaPeca);
}

/** Quanto falta para o frete grátis; 0 quando já ganhou. */
export function faltaParaFreteGratis(subtotal: number, nomes: string[] = []): number {
  if (nomes.some(freteGratisNaPeca)) return 0;
  return Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
}

export type ShippingQuote = {
  id: number | string;
  name: string;
  price: number;
  delivery_time: number;
  minDays: number;
  maxDays: number;
  region: string;
  company_picture?: string;
  /** Preço da cotação antes de aplicar o frete grátis (para recalcular se o subtotal mudar). */
  originalPrice?: number;
  /** CEP usado nesta cotação. */
  cep?: string;
  /** Opção mais barata: é a que fica grátis acima do valor mínimo. */
  maisBarato?: boolean;
};

/**
 * Valida se um CEP possui 8 dígitos numéricos válidos (com ou sem hífen).
 */
export function isValidCep(cep: string): boolean {
  if (!cep) return false;
  return /^\d{5}-?\d{3}$/.test(cep.trim());
}

/**
 * Função utilitária para calcular frete via API interna do Melhor Envio / Next.js
 */
async function fetchMelhorEnvioQuotes(cep: string, items: any[]): Promise<ShippingQuote[]> {
  try {
    const response = await fetch('/api/shipping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cep, items }),
    });

    const data = await response.json();

    if (data.success && data.quotes && data.quotes.length > 0) {
      return data.quotes.map((q: any) => ({
        id: q.id,
        name: q.name,
        price: Number(q.price),
        delivery_time: q.delivery_time,
        minDays: q.delivery_time,
        maxDays: q.delivery_time + 2, // Margem de segurança de dias úteis
        region: 'Nacional',
        company_picture: q.company_picture
      }));
    }
    return [];
  } catch (error) {
    console.error('Erro ao buscar cotações de frete:', error);
    return [];
  }
}