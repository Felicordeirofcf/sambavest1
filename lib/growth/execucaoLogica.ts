// Mudanças que um pedido aprovado aplica sozinho na loja (regras puras, sem rede).
//
// Só entra aqui um tipo de mudança que o Felipe liberou um a um. Hoje: o limite do frete
// grátis (liberado em 18/12/2026). Preço, cupom, desconto, anúncio, orçamento e envio em massa
// NÃO estão na lista e continuam só registrando a decisão.
//
// Cada aplicação guarda o valor anterior, para o botão Desfazer voltar exatamente a ele.
import { formatarLimite, limiteFreteValido, LIMITE_FRETE_MAX, LIMITE_FRETE_MIN } from '../shipping.ts';
import type { Aprovacao, NovaAprovacao } from './aprovacoesLogica.ts';

export const TIPOS_EXECUTAVEIS = {
  frete_gratis_limite: 'Limite do frete grátis',
} as const;
export type TipoExecucao = keyof typeof TIPOS_EXECUTAVEIS;

/** O que o pedido muda quando for aprovado. */
export type Execucao = { tipo: 'frete_gratis_limite'; para: number };

/** O que aconteceu quando o pedido aprovado foi aplicado. */
export type Aplicacao = {
  em: number;
  ok: boolean;
  /** Valor que estava valendo antes (para desfazer). */
  de?: number;
  para?: number;
  detalhe?: string;
  desfeitaEm?: number;
};

export type SituacaoExecucao = 'sem' | 'espera_aprovacao' | 'aplicada' | 'falhou' | 'desfeita' | 'nao_aplicada';

const reais = (v: number) => `R$ ${formatarLimite(v)}`;

/** Lê "198" ou "198,50" e devolve a mudança, ou um erro em palavras. */
export function validarExecucao(tipo: string, valorTexto: string): Execucao | { erro: string } {
  if (!(tipo in TIPOS_EXECUTAVEIS)) return { erro: 'Esse tipo de mudança não é aplicado sozinho.' };
  const v = Number(String(valorTexto).trim().replace(/\./g, '').replace(',', '.'));
  if (!limiteFreteValido(v)) return { erro: `Escolha um valor entre ${reais(LIMITE_FRETE_MIN)} e ${reais(LIMITE_FRETE_MAX)}.` };
  return { tipo: 'frete_gratis_limite', para: Math.round(v * 100) / 100 };
}

/** Confere uma execução salva (o KV pode ter dado antigo ou alterado à mão). */
export function execucaoValida(e: unknown): e is Execucao {
  return Boolean(e && typeof e === 'object' && (e as Execucao).tipo === 'frete_gratis_limite' && limiteFreteValido((e as Execucao).para));
}

export function descreverExecucao(e: Execucao): string {
  return `Ao aprovar, o frete grátis passa a valer a partir de ${reais(e.para)} na loja, no checkout e no atendimento do WhatsApp.`;
}

export function situacaoExecucao(a: Aprovacao): SituacaoExecucao {
  if (!a.execucao) return 'sem';
  if (a.status !== 'aprovada') return 'espera_aprovacao';
  if (!a.aplicacao) return 'nao_aplicada';
  if (!a.aplicacao.ok) return 'falhou';
  return a.aplicacao.desfeitaEm ? 'desfeita' : 'aplicada';
}

/** Pedido pronto para a fila, com a mudança que ele aplica. */
export function pedidoMudarFrete(para: number, atual: number, motivo = ''): NovaAprovacao {
  return {
    titulo: `Frete grátis a partir de ${reais(para)}`,
    modulo: 'precos',
    descricao: `Hoje o frete grátis começa em ${reais(atual)} em camisas. Ao aprovar, passa a começar em ${reais(para)} na hora. Perfume e colônia continuam fora da soma, e a camisa Retrô continua com frete grátis.`,
    motivo,
    risco: para < atual ? 'Mais pedidos com frete pago pela loja: a margem de cada um cai pelo valor do frete.' : 'Menos pedidos ganham frete grátis, o que pode baixar a conversão.',
    execucao: { tipo: 'frete_gratis_limite', para },
  };
}

/** Pode aplicar agora? (aprovado e ainda não aplicado, ou falhou antes) */
export function podeAplicar(a: Aprovacao): string | null {
  const s = situacaoExecucao(a);
  if (s === 'nao_aplicada' || s === 'falhou') return null;
  if (s === 'aplicada') return 'Essa mudança já está valendo.';
  if (s === 'desfeita') return 'Essa mudança foi desfeita. Reabra e aprove de novo para aplicar.';
  return 'Aprove o pedido antes de aplicar.';
}

/**
 * Pode desfazer? Só se a mudança está valendo e ninguém mudou o valor depois
 * (senão o Desfazer apagaria uma mudança mais nova).
 */
export function podeDesfazer(a: Aprovacao, valorAtual: number): string | null {
  if (situacaoExecucao(a) !== 'aplicada' || a.aplicacao?.de === undefined) return 'Não há mudança aplicada para desfazer.';
  if (valorAtual !== a.aplicacao.para) return `O valor mudou depois desta aprovação (agora está em ${reais(valorAtual)}). Desfaça pela mudança mais nova.`;
  return null;
}

export function registrarAplicacao(a: Aprovacao, r: { ok: boolean; de?: number; para?: number; detalhe?: string }, agora: number): Aprovacao {
  const nota = r.ok ? `Aplicado: frete grátis de ${reais(r.de!)} para ${reais(r.para!)}` : `Não aplicado: ${r.detalhe || 'erro desconhecido'}`;
  return {
    ...a,
    atualizadaEm: agora,
    aplicacao: { em: agora, ok: r.ok, de: r.de, para: r.para, detalhe: r.detalhe },
    historico: [...a.historico, { em: agora, acao: r.ok ? 'aplicada' : 'falhou', nota }],
  };
}

export function registrarDesfeita(a: Aprovacao, agora: number): Aprovacao {
  const de = a.aplicacao?.de;
  return {
    ...a,
    atualizadaEm: agora,
    aplicacao: { ...a.aplicacao!, desfeitaEm: agora },
    historico: [...a.historico, { em: agora, acao: 'desfeita', nota: de !== undefined ? `Voltou para ${reais(de)}` : undefined }],
  };
}
