// Peças visuais do Growth (Central de comando, rotina, metas e aprovações).
import type { ReactNode } from 'react';
import { agruparFalhas } from '../../lib/automacao/kvLogica';
import type { Progresso } from '../../lib/growth/metasLogica';

export function Titulo({ titulo, sub, acao }: { titulo: string; sub?: ReactNode; acao?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="sv-display text-2xl font-extrabold tracking-tight text-slate-900 md:text-3xl">{titulo}</h1>
        {sub && <p className="mt-1 text-sm text-slate-500">{sub}</p>}
      </div>
      {acao}
    </header>
  );
}

const COR_SITUACAO: Record<Progresso['situacao'], { barra: string; texto: string; rotulo: string }> = {
  batida: { barra: 'bg-emerald-500', texto: 'text-emerald-700', rotulo: 'Batida' },
  no_ritmo: { barra: 'bg-sky-500', texto: 'text-sky-700', rotulo: 'No ritmo' },
  atras: { barra: 'bg-amber-500', texto: 'text-amber-800', rotulo: 'Atrás do ritmo' },
  sem_dado: { barra: 'bg-slate-300', texto: 'text-slate-500', rotulo: 'Sem dado' },
};

/** Barra de progresso com a marca de onde deveria estar a essa altura do período. */
export function BarraMeta({ p, formatar }: { p: Progresso; formatar: (v: number) => string }) {
  const c = COR_SITUACAO[p.situacao];
  const largura = Math.min(100, Math.round(p.pct * 100));
  const marca = Math.min(100, Math.round(p.esperado * 100));
  return (
    <div>
      <div className="relative h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={largura} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${c.barra}`} style={{ width: `${largura}%` }} />
        {p.situacao !== 'batida' && p.esperado > 0 && p.esperado < 1 && (
          <span className="absolute top-0 h-full w-0.5 bg-slate-500/60" style={{ left: `${marca}%` }} title="Onde deveria estar agora" />
        )}
      </div>
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs">
        <span className={`font-semibold ${c.texto}`}>{c.rotulo}</span>
        <span className="text-slate-500 tabular-nums">
          {p.atual === null ? 'sem número ainda' : `${formatar(p.atual)} de ${formatar(p.alvo)}`}
          {p.situacao !== 'batida' && p.atual !== null && p.falta > 0 ? ` · faltam ${formatar(p.falta)}` : ''}
        </span>
      </p>
    </div>
  );
}

const COR_PRIORIDADE = { alta: 'bg-rose-50 text-rose-700', media: 'bg-amber-50 text-amber-800', baixa: 'bg-slate-100 text-slate-600' } as const;
export function SeloPrioridade({ p }: { p: keyof typeof COR_PRIORIDADE }) {
  return <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${COR_PRIORIDADE[p]}`}>{p === 'alta' ? 'Alta' : p === 'media' ? 'Média' : 'Baixa'}</span>;
}

export function Falhas({ falhas }: { falhas: string[] }) {
  if (!falhas.length) return null;
  return (
    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 break-words text-xs text-amber-900">
      Não consegui ler agora: {agruparFalhas(falhas)}. O resto da tela usa o que deu para ler; nenhum número foi inventado.
    </p>
  );
}

export const botao = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition disabled:opacity-50';
export const botaoPrincipal = `${botao} bg-[#10173a] text-white hover:bg-[#1c2657]`;
export const botaoSecundario = `${botao} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`;
export const campo = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-400 focus:outline-none';
