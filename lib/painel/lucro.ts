// Lucro real dos anúncios: ROAS conta faturamento, não lucro. Este módulo tira do faturamento
// o custo das peças, o imposto do Simples e o frete que a loja absorve, e diz a partir de qual
// ROAS a campanha começa a dar dinheiro.
import type { PedidoResumo } from './dados';

/** Custo médio de cada peça para a loja. */
export const custoPeca = () => Number(process.env.CUSTO_MEDIO_PECA || 45) || 45;
/** Alíquota efetiva do Simples (Anexo I, 1ª faixa = 4%). */
export const aliquotaSimples = () => Number(process.env.SIMPLES_ALIQUOTA || 0.04) || 0.04;
/** Quanto a loja paga de frete quando o pedido sai com frete grátis. */
export const custoFreteGratis = () => Number(process.env.CUSTO_FRETE_MEDIO || 25) || 25;

export type ContaLucro = {
  pedidos: number;
  pecas: number;
  faturamento: number;
  ticket: number | null;
  cmv: number;
  imposto: number;
  freteAbsorvido: number;
  gasto: number;
  lucro: number;
  lucroPorPedido: number | null;
  /** O que sobra por pedido para pagar o anúncio (antes do anúncio). */
  margemPorPedido: number | null;
  /** Custo por venda máximo para não dar prejuízo. */
  cpaEquilibrio: number | null;
  roas: number | null;
  roasEquilibrio: number | null;
  /** Verdadeiro quando o ROAS atual está abaixo do de equilíbrio. */
  noPrejuizo: boolean;
};

export function calcularLucro(pagos: PedidoResumo[], gasto: number): ContaLucro {
  const pedidos = pagos.length;
  const pecas = pagos.reduce((s, p) => s + p.itens.reduce((t, i) => t + (Number(i.qtd) || 0), 0), 0);
  const faturamento = pagos.reduce((s, p) => s + (Number(p.total) || 0), 0);
  const cmv = pecas * custoPeca();
  const imposto = faturamento * aliquotaSimples();
  // Pedido que saiu com frete grátis: o cliente não pagou, a loja pagou.
  const freteAbsorvido = pagos.filter((p) => !Number(p.frete)).length * custoFreteGratis();
  const lucro = faturamento - cmv - imposto - freteAbsorvido - gasto;
  const ticket = pedidos ? faturamento / pedidos : null;
  const margemPorPedido = pedidos ? (faturamento - cmv - imposto - freteAbsorvido) / pedidos : null;
  const roas = gasto > 0 ? faturamento / gasto : null;
  const roasEquilibrio = margemPorPedido && margemPorPedido > 0 && ticket ? ticket / margemPorPedido : null;
  return {
    pedidos,
    pecas,
    faturamento,
    ticket,
    cmv,
    imposto,
    freteAbsorvido,
    gasto,
    lucro,
    lucroPorPedido: pedidos ? lucro / pedidos : null,
    margemPorPedido,
    cpaEquilibrio: margemPorPedido,
    roas,
    roasEquilibrio,
    noPrejuizo: Boolean(gasto > 0 && pedidos > 0 && lucro < 0),
  };
}
