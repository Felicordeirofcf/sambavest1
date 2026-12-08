// Modelo de margem da loja. Serve a aba /painel/margem.
//
// A conta usa as MESMAS funcoes que cobram do cliente no checkout (calcularCombo,
// subtotalFreteGratis, descontoPixItem). Mexer em PRECO_COMBO_PERFUME, no desconto do
// Pix ou na regra do frete muda esta tela junto, sem ninguem precisar lembrar.
//
// O que NAO vem do codigo sao as premissas abaixo: custo de compra, taxa do gateway,
// custo da nota e frete medio. Esses quatro numeros ficam aqui, num lugar so.

import { calcularCombo, ehPerfume } from '../combo';
import { descontoPixItem } from '../pix';
import { ganhaFreteGratis, contaParaMinimoFrete } from '../shipping';

/** Premissas. Mudou o custo do fornecedor ou a taxa? E aqui. */
export const PREMISSAS = {
  /** Custo de compra de uma camisa (qualquer enredo). */
  custoCamisa: 45,
  /** Custo de compra do perfume. */
  custoPerfume: 40,
  /** Taxa do gateway (AppMax) sobre o valor recebido. */
  taxaGateway: 0.02,
  /** Custo fixo por nota emitida. */
  custoNota: 4,
  /** Frete medio que a loja banca quando o pedido ganha frete gratis.
   *  Cotacao real Loggi Express para o Rio: R$ 15,44. Destinos distantes passam de R$ 20. */
  freteMedio: 18,
} as const;

export type Peca = { name: string; price: number; quantity: number };

/** Catalogo usado nos cenarios. Preco igual ao da loja. */
export const CATALOGO = {
  camisa2027: (q = 1): Peca => ({ name: 'CAMISA BEIJA-FLOR ENREDO 2027 - ZENEIDA', price: 149.9, quantity: q }),
  grandeRio: (q = 1): Peca => ({ name: 'CAMISA GRANDE RIO ENREDO 2027 - SANKOFA TABOM', price: 99, quantity: q }),
  antiga: (q = 1): Peca => ({ name: 'CAMISA SALGUEIRO ENREDO 2025 - LAILA DE TODOS OS SANTOS', price: 99.9, quantity: q }),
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
    const linha = noCombo * combos[i].preco + fora * item.price * (1 - pix);
    receita += linha;
    if (contaParaMinimoFrete(item.name)) baseFrete += linha;
    custoProdutos += custoDa(item) * item.quantity;
  });

  const freteGratis = ganhaFreteGratis(baseFrete, 0, itens.map((i) => i.name));
  const gateway = receita * PREMISSAS.taxaGateway;
  const nota = PREMISSAS.custoNota;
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
    nota: 'Bump a R$ 49,90. Fora da base do frete, entao o pedido nao cai na faixa gratuita.',
  },
  { rotulo: '1 Grande Rio', itens: [grandeRio()] },
  {
    rotulo: '1 Grande Rio + perfume',
    itens: [grandeRio(), perfume()],
    compararCom: '1 Grande Rio',
    nota: 'A Grande Rio nao tem desconto no Pix, entao Pix e cartao rendem igual.',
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
    rotulo: '2027 + campea (combo da home)',
    itens: [camisa2027(), antiga()],
    compararCom: '1 camisa 2027',
    nota: 'A campea sai R$ 59,90 e rende R$ 14,90 brutos, mas dispara o frete gratis.',
  },
  {
    rotulo: '2027 + campea + perfume',
    itens: [camisa2027(), antiga(), perfume()],
    compararCom: '2027 + campea (combo da home)',
    nota: 'Cada tipo tem vaga propria: a campea a R$ 59,90 e o perfume a R$ 49,90 no mesmo pedido.',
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
