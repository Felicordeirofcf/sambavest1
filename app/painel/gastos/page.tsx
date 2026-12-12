// Gastos da empresa: tudo que sai, num lugar só, e o lucro que sobra no fim.
// Pedidos (peça, taxas, frete grátis) vêm da conta de ./margem; anúncio vem do Meta;
// o resto (funcionário, embalagem, sistemas...) é lançado aqui à mão.
import Link from 'next/link';
import { Aviso, Barras, Cartao, Kpi, brl } from '../../../components/painel/ui';
import { exigirLogin } from '../../../lib/painel/auth';
import { pedidosRecentes } from '../../../lib/painel/dados';
import { diaLocal } from '../../../lib/painel/metricas';
import { totais } from '../../../lib/automacao/metaAds';
import { PREMISSAS, resumirPedidos } from '../../../lib/painel/margem';
import { CATEGORIAS, listarDespesas } from '../../../lib/painel/despesas';
import { apagarDespesa, lancarDespesa } from '../actions';

export const metadata = { title: 'Gastos · Samba Vest' };
export const maxDuration = 60;

type Busca = { periodo?: string; ok?: string; erro?: string };

const DIA = 86_400_000;
const agoraMs = () => Date.now();
const dataBr = (d: string) => d.split('-').reverse().join('/');

const PERIODOS = [
  { id: 'mes', rotulo: 'Este mês' },
  { id: 'mes-passado', rotulo: 'Mês passado' },
  { id: '30', rotulo: '30 dias' },
  { id: '90', rotulo: '90 dias' },
] as const;

/** Primeiro e último dia (AAAA-MM-DD, horário de Brasília) do período escolhido. */
function intervalo(periodo: string, agora: number): { desde: string; ate: string } {
  const hoje = diaLocal(agora);
  const [a, m] = hoje.split('-').map(Number);
  const dois = (n: number) => String(n).padStart(2, '0');
  if (periodo === 'mes') return { desde: `${a}-${dois(m)}-01`, ate: hoje };
  if (periodo === 'mes-passado') {
    const ano = m === 1 ? a - 1 : a;
    const mes = m === 1 ? 12 : m - 1;
    const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    return { desde: `${ano}-${dois(mes)}-01`, ate: `${ano}-${dois(mes)}-${dois(ultimo)}` };
  }
  const dias = periodo === '30' ? 30 : 90;
  return { desde: diaLocal(agora - (dias - 1) * DIA), ate: hoje };
}

