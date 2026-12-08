import { Cartao, Kpi, brl, pct } from '../../../components/painel/ui';
import { exigirLogin } from '../../../lib/painel/auth';
import { PREMISSAS, calcular, montarTabela, CATALOGO } from '../../../lib/painel/margem';
import { PRECO_COMBO_PERFUME, PRECO_COMBO_ANTIGA } from '../../../lib/combo';
import { FREE_SHIPPING_THRESHOLD } from '../../../lib/shipping';
import { DESCONTO_PIX_PADRAO } from '../../../lib/pix';

export const metadata = { title: 'Margem · Samba Vest' };

/** Verde para ganho, vermelho para perda, cinza quando nao ha referencia. */
function Ganho({ v }: { v: number | null }) {
  if (v === null) return <span className="text-slate-300">—</span>;
  const bom = v >= 0;
  return (
    <span className={`inline-block rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums ${bom ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
      {bom ? '+' : '−'}{brl(Math.abs(v)).replace('R$', '').trim()}
    </span>
  );
}

/** Barra de composicao: quanto de cada real vira custo, taxa, frete e lucro. */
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

export default async function MargemPage() {
  await exigirLogin();

  const linhas = montarTabela();
  const { camisa2027, grandeRio, perfume } = CATALOGO;

  const soCamisa = calcular([camisa2027()], 'cartao');
  const comPerfume = calcular([camisa2027(), perfume()], 'cartao');
  const soGrandeRio = calcular([grandeRio()], 'cartao');
  const grComPerfume = calcular([grandeRio(), perfume()], 'cartao');
  const perfumeAvulso = calcular([perfume()], 'cartao');
  const soCamisaPix = calcular([camisa2027()], 'pix');
  const comboCartao = calcular([camisa2027(), CATALOGO.antiga()], 'cartao');
  const comboPix = calcular([camisa2027(), CATALOGO.antiga()], 'pix');

  const ganhoBump = comPerfume.liquido - soCamisa.liquido;
  const ganhoBumpGR = grComPerfume.liquido - soGrandeRio.liquido;

  return (
    <div className="space-y-6 max-w-7xl">
      <div>
        <h1 className="text-2xl md:text-3xl">Margem</h1>
        <p className="text-sm text-slate-500">
          Quanto sobra em cada tipo de pedido, depois de produto, gateway, nota e frete. A conta usa as
          mesmas regras do checkout — mexeu no preço do combo ou no desconto do Pix, esta tela acompanha.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="Camisa 2027 sozinha" valor={brl(soCamisa.liquido)} ajuda={`${pct(soCamisa.margem)} de ${brl(soCamisa.receita)}`} />
        <Kpi rotulo="Grande Rio sozinha" valor={brl(soGrandeRio.liquido)} ajuda={`${pct(soGrandeRio.margem)} de ${brl(soGrandeRio.receita)}`} />
        <Kpi rotulo="Ganho do perfume no bump" valor={brl(ganhoBump)} ajuda={`a R$ ${PRECO_COMBO_PERFUME.toFixed(2).replace('.', ',')} junto com uma 2027`} />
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

      <div className="grid gap-4 lg:grid-cols-2">
        <Cartao titulo="Premissas">
          <dl className="divide-y divide-slate-100 text-sm">
            {[
              ['Custo da camisa', brl(PREMISSAS.custoCamisa), 'qualquer enredo'],
              ['Custo do perfume', brl(PREMISSAS.custoPerfume), '100 ml, 0,500 kg'],
              ['Taxa do gateway', pct(PREMISSAS.taxaGateway), 'AppMax, sobre o recebido'],
              ['Custo por nota', brl(PREMISSAS.custoNota), 'Simples Nacional'],
              ['Frete médio bancado', brl(PREMISSAS.freteMedio), 'Loggi Express: R$ 15,44 no Rio, mais em destino distante'],
            ].map(([k, v, obs]) => (
              <div key={k} className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="text-slate-600">
                  {k}
                  <span className="block text-xs text-slate-400">{obs}</span>
                </dt>
                <dd className="shrink-0 font-bold tabular-nums text-slate-900">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-slate-500">
            Esses cinco números vivem em <code className="rounded bg-slate-100 px-1 py-0.5">lib/painel/margem.ts</code>.
            O resto da tela sai das regras do checkout: combo da antiga a {brl(PRECO_COMBO_ANTIGA)}, perfume a{' '}
            {brl(PRECO_COMBO_PERFUME)}, Pix {pct(DESCONTO_PIX_PADRAO)}, frete grátis a partir de R$ {FREE_SHIPPING_THRESHOLD}.
          </p>
        </Cartao>

        <Cartao titulo="O que a tabela mostra">
          <ul className="space-y-3 text-sm text-slate-700">
            <li>
              <b className="text-slate-900">O combo da home depende da forma de pagamento.</b> A campeã rende só{' '}
              {brl(PRECO_COMBO_ANTIGA - PREMISSAS.custoCamisa)} brutos e ainda dispara um frete de{' '}
              {brl(PREMISSAS.freteMedio)}. No cartão isso dá {brl(comboCartao.liquido - soCamisa.liquido)} contra
              vender a camisa sozinha. No Pix vira {brl(comboPix.liquido - soCamisaPix.liquido)}, porque a unidade de
              combo não acumula o desconto do Pix. Como o Pix é a maioria dos pedidos, o combo se paga — mas é a
              oferta mais frágil da loja.
            </li>
            <li>
              <b className="text-slate-900">O perfume é o item de menor percentual e o de melhor retorno.</b>{' '}
              {pct(perfumeAvulso.margem)} avulso contra {pct(soCamisa.margem)} da camisa — mas no bump ele acrescenta{' '}
              {brl(ganhoBump)} numa caixa que já ia sair de qualquer jeito. Na Grande Rio, {brl(ganhoBumpGR)}.
            </li>
            <li>
              <b className="text-slate-900">O Pix custa mais que o cartão.</b> {pct(DESCONTO_PIX_PADRAO)} sobre a
              camisa é {brl(camisa2027().price * DESCONTO_PIX_PADRAO)} entregues para evitar{' '}
              {brl(camisa2027().price * PREMISSAS.taxaGateway)} de taxa. A Grande Rio já está fora desse desconto.
            </li>
            <li>
              <b className="text-slate-900">Todo pedido que passa de R$ {FREE_SHIPPING_THRESHOLD} em camisa</b> tira{' '}
              {brl(PREMISSAS.freteMedio)} do líquido. É o único custo da lista que você controla pela configuração do
              Melhor Envio, habilitando um serviço mais barato que o Express.
            </li>
          </ul>
        </Cartao>
      </div>
    </div>
  );
}
