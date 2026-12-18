// Central de aprovações: tudo que precisa do sim do dono passa por aqui (publicar, preço, frete,
// anúncios, custos, mensagens em massa). Decidir registra a decisão e o histórico; nesta etapa
// nenhuma decisão dispara ação automática.
import { Aviso, Cartao, brl } from '../../../components/painel/ui';
import { BotaoEnviando } from '../../../components/painel/BotaoEnviando';
import { Titulo, botaoPrincipal, botaoSecundario, campo } from '../../../components/growth/partes';
import { exigirLogin } from '../../../lib/painel/auth';
import { lerAutonomia, listarAprovacoes } from '../../../lib/growth/armazem';
import { MODULOS, NIVEIS, STATUS_APROVACAO, TETO_NIVEL, ordenarFila, type Aprovacao, type Modulo, type Nivel } from '../../../lib/growth/aprovacoesLogica';
import { diaLocal } from '../../../lib/painel/metricas';
import { decidir, mudarAutonomia, novaAprovacao } from './actions';

export const dynamic = 'force-dynamic';

// Fora do componente: o lint do React não aceita Date.now() direto na renderização.
const agoraMs = () => Date.now();

const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const COR: Record<Aprovacao['status'], string> = {
  pendente: 'bg-amber-50 text-amber-800',
  nova_versao: 'bg-violet-50 text-violet-700',
  adiada: 'bg-slate-100 text-slate-600',
  aprovada: 'bg-emerald-50 text-emerald-700',
  recusada: 'bg-rose-50 text-rose-700',
};
const ACAO_TEXTO: Record<string, string> = { criada: 'Criado', aprovar: 'Aprovado', recusar: 'Recusado', adiar: 'Adiado', nova_versao: 'Pediu nova versão', editar: 'Editado', reabrir: 'Reaberto' };

export default async function Aprovacoes({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string; ver?: string }> }) {
  await exigirLogin();
  const sp = await searchParams;
  let erro = '';
  let lista: Aprovacao[] = [];
  let autonomia: Record<Modulo, Nivel> | null = null;
  try {
    [lista, autonomia] = await Promise.all([listarAprovacoes(), lerAutonomia()]);
  } catch (e) {
    erro = (e as Error).message;
  }
  const fila = ordenarFila(lista);
  const abertas = fila.filter((a) => a.status === 'pendente' || a.status === 'nova_versao');
  const outras = fila.filter((a) => !abertas.includes(a));
  const amanha = diaLocal(agoraMs() + 86_400_000);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Titulo titulo="Aprovações" sub="Publicar, preço, frete, cupom, anúncio, custo e mensagem em massa só andam com o seu sim aqui." />
      {sp.ok && <Aviso tipo="ok">{sp.ok}</Aviso>}
      {(sp.erro || erro) && <Aviso tipo="erro">{sp.erro || erro}</Aviso>}

      <section aria-labelledby="fila">
        <h2 id="fila" className="sv-display mb-3 text-lg font-bold text-slate-900">
          Esperando você <span className="text-sm font-semibold text-slate-400">({abertas.length})</span>
        </h2>
        {abertas.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">Nada esperando decisão.</p>
        ) : (
          <ul className="space-y-4">
            {abertas.map((a) => (
              <PedidoCard key={a.id} a={a} amanha={amanha} />
            ))}
          </ul>
        )}
      </section>

      {outras.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white p-5">
          <summary className="cursor-pointer sv-display text-base font-bold text-slate-900">Adiados e decididos ({outras.length})</summary>
          <ul className="mt-4 space-y-4">
            {outras.map((a) => (
              <PedidoCard key={a.id} a={a} amanha={amanha} />
            ))}
          </ul>
        </details>
      )}

      {autonomia && (
        <Cartao titulo="Quanto o sistema pode fazer sozinho">
          <p className="mb-4 text-sm text-slate-600">
            Nesta etapa os níveis ficam registrados e nenhuma ação automática nova foi ligada. Áreas que mexem com dinheiro, preço, publicação ou mensagens em massa têm teto em
            &quot;Prepara e pede aprovação&quot;.
          </p>
          <ul className="divide-y divide-slate-100">
            {(Object.keys(MODULOS) as Modulo[]).map((m) => (
              <li key={m} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-sm font-semibold text-slate-800">{MODULOS[m]}</span>
                <form action={mudarAutonomia} className="flex items-center gap-2">
                  <input type="hidden" name="modulo" value={m} />
                  <select name="nivel" defaultValue={autonomia[m]} aria-label={`Nível de ${MODULOS[m]}`} className={`${campo} w-60`}>
                    {(Object.keys(NIVEIS).map(Number) as Nivel[]).map((n) => (
                      <option key={n} value={n} disabled={n > TETO_NIVEL[m]}>
                        {NIVEIS[n]}
                        {n > TETO_NIVEL[m] ? ' (bloqueado)' : ''}
                      </option>
                    ))}
                  </select>
                  <button className={botaoSecundario}>Salvar</button>
                </form>
              </li>
            ))}
          </ul>
        </Cartao>
      )}

      <details className="rounded-xl border border-slate-200 bg-white p-5">
        <summary className="cursor-pointer sv-display text-base font-bold text-slate-900">Registrar um pedido de aprovação</summary>
        <form action={novaAprovacao} className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="text-sm text-slate-700 sm:col-span-2">
            Título
            <input name="titulo" required maxLength={140} className={`${campo} mt-1`} />
          </label>
          <label className="text-sm text-slate-700">
            Área
            <select name="modulo" defaultValue="outro" className={`${campo} mt-1`}>
              {Object.entries(MODULOS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-700">
            Custo em R$ (se houver)
            <input name="custo" inputMode="decimal" className={`${campo} mt-1`} />
          </label>
          <label className="text-sm text-slate-700 sm:col-span-2">
            O que será feito
            <textarea name="descricao" required rows={3} maxLength={2000} className={`${campo} mt-1`} />
          </label>
          <label className="text-sm text-slate-700 sm:col-span-2">
            Por quê
            <textarea name="motivo" rows={2} maxLength={1000} className={`${campo} mt-1`} />
          </label>
          <label className="text-sm text-slate-700">
            Efeito esperado
            <textarea name="impacto" rows={2} maxLength={1000} className={`${campo} mt-1`} />
          </label>
          <label className="text-sm text-slate-700">
            Risco
            <textarea name="risco" rows={2} maxLength={1000} className={`${campo} mt-1`} />
          </label>
          <div className="sm:col-span-2">
            <BotaoEnviando texto="Criar pedido" enviando="Criando…" className={botaoPrincipal} />
          </div>
        </form>
      </details>
    </div>
  );
}

