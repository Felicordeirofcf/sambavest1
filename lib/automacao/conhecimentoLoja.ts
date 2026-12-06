// Conhecimento da loja que a IA do WhatsApp pode afirmar (além do que vem das ferramentas).
//
// Por que fica aqui, em código, e não só na variável WHATSAPP_IA_CONHECIMENTO?
//  - Tabela de medidas é grande e precisa de formatação: numa variável de ambiente vira uma linha só,
//    difícil de revisar. Aqui ela é versionada (dá para ver no PR o que a IA "sabe").
//  - Regras que já existem no site (desconto do Pix, frete grátis, Black Friday) são calculadas
//    das MESMAS constantes que o checkout usa: se o site mudar, a IA muda junto, sem risco de
//    a IA prometer uma coisa e o checkout cobrar outra.
//  - A variável WHATSAPP_IA_CONHECIMENTO continua valendo para acrescentar avisos rápidos
//    (ex.: "loja fechada no feriado") sem precisar de deploy.
//
// Fonte das medidas: tabelas publicadas no site (public/products/tabela-tamanhos*.jpg e
// guia-tamanhos-beija-flor-2027.webp). A grade do fornecedor é a mesma para todas as linhas,
// mas a peça real varia por escola: ver PECAS_MEDIDAS abaixo, medido com fita.
import { DESCONTO_PIX_PADRAO } from '../pix';
import { FRETE_GRATIS_A_PARTIR_DE } from '../frete';
import { PRECO_COMBO_ANTIGA } from '../combo';
import { faseBF, PERIODO_BF } from '../blackfridayPeriodo';
import { config } from './config';

const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
const data = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

/**
 * A grade, em dados. É a MESMA fonte do texto MEDIDAS (abaixo) e da ferramenta
 * recomendar_tamanho (lib/automacao/tamanhos.ts): mudando aqui, muda nos dois, sem risco de a IA
 * ler uma tabela e a ferramenta responder por outra.
 *
 * largura = de axila a axila, peça esticada na mesa. altura = do ombro à barra.
 * No vestido, "largura" é a medida do peito (a tabela dele traz peito/cintura/quadril/altura).
 */
export type LinhaGrade = { tamanho: string; largura: number; altura: number; extra?: string };

export const GRADE: { modelo: string; descricao: string; linhas: LinhaGrade[] }[] = [
  {
    modelo: 'Unissex',
    descricao: 'Camisa Unissex/Masculina (básica) — largura (de axila a axila) x altura (do ombro à barra)',
    linhas: [
      { tamanho: 'P', largura: 50, altura: 67 },
      { tamanho: 'M', largura: 53, altura: 67 },
      { tamanho: 'G', largura: 59, altura: 73 },
      { tamanho: 'GG', largura: 62, altura: 76 },
      { tamanho: 'XGG', largura: 65, altura: 84 },
      { tamanho: 'EXG', largura: 71, altura: 92 },
    ],
  },
  {
    modelo: 'Regata',
    descricao: 'Regata Unissex (sem mangas) — largura x altura',
    linhas: [
      { tamanho: 'P', largura: 50, altura: 67 },
      { tamanho: 'M', largura: 53, altura: 67 },
      { tamanho: 'G', largura: 59, altura: 73 },
      { tamanho: 'GG', largura: 62, altura: 76 },
      { tamanho: 'XGG', largura: 65, altura: 84 },
    ],
  },
  {
    modelo: 'Baby look',
    descricao: 'Baby look (feminina) — largura x altura',
    linhas: [
      { tamanho: 'P', largura: 40, altura: 61 },
      { tamanho: 'M', largura: 42, altura: 62 },
      { tamanho: 'G', largura: 43, altura: 63 },
      { tamanho: 'GG', largura: 45, altura: 65 },
      { tamanho: 'XGG', largura: 47, altura: 68 },
    ],
  },
  {
    modelo: 'Vestido',
    descricao: 'Vestido (feminino) — peito / cintura / quadril / altura (da alça à barra)',
    linhas: [
      { tamanho: 'P', largura: 39, altura: 80, extra: '39/37/46/80' },
      { tamanho: 'M', largura: 40, altura: 83, extra: '40/38/48/83' },
      { tamanho: 'G', largura: 42, altura: 87, extra: '42/44/52/87' },
      { tamanho: 'GG', largura: 47, altura: 90, extra: '47/45/54/90' },
    ],
  },
];


/**
 * Medidas conferidas com fita na PEÇA REAL, por escola (tamanho GG, camisa unissex).
 * A grade acima é a do fornecedor e vale como referência geral; estas são as medidas
 * da peça que está no estoque. Quando as duas divergem, estas valem, porque foram medidas.
 *
 * manga = de ponta a ponta da manga, camisa deitada. barra = largura reta na barra.
 * altura = do ombro à barra. Medido em 05/12/2026.
 */
