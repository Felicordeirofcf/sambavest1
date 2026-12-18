// Configuração de Tipagem e Integração de Frete (Melhor Envio / Sistema)

/** Frete grátis a partir deste subtotal de produtos (a opção mais barata sai grátis). */
export const FREE_SHIPPING_THRESHOLD = 198;

/** Texto do frete grátis para a loja (vale a partir do valor, inclusive). */
export const TEXTO_FRETE_GRATIS = `Frete grátis a partir de R$ ${FREE_SHIPPING_THRESHOLD}`;

/** Camisa Retrô: a margem aguenta o frete, então sai com frete grátis mesmo sozinha. */
export const ehRetro = (nome?: string) => /retr[oô]/i.test(nome || '');

/**
 * Itens que NÃO somam para o mínimo do frete grátis.
 *
 * O perfume é bump promocional: a margem dele (R$ 29,90 cheio, R$ 9,90 a R$ 49,90) não paga
 * um frete de R$ 19 a R$ 21. Quando ele contava para o mínimo, era justamente ele que
 * empurrava o pedido para dentro da faixa gratuita e o bump passava a dar prejuízo — duas
 * camisas Grande Rio (R$ 198) + perfume rendiam R$ 12 a MENOS que as duas camisas sozinhas.
 * Fora da base, o cliente segue vendo o mesmo preço e o mesmo aviso de frete grátis.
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
 * Regra única do frete grátis (site, checkout e servidor): R$ 198+ em produtos (era R$ 200 até 18/12/2026, quando duas Grande Rio de R$ 99 passaram a
 * ganhar), ou pelo menos
 * uma camisa Retrô na sacola (nomes dos itens).
 *
 * Até 05/12 valia também "2 camisas ou mais", a qualquer valor. Saiu porque o frete grátis
 * comia a margem justamente nos pedidos de duas peças mais baratas — o combo de R$ 158,90, por
 * exemplo, rendia menos que vender uma camisa sozinha.
 *
 * `pecas` continua no argumento porque as telas ainda passam, e para não quebrar chamada antiga.
 */
export function ganhaFreteGratis(
  subtotal: number,
  _pecas: number,
  nomes: string[] = [],
  limite: number = FREE_SHIPPING_THRESHOLD
): boolean {
  return subtotal >= limite || nomes.some(ehRetro);
}

/** Quanto falta para o frete grátis; 0 quando já ganhou. */
export function faltaParaFreteGratis(subtotal: number, nomes: string[] = [], limite: number = FREE_SHIPPING_THRESHOLD): number {
  if (nomes.some(ehRetro)) return 0;
  return Math.max(0, limite - subtotal);
}

/**
 * Limite em vigor pode vir da configuração da loja (aprovada na Central de aprovações,
 * lib/configLoja.ts). FREE_SHIPPING_THRESHOLD é o valor padrão, usado quando não há
 * configuração salva ou quando a leitura falha. Fora da faixa abaixo, o valor é ignorado.
 */
export const LIMITE_FRETE_MIN = 100;
export const LIMITE_FRETE_MAX = 400;
export function limiteFreteValido(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= LIMITE_FRETE_MIN && v <= LIMITE_FRETE_MAX;
}
export const textoFreteGratis = (limite: number) => `Frete grátis a partir de R$ ${formatarLimite(limite)}`;
/** R$ 198 ou R$ 198,50 (sem centavos quando é inteiro). */
export function formatarLimite(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ',');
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