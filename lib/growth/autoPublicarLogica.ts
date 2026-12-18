// Quais peças o painel publica sozinho nesta rodada. Regra pura, sem banco.
//
// Só entra peça APROVADA (o sim editorial dele), com horário marcado que já chegou e que não passou
// há mais de JANELA_MS (o cron roda a cada 30 min; uma peça esquecida de dias atrás não sai de surpresa).
// Peça "programada" fica de fora: quer dizer que ele agendou no Business Suite e sairia duplicada.
import type { Conteudo } from './conteudoLogica';

export const JANELA_MS = 3 * 60 * 60 * 1000;
export const MAX_POR_RODADA = 3;
const FORMATOS_API = new Set(['carrossel', 'post', 'reel', 'stories']);

/** A peça entra na publicação automática (formato que a API publica, para Instagram ou Facebook). */
export const entraNoAutomatico = (c: Pick<Conteudo, 'formato' | 'plataformas'>) =>
  FORMATOS_API.has(c.formato) && c.plataformas.some((p) => p === 'instagram' || p === 'facebook');

export function pecasNaHora(lista: Conteudo[], agora: number): Conteudo[] {
  return lista
    .filter((c) => c.status === 'aprovado' && typeof c.quando === 'number' && c.quando <= agora && c.quando >= agora - JANELA_MS)
    .filter(entraNoAutomatico)
    .sort((a, b) => (a.quando ?? 0) - (b.quando ?? 0))
    .slice(0, MAX_POR_RODADA);
}
