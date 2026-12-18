// Central de aprovações: tudo que precisa do sim do dono passa por aqui (publicar, preço, frete,
// anúncios, custos, mensagens em massa). Decidir registra a decisão e o histórico. Só pedidos com
// mudança liberada (hoje, o limite do frete grátis) são aplicados ao aprovar, com botão Desfazer.
import { Aviso, Cartao, brl } from '../../../components/painel/ui';
import { BotaoEnviando } from '../../../components/painel/BotaoEnviando';
import { Titulo, botaoPrincipal, botaoSecundario, campo } from '../../../components/growth/partes';
import { exigirLogin } from '../../../lib/painel/auth';
import { lerAutonomia, listarAprovacoes } from '../../../lib/growth/armazem';
import { MODULOS, NIVEIS, STATUS_APROVACAO, TETO_NIVEL, ordenarFila, type Aprovacao, type Modulo, type Nivel } from '../../../lib/growth/aprovacoesLogica';
import { diaLocal } from '../../../lib/painel/metricas';
import { aplicarDeNovo, decidir, desfazer, mudarAutonomia, novaAprovacao, pedirMudancaFrete } from './actions';
import { descreverExecucao, situacaoExecucao } from '../../../lib/growth/execucaoLogica';
import { lerLimiteFrete } from '../../../lib/configLoja';
import { FREE_SHIPPING_THRESHOLD, formatarLimite, LIMITE_FRETE_MAX, LIMITE_FRETE_MIN } from '../../../lib/shipping';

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
const ACAO_TEXTO: Record<string, string> = { criada: 'Criado', aprovar: 'Aprovado', recusar: 'Recusado', adiar: 'Adiado', nova_versao: 'Pediu nova versão', editar: 'Editado', reabrir: 'Reaberto', aplicada: 'Aplicado na loja', falhou: 'Falhou ao aplicar', desfeita: 'Desfeito' };

