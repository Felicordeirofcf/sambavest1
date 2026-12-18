// Central de metas: metas do dia, da semana e do mês com o progresso calculado dos pedidos pagos.
// Métricas que ainda não têm integração (seguidores, inscritos etc.) ficam como "você atualiza o número".
import { Aviso, Cartao, brl } from '../../../components/painel/ui';
import { BotaoEnviando } from '../../../components/painel/BotaoEnviando';
import { BarraMeta, Falhas, Titulo, botaoPrincipal, botaoSecundario, campo } from '../../../components/growth/partes';
import { exigirLogin } from '../../../lib/painel/auth';
import { lerPerfil } from '../../../lib/growth/armazem';
import { METRICAS, PERIODOS_META, desdobrarMetaMensal, type Meta } from '../../../lib/growth/metasLogica';
import { formatadorDaMeta, metasComProgresso } from '../../../lib/growth/painel';
import { removerMetaAcao, salvarMetaAcao, valorManualAcao } from './actions';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export default async function Metas({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string; editar?: string }> }) {
  await exigirLogin();
  const sp = await searchParams;
  const { lerEstado } = await import('../../../lib/growth/contexto');
  const e = await lerEstado();
  const perfil = await lerPerfil().catch(() => null);
  const lista = metasComProgresso(e);
  const editando = e.metas.find((m) => m.id === sp.editar);
  const sugestao = perfil?.metaFaturamentoMes ? desdobrarMetaMensal(perfil.metaFaturamentoMes, e.mes.ticket || e.semana.ticket, e.agora) : null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Titulo titulo="Metas" sub="Progresso calculado dos pedidos pagos no site. Faturamento e lucro estimado são metas separadas." />
      {sp.ok && <Aviso tipo="ok">{sp.ok}</Aviso>}
      {sp.erro && <Aviso tipo="erro">{sp.erro}</Aviso>}
      <Falhas falhas={e.falhas} />

      {(['dia', 'semana', 'mes'] as const).map((periodo) => {
        const doPeriodo = lista.filter((x) => x.meta.periodo === periodo);
        return (
          <Cartao key={periodo} titulo={PERIODOS_META[periodo]}>
            {doPeriodo.length === 0 ? (
              <p className="text-sm text-slate-500">Nenhuma meta para este período.</p>
            ) : (
              <ul className="space-y-5">
                {doPeriodo.map(({ meta, p, formatar }) => (
                  <li key={meta.id}>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-slate-900">{meta.nome}</p>
                      <span className="text-xs text-slate-500">{METRICAS[meta.metrica].fonte}</span>
                    </div>
                    <BarraMeta p={p} formatar={formatar} />
                    <div className="mt-2 flex flex-wrap items-end gap-2">
                      {meta.metrica === 'manual' && (
                        <form action={valorManualAcao} className="flex items-end gap-2">
                          <input type="hidden" name="id" value={meta.id} />
                          <input name="valor" inputMode="decimal" required placeholder="Número de hoje" aria-label="Número atual" defaultValue={meta.valorManual ?? ''} className={`${campo} w-36`} />
                          <button className={botaoSecundario}>Atualizar número</button>
                        </form>
                      )}
                      <a href={`/painel/metas?editar=${meta.id}#form`} className={botaoSecundario}>Editar</a>
                      <form action={removerMetaAcao}>
                        <input type="hidden" name="id" value={meta.id} />
                        <button className={`${botaoSecundario} text-rose-700`}>Remover</button>
                      </form>
                    </div>
                    {meta.metrica === 'manual' && meta.valorManualEm && (
                      <p className="mt-1 text-xs text-slate-500">Atualizado em {new Date(meta.valorManualEm).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        );
      })}

      {sugestao && perfil?.metaFaturamentoMes && (
        <Cartao titulo="Sugestão a partir da sua meta do mês">
          <p className="text-sm text-slate-700">
            Para {brl(perfil.metaFaturamentoMes)} no mês, o ritmo é {brl(sugestao.dia)} por dia e {brl(sugestao.semana)} por semana
            {sugestao.pedidosMes ? `, perto de ${sugestao.pedidosMes} pedidos com o ticket médio de agora` : ''}. Use o formulário abaixo para criar as que quiser.
          </p>
        </Cartao>
      )}

      <FormMeta meta={editando} />
    </div>
  );
}

function FormMeta({ meta }: { meta?: Meta }) {
  const fmt = meta ? formatadorDaMeta(meta) : null;
  return (
    <section id="form" className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="sv-display text-base font-bold text-slate-900">{meta ? `Editar: ${meta.nome}` : 'Nova meta'}</h2>
      <form action={salvarMetaAcao} className="mt-4 grid gap-4 sm:grid-cols-2">
        {meta && <input type="hidden" name="id" value={meta.id} />}
        <label className="text-sm text-slate-700 sm:col-span-2">
          Nome
          <input name="nome" required maxLength={80} defaultValue={meta?.nome} placeholder="Ex.: Vender 10 camisas na semana" className={`${campo} mt-1`} />
        </label>
        <label className="text-sm text-slate-700">
          Período
          <select name="periodo" defaultValue={meta?.periodo || 'semana'} className={`${campo} mt-1`}>
            {Object.entries(PERIODOS_META).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label className="text-sm text-slate-700">
          O que medir
          <select name="metrica" defaultValue={meta?.metrica || 'faturamento'} className={`${campo} mt-1`}>
            {Object.entries(METRICAS).map(([k, v]) => (
              <option key={k} value={k}>{v.rotulo}</option>
            ))}
          </select>
        </label>
        <label className="text-sm text-slate-700">
          Alvo
          <input name="alvo" inputMode="decimal" required defaultValue={meta ? String(meta.alvo) : ''} placeholder="Ex.: 1500" className={`${campo} mt-1`} />
          {fmt && <span className="mt-1 block text-xs text-slate-500">Hoje: {fmt(meta!.alvo)}</span>}
        </label>
        <p className="self-end text-xs text-slate-500">&quot;Outra&quot; serve para o que ainda não tem integração (seguidores, inscritos do canal). Você atualiza o número.</p>
        <div className="flex gap-2 sm:col-span-2">
          <BotaoEnviando texto={meta ? 'Salvar alterações' : 'Criar meta'} enviando="Salvando…" className={botaoPrincipal} />
          {meta && <a href="/painel/metas" className={botaoSecundario}>Cancelar</a>}
        </div>
      </form>
    </section>
  );
}
