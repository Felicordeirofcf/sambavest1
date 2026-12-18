// Links com origem e canal do WhatsApp: monta links rastreáveis, conta cliques no link curto do
// canal, guarda o número de membros (digitado) e mostra as vendas pagas por origem.
// Clique não é membro: são números separados de propósito. Nada aqui é inventado.
import Link from 'next/link';
import { Aviso, Cartao, brl } from '../../../../components/painel/ui';
import { BotaoEnviando } from '../../../../components/painel/BotaoEnviando';
import { BotaoCopiar } from '../../../../components/growth/BotaoCopiar';
import { Falhas, Titulo, botaoSecundario, campo } from '../../../../components/growth/partes';
import { exigirLogin } from '../../../../lib/painel/auth';
import { cliquesPorOrigem, DESTINOS, lerMembros, METAS_CANAL } from '../../../../lib/growth/conteudo';
import { ORIGENS, linkComOrigem, linkDoCanal, origemLinkValida, vendasPorOrigem, type OrigemLink } from '../../../../lib/growth/conteudoLogica';
import { estadoPublicacao } from '../../../../lib/growth/metaPublicar';
import { STATUS_PAGO, pedidosRecentes } from '../../../../lib/painel/dados';
import { membrosCanalAcao } from '../actions';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://sambavest.com').replace(/\/$/, '');

type Busca = { ok?: string; erro?: string; base?: string; origem?: string; campanha?: string; peca?: string };

// Fora do componente: o lint trata Date.now() dentro dele como efeito (react-hooks/purity).
const agoraMs = () => Date.now();