export default async function Aprovacoes({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string; ver?: string }> }) {
  await exigirLogin();
  const sp = await searchParams;
  let erro = '';
  let lista: Aprovacao[] = [];
  let autonomia: Record<Modulo, Nivel> | null = null;
  let limiteFrete = FREE_SHIPPING_THRESHOLD;
  try {
    [lista, autonomia, limiteFrete] = await Promise.all([listarAprovacoes(), lerAutonomia(), lerLimiteFrete(true)]);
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

      <Cartao titulo="Frete grátis">
        <p className="text-sm text-slate-700">
          Agora o frete grátis começa em <b>R$ {formatarLimite(limiteFrete)}</b> em camisas (perfume e colônia não contam; a Retrô sempre tem frete grátis).
          {limiteFrete !== FREE_SHIPPING_THRESHOLD && <> O padrão do código é R$ {formatarLimite(FREE_SHIPPING_THRESHOLD)}.</>}
        </p>
        <form action={pedirMudancaFrete} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-sm text-slate-700">
            Novo valor (R$)
            <input name="valor" required inputMode="decimal" placeholder={String(limiteFrete)} aria-describedby="faixa-frete" className={`${campo} mt-1 w-32`} />
          </label>
          <label className="flex-1 text-sm text-slate-700">
            Por quê (opcional)
            <input name="motivo" maxLength={1000} className={`${campo} mt-1`} />
          </label>
          <BotaoEnviando texto="Pedir mudança" enviando="Criando…" className={botaoSecundario} />
        </form>
        <p id="faixa-frete" className="mt-2 text-xs text-slate-500">
          Cria um pedido na fila. A mudança só vale quando você aprovar, e pode ser desfeita no próprio pedido. Faixa aceita: R$ {LIMITE_FRETE_MIN} a R$ {LIMITE_FRETE_MAX}.
        </p>
      </Cartao>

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
            Os níveis ficam registrados e o sistema nunca aplica nada sem o seu Aprovar. Áreas que mexem com dinheiro, preço, publicação ou mensagens em massa têm teto em
            &quot;Prepara e pede aprovação&quot;. Hoje só o limite do frete grátis é aplicado sozinho ao aprovar.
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
  const situacao = situacaoExecucao(a);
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
      {a.chave?.startsWith('conteudo:') && (
        <a href={`/painel/conteudo/${a.chave.split(':')[1]}`} className="mt-0.5 inline-block text-xs font-semibold text-sky-700 underline">Abrir a peça no calendário</a>
      )}
      <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{a.descricao}</p>
      {a.motivo && <p className="mt-2 text-sm text-slate-600"><span className="font-semibold text-slate-700">Por quê: </span>{a.motivo}</p>}
      {a.impacto && <p className="mt-1 whitespace-pre-line text-sm text-slate-600"><span className="font-semibold text-slate-700">Efeito esperado: </span>{a.impacto}</p>}
      {a.risco && <p className="mt-1 text-sm text-slate-600"><span className="font-semibold text-slate-700">Risco: </span>{a.risco}</p>}
      {a.custo !== undefined && <p className="mt-1 text-sm text-slate-600"><span className="font-semibold text-slate-700">Custo: </span>{brl(a.custo)}</p>}
      {a.execucao && <Execucao a={a} />}

      <div className="mt-3 flex flex-wrap items-end gap-2">
        {decidida ? (
          <>
            {situacao === 'aplicada' ? (
              <form action={desfazer}>
                {oculto}
                <BotaoEnviando texto="Desfazer a mudança" enviando="Desfazendo…" className={botaoSecundario} />
              </form>
            ) : (
              <form action={decidir}>
                {oculto}
                <button name="acao" value="reabrir" className={botaoSecundario}>Reabrir</button>
              </form>
            )}
            {(situacao === 'falhou' || situacao === 'nao_aplicada') && (
              <form action={aplicarDeNovo}>
                {oculto}
                <BotaoEnviando texto="Aplicar agora" enviando="Aplicando…" className={botaoPrincipal} />
              </form>
            )}
          </>
        ) : (
          <>
            <form action={decidir} className="flex flex-wrap items-end gap-2">
              {oculto}
              <input name="nota" maxLength={500} placeholder="Observação (obrigatória para nova versão)" aria-label="Observação" className={`${campo} w-72`} />
              <button name="acao" value="aprovar" className={`${botaoPrincipal} bg-emerald-700 hover:bg-emerald-800`}>{a.execucao ? 'Aprovar e aplicar' : 'Aprovar'}</button>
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

function Execucao({ a }: { a: Aprovacao }) {
  const s = situacaoExecucao(a);
  const ap = a.aplicacao;
  const reais = (v?: number) => (v === undefined ? '' : `R$ ${formatarLimite(v)}`);
  const caixa =
    s === 'aplicada' ? 'bg-emerald-50 text-emerald-900 ring-emerald-200' : s === 'falhou' || s === 'nao_aplicada' ? 'bg-rose-50 text-rose-900 ring-rose-200' : 'bg-sky-50 text-sky-900 ring-sky-200';
  return (
    <p className={`mt-2 rounded-lg px-3 py-2 text-sm ring-1 ${caixa}`}>
      {s === 'espera_aprovacao' && <>⚙️ {descreverExecucao(a.execucao!)}</>}
      {s === 'aplicada' && ap && <>✅ Valendo desde {quando(ap.em)}: o frete grátis foi de {reais(ap.de)} para {reais(ap.para)}. Desfazer volta para {reais(ap.de)}.</>}
      {s === 'desfeita' && ap && <>↩️ Aplicado em {quando(ap.em)} e desfeito em {quando(ap.desfeitaEm!)} (voltou para {reais(ap.de)}).</>}
      {s === 'falhou' && ap && <>⚠️ Aprovado, mas não aplicado em {quando(ap.em)}: {ap.detalhe}. Nada mudou na loja.</>}
      {s === 'nao_aplicada' && <>⚠️ Aprovado, mas a mudança ainda não foi aplicada.</>}
    </p>
  );
}
