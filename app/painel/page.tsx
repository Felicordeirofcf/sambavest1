// Central de comando: a primeira tela do painel. Mostra como a loja está hoje e na semana,
// onde o funil perde mais gente, o que fazer agora (com a evidência) e as metas.
// Faturamento e lucro estimado aparecem sempre separados. Nada aqui muda anúncio ou preço.
import Link from 'next/link';
import { after } from 'next/server';
import { Kpi } from '../../components/painel/Kpi';
import { Cartao, brl, pct } from '../../components/painel/ui';
import { BarraMeta, Falhas, SeloPrioridade, Titulo } from '../../components/growth/partes';
import { exigirLogin } from '../../lib/painel/auth';
import { growthLigado } from '../../lib/growth/flag';
import { gargaloPrincipal, passosDoFunil } from '../../lib/growth/comandoLogica';
import { metasComProgresso, recomendacoesDoEstado, variacao } from '../../lib/growth/painel';
import VendasPage from './vendas/page';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Busca = Promise<{ grafico?: string; p?: string }>;

export default async function CentralDeComando({ searchParams }: { searchParams: Busca }) {
  // Chave geral desligada: volta para a tela de vendas de antes.
  if (!growthLigado()) return <VendasPage searchParams={searchParams} />;
  await exigirLogin();

  const { lerEstado } = await import('../../lib/growth/contexto');
  const e = await lerEstado();
  // Pedido de aprovação do sistema, aberto uma vez só. Roda depois da resposta para não
  // atrasar a tela; se falhar, a sugestão aparece na lista abaixo do mesmo jeito.
  after(async () => {
    try {
      const { abrirPedidosDoSistema } = await import('../../lib/growth/sugestoes');
      await abrirPedidosDoSistema(e);
    } catch {
      /* sem banco */
    }
  });

  const recs = recomendacoesDoEstado(e);
  const metas = metasComProgresso(e);
  const passos = e.funil7d ? passosDoFunil(e.funil7d) : [];
  const gargalo = e.funil7d ? gargaloPrincipal(e.funil7d) : null;
  const dataHoje = new Date(e.agora).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Titulo
        titulo="Central de comando"
        sub={<span className="first-letter:uppercase">{dataHoje} · comparação com ontem · pedidos pagos no site</span>}
        acao={
          <div className="flex gap-2">
            <Link href="/painel/rotina" className="rounded-lg bg-[#10173a] px-3 py-2 text-sm font-semibold text-white">
              Minha rotina de hoje
            </Link>
            <Link href="/painel/vendas" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
              Desempenho completo
            </Link>
          </div>
        }
      />
      <Falhas falhas={e.falhas} />

      <section aria-label="Hoje" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="Faturamento hoje" valor={brl(e.hoje.faturamento)} anterior={brl(e.ontem.faturamento)} delta={variacao(e.hoje.faturamento, e.ontem.faturamento)} icone="faturamento" />
        <Kpi rotulo="Lucro estimado hoje" valor={brl(e.hoje.lucro)} anterior={null} delta={null} icone="ticket" ajuda="antes dos anúncios; não é o faturamento" />
        <Kpi rotulo="Pedidos pagos hoje" valor={String(e.hoje.pedidos)} anterior={String(e.ontem.pedidos)} delta={variacao(e.hoje.pedidos, e.ontem.pedidos)} icone="pedidos" />
        <Kpi rotulo="Ticket médio hoje" valor={e.hoje.pedidos ? brl(e.hoje.ticket) : '—'} anterior={e.ontem.pedidos ? brl(e.ontem.ticket) : null} delta={e.hoje.pedidos && e.ontem.pedidos ? variacao(e.hoje.ticket, e.ontem.ticket) : null} icone="pecas" />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Cartao titulo="O que fazer agora" className="lg:col-span-2">
          {recs.length === 0 ? (
            <p className="text-sm text-slate-500">Nada urgente nos dados de agora. A rotina de hoje tem as ações de venda.</p>
          ) : (
            <ol className="space-y-3">
              {recs.map((r) => (
                <li key={r.id} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeloPrioridade p={r.prioridade} />
                    <p className="font-semibold text-slate-900">{r.titulo}</p>
                    {r.precisaAprovacao && <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700">Precisa do seu sim</span>}
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{r.evidencia}</p>
                  <p className="mt-1 text-sm text-slate-800">{r.acao}</p>
                  {r.link && (
                    <Link href={r.link} className="mt-2 inline-block text-sm font-semibold text-sky-700 hover:underline">
                      Abrir
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Cartao>

        <Cartao titulo="Metas" acao={<Link href="/painel/metas" className="text-sm font-semibold text-sky-700">Editar</Link>}>
          {metas.length === 0 ? (
            <p className="text-sm text-slate-500">
              Nenhuma meta ainda. <Link href="/painel/metas" className="font-semibold text-sky-700">Criar a primeira</Link>.
            </p>
          ) : (
            <ul className="space-y-4">
              {metas.map(({ meta, p, formatar }) => (
                <li key={meta.id}>
                  <p className="mb-1 text-sm font-semibold text-slate-800">{meta.nome}</p>
                  <BarraMeta p={p} formatar={formatar} />
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Cartao titulo="Semana até agora">
          <dl className="grid grid-cols-2 gap-4 text-sm">
            {[
              ['Faturamento', brl(e.semana.faturamento), variacao(e.semana.faturamento, e.semanaAnterior.faturamento)],
              ['Lucro estimado', brl(e.semana.lucro), variacao(e.semana.lucro, e.semanaAnterior.lucro)],
              ['Pedidos pagos', String(e.semana.pedidos), variacao(e.semana.pedidos, e.semanaAnterior.pedidos)],
              ['Peças', String(e.semana.pecas), variacao(e.semana.pecas, e.semanaAnterior.pecas)],
            ].map(([rotulo, valor, d]) => (
              <div key={rotulo as string}>
                <dt className="text-slate-500">{rotulo as string}</dt>
                <dd className="sv-display text-xl font-bold text-slate-900 tabular-nums">{valor as string}</dd>
                <dd className="text-xs text-slate-500">
                  {d === null ? 'sem base para comparar' : `${(d as number) >= 0 ? '+' : ''}${pct(d as number)} vs mesmo trecho da semana passada`}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-slate-500">Lucro estimado = antes dos anúncios, com as premissas da tela Margem.</p>
        </Cartao>

        <Cartao titulo="Funil do site (7 dias)">
          {!e.funil7d ? (
            <p className="text-sm text-slate-500">Sem dados do funil agora.</p>
          ) : (
            <>
              <ul className="space-y-2 text-sm">
                {passos.map((p) => (
                  <li key={p.rotulo} className={`flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 ${gargalo?.rotulo === p.rotulo ? 'bg-amber-50' : ''}`}>
                    <span className="text-slate-700">{p.rotulo}</span>
                    <span className="tabular-nums text-slate-900">
                      {p.taxa === null ? '—' : pct(p.taxa)} <span className="text-xs text-slate-500">({p.passou} de {p.entrou})</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-slate-700">
                Conversão da loja: <b className="tabular-nums">{e.funil7d.visita ? pct(e.funil7d.pago / e.funil7d.visita) : '—'}</b>{' '}
                <span className="text-xs text-slate-500">({e.funil7d.pago} pagos de {e.funil7d.visita} visitantes)</span>
              </p>
              {gargalo && <p className="mt-1 text-sm text-amber-900">Onde mais se perde gente: {gargalo.rotulo.toLowerCase()}.</p>}
            </>
          )}
        </Cartao>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Cartao titulo="Anúncios (7 dias, só leitura)" acao={<Link href="/painel/anuncios" className="text-sm font-semibold text-sky-700">Abrir</Link>}>
          {!e.anuncios7d ? (
            <p className="text-sm text-slate-500">Aguardando integração: o Meta Ads não respondeu ou não está ligado.</p>
          ) : (
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-slate-500">Investido</dt>
                <dd className="sv-display text-xl font-bold tabular-nums text-slate-900">{brl(e.anuncios7d.gasto)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Lucro depois dos anúncios</dt>
                <dd className={`sv-display text-xl font-bold tabular-nums ${e.anuncios7d.lucroDepoisDosAnuncios < 0 ? 'text-rose-700' : 'text-slate-900'}`}>{brl(e.anuncios7d.lucroDepoisDosAnuncios)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Gasto por pedido pago (CAC aprox.)</dt>
                <dd className="tabular-nums text-slate-900">{e.funil7d?.pago ? brl(e.anuncios7d.gasto / e.funil7d.pago) : '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Pedidos pagos (7 dias, todos os canais)</dt>
                <dd className="tabular-nums text-slate-900">{e.funil7d?.pago ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">ROAS</dt>
                <dd className="tabular-nums text-slate-900">{e.anuncios7d.roas === null ? '—' : e.anuncios7d.roas.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</dd>
              </div>
              <div>
                <dt className="text-slate-500">ROAS para empatar</dt>
                <dd className="tabular-nums text-slate-900">{e.anuncios7d.roasEquilibrio === null ? '—' : e.anuncios7d.roasEquilibrio.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</dd>
              </div>
            </dl>
          )}
          <p className="mt-3 text-xs text-slate-500">O CAC aqui divide o gasto por todos os pedidos pagos, inclusive os orgânicos; o custo real por venda do anúncio é maior. Esta tela não muda campanha, verba nem público. Qualquer mudança passa pela Central de aprovações.</p>
        </Cartao>

        <Cartao titulo="Pendências da operação">
          <ul className="space-y-2 text-sm">
            {[
              ['Pedidos com erro', e.pedidosComErro, '/painel/pedidos'],
              ['Pagos esperando postagem (2+ dias)', e.aDespachar, '/painel/pedidos'],
              ['Conversas esperando resposta', e.conversasEsperando, '/painel/crm'],
              [`Pix não pagos (${brl(e.pixParados.valor)})`, e.pixParados.qtd, '/painel/vendas#recuperar'],
              ['Carrinhos abandonados (30 dias)', e.carrinhos.filter((c) => !c.convertido).length, '/painel/vendas#recuperar'],
              ['Lista de espera', e.listaEspera, '/painel/crm'],
              ['Aprovações esperando você', e.aprovacoesPendentes, '/painel/aprovacoes'],
            ].map(([rotulo, n, href]) => (
              <li key={rotulo as string}>
                <Link href={href as string} className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-50">
                  <span className="text-slate-700">{rotulo as string}</span>
                  <span className={`tabular-nums font-semibold ${(n as number) > 0 ? 'text-slate-900' : 'text-slate-400'}`}>{n as number}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Cartao>
      </div>
    </div>
  );
}
