// Modelo de margem da loja. Serve a aba /painel/margem.
//
// A conta usa as MESMAS funcoes que cobram do cliente no checkout (calcularCombo,
// subtotalFreteGratis, descontoPixItem). Mexer em PRECO_COMBO_PERFUME, no desconto do
// Pix ou na regra do frete muda esta tela junto, sem ninguem precisar lembrar.
//
// O que NAO vem do codigo sao as premissas abaixo: custo de compra, taxa do gateway,
// custo da nota e frete medio. Esses quatro numeros ficam aqui, num lugar so.

import { calcularCombo, ehPerfume, valorCombo, fatorPixCombo } from '../combo';
import { STATUS_PAGO, type PedidoResumo } from './dados';
import { descontoPixItem } from '../pix';
import { ganhaFreteGratis, contaParaMinimoFrete } from '../shipping';

/**
 * Premissas da loja, em um lugar so. Mudou o custo do fornecedor ou a taxa? E aqui.
 *
 * Esta e a UNICA fonte: lib/painel/lucro.ts (tela de Anuncios) le daqui tambem. Ate 08/12
 * as duas telas tinham premissas proprias e mostravam lucros diferentes para o mesmo periodo.
 *
 * Cada uma pode ser sobrescrita por variavel de ambiente, para nao precisar de deploy.
 */
const num = (chave: string, padrao: number) => {
  const v = Number(process.env[chave]);
  return Number.isFinite(v) && v >= 0 ? v : padrao;
};

export const PREMISSAS = {
  /** Custo de compra de uma camisa, qualquer enredo. CUSTO_MEDIO_PECA */
  get custoCamisa() { return num('CUSTO_MEDIO_PECA', 45); },
  /** Custo de compra do perfume. CUSTO_PERFUME */
  get custoPerfume() { return num('CUSTO_PERFUME', 40); },
  /** Taxa do gateway (AppMax) sobre o valor cobrado do cliente. TAXA_GATEWAY */
  get taxaGateway() { return num('TAXA_GATEWAY', 0.02); },
  /**
   * Aliquota efetiva do Simples sobre a receita. SIMPLES_ALIQUOTA
   *
   * Padrao 4% (Anexo I, 1a faixa), que e o que a tela de Anuncios ja usava. O Simples e
   * percentual da receita, nao valor fixo por nota: num pedido de R$ 149,90 os 4% dao
   * R$ 6,00, e nao os ~R$ 4 que a gente tinha estimado de cabeca.
   */
  get aliquotaSimples() { return num('SIMPLES_ALIQUOTA', 0.04); },
  /** Custo fixo por nota, se o contador cobrar por emissao. CUSTO_NOTA. Padrao 0. */
  get custoNota() { return num('CUSTO_NOTA', 0); },
  /**
   * Frete medio que a loja banca quando o pedido sai com frete gratis. CUSTO_FRETE_MEDIO
   * Cotacao real Loggi Express para o Rio: R$ 15,44. Destinos distantes passam de R$ 20.
   */
  get freteMedio() { return num('CUSTO_FRETE_MEDIO', 18); },
};

export type Peca = { name: string; price: number; quantity: number };

/** Catalogo usado nos cenarios. Preco igual ao da loja. */
export const CATALOGO = {
  camisa2027: (q = 1): Peca => ({ name: 'CAMISA BEIJA-FLOR ENREDO 2027 - ZENEIDA', price: 149.9, quantity: q }),
  grandeRio: (q = 1): Peca => ({ name: 'CAMISA GRANDE RIO ENREDO 2027 - SANKOFA TABOM', price: 149.9, quantity: q }),
  antiga: (q = 1): Peca => ({ name: 'CAMISA SALGUEIRO ENREDO 2025 - LAILA DE TODOS OS SANTOS', price: 149.9, quantity: q }),
  perfume: (q = 1): Peca => ({ name: 'PERFUME OFICIAL GRANDE RIO - DESODORANTE COLONIA 100ML', price: 69.9, quantity: q }),
};

const custoDa = (p: Peca) => (ehPerfume(p) ? PREMISSAS.custoPerfume : PREMISSAS.custoCamisa);

export type Resultado = {
  receita: number;
  custoProdutos: number;
  gateway: number;
  nota: number;
  frete: number;
  /** Subtotal que vale para o minimo do frete gratis (perfume fica de fora). */
  baseFrete: number;
  freteGratis: boolean;
  liquido: number;
  /** liquido / receita */
  margem: number;
};

