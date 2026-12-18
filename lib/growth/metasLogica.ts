// Central de metas: regras puras (sem banco), para poder testar.
//
// O valor de cada meta vem de dado real da loja (pedidos pagos) ou é digitado pelo dono
// quando a fonte ainda não está conectada (seguidores, inscritos do canal etc.).
// Faturamento e lucro estimado são métricas DIFERENTES: nunca somar uma na outra.

export const PERIODOS_META = { dia: 'Hoje', semana: 'Esta semana', mes: 'Este mês' } as const;
export type PeriodoMeta = keyof typeof PERIODOS_META;

export const METRICAS = {
  faturamento: { rotulo: 'Faturamento', dinheiro: true, fonte: 'Pedidos pagos no site' },
  lucro: { rotulo: 'Lucro estimado (antes dos anúncios)', dinheiro: true, fonte: 'Pedidos pagos menos custo, imposto, taxa e frete bancado' },
  pedidos: { rotulo: 'Pedidos pagos', dinheiro: false, fonte: 'Pedidos pagos no site' },
  pecas: { rotulo: 'Peças vendidas', dinheiro: false, fonte: 'Pedidos pagos no site' },
  ticket: { rotulo: 'Ticket médio', dinheiro: true, fonte: 'Pedidos pagos no site' },
  manual: { rotulo: 'Outra (você atualiza)', dinheiro: false, fonte: 'Aguardando integração: você atualiza o número' },
} as const;
export type Metrica = keyof typeof METRICAS;

export type Meta = {
  id: string;
  nome: string;
  periodo: PeriodoMeta;
  metrica: Metrica;
  alvo: number;
  /** Só para métrica manual. */
  valorManual?: number;
  valorManualEm?: number;
  criadaEm: number;
  ativa: boolean;
};

export type ValoresPeriodo = { faturamento: number; lucro: number; pedidos: number; pecas: number; ticket: number };

const FUSO = 'America/Sao_Paulo';
const DIA = 86_400_000;

/** Partes da data em São Paulo. */
function partesSP(ms: number) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const semana = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  return { ano: Number(p.year), mes: Number(p.month), dia: Number(p.day), semana, hora: Number(p.hour), minuto: Number(p.minute) };
}

/** Meia-noite de São Paulo (UTC-3, sem horário de verão desde 2019) do dia de `ms`. */
export function inicioDoDiaSP(ms: number): number {
  const p = partesSP(ms);
  return Date.UTC(p.ano, p.mes - 1, p.dia, 3, 0, 0);
}

/** Início e fim do período (semana começa na segunda-feira). */
export function intervaloMeta(periodo: PeriodoMeta, agora: number): { inicio: number; fim: number } {
  const hoje = inicioDoDiaSP(agora);
  if (periodo === 'dia') return { inicio: hoje, fim: hoje + DIA };
  if (periodo === 'semana') {
    const s = partesSP(agora).semana; // 0 = domingo
    const desdeSegunda = (s + 6) % 7;
    const inicio = hoje - desdeSegunda * DIA;
    return { inicio, fim: inicio + 7 * DIA };
  }
  const p = partesSP(agora);
  const inicio = Date.UTC(p.ano, p.mes - 1, 1, 3, 0, 0);
  const fim = Date.UTC(p.mes === 12 ? p.ano + 1 : p.ano, p.mes === 12 ? 0 : p.mes, 1, 3, 0, 0);
  return { inicio, fim };
}

export type Situacao = 'batida' | 'no_ritmo' | 'atras' | 'sem_dado';
export type Progresso = { atual: number | null; alvo: number; pct: number; esperado: number; situacao: Situacao; falta: number };

/**
 * Quanto da meta já foi feito e se está no ritmo. "Esperado" é a fração do período que já
 * passou: na quarta-feira ao meio-dia, uma meta semanal deveria estar perto de 36%.
 */
export function progressoDaMeta(meta: Meta, valores: ValoresPeriodo | null, agora: number): Progresso {
  const { inicio, fim } = intervaloMeta(meta.periodo, agora);
  const esperado = Math.min(1, Math.max(0, (agora - inicio) / (fim - inicio)));
  const atual = meta.metrica === 'manual' ? (meta.valorManual ?? null) : valores ? valores[meta.metrica] : null;
  if (atual === null || !(meta.alvo > 0)) return { atual, alvo: meta.alvo, pct: 0, esperado, situacao: 'sem_dado', falta: meta.alvo };
  const pct = atual / meta.alvo;
  // Ticket é média, não acumula ao longo do período: compara direto com o alvo.
  const noRitmo = meta.metrica === 'ticket' ? pct >= 0.95 : pct >= esperado * 0.9;
  const situacao: Situacao = pct >= 1 ? 'batida' : noRitmo ? 'no_ritmo' : 'atras';
  return { atual, alvo: meta.alvo, pct, esperado, situacao, falta: Math.max(0, meta.alvo - atual) };
}

export function validarMeta(m: Partial<Meta>): string | null {
  if (!m.nome || !String(m.nome).trim()) return 'Dê um nome à meta.';
  if (!m.periodo || !(m.periodo in PERIODOS_META)) return 'Escolha o período.';
  if (!m.metrica || !(m.metrica in METRICAS)) return 'Escolha o que medir.';
  if (!(Number(m.alvo) > 0)) return 'O alvo precisa ser maior que zero.';
  return null;
}

/** Sugestão de metas a partir de uma meta mensal de faturamento dada pelo dono. */
export function desdobrarMetaMensal(alvoMes: number, ticketMedio: number, agora: number): { semana: number; dia: number; pedidosMes: number | null } {
  const { inicio, fim } = intervaloMeta('mes', agora);
  const dias = Math.round((fim - inicio) / DIA);
  return {
    semana: Math.round((alvoMes / dias) * 7),
    dia: Math.round(alvoMes / dias),
    pedidosMes: ticketMedio > 0 ? Math.ceil(alvoMes / ticketMedio) : null,
  };
}