export default async function GastosPage({ searchParams }: { searchParams: Promise<Busca> }) {
  await exigirLogin();
  const busca = await searchParams;
  const periodo = PERIODOS.some((p) => p.id === busca.periodo) ? busca.periodo! : 'mes';
  const agora = agoraMs();
  const { desde, ate } = intervalo(periodo, agora);
  const dentro = (dia: string) => dia >= desde && dia <= ate;

  const [pedidos, meta, todas] = await Promise.all([
    pedidosRecentes(90).catch(() => []),
    totais({ desde, ate }).catch(() => null),
    listarDespesas().catch(() => null),
  ]);

  const r = resumirPedidos(pedidos.filter((p) => dentro(diaLocal(p.pago || p.criado))));
  const pecas = r.linhas.reduce((s, l) => s + l.custoProdutos, 0);
  const taxas = r.linhas.reduce((s, l) => s + l.gateway + l.nota, 0);
  const frete = r.linhas.reduce((s, l) => s + l.freteAbsorvido, 0);
  const anuncio = meta?.gasto ?? null;
  const despesas = (todas || []).filter((d) => dentro(d.data));
  const totalDespesas = despesas.reduce((s, d) => s + d.valor, 0);
  const gastoTotal = pecas + taxas + frete + (anuncio || 0) + totalDespesas;
  const lucro = r.faturamento - gastoTotal;

  const porCategoria = CATEGORIAS.map((c) => {
    const itens = despesas.filter((d) => d.categoria === c);
    return { nome: c, valor: itens.reduce((s, d) => s + d.valor, 0), qtd: itens.length };
  }).filter((f) => f.qtd > 0);

  const linhasConta: [string, number, string][] = [
    ['Vendas (produto)', r.faturamento, `${r.pedidos} pedido(s) pago(s), sem o frete que o cliente pagou`],
    ['− Custo das peças', -pecas, `${brl(PREMISSAS.custoCamisa)} a camisa, ${brl(PREMISSAS.custoPerfume)} o perfume`],
    ['− Gateway e Simples', -taxas, 'taxa do pagamento e imposto sobre a venda'],
    ['− Frete grátis bancado', -frete, `${r.comFreteGratis} pedido(s) a ${brl(PREMISSAS.freteMedio)}`],
    ['− Anúncios (Meta)', -(anuncio || 0), anuncio === null ? 'sem leitura do Meta agora' : 'tudo que a conta gastou no período'],
    ...porCategoria.map((f): [string, number, string] => [`− ${f.nome}`, -f.valor, `${f.qtd} lançamento(s)`]),
  ];

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl">Gastos</h1>
          <p className="max-w-2xl text-sm text-slate-500">
            Tudo que a empresa gastou e o lucro que sobra, de {dataBr(desde)} a {dataBr(ate)}.
          </p>
        </div>
        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
          {PERIODOS.map((p) => (
            <Link
              key={p.id}
              href={`/painel/gastos?periodo=${p.id}`}
              className={`rounded-md px-3 py-1 ${periodo === p.id ? 'bg-[#0B1B34] text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              {p.rotulo}
            </Link>
          ))}
        </div>
      </div>

      {busca.ok && <Aviso tipo="ok">{busca.ok}</Aviso>}
      {busca.erro && <Aviso tipo="erro">{busca.erro}</Aviso>}
      {todas === null && <Aviso tipo="erro">Não consegui ler as despesas lançadas agora. Tente de novo em instantes.</Aviso>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="Vendas" valor={brl(r.faturamento)} ajuda={`${r.pedidos} pedido(s) pago(s)`} />
        <Kpi rotulo="Gasto total" valor={`− ${brl(gastoTotal)}`} ajuda="peças, taxas, frete, anúncio e despesas" />
        <Kpi rotulo="Despesas lançadas" valor={`− ${brl(totalDespesas)}`} ajuda={`${despesas.length} lançamento(s) no período`} />
        <Kpi rotulo="Lucro líquido" valor={brl(lucro)} ajuda={lucro >= 0 ? 'o que sobrou depois de tudo' : 'o período fechou no prejuízo'} />
      </div>

      <Cartao titulo="A conta do período">
        <dl className="text-sm">
          {linhasConta.map(([k, v, obs]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 border-b border-slate-100 py-2.5">
              <dt className="text-slate-600">
                {k}
                <span className="block text-xs text-slate-400">{obs}</span>
              </dt>
              <dd className={`shrink-0 tabular-nums ${v < 0 ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>{brl(v)}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-4 pt-3">
            <dt className="font-semibold text-slate-900">= Lucro líquido</dt>
            <dd className={`shrink-0 text-lg font-bold tabular-nums ${lucro >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{brl(lucro)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-slate-500">
          Pedidos de remanejamento interno ficam de fora, como na aba Margem. O frete grátis usa a média de{' '}
          {brl(PREMISSAS.freteMedio)} por pedido e o gateway, {Math.round(PREMISSAS.taxaGateway * 100)}%.
        </p>
      </Cartao>

      <div className="grid gap-6 lg:grid-cols-2">
        <Cartao titulo="Lançar despesa">
          <form action={lancarDespesa} className="space-y-3 text-sm">
            <input type="hidden" name="periodo" value={periodo} />
            <label className="block">
              <span className="text-slate-600">Data</span>
              <input type="date" name="data" required defaultValue={diaLocal(agora)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
            </label>
            <label className="block">
              <span className="text-slate-600">O que foi pago</span>
              <input name="descricao" required maxLength={120} placeholder="Ex.: pagamento de funcionário" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-slate-600">Categoria</span>
                <select name="categoria" required defaultValue="" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <option value="" disabled>Escolha</option>
                  {CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-slate-600">Valor (R$)</span>
                <input name="valor" required inputMode="decimal" placeholder="0,00" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
              </label>
            </div>
            <button className="rounded-lg bg-[#0B1B34] px-4 py-2 font-semibold text-white">Lançar</button>
          </form>
        </Cartao>

        <Cartao titulo="Despesas por categoria">
          <Barras fatias={porCategoria} />
          {porCategoria.length === 0 && <p className="mt-1 text-xs text-slate-400">Nenhuma despesa lançada no período.</p>}
        </Cartao>
      </div>

      <Cartao titulo="Despesas lançadas no período">
        {despesas.length === 0 ? (
          <p className="text-sm text-slate-500">Nada lançado de {dataBr(desde)} a {dataBr(ate)}.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {despesas.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-slate-900">{d.descricao}</p>
                  <p className="text-xs text-slate-400">{dataBr(d.data)} · {d.categoria}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="tabular-nums font-semibold text-slate-900">{brl(d.valor)}</span>
                  <form action={apagarDespesa}>
                    <input type="hidden" name="id" value={d.id} />
                    <input type="hidden" name="periodo" value={periodo} />
                    <button className="text-xs text-red-600 hover:underline">Apagar</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