export type PecaMedida = { escola: string; tamanho: string; manga: number; barra: number; altura: number; tamanhos: string[] };

export const PECAS_MEDIDAS: PecaMedida[] = [
  { escola: 'Grande Rio 2027', tamanho: 'GG', manga: 85, barra: 53, altura: 80, tamanhos: ['P', 'M', 'G', 'GG', 'XG', 'XGG'] },
  { escola: 'Beija-Flor 2027', tamanho: 'GG', manga: 92, barra: 63, altura: 78, tamanhos: ['P', 'M', 'G', 'GG', 'XGG', 'EXG'] },
];

/**
 * Degraus da grade do fornecedor, por POSIÇÃO na escada (seis degraus), medidos a partir
 * do quarto — o GG, que é o tamanho que conferimos com fita em cada escola.
 * Cada escola nomeia os dois últimos à sua maneira (umas XGG/EXG, outras XG/XGG),
 * por isso quem manda é a posição, não o nome.
 */
const DEGRAUS: { larg: number; alt: number }[] = [
  { larg: -12, alt: -9 },
  { larg: -9, alt: -9 },
  { larg: -3, alt: -3 },
  { larg: 0, alt: 0 },
  { larg: 3, alt: 8 },
  { larg: 9, alt: 16 },
];

/** A escada de uma escola, a partir do GG medido. Só o GG é medido; o resto é conta. */
export function escadaDaEscola(m: PecaMedida) {
  const base = Math.max(0, m.tamanhos.indexOf(m.tamanho));
  const zero = DEGRAUS[base] ?? { larg: 0, alt: 0 };
  return m.tamanhos.map((tamanho, i) => {
    const d = DEGRAUS[i] ?? DEGRAUS[DEGRAUS.length - 1];
    return {
      tamanho,
      barra: m.barra + d.larg - zero.larg,
      manga: m.manga + d.larg - zero.larg,
      altura: m.altura + d.alt - zero.alt,
      medido: tamanho === m.tamanho,
    };
  });
}

const textoPecas = PECAS_MEDIDAS.map((m) => {
  const linhas = escadaDaEscola(m)
    .map((l) => `${l.tamanho} ${l.barra}/${l.manga}/${l.altura}${l.medido ? ' (medido)' : ''}`)
    .join(' | ');
  return `- ${m.escola} — tamanhos ${m.tamanhos.join(', ')}; barra/manga a manga/altura, em cm: ${linhas}`;
}).join('\n');

const linhaTexto = (g: (typeof GRADE)[number]) =>
  `- ${g.descricao}: ` +
  g.linhas.map((l) => `${l.tamanho} ${l.extra ?? `${l.largura}x${l.altura}`}`).join(' | ');

