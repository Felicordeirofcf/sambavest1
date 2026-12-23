/**
 * Prova social da página da camisa (diagnóstico de 23/12/2026: só 2 a 3 de cada 100 que abrem
 * a camisa põem na sacola). Só números reais do WooCommerce: total de vendas do produto
 * (`total_sales`) e avaliações aprovadas. Nunca inventar número (regra do dono).
 */

/** Abaixo disso o número mais atrapalha do que ajuda, então não aparece. */
export const MINIMO_VENDIDAS = 10;

/**
 * "Mais de 20 vendidas" para 29: arredonda para baixo (dezenas até 100, centenas depois),
 * então a frase é sempre verdadeira. Devolve null quando não deve aparecer.
 */
export function textoVendidas(totalVendas: unknown): string | null {
  const n = Math.floor(Number(totalVendas));
  if (!Number.isFinite(n) || n < MINIMO_VENDIDAS) return null;
  const passo = n >= 100 ? 100 : 10;
  const base = Math.floor(n / passo) * passo;
  return `Mais de ${base.toLocaleString('pt-BR')} vendidas`;
}

export type Avaliacao = { id: number; nome: string; nota: number; texto: string; data: string; compraConfirmada: boolean };

const semHtml = (t: string) =>
  String(t || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#8217;|&rsquo;/g, '’')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** Só o primeiro nome e a inicial do sobrenome ("Maria S."): não expor o nome completo do cliente. */
export function nomeCurto(nome: string): string {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'Cliente';
  const primeiro = partes[0].charAt(0).toUpperCase() + partes[0].slice(1).toLowerCase();
  return partes.length > 1 ? `${primeiro} ${partes[partes.length - 1].charAt(0).toUpperCase()}.` : primeiro;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Converte as avaliações da API do WooCommerce (/products/reviews), só as aprovadas e com texto. */
export function avaliacoesDoWoo(lista: unknown): Avaliacao[] {
  if (!Array.isArray(lista)) return [];
  return lista
    .filter((r: any) => r && (r.status === undefined || r.status === 'approved'))
    .map((r: any) => ({
      id: Number(r.id),
      nome: nomeCurto(r.reviewer),
      nota: Math.max(0, Math.min(5, Math.round(Number(r.rating) || 0))),
      texto: semHtml(r.review).slice(0, 400),
      data: String(r.date_created || ''),
      compraConfirmada: Boolean(r.verified),
    }))
    .filter((r) => r.texto.length > 0 && r.nota > 0);
}

/** Nota média com uma casa ("4,8"), ou null sem avaliações. */
export function notaMedia(media: unknown, quantidade: unknown): string | null {
  const q = Number(quantidade);
  const m = Number(media);
  if (!(q > 0) || !(m > 0)) return null;
  return m.toFixed(1).replace('.', ',');
}
