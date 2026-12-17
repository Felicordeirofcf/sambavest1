// Lista de espera: clientes que pediram para ser avisados quando chegar um produto que a
// loja ainda não tem (ex.: "quando tiver a Salgueiro 2027 me chama"). A IA promete avisar;
// sem esta lista a promessa se perdia e ninguém lembrava de chamar o cliente.
//
//   wa:lista-espera → lista única (mais recente primeiro), lida pelo painel de atendimento
import { chaveTelefone } from './whatsapp';
import { kvGet, kvSet } from './kv';

export type PedidoDeAviso = {
  numero: string;
  nome?: string;
  produto: string;
  tamanho?: string;
  em: number;
};

const CHAVE = 'wa:lista-espera';
const MAXIMO = 500;
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export async function listarEspera(): Promise<PedidoDeAviso[]> {
  return (await kvGet<PedidoDeAviso[]>(CHAVE)) || [];
}

export async function esperaDoCliente(numero: string): Promise<PedidoDeAviso[]> {
  const id = chaveTelefone(numero) || numero;
  return (await listarEspera()).filter((p) => (chaveTelefone(p.numero) || p.numero) === id);
}

/** Anota (ou atualiza o tamanho de) um pedido de aviso. O mesmo cliente + produto não duplica. */
export async function anotarEspera(p: Omit<PedidoDeAviso, 'em'>): Promise<PedidoDeAviso> {
  const lista = await listarEspera();
  const id = chaveTelefone(p.numero) || p.numero;
  const novo: PedidoDeAviso = { ...p, produto: p.produto.trim(), tamanho: p.tamanho?.trim() || undefined, em: Date.now() };
  const resto = lista.filter((x) => !((chaveTelefone(x.numero) || x.numero) === id && norm(x.produto) === norm(novo.produto)));
  const antigo = lista.find((x) => !resto.includes(x));
  if (!novo.tamanho && antigo?.tamanho) novo.tamanho = antigo.tamanho;
  await kvSet(CHAVE, [novo, ...resto].slice(0, MAXIMO));
  return novo;
}

export async function removerEspera(numero: string, produto: string): Promise<void> {
  const id = chaveTelefone(numero) || numero;
  const lista = await listarEspera();
  await kvSet(CHAVE, lista.filter((x) => !((chaveTelefone(x.numero) || x.numero) === id && norm(x.produto) === norm(produto))));
}
