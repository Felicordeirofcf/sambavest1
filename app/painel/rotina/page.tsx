// Minha rotina: o plano do dia gerado pelos dados da loja, separado em o que você faz,
// o que o sistema executa, o que depende da sua aprovação, o que pode delegar e o que fica para depois.
// A rotina é gerada pelo cron da loja às 6h; esta tela também gera na hora se ainda não existir.
import Link from 'next/link';
import { Aviso, Cartao } from '../../../components/painel/ui';
import { BotaoEnviando } from '../../../components/painel/BotaoEnviando';
import { Falhas, SeloPrioridade, Titulo, botaoPrincipal, botaoSecundario, campo } from '../../../components/growth/partes';
import { exigirLogin } from '../../../lib/painel/auth';
import { diaLocal } from '../../../lib/painel/metricas';
import { lerPerfil, lerRotina } from '../../../lib/growth/armazem';
import { CATEGORIAS, PERFIL_PADRAO, type Categoria, type Tarefa } from '../../../lib/growth/rotinaLogica';
import { acaoTarefa, gerarDeNovo, salvarPerfilRotina } from './actions';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const DIA = 86_400_000;
const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const STATUS: Record<Tarefa['status'], string> = { pendente: '', feita: 'Feita', pulada: 'Pulada', remarcada: 'Remarcada' };
const ORDEM: Categoria[] = ['eu', 'aprovacao', 'ia', 'delegavel', 'nao_agora'];
const AJUDA: Record<Categoria, string> = {
  eu: 'Cabe no tempo que você disse ter hoje, na ordem de prioridade.',
  aprovacao: 'Só andam com o seu sim na Central de aprovações.',
  ia: 'Rodam sozinhas no servidor da loja. Você só confere se quiser.',
  delegavel: 'Alguém de confiança pode fazer com as instruções abaixo.',
  nao_agora: 'Fica para depois, por decisão sua ou porque não coube hoje.',
};

const agoraMs = () => Date.now();