export const MEDIDAS = `MEDIDAS (centímetros, peça esticada na mesa; podem variar até 2 cm para mais ou para menos). Material: 100% poliéster.
${GRADE.map(linhaTexto).join('\n')}
COMO AJUDAR NO TAMANHO: peça para o cliente medir, deitada na mesa, uma camisa dele que vista bem (de axila a axila) e use a ferramenta recomendar_tamanho com essa medida — ela devolve o tamanho certo e o que dizer. Se ficar entre dois tamanhos, a ferramenta já considera o caimento que o cliente prefere. Não chute tamanho por altura/peso: se o cliente só tiver altura e peso, explique como medir uma camisa dele; se mesmo assim ele não conseguir, transfira para uma pessoa.
MEDIDAS POR ESCOLA (uma peça de cada escola foi medida com fita, no GG; os outros tamanhos são estimados a partir dela. Ao citar um tamanho que não está marcado como medido, diga que é aproximado. Nunca ofereça tamanho que não esteja na lista de tamanhos daquela escola):
${textoPecas}
A MODELAGEM MUDA DE UMA ESCOLA PARA OUTRA: cada escola tem o seu próprio fornecedor, então o mesmo tamanho não veste igual. No GG conferido, a Grande Rio é 7 cm mais estreita de manga a manga e 10 cm mais estreita na barra que a Beija-Flor. Se o cliente disser que já tem camisa de OUTRA escola e que ela serve, não garanta que o mesmo tamanho serve nesta: diga que a modelagem muda, compare pelas medidas acima quando existirem, e se não houver medida conferida daquela escola, peça a medida da camisa dele ou passe para uma pessoa. REGRA DA GRANDE RIO (vale para TODA conversa sobre a camisa da Grande Rio 2027 / Sankofa Tabon): ela veste bem menor que as outras. O GG da Grande Rio tem 53 cm na barra; o GG da Beija-Flor tem 63 cm. Como usar isso SEM travar a venda:
a) Se o cliente disser o tamanho, o assunto tamanho acabou: confirme a peça em uma linha e, NA MESMA MENSAGEM, pergunte a forma de pagamento — Pix ou cartão (no Pix tem desconto). Não peça medida, não faça o cliente ir medir camisa. Quem já disse o tamanho quer comprar, e o próximo passo é o pagamento, não o link do site.
b) No mesmo recado em que manda o link, dê o aviso em UMA linha: a Grande Rio veste menor que as outras escolas, então quem usa um tamanho na Beija-Flor costuma usar o seguinte aqui. Nada mais que isso.
c) NUNCA peça a medida duas vezes. Se o cliente repetir o tamanho, disser "pode confiar", "é esse mesmo" ou qualquer coisa do tipo, aceite na hora e mande o link. Insistir depois disso é desrespeitoso e perde a venda.
d) Só peça a medida (de axila a axila, camisa deitada) e use recomendar_tamanho quando o PRÓPRIO cliente pedir ajuda para escolher, disser que está em dúvida, ou perguntar qual tamanho serve. Aí a medida é ajuda; antes disso é obstáculo.
e) QUEM DECIDE O TAMANHO É O CLIENTE. Depois do aviso de uma linha, se ele quiser aquele tamanho, feche na hora: gere o Pix ou o link do cartão, como ele preferir. Não repita o aviso, não peça medida, não sugira outro tamanho de novo. Avisar é obrigação sua; insistir, não.
f) Se o tamanho que ele pediu NÃO EXISTIR nessa camisa, nunca trave nem pare no meio da frase: diga em uma linha quais tamanhos essa escola tem, diga qual é o maior, e ofereça fechar nesse maior. Se ele aceitar, gere o Pix ou o link na mesma hora.
TABELA EM IMAGEM: quando o cliente pedir a tabela de medidas, ou quando ficar em dúvida entre dois tamanhos, mande o link da imagem da escola dele — ela abre direto no WhatsApp:
- Grande Rio 2027: ${config.siteUrl}/promo/tabela-grande-rio.jpg
- Beija-Flor 2027: ${config.siteUrl}/promo/tabela-beija-flor.jpg
Mande o link junto de uma frase curta, nunca sozinho, e só da escola que ele está comprando.
Nunca invente medida de escola ou tamanho que não esteja nesta lista.`;

/** Pagamento, frete e Black Friday, calculados das mesmas regras do checkout. */
export function regrasComerciais(agora = Date.now()): string {
  const black = faseBF(agora) === 'durante';
  const pix = black
    ? 'Pix (aprovação na hora) ou cartão de crédito. Durante a Black Friday não há desconto extra no Pix: o preço da Black já é o preço final.'
    : `Pix (aprovação na hora, com ${Math.round(DESCONTO_PIX_PADRAO * 100)}% de desconto no site) ou cartão de crédito. EXCEÇÃO: a camisa da Grande Rio 2027 (Sankofa Tabon) está com preço de lançamento e NÃO tem o desconto do Pix — o preço dela é o mesmo em Pix e cartão.`;
  return [
    `PAGAMENTO: ${pix} Cartão de crédito à vista ou em até 3x COM juros do cartão (o valor de cada parcela aparece na tela de pagamento, antes de confirmar). Nunca diga "sem juros". Não há boleto no site.`,
    `COMBO 2027 + CAMPEÃ: levando qualquer camisa de enredo 2027, cada camisa antiga (enredos 2025/2026) da sacola sai por ${brl(PRECO_COMBO_ANTIGA)} no lugar do preço cheio — uma antiga por 2027 levada. O desconto entra sozinho na sacola, NÃO existe cupom. O preço do combo já é promocional e por isso a camisa antiga que entra no combo não acumula o desconto do Pix. Como são 2 camisas, o frete sai grátis. Use isso para fechar venda com quem está em dúvida.`,
    `FRETE: calculado no carrinho/checkout pelo CEP, para todo o Brasil. Levando 2 camisas ou mais (ou acima de ${brl(FRETE_GRATIS_A_PARTIR_DE)} em produtos), a opção de frete mais barata sai GRÁTIS: use isso para sugerir a segunda camisa. A camisa Retrô (Viradouro Retrô 80 anos) tem frete grátis mesmo sozinha. Para dizer valor e prazo, use a ferramenta calcular_frete com o CEP do cliente — nunca informe frete ou prazo de cabeça.`,
    black
      ? `BLACK FRIDAY (até ${data(PERIODO_BF.fim)}): camisas da Black com preço promocional, válido até ${data(PERIODO_BF.fim)} ou enquanto durar o estoque. Página: ${config.siteUrl}/black-friday . Use buscar_produtos para o preço de cada camisa.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