export default async function Links({ searchParams }: { searchParams: Promise<Busca> }) {
  await exigirLogin();
  const sp = await searchParams;
  const falhas: string[] = [];
  const [cliques, membros, pedidos] = await Promise.all([
    cliquesPorOrigem('canal', 30).catch(() => (falhas.push('cliques do canal'), [])),
    lerMembros().catch(() => (falhas.push('membros do canal'), [])),
    pedidosRecentes(60, { rapido: true }).catch(() => (falhas.push('pedidos'), [])),
  ]);
  const desde = agoraMs() - 30 * 86_400_000;
  const vendas = vendasPorOrigem(pedidos.filter((p) => STATUS_PAGO.includes(p.status) && (p.pago ?? 0) >= desde));
  const totalCliques = cliques.reduce((s, c) => s + c.cliques, 0);
  const atual = membros[0];
  const proximaMeta = atual ? METAS_CANAL.find((m) => m > atual.membros) : METAS_CANAL[0];
  const ha7 = atual ? membros.find((r) => Date.parse(`${r.dia}T12:00:00-03:00`) <= Date.parse(`${atual.dia}T12:00:00-03:00`) - 7 * 86_400_000) : undefined;

  let gerado: string | null = null;
  let erroLink: string | null = null;
  if (sp.base) {
    try {
      const base = new URL(sp.base);
      if (base.protocol !== 'https:' || !/(^|\.)sambavest\.com$/.test(base.hostname)) throw new Error('Use um link da loja (sambavest.com).');
      if (!origemLinkValida(sp.origem)) throw new Error('Escolha de onde o link vai sair.');
      gerado = linkComOrigem(base.toString(), sp.origem, sp.campanha || 'organico', sp.peca);
    } catch (e) {
      erroLink = e instanceof TypeError || !(e instanceof Error) ? 'Link inválido.' : e.message;
    }
  }
  const publicacao = await estadoPublicacao();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href="/painel/conteudo" className="text-sm text-slate-500 hover:text-slate-800">← Calendário</Link>
      <Titulo titulo="Links e origem" sub="De onde vem quem entra no canal e quem compra. Cliques e membros são números separados." />
      {sp.ok && <Aviso tipo="ok">{sp.ok}</Aviso>}
      {sp.erro && <Aviso tipo="erro">{sp.erro}</Aviso>}
      <Falhas falhas={falhas} />

      <Cartao titulo={`Canal ${DESTINOS.canal.nome}`}>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-slate-500">Membros (você digita)</p>
            <p className="sv-display text-2xl font-bold tabular-nums text-slate-900">{atual ? atual.membros.toLocaleString('pt-BR') : '—'}</p>
            <p className="text-xs text-slate-500">
              {atual ? `em ${atual.dia.split('-').reverse().join('/')}` : 'sem número ainda'}
              {atual && ha7 ? ` · ${atual.membros - ha7.membros >= 0 ? '+' : ''}${atual.membros - ha7.membros} em 7 dias` : ''}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Próxima meta</p>
            <p className="sv-display text-2xl font-bold tabular-nums text-slate-900">{proximaMeta ? proximaMeta.toLocaleString('pt-BR') : 'todas batidas'}</p>
            <p className="text-xs text-slate-500">Metas do plano: {METAS_CANAL.join(', ')}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Cliques no link do canal (30 dias)</p>
            <p className="sv-display text-2xl font-bold tabular-nums text-slate-900">{totalCliques.toLocaleString('pt-BR')}</p>
            <p className="text-xs text-slate-500">Só conta quem usou os links abaixo</p>
          </div>
        </div>
        <form action={membrosCanalAcao} className="mt-4 flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-slate-600">
            Membros hoje (abra o canal no celular e veja o número)
            <input name="membros" inputMode="numeric" required className={`${campo} mt-1 w-40`} />
          </label>
          <BotaoEnviando texto="Salvar número" enviando="Salvando…" className={botaoSecundario} />
        </form>
        {cliques.length > 0 && (
          <ul className="mt-4 space-y-1 text-sm">
            {cliques.map((c) => (
              <li key={c.origem} className="flex justify-between gap-3">
                <span className="text-slate-700">{c.origem in ORIGENS ? ORIGENS[c.origem as OrigemLink] : 'Outro link'}</span>
                <span className="tabular-nums text-slate-500">{c.cliques}</span>
              </li>
            ))}
          </ul>
        )}
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-slate-700">Links curtos do canal, um por lugar</summary>
          <ul className="mt-2 space-y-1.5 text-sm">
            {(Object.keys(ORIGENS) as OrigemLink[]).map((o) => {
              const l = linkDoCanal(SITE, o);
              return (
                <li key={o} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-700">{ORIGENS[o]}</span>
                  <span className="flex items-center gap-2">
                    <code className="rounded bg-slate-50 px-1.5 py-0.5 text-xs text-slate-700">{l.replace(/^https:\/\//, '')}</code>
                    <BotaoCopiar texto={l} className="text-xs font-semibold text-sky-700" />
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-slate-500">Cada link leva direto ao canal e conta o clique pela origem (no máximo 5 por pessoa por hora, robôs ficam de fora).</p>
        </details>
      </Cartao>

      <Cartao titulo="Link da loja com origem">
        <form action="/painel/conteudo/links" className="grid gap-2 sm:grid-cols-2">
          <input name="base" required defaultValue={sp.base || `${SITE}/`} placeholder="Link da loja ou do produto" aria-label="Link da loja ou do produto" className={`${campo} sm:col-span-2`} />
          <select name="origem" defaultValue={sp.origem || 'bio'} aria-label="De onde o link vai sair" className={campo}>
            {Object.entries(ORIGENS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <input name="campanha" defaultValue={sp.campanha} placeholder="Campanha (ex.: natal-grande-rio)" aria-label="Campanha" className={campo} />
          <input name="peca" defaultValue={sp.peca} placeholder="Peça (ex.: reel-sankofa), opcional" aria-label="Peça" className={campo} />
          <button className={botaoSecundario}>Montar link</button>
        </form>
        {erroLink && <p className="mt-3 text-sm text-rose-700">{erroLink}</p>}
        {gerado && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3">
            <code className="break-all text-xs text-slate-800">{gerado}</code>
            <BotaoCopiar texto={gerado} className={botaoSecundario} />
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">O site já guarda essa origem no pedido. A venda aparece abaixo com a origem do link.</p>
      </Cartao>

      <Cartao titulo="Vendas pagas por origem (30 dias)">
        {vendas.length === 0 ? (
          <p className="text-sm text-slate-500">Sem vendas pagas no período.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {vendas.map((v) => (
              <li key={v.origem} className="flex justify-between gap-3">
                <span className="text-slate-700">{v.origem}</span>
                <span className="tabular-nums text-slate-500">
                  {v.pedidos} {v.pedidos === 1 ? 'pedido' : 'pedidos'} · {brl(v.faturamento)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">Faturamento, não lucro. &quot;Sem origem&quot; é quem chegou sem link marcado (digitou o endereço, veio do Google, link antigo).</p>
      </Cartao>

      <Cartao titulo="Central social (comentários e mensagens)">
        <p className="text-sm text-slate-700">
          <span className="font-semibold">Aguardando integração.</span> Ler e responder comentários e mensagens do Instagram e do Facebook por aqui exige um app da Meta aprovado (App Review) com as permissões{' '}
          <code className="text-xs">instagram_manage_comments</code>, <code className="text-xs">instagram_manage_messages</code>, <code className="text-xs">pages_messaging</code> e <code className="text-xs">pages_read_engagement</code>, um token de página e um webhook. Publicar direto daqui exige <code className="text-xs">instagram_content_publish</code> e <code className="text-xs">pages_manage_posts</code>.
        </p>
        <p className="mt-2 text-sm text-slate-700">
          Enquanto isso, responda pela{' '}
          <a href="https://business.facebook.com/latest/inbox" target="_blank" rel="noreferrer" className="underline">caixa de entrada do Business Suite</a>, que junta Instagram e Facebook.
        </p>
        {!publicacao.ligada && <p className="mt-2 text-xs text-slate-500">Falta configurar: {publicacao.faltando.join(', ')}.</p>}
      </Cartao>
    </div>
  );
}
