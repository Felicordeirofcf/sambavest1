// Despesas da empresa lançadas à mão no painel (funcionário, embalagem, sistemas, contador...).
// O custo das peças, as taxas, o frete grátis e o anúncio NÃO entram aqui: eles já saem
// pedido a pedido em ./margem e do Meta. Aqui fica só o que não aparece em pedido nenhum.
import { kvGet, kvSet } from '../automacao/kv';

const CHAVE = 'painel:despesas';

export const CATEGORIAS = [
  'Funcionários',
  'Embalagem',
  'Sistemas e assinaturas',
  'Contador e impostos fixos',
  'Frete e correio',
  'Compra de estoque',
  'Outros',
] as const;
export type Categoria = (typeof CATEGORIAS)[number];

export type Despesa = {
  id: string;
  data: string; // AAAA-MM-DD
  descricao: string;
  categoria: Categoria;
  valor: number;
  criadaEm: number;
};

export async function listarDespesas(): Promise<Despesa[]> {
  const lista = (await kvGet<Despesa[]>(CHAVE)) || [];
  return [...lista].sort((a, b) => (b.data === a.data ? b.criadaEm - a.criadaEm : b.data.localeCompare(a.data)));
}

export async function adicionarDespesa(d: Omit<Despesa, 'id' | 'criadaEm'>): Promise<Despesa> {
  const nova: Despesa = { ...d, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, criadaEm: Date.now() };
  const lista = (await kvGet<Despesa[]>(CHAVE)) || [];
  await kvSet(CHAVE, [...lista, nova]);
  return nova;
}

export async function removerDespesa(id: string): Promise<Despesa | null> {
  const lista = (await kvGet<Despesa[]>(CHAVE)) || [];
  const alvo = lista.find((d) => d.id === id) || null;
  if (alvo) await kvSet(CHAVE, lista.filter((d) => d.id !== id));
  return alvo;
}

/** Converte "1.000,00", "1000,5" ou "1000.50" em número. */
export function lerValor(texto: string): number {
  const t = texto.replace(/[^\d,.-]/g, '');
  const n = t.includes(',') ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

export const ehCategoria = (c: string): c is Categoria => (CATEGORIAS as readonly string[]).includes(c);