/** Quanto sobra num pedido, no metodo de pagamento escolhido. */
export function calcular(itens: Peca[], metodo: 'pix' | 'cartao'): Resultado {
  const combos = calcularCombo(itens);

  let receita = 0;
  let baseFrete = 0;
  let custoProdutos = 0;

  itens.forEach((item, i) => {
    const noCombo = combos[i].unidades;
    const fora = item.quantity - noCombo;
    const pix = metodo === 'pix' ? descontoPixItem({ name: item.name }) : 0;
    // Pix vale tambem nas unidades de combo desde 22/12/2026 (perfume segue sem Pix).
    // No Combo 3 camisas o Pix e 5% (27/12/2026): fatorPixCombo, igual ao checkout.
    const linha = valorCombo(combos[i]) * (1 - pix * fatorPixCombo(combos[i])) + fora * item.price * (1 - pix);
    receita += linha;
    // O minimo do frete gratis conta o valor antes do Pix (22/12/2026), como o checkout.
    if (contaParaMinimoFrete(item.name)) baseFrete += valorCombo(combos[i]) + fora * item.price;
    custoProdutos += custoDa(item) * item.quantity;
  });

  const freteGratis = ganhaFreteGratis(baseFrete, 0, itens.map((i) => i.name));
  const gateway = receita * PREMISSAS.taxaGateway;
  const nota = receita * PREMISSAS.aliquotaSimples + PREMISSAS.custoNota;
  const frete = freteGratis ? PREMISSAS.freteMedio : 0;
  const liquido = receita - custoProdutos - gateway - nota - frete;

  return {
    receita,
    custoProdutos,
    gateway,
    nota,
    frete,
    baseFrete,
    freteGratis,
    liquido,
    margem: receita > 0 ? liquido / receita : 0,
  };
}

export type Cenario = {
  rotulo: string;
  itens: Peca[];
  /** Cenario de referencia para medir o ganho (rotulo de outro cenario). */
  compararCom?: string;
  nota?: string;
};

const { camisa2027, grandeRio, antiga, perfume } = CATALOGO;

/** Os cenarios que a loja realmente vende, do mais comum para o menos comum. */
export const CENARIOS: Cenario[] = [
  { rotulo: '1 camisa 2027', itens: [camisa2027()] },
  {
    rotulo: '1 camisa 2027 + perfume',
    itens: [camisa2027(), perfume()],
    compararCom: '1 camisa 2027',
    nota: 'Bump a R$ 44,90 levando camisa. Fora da base do frete.',
  },
  { rotulo: '1 Grande Rio', itens: [grandeRio()] },
  {
    rotulo: '1 Grande Rio + perfume',
    itens: [grandeRio(), perfume()],
    compararCom: '1 Grande Rio',
    nota: 'Desde 22/12 a Grande Rio custa R$ 149,90 e tem o desconto do Pix como as outras.',
  },
  {
    rotulo: '2 camisas 2027',
    itens: [camisa2027(2)],
    compararCom: '1 camisa 2027',
    nota: 'Passa dos R$ 200: a loja banca o frete.',
  },
  {
    rotulo: '2 camisas 2027 + perfume',
    itens: [camisa2027(2), perfume()],
    compararCom: '2 camisas 2027',
  },
  {
    rotulo: '2027 + Clássica (R$ 199,90)',
    itens: [camisa2027(), antiga()],
    compararCom: '1 camisa 2027',
    nota: 'A Clássica entra por R$ 50,00. O combo (R$ 199,90 antes do Pix) dispara o frete gratis no Pix e no cartao.',
  },
  {
    rotulo: '2027 + Clássica + perfume',
    itens: [camisa2027(), antiga(), perfume()],
    compararCom: '2027 + Clássica (R$ 199,90)',
    nota: 'Cada tipo tem vaga propria: a Clássica a R$ 50,00 e o perfume a R$ 44,90 no mesmo pedido.',
  },
  {
    rotulo: '2 Grande Rio + perfume',
    itens: [grandeRio(2), perfume()],
    compararCom: '2 Grande Rio',
    nota: 'Antes de 08/12 o perfume empurrava este pedido para cima dos R$ 200 e custava dinheiro.',
  },
  { rotulo: '2 Grande Rio', itens: [grandeRio(2)] },
  {
    rotulo: '3 Grande Rio',
    itens: [grandeRio(3)],
    compararCom: '2 Grande Rio',
    nota: 'Passa dos R$ 200 em camisa: frete por conta da loja.',
  },
  { rotulo: 'Perfume sozinho', itens: [perfume()] },
];

export type LinhaCenario = Cenario & {
  pix: Resultado;
  cartao: Resultado;
  ganhoPix: number | null;
  ganhoCartao: number | null;
};

/** Todos os cenarios calculados, com o ganho contra a referencia de cada um. */
export function montarTabela(): LinhaCenario[] {
  const porRotulo = new Map<string, { pix: Resultado; cartao: Resultado }>();
  const base = CENARIOS.map((c) => {
    const pix = calcular(c.itens, 'pix');
    const cartao = calcular(c.itens, 'cartao');
    porRotulo.set(c.rotulo, { pix, cartao });
    return { ...c, pix, cartao };
  });
  return base.map((c) => {
    const ref = c.compararCom ? porRotulo.get(c.compararCom) : undefined;
    return {
      ...c,
      ganhoPix: ref ? c.pix.liquido - ref.pix.liquido : null,
      ganhoCartao: ref ? c.cartao.liquido - ref.cartao.liquido : null,
    };
  });
}


