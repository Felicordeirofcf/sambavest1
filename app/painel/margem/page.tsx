import Link from 'next/link';
import { Cartao, Kpi, StatusPedido, brl, dataCurta, pct } from '../../../components/painel/ui';
import { exigirLogin } from '../../../lib/painel/auth';
import { pedidosRecentes } from '../../../lib/painel/dados';
import { diaLocal } from '../../../lib/painel/metricas';
import { totais } from '../../../lib/automacao/metaAds';
import { PREMISSAS, calcular, montarTabela, resumirPedidos, CATALOGO, type LucroPedido } from '../../../lib/painel/margem';
import { PRECO_COMBO_PERFUME, PRECO_COMBO_ANTIGA } from '../../../lib/combo';
import { FREE_SHIPPING_THRESHOLD } from '../../../lib/shipping';
import { DESCONTO_PIX_PADRAO } from '../../../lib/pix';

export const metadata = { title: 'Margem · Samba Vest' };
export const maxDuration = 60;

type Busca = { ver?: string; dias?: string };

// Fora do componente: o lint trata Date.now() dentro dele como efeito (react-hooks/purity).
const agoraMs = () => Date.now();

/** Verde para ganho, vermelho para perda, traço quando não há referência. */
function Ganho({ v }: { v: number | null }) {
  if (v === null) return <span className="text-slate-300">—</span>;
  const bom = v >= 0;
  return (
    <span className={`inline-block rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums ${bom ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
      {bom ? '+' : '−'}{brl(Math.abs(v)).replace('R$', '').trim()}
    </span>
  );
}

/** Barra de composição: quanto de cada real vira custo, taxa, frete e lucro. */
function Composicao({ receita, custoProdutos, gateway, nota, frete, liquido }: {
  receita: number; custoProdutos: number; gateway: number; nota: number; frete: number; liquido: number;
}) {
  const fatias = [
    { rotulo: 'Produto', v: custoProdutos, cor: 'bg-slate-400' },
    { rotulo: 'Gateway', v: gateway, cor: 'bg-amber-400' },
    { rotulo: 'Nota', v: nota, cor: 'bg-orange-400' },
    { rotulo: 'Frete', v: frete, cor: 'bg-rose-400' },
    { rotulo: 'Lucro', v: Math.max(0, liquido), cor: 'bg-emerald-500' },
  ].filter((f) => f.v > 0.004);
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
        {fatias.map((f) => (
          <div key={f.rotulo} className={f.cor} style={{ width: `${(f.v / receita) * 100}%` }} title={`${f.rotulo}: ${brl(f.v)}`} />
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {fatias.map((f) => (
          <span key={f.rotulo} className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${f.cor}`} />
            {f.rotulo} <b className="tabular-nums text-slate-900">{brl(f.v)}</b>
            <span className="text-slate-400">({pct(f.v / receita)})</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Abas({ ver, dias }: { ver: string; dias: number }) {
  const abas = [
    { id: 'cenarios', rotulo: 'Cenários' },
    { id: 'pedidos', rotulo: 'Pedidos reais' },
  ];
  return (
    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
      {abas.map((a) => (
        <Link
          key={a.id}
          href={`/painel/margem?ver=${a.id}&dias=${dias}`}
          className={`rounded-md px-3 py-1 ${ver === a.id ? 'bg-[#0B1B34] text-white' : 'text-slate-600 hover:bg-slate-50'}`}
        >
          {a.rotulo}
        </Link>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Pedidos reais

function LinhaPedido({ l }: { l: LucroPedido }) {
  const p = l.pedido;
  const ruim = l.lucro <= 0;
  return (
    <tr className="border-b border-slate-100 align-top last:border-0">
      <td className="px-5 py-3 md:px-6">
        <p className="font-semibold text-slate-900">{p.cliente.nome || 'Sem nome'}</p>
        <p className="mt-0.5 text-xs text-slate-500">
          #{p.id} · {dataCurta(p.pago || p.criado)}
          {p.cliente.uf ? ` · ${p.cliente.cidade}/${p.cliente.uf}` : ''}
        </p>
        <p className="mt-1 max-w-sm text-xs leading-snug text-slate-500">
          {p.itens.map((i) => `${i.qtd}× ${i.nome}`).join(' · ')}
        </p>
      </td>
      <td className="px-3 py-3 text-center">
        <StatusPedido status={p.status} />
        <span className="mt-1 block text-[11px] text-slate-400">{p.metodoNome}</span>
      </td>
      <td className="px-3 py-3 text-right tabular-nums text-slate-700">{brl(l.produtos)}</td>
      <td className="px-3 py-3 text-right tabular-nums text-slate-500">{brl(l.custoProdutos)}</td>
      <td className="px-3 py-3 text-right tabular-nums text-slate-500">{brl(l.gateway + l.nota)}</td>
      <td className="px-3 py-3 text-center">
        {l.freteAbsorvido > 0 ? (
          <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-rose-700">−{brl(l.freteAbsorvido).replace('R$', '').trim()}</span>
        ) : (
          <span className="text-xs text-slate-400">cliente</span>
        )}
      </td>
      <td className={`px-3 py-3 pr-5 text-right font-bold tabular-nums md:pr-6 ${ruim ? 'text-red-600' : 'text-slate-900'}`}>
        {brl(l.lucro)}
        <span className={`block text-[11px] font-normal ${ruim ? 'text-red-400' : 'text-slate-400'}`}>{pct(l.margem)}</span>
      </td>
    </tr>
  );
}

async function Pedidos({ dias }: { dias: number }) {
  const DIA = 86_400_000;
  const agora = agoraMs();
  const ate = diaLocal(agora);
  const desde = diaLocal(agora - (dias - 1) * DIA);

  // O gasto com anúncios precisa do META_ADS_TOKEN. Sem ele, a tela segue sem essa coluna.
  const [pedidos, meta] = await Promise.all([
    pedidosRecentes(dias, { rapido: true }),
    totais({ desde, ate }).catch(() => null),
  ]);
  const r = resumirPedidos(pedidos);

  if (!r.pedidos) {
    return <Cartao titulo="Pedidos reais"><p className="text-sm text-slate-500">Nenhum pedido pago nos últimos {dias} dias.</p></Cartao>;
  }

  const gasto = meta?.gasto ?? null;
  const lucroFinal = gasto === null ? null : r.lucro - gasto;
  const piores = [...r.linhas].sort((a, b) => a.lucro - b.lucro).slice(0, 1);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi rotulo={`Lucro em ${dias} dias`} valor={brl(r.lucro)} ajuda={`${r.pedidos} pedido(s) pago(s), antes do anúncio`} />
        <Kpi
          rotulo="Gasto com anúncios"
          valor={gasto === null ? '—' : `− ${brl(gasto)}`}
          ajuda={gasto === null ? 'precisa do META_ADS_TOKEN na Vercel' : `Meta, de ${desde.split('-').reverse().slice(0, 2).join('/')} a ${ate.split('-').reverse().slice(0, 2).join('/')}`}
        />
        <Kpi
          rotulo="Lucro depois do anúncio"
          valor={lucroFinal === null ? '—' : brl(lucroFinal)}
          ajuda={
            lucroFinal === null
              ? 'aparece com o token da Meta'
              : gasto && gasto > 0
                ? `cada R$ 1 de anúncio devolveu ${brl(r.lucro / gasto)} de lucro bruto`
                : 'nenhum gasto no período'
          }
        />
        <Kpi rotulo="Lucro médio por pedido" valor={brl(r.lucroMedio || 0)} ajuda={`ticket de ${brl(r.ticket || 0)}`} />
        <Kpi rotulo="Margem do período" valor={pct(r.margem)} ajuda={`sobre ${brl(r.faturamento)} em produto`} />
        <Kpi
          rotulo="Frete bancado pela loja"
          valor={brl(r.comFreteGratis * PREMISSAS.freteMedio)}
          ajuda={`${r.comFreteGratis} de ${r.pedidos} pedido(s) saíram com frete grátis`}
        />
      </div>

      {lucroFinal !== null && (
        <Cartao titulo="A conta do período, de cima a baixo">
          <dl className="divide-y divide-slate-100 text-sm">
            {[
              ['Receita de produto', brl(r.faturamento), 'total dos pedidos menos o frete que o cliente pagou'],
              ['− Custo das peças', brl(r.linhas.reduce((s, l) => s + l.custoProdutos, 0)), `${r.linhas.reduce((s, l) => s + l.pecas, 0)} peça(s)`],
              ['− Gateway e Simples', brl(r.linhas.reduce((s, l) => s + l.gateway + l.nota, 0)), `${pct(PREMISSAS.taxaGateway)} + ${pct(PREMISSAS.aliquotaSimples)}`],
              ['− Frete bancado', brl(r.comFreteGratis * PREMISSAS.freteMedio), `${r.comFreteGratis} pedido(s) com frete grátis`],
              ['− Anúncios', brl(gasto || 0), 'Meta Ads no mesmo período'],
            ].map(([k, v, obs]) => (
              <div key={k} className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="text-slate-600">
                  {k}
                  <span className="block text-xs text-slate-400">{obs}</span>
                </dt>
                <dd className="shrink-0 tabular-nums text-slate-900">{v}</dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-4 pt-3">
              <dt className="font-bold text-slate-900">= Lucro do período</dt>
              <dd className={`shrink-0 text-lg font-bold tabular-nums ${lucroFinal >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{brl(lucroFinal)}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-slate-500">
            O gasto com anúncio é do período inteiro, não só dos pedidos que vieram de anúncio — é o custo real de
            marketing contra o lucro real de tudo que foi vendido. Para ver o retorno por campanha, a tela de
            Anúncios separa só os pedidos com origem Meta.
          </p>
        </Cartao>
      )}

      <Cartao titulo={`Pedido a pedido · últimos ${dias} dias`}>
        <div className="-mx-5 overflow-x-auto md:-mx-6">
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                <th className="px-5 py-2.5 md:px-6">Cliente</th>
                <th className="px-3 py-2.5 text-center">Situação</th>
                <th className="px-3 py-2.5 text-right">Produto</th>
                <th className="px-3 py-2.5 text-right">Custo</th>
                <th className="px-3 py-2.5 text-right">Taxas</th>
                <th className="px-3 py-2.5 text-center">Frete</th>
                <th className="px-3 py-2.5 pr-5 text-right md:pr-6">Lucro</th>
              </tr>
            </thead>
            <tbody>{r.linhas.map((l) => <LinhaPedido key={l.pedido.id} l={l} />)}</tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50/60 text-sm font-bold">
                <td className="px-5 py-3 md:px-6">{r.pedidos} pedido(s)</td>
                <td />
                <td className="px-3 py-3 text-right tabular-nums">{brl(r.faturamento)}</td>
                <td className="px-3 py-3 text-right tabular-nums text-slate-600">{brl(r.linhas.reduce((s, l) => s + l.custoProdutos, 0))}</td>
                <td className="px-3 py-3 text-right tabular-nums text-slate-600">{brl(r.linhas.reduce((s, l) => s + l.gateway + l.nota, 0))}</td>
                <td className="px-3 py-3 text-center tabular-nums text-rose-700">−{brl(r.comFreteGratis * PREMISSAS.freteMedio).replace('R$', '').trim()}</td>
                <td className="px-3 py-3 pr-5 text-right tabular-nums md:pr-6">{brl(r.lucro)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-4 text-xs text-slate-500">
          <b>Produto</b> é o total do pedido menos o que o cliente pagou de frete. <b>Taxas</b> somam o gateway
          ({pct(PREMISSAS.taxaGateway)} sobre o valor cobrado) e os {brl(PREMISSAS.custoNota)} da nota.{' '}
          <b>Frete</b> aparece em vermelho quando o cliente pagou R$ 0 — aí a etiqueta saiu do seu bolso.
          Só entram pedidos pagos; carrinho abandonado e Pix não pago ficam de fora.
        </p>
      </Cartao>

      {r.internos.length > 0 && (
        <Cartao titulo="Fora da conta">
          <p className="text-sm text-slate-700">
            {r.internos.length === 1 ? 'Um pedido ficou' : `${r.internos.length} pedidos ficaram`} de fora por ser
            remanejamento interno, não venda:
          </p>
          <ul className="mt-2 space-y-1 text-sm text-slate-600">
            {r.internos.map((l) => (
              <li key={l.pedido.id} className="tabular-nums">
                #{l.pedido.id} · {l.pedido.cliente.nome || 'sem nome'} · {brl(l.produtos)} · {l.pecas} peça(s)
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">
            Não entram no lucro, no ticket nem no ROAS de equilíbrio da tela de Anúncios. Para marcar outro,
            é a variável <code className="rounded bg-slate-100 px-1 py-0.5">PEDIDOS_INTERNOS</code> na Vercel.
          </p>
        </Cartao>
      )}

      {piores[0] && piores[0].lucro < (r.lucroMedio || 0) * 0.5 && (
        <Cartao titulo="O pedido que menos rendeu">
          <p className="text-sm text-slate-700">
            <b className="text-slate-900">{piores[0].pedido.cliente.nome}</b> (#{piores[0].pedido.id}) deixou{' '}
            <b className="text-slate-900">{brl(piores[0].lucro)}</b> em {brl(piores[0].produtos)} de produto —{' '}
            {pct(piores[0].margem)} contra {pct(r.margem)} da média.
            {piores[0].freteAbsorvido > 0
              ? ` O frete de ${brl(piores[0].freteAbsorvido)} saiu da loja.`
              : ' O cliente pagou o frete.'}
          </p>
        </Cartao>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Cenários

function Cenarios() {
  const linhas = montarTabela();
  const { camisa2027, grandeRio, perfume, antiga } = CATALOGO;

  const soCamisa = calcular([camisa2027()], 'cartao');
  const soCamisaPix = calcular([camisa2027()], 'pix');
  const comPerfume = calcular([camisa2027(), perfume()], 'cartao');
  const soGrandeRio = calcular([grandeRio()], 'cartao');
  const grComPerfume = calcular([grandeRio(), perfume()], 'cartao');
  const perfumeAvulso = calcular([perfume()], 'cartao');
  const comboCartao = calcular([camisa2027(), antiga()], 'cartao');
  const comboPix = calcular([camisa2027(), antiga()], 'pix');

  const ganhoBump = comPerfume.liquido - soCamisa.liquido;
  const ganhoBumpGR = grComPerfume.liquido - soGrandeRio.liquido;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="Camisa 2027 sozinha" valor={brl(soCamisa.liquido)} ajuda={`${pct(soCamisa.margem)} de ${brl(soCamisa.receita)}`} />
        <Kpi rotulo="Grande Rio sozinha" valor={brl(soGrandeRio.liquido)} ajuda={`${pct(soGrandeRio.margem)} de ${brl(soGrandeRio.receita)}`} />
        <Kpi rotulo="Ganho do perfume no bump" valor={brl(ganhoBump)} ajuda={`a ${brl(PRECO_COMBO_PERFUME)} junto com uma camisa`} />
        <Kpi rotulo="Perfume avulso" valor={brl(perfumeAvulso.liquido)} ajuda={`${pct(perfumeAvulso.margem)} de ${brl(perfumeAvulso.receita)}`} />
      </div>

      <Cartao titulo="Para onde vai cada real — camisa 2027 + perfume">
        <Composicao {...comPerfume} />
        <p className="mt-4 text-xs text-slate-500">
          Pedido de {brl(comPerfume.receita)}. Como o perfume não entra na base do frete grátis, a base fica em{' '}
          {brl(comPerfume.baseFrete)} — abaixo dos R$ {FREE_SHIPPING_THRESHOLD}, então o frete segue com o cliente e
          os {brl(ganhoBump)} do bump ficam inteiros.
        </p>
      </Cartao>

      <Cartao titulo="Pedido por pedido">
        <div className="-mx-5 overflow-x-auto md:-mx-6">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                <th className="px-5 py-2.5 md:px-6">Pedido</th>
                <th className="px-3 py-2.5 text-right">Receita</th>
                <th className="px-3 py-2.5 text-right">Base frete</th>
                <th className="px-3 py-2.5 text-center">Frete</th>
                <th className="px-3 py-2.5 text-right">Líquido cartão</th>
                <th className="px-3 py-2.5 text-right">Ganho</th>
                <th className="px-3 py-2.5 text-right">Líquido Pix</th>
                <th className="px-3 py-2.5 pr-5 text-right md:pr-6">Ganho</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.rotulo} className="border-b border-slate-100 align-top last:border-0">
                  <td className="px-5 py-3 md:px-6">
                    <p className="font-semibold text-slate-900">{l.rotulo}</p>
                    {l.nota && <p className="mt-0.5 max-w-sm text-xs leading-snug text-slate-500">{l.nota}</p>}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-700">{brl(l.cartao.receita)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-500">{brl(l.cartao.baseFrete)}</td>
                  <td className="px-3 py-3 text-center">
                    {l.cartao.freteGratis ? (
                      <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-xs font-semibold text-rose-700">loja paga</span>
                    ) : (
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">cliente</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-bold tabular-nums text-slate-900">
                    {brl(l.cartao.liquido)}
                    <span className="block text-[11px] font-normal text-slate-400">{pct(l.cartao.margem)}</span>
                  </td>
                  <td className="px-3 py-3 text-right"><Ganho v={l.ganhoCartao} /></td>
                  <td className="px-3 py-3 text-right font-bold tabular-nums text-slate-900">
                    {brl(l.pix.liquido)}
                    <span className="block text-[11px] font-normal text-slate-400">{pct(l.pix.margem)}</span>
                  </td>
                  <td className="px-3 py-3 pr-5 text-right md:pr-6"><Ganho v={l.ganhoPix} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs text-slate-500">
          <b>Base frete</b> é o subtotal que conta para o mínimo de R$ {FREE_SHIPPING_THRESHOLD}: o perfume fica de
          fora. <b>Ganho</b> compara com o pedido de referência da linha — quanto aquele item a mais realmente
          acrescentou no bolso, já descontado o frete que ele passou a disparar.
        </p>
      </Cartao>

      <Cartao titulo="O que a tabela mostra">
        <ul className="space-y-3 text-sm text-slate-700">
          <li>
            <b className="text-slate-900">O combo da home depende da forma de pagamento.</b> A Clássica entra por{' '}
            {brl(PRECO_COMBO_ANTIGA)} ({brl(PRECO_COMBO_ANTIGA - PREMISSAS.custoCamisa)} brutos) e o combo passa
            do mínimo do frete grátis (contado antes do Pix), o que dispara um frete de {brl(PREMISSAS.freteMedio)}. No cartão isso dá{' '}
            {brl(comboCartao.liquido - soCamisa.liquido)} contra vender a camisa sozinha. No Pix vira{' '}
            {brl(comboPix.liquido - soCamisaPix.liquido)}: o Pix também desconta o combo, e a loja banca o frete
            nos dois.
          </li>
          <li>
            <b className="text-slate-900">O perfume é o item de menor percentual e o de melhor retorno.</b>{' '}
            {pct(perfumeAvulso.margem)} avulso contra {pct(soCamisa.margem)} da camisa — mas no bump ele acrescenta{' '}
            {brl(ganhoBump)} numa caixa que já ia sair de qualquer jeito. Na Grande Rio, {brl(ganhoBumpGR)}.
          </li>
          <li>
            <b className="text-slate-900">O Pix custa mais que o cartão.</b> {pct(DESCONTO_PIX_PADRAO)} sobre a camisa
            é {brl(camisa2027().price * DESCONTO_PIX_PADRAO)} entregues para evitar{' '}
            {brl(camisa2027().price * PREMISSAS.taxaGateway)} de taxa. A Grande Rio já está fora desse desconto.
          </li>
          <li>
            <b className="text-slate-900">Todo pedido que passa de R$ {FREE_SHIPPING_THRESHOLD} em camisa</b> tira{' '}
            {brl(PREMISSAS.freteMedio)} do líquido. É o único custo da lista que você controla pela configuração do
            Melhor Envio, habilitando um serviço mais barato que o Express.
          </li>
        </ul>
      </Cartao>
    </>
  );
}

// ---------------------------------------------------------------- Página

export default async function MargemPage({ searchParams }: { searchParams: Promise<Busca> }) {
  await exigirLogin();
  const { ver = 'cenarios', dias: diasBruto } = await searchParams;
  const dias = [7, 30, 90].includes(Number(diasBruto)) ? Number(diasBruto) : 30;
  const aba = ver === 'pedidos' ? 'pedidos' : 'cenarios';

  return (
    <div className="space-y-6 max-w-7xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl">Margem</h1>
          <p className="max-w-2xl text-sm text-slate-500">
            {aba === 'pedidos'
              ? 'O que cada pedido pago realmente deixou, cliente por cliente, depois de produto, gateway, nota e frete.'
              : 'Quanto sobra em cada tipo de pedido. A conta usa as mesmas regras do checkout — mexeu no preço do combo ou no desconto do Pix, esta tela acompanha.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {aba === 'pedidos' && (
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
              {[7, 30, 90].map((d) => (
                <Link
                  key={d}
                  href={`/painel/margem?ver=pedidos&dias=${d}`}
                  className={`rounded-md px-3 py-1 ${dias === d ? 'bg-[#0B1B34] text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                >
                  {d} dias
                </Link>
              ))}
            </div>
          )}
          <Abas ver={aba} dias={dias} />
        </div>
      </div>

      {aba === 'pedidos' ? <Pedidos dias={dias} /> : <Cenarios />}

      <Cartao titulo="Premissas">
        <dl className="grid gap-x-8 text-sm sm:grid-cols-2">
          {[
            ['Custo da camisa', brl(PREMISSAS.custoCamisa), 'qualquer enredo'],
            ['Custo do perfume', brl(PREMISSAS.custoPerfume), '100 ml, 0,500 kg'],
            ['Taxa do gateway', pct(PREMISSAS.taxaGateway), 'AppMax, sobre o valor cobrado'],
            ['Simples Nacional', pct(PREMISSAS.aliquotaSimples), 'Anexo I, 1ª faixa, sobre a receita'],
            ...(PREMISSAS.custoNota > 0 ? [['Custo por nota', brl(PREMISSAS.custoNota), 'emissão']] : []),
            ['Frete médio bancado', brl(PREMISSAS.freteMedio), 'Loggi Express: R$ 15,44 no Rio, mais longe custa mais'],
          ].map(([k, v, obs]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 border-b border-slate-100 py-2.5">
              <dt className="text-slate-600">
                {k}
                <span className="block text-xs text-slate-400">{obs}</span>
              </dt>
              <dd className="shrink-0 font-bold tabular-nums text-slate-900">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-slate-500">
          Essas premissas vivem em <code className="rounded bg-slate-100 px-1 py-0.5">lib/painel/margem.ts</code> e
          valem para as duas abas <b>e para a tela de Anúncios</b>, que lê daqui desde 08/12. Cada uma aceita
          variável de ambiente, então dá para corrigir sem deploy. O resto sai das regras do checkout: combo da
          Clássica a {brl(PRECO_COMBO_ANTIGA)} (2027 + Clássica por R$ 199,90),
          perfume a {brl(PRECO_COMBO_PERFUME)}, Pix {pct(DESCONTO_PIX_PADRAO)}, frete grátis a partir de R${' '}
          {FREE_SHIPPING_THRESHOLD}.
        </p>
      </Cartao>
    </div>
  );
}
