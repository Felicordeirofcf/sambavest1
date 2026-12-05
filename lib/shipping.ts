// Configuração de Tipagem e Integração de Frete (Melhor Envio / Sistema)

/** Frete grátis a partir deste subtotal de produtos (a opção mais barata sai grátis). */
export const FREE_SHIPPING_THRESHOLD = 200;

/** Camisa Retrô: a margem aguenta o frete, então sai com frete grátis mesmo sozinha. */
export const ehRetro = (nome?: string) => /retr[oô]/i.test(nome || '');

/**
 * Regra única do frete grátis (site, checkout e servidor): R$ 200+ em produtos, ou pelo menos
 * uma camisa Retrô na sacola (nomes dos itens).
 *
 * Até 05/12 valia também "2 camisas ou mais", a qualquer valor. Saiu porque o frete grátis
 * comia a margem justamente nos pedidos de duas peças mais baratas — o combo de R$ 158,90, por
 * exemplo, rendia menos que vender uma camisa sozinha.
 *
 * `pecas` continua no argumento porque as telas ainda passam, e para não quebrar chamada antiga.
 */
export function ganhaFreteGratis(subtotal: number, _pecas: number, nomes: string[] = []): boolean {
  return subtotal >= FREE_SHIPPING_THRESHOLD || nomes.some(ehRetro);
}

/** Quanto falta para o frete grátis; 0 quando já ganhou. */
export function faltaParaFreteGratis(subtotal: number, nomes: string[] = []): number {
  if (nomes.some(ehRetro)) return 0;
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