function PedidoCard({ a, amanha }: { a: Aprovacao; amanha: string }) {
  const decidida = a.status === 'aprovada' || a.status === 'recusada';
  const oculto = (
    <>
      <input type="hidden" name="id" value={a.id} />
    </>
  );
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${COR[a.status]}`}>
          {STATUS_APROVACAO[a.status]}
          {a.status === 'adiada' && a.adiadaAte ? ` até ${new Date(a.adiadaAte).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : ''}
        </span>
        <span className="text-xs text-slate-500">{MODULOS[a.modulo]}</span>
        <span className="text-xs text-slate-400">· {a.origem === 'sistema' ? 'sugerido pelo sistema' : 'criado por você'} em {quando(a.criadaEm)}</span>
      </div>
      <p className="mt-1.5 font-semibold text-slate-900">{a.titulo}</p>
      <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{a.descricao}</p>
      {a.motivo && <p className="mt-2 text-sm text-slate-600"><span className="font-semibold text-slate-700">Por quê: </span>{a.motivo}</p>}
      {a.impacto && <p className="mt-1 whitespace-pre-line text-sm text-slate-600"><span className="font-semibold text-slate-700">Efeito esperado: </span>{a.impacto}</p>}
      {a.risco && <p className="mt-1 text-sm text-slate-600"><span className="font-semibold text-slate-700">Risco: </span>{a.risco}</p>}
      {a.custo !== undefined && <p className="mt-1 text-sm text-slate-600"><span className="font-semibold text-slate-700">Custo: </span>{brl(a.custo)}</p>}

      <div className="mt-3 flex flex-wrap items-end gap-2">
        {decidida ? (
          <form action={decidir}>
            {oculto}
            <button name="acao" value="reabrir" className={botaoSecundario}>Reabrir</button>
          </form>
        ) : (
          <>
            <form action={decidir} className="flex flex-wrap items-end gap-2">
              {oculto}
              <input name="nota" maxLength={500} placeholder="Observação (obrigatória para nova versão)" aria-label="Observação" className={`${campo} w-72`} />
              <button name="acao" value="aprovar" className={`${botaoPrincipal} bg-emerald-700 hover:bg-emerald-800`}>Aprovar</button>
              <button name="acao" value="recusar" className={botaoSecundario}>Recusar</button>
              <button name="acao" value="nova_versao" className={botaoSecundario}>Pedir nova versão</button>
            </form>
            <form action={decidir} className="flex items-end gap-2">
              {oculto}
              <input type="date" name="adiarAte" min={amanha} defaultValue={amanha} aria-label="Rever em" className={`${campo} w-40`} />
              <button name="acao" value="adiar" className={botaoSecundario}>Adiar</button>
            </form>
          </>
        )}
      </div>

      {!decidida && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-sky-700">Editar o pedido</summary>
          <form action={decidir} className="mt-3 grid gap-3">
            {oculto}
            <input name="titulo" defaultValue={a.titulo} maxLength={140} aria-label="Título" className={campo} />
            <textarea name="descricao" defaultValue={a.descricao} rows={3} maxLength={2000} aria-label="O que será feito" className={campo} />
            <textarea name="motivo" defaultValue={a.motivo} rows={2} maxLength={1000} aria-label="Por quê" className={campo} />
            <textarea name="impacto" defaultValue={a.impacto || ''} rows={2} maxLength={1000} aria-label="Efeito esperado" className={campo} />
            <textarea name="risco" defaultValue={a.risco || ''} rows={2} maxLength={1000} aria-label="Risco" className={campo} />
            <div>
              <button name="acao" value="editar" className={botaoSecundario}>Salvar edição</button>
            </div>
          </form>
        </details>
      )}

      <details className="mt-2 text-xs text-slate-500">
        <summary className="cursor-pointer">Histórico ({a.historico.length})</summary>
        <ul className="mt-2 space-y-1">
          {a.historico.map((h, i) => (
            <li key={i}>
              {quando(h.em)} · {ACAO_TEXTO[h.acao] || h.acao}
              {h.nota ? `: ${h.nota}` : ''}
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}