// ---------------------------------------------------------------------------
// Lucro real de pedidos que ja aconteceram.
//
// Aqui nao ha cenario: os valores vem do WooCommerce. O que entra de premissa e o
// mesmo PREMISSAS acima, para a aba de cenarios e a de pedidos nunca discordarem.
// ---------------------------------------------------------------------------

/**
 * Pedidos que NAO sao venda: remanejamento interno de estoque, acerto, reposicao.
 *
 * Entram no WooCommerce como pedido normal e, se contarem, estragam ticket, margem e ROAS.
 * O #1183 (33 camisas Beija-Flor a R$ 50, 23/11) e remanejamento interno, nao venda.
 * Para somar outros sem deploy: PEDIDOS_INTERNOS=1183,1190 na Vercel.
 */
export const PEDIDOS_INTERNOS: number[] = (() => {
  const doAmbiente = (process.env.PEDIDOS_INTERNOS || '')
    .split(',')
    .map((x) => Number(x.trim()))
    .filter((x) => Number.isInteger(x) && x > 0);
  return [...new Set([1183, ...doAmbiente])];
})();

export const ehPedidoInterno = (p: { id: number }) => PEDIDOS_INTERNOS.includes(Number(p.id));

export type LucroPedido = {
  pedido: PedidoResumo;
  /** Receita de produto (total do pedido menos o que o cliente pagou de frete). */
  produtos: number;
  custoProdutos: number;
  gateway: number;
  nota: number;
  /** Frete que a loja bancou: so quando o cliente pagou zero. */
  freteAbsorvido: number;
  pecas: number;
  temPerfume: boolean;
  lucro: number;
  margem: number;
};

/** Quanto sobrou de um pedido que ja foi pago. */
export function lucroDoPedido(p: PedidoResumo): LucroPedido {
  const produtos = (Number(p.total) || 0) - (Number(p.frete) || 0);

  let custoProdutos = 0;
  let pecas = 0;
  let temPerfume = false;
  for (const i of p.itens) {
    const qtd = Number(i.qtd) || 0;
    const perfume = ehPerfume({ name: i.nome }) || /PERFUME/i.test(i.sku || '');
    if (perfume) temPerfume = true;
    custoProdutos += qtd * (perfume ? PREMISSAS.custoPerfume : PREMISSAS.custoCamisa);
    pecas += qtd;
  }

  // A AppMax cobra sobre o valor cobrado do cliente, frete incluido.
  const gateway = (Number(p.total) || 0) * PREMISSAS.taxaGateway;
  // Simples sobre a receita de produto, mais o custo fixo por nota se houver.
  const nota = produtos * PREMISSAS.aliquotaSimples + PREMISSAS.custoNota;
  // Cliente pagou R$ 0 de frete => saiu com frete gratis => a etiqueta foi por conta da loja.
  const freteAbsorvido = Number(p.frete) ? 0 : PREMISSAS.freteMedio;

  const lucro = produtos - custoProdutos - gateway - nota - freteAbsorvido;
  return {
    pedido: p,
    produtos,
    custoProdutos,
    gateway,
    nota,
    freteAbsorvido,
    pecas,
    temPerfume,
    lucro,
    margem: produtos > 0 ? lucro / produtos : 0,
  };
}

export type ResumoPedidos = {
  linhas: LucroPedido[];
  pedidos: number;
  faturamento: number;
  lucro: number;
  lucroMedio: number | null;
  ticket: number | null;
  margem: number;
  comFreteGratis: number;
  comPerfume: number;
  /** Pedidos pagos que ficaram de fora por serem remanejamento interno. */
  internos: LucroPedido[];
};

/** Pedidos pagos, do mais novo para o mais antigo, com o lucro de cada um. */
export function resumirPedidos(pedidos: PedidoResumo[]): ResumoPedidos {
  const pagos = pedidos
    .filter((p) => STATUS_PAGO.includes(p.status))
    .sort((a, b) => (b.pago || b.criado) - (a.pago || a.criado));

  const linhas = pagos.filter((p) => !ehPedidoInterno(p)).map(lucroDoPedido);
  const internos = pagos.filter(ehPedidoInterno).map(lucroDoPedido);

  const faturamento = linhas.reduce((s, l) => s + l.produtos, 0);
  const lucro = linhas.reduce((s, l) => s + l.lucro, 0);
  return {
    linhas,
    pedidos: linhas.length,
    faturamento,
    lucro,
    lucroMedio: linhas.length ? lucro / linhas.length : null,
    ticket: linhas.length ? faturamento / linhas.length : null,
    margem: faturamento > 0 ? lucro / faturamento : 0,
    comFreteGratis: linhas.filter((l) => l.freteAbsorvido > 0).length,
    comPerfume: linhas.filter((l) => l.temPerfume).length,
    internos,
  };
}
