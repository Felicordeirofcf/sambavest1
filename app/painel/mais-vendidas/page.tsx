// Ranking das mais vendidas: produtos e modelos/tamanhos que mais saíram no período.
// Só pedidos pagos (processing/completed); remanejamento interno fica de fora, como em Margem e Gastos.
import Link from 'next/link';
import { Aviso, Cartao, Kpi, brl, dataHora } from '../../../components/painel/ui';
import { exigirLogin } from '../../../lib/painel/auth';
import { dadosDeReserva, pedidosRecentes } from '../../../lib/painel/dados';
import { diaLocal } from '../../../lib/painel/metricas';
import { ehPedidoInterno } from '../../../lib/painel/margem';
import { PERIODOS_DIAS, intervaloDias } from '../../../lib/painel/periodo';
import { ranking, type Ordem } from '../../../lib/painel/ranking';

export const metadata = { title: 'Mais vendidas · Samba Vest' };
export const maxDuration = 60;

type Busca = { periodo?: string; ordem?: string };

const dataBr = (d: string) => d.split('-').reverse().join('/');
const pctDe = (v: number, total: number) => (total > 0 ? `${((v / total) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '—');
const MAX_VARIACOES = 30;

export default async function MaisVendidasPage({ searchParams }: { searchParams: Promise<Busca> }) {
  await exigirLogin();
  const busca = await searchParams;
  const periodo = PERIODOS_DIAS.some((p) => p.id === busca.periodo) ? busca.periodo! : 'mes';
  const ordem: Ordem = busca.ordem === 'valor' ? 'valor' : 'qtd';
  const { desde, ate } = intervaloDias(periodo, Date.now());

  const lidos = await pedidosRecentes(90, { rapido: true }).catch(() => null);
  const erro = lidos === null;
  const reserva = dadosDeReserva();
  const doPeriodo = (lidos || []).filter((p) => {
    const dia = diaLocal(p.pago || p.criado);
    return dia >= desde && dia <= ate;
  });
  const r = ranking(doPeriodo, ordem, ehPedidoInterno);
  const campea = r.produtos[0];
  const link = (mudar: Partial<Busca>) => {
    const q = new URLSearchParams({ periodo, ordem, ...mudar } as Record<string, string>);
    return `/painel/mais-vendidas?${q.toString()}`;
  };
  const chave = (l: { qtd: number; valor: number }) => (ordem === 'valor' ? l.valor : l.qtd);
  const maxProduto = Math.max(1, ...r.produtos.map(chave));

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl">Mais vendidas</h1>
          <p className="max-w-2xl text-sm text-slate-500">
            Produtos que mais saíram de {dataBr(desde)} a {dataBr(ate)}, só pedidos pagos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
            {PERIODOS_DIAS.map((p) => (
              <Link
                key={p.id}
                href={link({ periodo: p.id })}
                className={`rounded-md px-3 py-1 ${periodo === p.id ? 'bg-[#0B1B34] text-white' : 'text-slate-600 hover:bg-slate-50'}`}
              >
                {p.rotulo}
              </Link>
            ))}
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
            {(
              [
                ['qtd', 'Por peças'],
                ['valor', 'Por faturamento'],
              ] as const
            ).map(([id, rotulo]) => (
              <Link
                key={id}
                href={link({ ordem: id })}
                className={`rounded-md px-3 py-1 ${ordem === id ? 'bg-[#0B1B34] text-white' : 'text-slate-600 hover:bg-slate-50'}`}
              >
                {rotulo}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {erro && <Aviso tipo="erro">Não consegui ler os pedidos agora. Tente de novo em instantes.</Aviso>}
      {!erro && reserva && <Aviso>A loja não respondeu agora; mostrando os pedidos lidos às {dataHora(reserva)}.</Aviso>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="Peças vendidas" valor={String(r.pecas)} ajuda={`${r.produtos.length} produto(s) diferente(s)`} />
        <Kpi rotulo="Faturamento" valor={brl(r.valor)} ajuda="valor dos produtos, sem frete" />
        <Kpi rotulo="Pedidos pagos" valor={String(r.pedidos)} ajuda={r.pedidos ? `${(r.pecas / r.pedidos).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} peça(s) por pedido` : 'nenhum no período'} />
        <Kpi rotulo="Campeã" valor={campea ? `${campea.qtd} pç` : '—'} ajuda={campea ? campea.nome : 'sem vendas no período'} />
      </div>

      <Cartao titulo="Ranking por produto">
        {r.produtos.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma venda paga de {dataBr(desde)} a {dataBr(ate)}.</p>
        ) : (
          <ol className="divide-y divide-slate-100 text-sm">
            {r.produtos.map((p, i) => (
              <li key={p.chave} className="py-3">
                <div className="flex items-start gap-3">
                  <span className={`sv-display w-7 shrink-0 text-right text-base font-extrabold tabular-nums ${i < 3 ? 'text-emerald-700' : 'text-slate-400'}`}>{i + 1}º</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="truncate font-semibold text-slate-900" title={p.nome}>{p.nome}</p>
                      <p className="shrink-0 tabular-nums text-slate-900">
                        <span className="font-semibold">{p.qtd} pç</span>
                        <span className="text-slate-500"> · {brl(p.valor)}</span>
                      </p>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                      <div className="h-1.5 rounded-full bg-[#0B1B34]" style={{ width: `${Math.max(2, (chave(p) / maxProduto) * 100)}%` }} />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500">
                      {pctDe(chave(p), ordem === 'valor' ? r.valor : r.pecas)} {ordem === 'valor' ? 'do faturamento' : 'das peças'} · {p.pedidos} pedido(s) ·{' '}
                      {p.variacoes.map((v) => `${v.variacao} (${v.qtd})`).join(' · ')}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Cartao>

      <Cartao titulo="Ranking por modelo e tamanho">
        {r.variacoes.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma venda paga no período.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-2 font-semibold">#</th>
                  <th className="py-2 pr-2 font-semibold">Produto</th>
                  <th className="py-2 pr-2 font-semibold">Modelo e tamanho</th>
                  <th className="py-2 pr-2 text-right font-semibold">Peças</th>
                  <th className="py-2 text-right font-semibold">Faturamento</th>
                </tr>
              </thead>
              <tbody>
                {r.variacoes.slice(0, MAX_VARIACOES).map((v, i) => (
                  <tr key={v.chave} className="border-b border-slate-100">
                    <td className="py-2 pr-2 tabular-nums text-slate-400">{i + 1}</td>
                    <td className="max-w-[260px] truncate py-2 pr-2 text-slate-900" title={v.nome}>{v.nome}</td>
                    <td className="py-2 pr-2 text-slate-700">{v.variacao}</td>
                    <td className="py-2 pr-2 text-right font-semibold tabular-nums text-slate-900">{v.qtd}</td>
                    <td className="py-2 text-right tabular-nums text-slate-700">{brl(v.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {r.variacoes.length > MAX_VARIACOES && (
              <p className="mt-2 text-xs text-slate-500">Mostrando as {MAX_VARIACOES} primeiras de {r.variacoes.length} combinações.</p>
            )}
          </div>
        )}
      </Cartao>

      <p className="text-xs text-slate-500">
        Conta pedidos pagos ou concluídos pela data do pagamento. Cancelados, pendentes e reembolsados ficam de fora, e o faturamento é o valor dos
        produtos já com desconto, sem o frete.
      </p>
    </div>
  );
}
