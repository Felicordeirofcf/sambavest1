// Ranking das mais vendidas: por camisa (produto) e por modelo/tamanho (variação).
// Conta só pedidos pagos (processing/completed) e deixa de fora os de remanejamento interno.
import type { PedidoResumo } from './dados';
import { nomeBase, pago } from './metricas';

export type LinhaVariacao = { chave: string; nome: string; variacao: string; qtd: number; valor: number };
export type LinhaProduto = { chave: string; nome: string; qtd: number; valor: number; pedidos: number; variacoes: LinhaVariacao[] };
export type Ranking = { produtos: LinhaProduto[]; variacoes: LinhaVariacao[]; pecas: number; valor: number; pedidos: number };
export type Ordem = 'qtd' | 'valor';

/** O que vem depois do nome do produto ("Camisa X - Unisex, G" → "Unisex, G"). */
export function nomeVariacao(nome: string): string {
  const base = nomeBase(nome);
  return nome.slice(base.length).replace(/^\s*-\s*/, '').trim() || 'Único';
}

const ordenar = <T extends { qtd: number; valor: number }>(lista: T[], ordem: Ordem) =>
  lista.sort((a, b) => (ordem === 'valor' ? b.valor - a.valor || b.qtd - a.qtd : b.qtd - a.qtd || b.valor - a.valor));

export function ranking(pedidos: PedidoResumo[], ordem: Ordem = 'qtd', ignorar: (p: PedidoResumo) => boolean = () => false): Ranking {
  const produtos = new Map<string, LinhaProduto & { ids: Set<number>; mapa: Map<string, LinhaVariacao> }>();
  const variacoes = new Map<string, LinhaVariacao>();
  let pecas = 0;
  let valor = 0;
  const contados = new Set<number>();

  for (const p of pedidos) {
    if (!pago(p) || ignorar(p)) continue;
    for (const i of p.itens) {
      if (!i.qtd) continue;
      const nome = nomeBase(i.nome);
      const chaveP = i.produto ? `p${i.produto}` : `n${nome.toLowerCase()}`;
      const variacao = nomeVariacao(i.nome);
      const chaveV = i.variacao ? `v${i.variacao}` : `${chaveP}|${variacao.toLowerCase()}`;

      const prod = produtos.get(chaveP) || { chave: chaveP, nome, qtd: 0, valor: 0, pedidos: 0, variacoes: [], ids: new Set<number>(), mapa: new Map() };
      prod.qtd += i.qtd;
      prod.valor += i.total;
      prod.ids.add(p.id);
      const v = variacoes.get(chaveV) || { chave: chaveV, nome, variacao, qtd: 0, valor: 0 };
      v.qtd += i.qtd;
      v.valor += i.total;
      variacoes.set(chaveV, v);
      prod.mapa.set(chaveV, v);
      produtos.set(chaveP, prod);

      pecas += i.qtd;
      valor += i.total;
      contados.add(p.id);
    }
  }

  const listaProdutos = ordenar(
    [...produtos.values()].map(({ ids, mapa, ...resto }) => ({ ...resto, pedidos: ids.size, variacoes: ordenar([...mapa.values()], 'qtd') })),
    ordem
  );
  return { produtos: listaProdutos, variacoes: ordenar([...variacoes.values()], ordem), pecas, valor, pedidos: contados.size };
}
