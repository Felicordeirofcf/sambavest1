// Lucro real dos anúncios: ROAS conta faturamento, não lucro. Este módulo tira do faturamento
// o custo das peças, as taxas e o frete que a loja absorve, e diz a partir de qual ROAS a
// campanha começa a dar dinheiro.
//
// As premissas NÃO ficam aqui: vêm de PREMISSAS, em ./margem. Até 08/12 este arquivo tinha as
// suas próprias (Simples de 4%, frete de R$ 25, nenhuma taxa de gateway) e a tela de Anúncios
// mostrava um lucro diferente da aba Margem para o mesmo período. Agora as duas somam a mesma
// conta, pedido a pedido, por lucroDoPedido.
import type { PedidoResumo } from './dados';
import { PREMISSAS, ehPedidoInterno, lucroDoPedido } from './margem';

/** Custo médio de cada peça para a loja. Mantido para as telas que exibem o número. */
export const custoPeca = () => PREMISSAS.custoCamisa;
/** Alíquota efetiva do Simples. */
export const aliquotaSimples = () => PREMISSAS.aliquotaSimples;
/** Quanto a loja paga de frete quando o pedido sai com frete grátis. */
export const custoFreteGratis = () => PREMISSAS.freteMedio;

export type ContaLucro = {
  pedidos: number;
  pecas: number;
  faturamento: number;
  ticket: number | null;
  cmv: number;
  imposto: number;
  /** Taxa do gateway (AppMax). Antes de 08/12 não era considerada. */
  gateway: number;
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
  // Uma conta só: cada pedido passa pelo mesmo lucroDoPedido que a aba Margem usa.
  // Remanejamento interno fica de fora aqui também, senão estraga ticket e ROAS de equilíbrio.
  const linhas = pagos.filter((p) => !ehPedidoInterno(p)).map(lucroDoPedido);

  const pedidos = linhas.length;
  const pecas = linhas.reduce((s, l) => s + l.pecas, 0);
  const faturamento = linhas.reduce((s, l) => s + l.produtos, 0);
  const cmv = linhas.reduce((s, l) => s + l.custoProdutos, 0);
  const imposto = linhas.reduce((s, l) => s + l.nota, 0);
  const gateway = linhas.reduce((s, l) => s + l.gateway, 0);
  const freteAbsorvido = linhas.reduce((s, l) => s + l.freteAbsorvido, 0);
  const margemTotal = linhas.reduce((s, l) => s + l.lucro, 0);

  const lucro = margemTotal - gasto;
  const ticket = pedidos ? faturamento / pedidos : null;
  const margemPorPedido = pedidos ? margemTotal / pedidos : null;
  const roas = gasto > 0 ? faturamento / gasto : null;
  const roasEquilibrio = margemPorPedido && margemPorPedido > 0 && ticket ? ticket / margemPorPedido : null;

  return {
    pedidos,
    pecas,
    faturamento,
    ticket,
    cmv,
    imposto,
    gateway,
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
