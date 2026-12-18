// Junta o estado lido da loja com as regras puras para as telas do Growth.
import { FREE_SHIPPING_THRESHOLD } from '../shipping';
import { recomendacoes, type Recomendacao } from './comandoLogica';
import type { Estado } from './contexto';
import { METRICAS, progressoDaMeta, type Meta, type PeriodoMeta, type Progresso, type ValoresPeriodo } from './metasLogica';

export function valoresDe(e: Estado, periodo: PeriodoMeta): ValoresPeriodo {
  return periodo === 'dia' ? e.hoje : periodo === 'semana' ? e.semana : e.mes;
}

export type MetaComProgresso = { meta: Meta; p: Progresso; formatar: (v: number) => string };

export function formatadorDaMeta(m: Meta): (v: number) => string {
  const dinheiro = m.metrica !== 'manual' && METRICAS[m.metrica].dinheiro;
  return dinheiro
    ? (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
    : (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
}

export function metasComProgresso(e: Estado): MetaComProgresso[] {
  return e.metas
    .filter((m) => m.ativa)
    .map((m) => ({ meta: m, p: progressoDaMeta(m, valoresDe(e, m.periodo), e.agora), formatar: formatadorDaMeta(m) }));
}

export function recomendacoesDoEstado(e: Estado): Recomendacao[] {
  return recomendacoes({
    funil: e.funil7d,
    pedidosComErro: e.pedidosComErro,
    aDespachar: e.aDespachar,
    conversasEsperando: e.conversasEsperando,
    pixParados: e.pixParados,
    anuncios: e.anuncios7d,
    quaseFreteGratis: e.quaseFreteGratis,
    limiarFrete: FREE_SHIPPING_THRESHOLD,
    metasAtrasadas: metasComProgresso(e).filter((x) => x.p.situacao === 'atras').map((x) => x.meta.nome),
    campeaAcabando: e.campeaAcabando,
  });
}

/** Variação percentual; nulo quando não dá para comparar. */
export function variacao(atual: number, anterior: number): number | null {
  if (!anterior) return null;
  return (atual - anterior) / anterior;
}