export default async function MinhaRotina({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  await exigirLogin();
  const sp = await searchParams;
  const { lerEstado } = await import('../../../lib/growth/contexto');
  const { rotinaDoDia, analiseDoDia, revisaoDaSemana } = await import('../../../lib/growth/rotina');

  let erro = '';
  const agora = agoraMs();
  // O que não depende do estado da loja é lido junto com ele
  const [estado, perfil, ontem] = await Promise.all([
    lerEstado(agora),
    lerPerfil().catch(() => null),
    lerRotina(diaLocal(agora - DIA)).catch(() => null),
  ]);
  const [lidaRotina, revisao] = await Promise.all([
    rotinaDoDia(estado).then(
      (r) => ({ r, falha: '' }),
      (e: Error) => ({ r: null, falha: e.message })
    ),
    revisaoDaSemana(estado).catch(() => null),
  ]);
  const rotina = lidaRotina.r;
  if (lidaRotina.falha) erro = lidaRotina.falha;
  const analise = rotina ? analiseDoDia(rotina, estado) : null;
  const amanha = diaLocal(estado.agora + DIA);
  const p = perfil || { ...PERFIL_PADRAO, respondidoEm: 0 };
  const minutosMeus = rotina ? rotina.tarefas.filter((t) => t.categoria === 'eu' && t.status === 'pendente').reduce((s, t) => s + t.duracaoMin, 0) : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Titulo
        titulo="Minha rotina"
        sub={new Date(estado.agora).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' })}
        acao={
          <form action={gerarDeNovo}>
            <BotaoEnviando texto="Gerar de novo com os dados de agora" enviando="Gerando…" className={botaoSecundario} />
          </form>
        }
      />
      {sp.ok && <Aviso tipo="ok">{sp.ok}</Aviso>}
      {(sp.erro || erro) && <Aviso tipo="erro">{sp.erro || erro}</Aviso>}
      <Falhas falhas={estado.falhas} />

      {!perfil && (
        <Aviso>
          Esta rotina usa um horário padrão (9h às 18h, 2 h por dia). Responda as perguntas abaixo, em 1 minuto, para eu montar o dia no seu tempo real.
        </Aviso>
      )}

      {rotina && (
        <Cartao>
          <p className="text-slate-800">{rotina.resumo}</p>
          <p className="mt-2 text-xs text-slate-500">
            Gerada às {new Date(rotina.geradaEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })} · {minutosMeus} min de tarefas suas ainda em aberto
          </p>
        </Cartao>
      )}

      {rotina &&
        ORDEM.map((cat) => {
          const lista = rotina.tarefas.filter((t) => t.categoria === cat);
          if (!lista.length) return null;
          return (
            <section key={cat} aria-labelledby={`cat-${cat}`}>
              <h2 id={`cat-${cat}`} className="sv-display text-lg font-bold text-slate-900">
                {CATEGORIAS[cat]} <span className="text-sm font-semibold text-slate-400">({lista.length})</span>
              </h2>
              <p className="mb-3 text-xs text-slate-500">{AJUDA[cat]}</p>
              <ul className="space-y-3">
                {lista.map((t) => (
                  <TarefaCard key={t.id} t={t} dia={rotina.dia} amanha={amanha} />
                ))}
              </ul>
            </section>
          );
        })}

      <div className="grid gap-6 md:grid-cols-2">
        <Cartao titulo="Como está o dia">
          <p className="text-sm text-slate-700">{analise ? analise.texto : 'Sem rotina hoje.'}</p>
          {ontem?.analise && (
            <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-600">
              <span className="font-semibold text-slate-700">Ontem: </span>
              {ontem.analise.texto}
            </p>
          )}
        </Cartao>
        <Cartao titulo="Revisão dos últimos 7 dias">
          <p className="text-sm text-slate-700">{revisao ? revisao.texto : 'Não consegui montar a revisão agora.'}</p>
          <p className="mt-3 text-xs text-slate-500">
            As metas ficam em <Link href="/painel/metas" className="font-semibold text-sky-700">Metas</Link>.
          </p>
        </Cartao>
      </div>

      <details id="perfil" className="rounded-xl border border-slate-200 bg-white p-5" open={!perfil}>
        <summary className="cursor-pointer sv-display text-base font-bold text-slate-900">Meu tempo e meus limites</summary>
        <form action={salvarPerfilRotina} className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="text-sm text-slate-700">
            Começo às
            <input type="time" name="horaInicio" defaultValue={p.horaInicio} required className={`${campo} mt-1`} />
          </label>
          <label className="text-sm text-slate-700">
            Paro às
            <input type="time" name="horaFim" defaultValue={p.horaFim} required className={`${campo} mt-1`} />
          </label>
          <label className="text-sm text-slate-700">
            Minutos por dia para a loja
            <input type="number" name="minutosPorDia" min={15} max={720} step={15} defaultValue={p.minutosPorDia} required className={`${campo} mt-1`} />
          </label>
          <label className="text-sm text-slate-700">
            Coberturas de eventos por semana (opcional)
            <input type="number" name="coberturas" min={0} max={14} defaultValue={p.coberturasPorSemana ?? ''} className={`${campo} mt-1`} />
          </label>
          <fieldset className="text-sm text-slate-700 sm:col-span-2">
            <legend>Dias de folga (rotina curta, até 30 min)</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {SEMANA.map((d, i) => (
                <label key={d} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5">
                  <input type="checkbox" name="folga" value={i} defaultChecked={p.diasDeFolga.includes(i)} /> {d}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="text-sm text-slate-700 sm:col-span-2">
            Compromissos fixos (faculdade, trabalho, aulas)
            <textarea name="compromissos" rows={2} maxLength={500} defaultValue={p.compromissos} className={`${campo} mt-1`} placeholder="Ex.: trabalho das 9h às 18h; faculdade à noite" />
          </label>
          <label className="text-sm text-slate-700">
            Meta de faturamento do mês, em R$ (opcional)
            <input inputMode="decimal" name="metaMes" defaultValue={p.metaFaturamentoMes ?? ''} className={`${campo} mt-1`} />
          </label>
          <label className="text-sm text-slate-700">
            Máximo que topa gastar por mês, em R$ (opcional)
            <input inputMode="decimal" name="orcamento" defaultValue={p.orcamentoMaxMes ?? ''} className={`${campo} mt-1`} />
          </label>
          <p className="text-xs text-slate-500 sm:col-span-2">O orçamento só limita sugestões. Nenhum gasto acontece sem o seu sim na Central de aprovações.</p>
          <div className="sm:col-span-2">
            <BotaoEnviando texto="Salvar e refazer a rotina de hoje" enviando="Salvando…" className={botaoPrincipal} />
          </div>
        </form>
      </details>
    </div>
  );
}

function TarefaCard({ t, dia, amanha }: { t: Tarefa; dia: string; amanha: string }) {
  const fechada = t.status !== 'pendente';
  return (
    <li id={`t-${t.id}`} className={`rounded-xl border p-4 ${fechada ? 'border-slate-100 bg-slate-50' : 'border-slate-200 bg-white'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="tabular-nums text-sm font-semibold text-slate-500">{t.horario}</span>
        <span className="text-xs text-slate-500">{t.duracaoMin} min</span>
        <SeloPrioridade p={t.prioridade} />
        {t.deDia && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">remarcada de {t.deDia.split('-').reverse().slice(0, 2).join('/')}</span>}
        {fechada && <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">{STATUS[t.status]}{t.remarcadaPara ? ` para ${t.remarcadaPara.split('-').reverse().slice(0, 2).join('/')}` : ''}</span>}
      </div>
      <p className={`mt-1 font-semibold ${fechada ? 'text-slate-500 line-through decoration-slate-300' : 'text-slate-900'}`}>{t.titulo}</p>
      <p className="mt-1 text-sm text-slate-700">{t.descricao}</p>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer font-semibold text-sky-700">Por que, o que ganho e como fazer</summary>
        <p className="mt-2 text-slate-600"><span className="font-semibold text-slate-700">Por que: </span>{t.motivo}</p>
        <p className="mt-1 text-slate-600"><span className="font-semibold text-slate-700">O que ganho: </span>{t.beneficio}</p>
        {t.instrucoes.length > 0 && (
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-slate-700">
            {t.instrucoes.map((i, n) => (
              <li key={n}>{i}</li>
            ))}
          </ol>
        )}
      </details>
      {t.resultado && <p className="mt-2 text-sm text-emerald-800"><span className="font-semibold">Resultado: </span>{t.resultado}</p>}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        {t.link && (
          <Link href={t.link} className={botaoSecundario}>
            Abrir
          </Link>
        )}
        {t.categoria !== 'ia' &&
          (fechada ? (
            <form action={acaoTarefa}>
              <input type="hidden" name="dia" value={dia} />
              <input type="hidden" name="id" value={t.id} />
              <button name="acao" value="desfazer" className={botaoSecundario}>Desfazer</button>
            </form>
          ) : (
            <>
              <form action={acaoTarefa} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="dia" value={dia} />
                <input type="hidden" name="id" value={t.id} />
                <input name="resultado" maxLength={300} placeholder="Resultado (opcional)" aria-label="Resultado da tarefa" className={`${campo} w-48`} />
                <button name="acao" value="feita" className={botaoPrincipal}>Feito</button>
                <button name="acao" value="pulada" className={botaoSecundario}>Pular</button>
              </form>
              <form action={acaoTarefa} className="flex items-end gap-2">
                <input type="hidden" name="dia" value={dia} />
                <input type="hidden" name="id" value={t.id} />
                <input type="date" name="para" min={amanha} defaultValue={amanha} aria-label="Remarcar para" className={`${campo} w-40`} />
                <button name="acao" value="remarcar" className={botaoSecundario}>Remarcar</button>
              </form>
            </>
          ))}
      </div>
    </li>
  );
}
