// Telas geradas de uma peça: endereços assinados para o painel mostrar e baixar, e para a Meta buscar.
import { senhaPainel } from '../painel/auth';
import type { Conteudo } from './conteudoLogica';
import { caminhoTela } from './midiaAssinatura';
import { planejarTelas, type PlanoTelas } from './telasLogica';

export type TelasDaPeca = PlanoTelas & { caminhos: string[] };

export function telasDaPeca(c: Conteudo): TelasDaPeca {
  const plano = planejarTelas(c);
  const segredo = senhaPainel();
  if (!segredo || !plano.telas.length) return { ...plano, caminhos: [] };
  return { ...plano, caminhos: plano.telas.map((_, i) => caminhoTela(segredo, c.id, i + 1, c.atualizadoEm)) };
}

/** Endereço completo (https) que a Meta consegue buscar. */
export function enderecoPublico(caminho: string): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || 'https://sambavest.com').replace(/\/$/, '');
  return `${base}${caminho}`;
}
