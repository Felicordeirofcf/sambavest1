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
import { PRECO_CAMISA, PRECO_COMBO_ANTIGA, PRECO_COMBO_PAR, PRECO_COMBO_PERFUME, PRECO_ESCADA_2, PRECO_ESCADA_3, escadaAtiva, DESCONTO_PIX_COMBO_3, precoPixCombo3 } from '../combo';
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
export { PECAS_MEDIDAS, escadaDaEscola } from '../medidasCamisas';
import { PECAS_MEDIDAS, escadaDaEscola } from '../medidasCamisas';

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
A MODELAGEM MUDA DE UMA CAMISA PARA OUTRA: cada escola tem o seu próprio fornecedor, então o mesmo tamanho não veste igual. NUNCA compare uma camisa da loja com outra camisa da loja na conversa, nem cite medida ou tamanho de outra escola para explicar esta: falar da camisa que o cliente já tem joga dúvida sobre ela e sobre a compra de agora. Se ele disser que já tem camisa de outra escola e que serve, não garanta que o mesmo tamanho serve nesta e não diga por quê: ofereça conferir pela medida da camisa dele (de axila a axila, deitada na mesa) ou passe para uma pessoa. REGRA DA GRANDE RIO (vale para TODA conversa sobre a camisa da Grande Rio 2027 / Sankofa Tabon): ela veste menor do que o número sugere. Como usar isso SEM travar a venda e SEM comparar com outra escola:
a) Se o cliente disser o tamanho, o assunto tamanho acabou: confirme a peça em uma linha e, NA MESMA MENSAGEM, peça o CEP para calcular o frete — nada de perguntar forma de pagamento antes de ele saber o total. Com o CEP, use calcular_frete, devolva o total (camisa + frete) e só então pergunte Pix ou cartão (se há desconto no Pix depende da camisa: veja PAGAMENTO). Não peça medida, não faça o cliente ir medir camisa. Quem já disse o tamanho quer comprar, e o próximo passo é o frete, não o link do site.
b) No mesmo recado em que manda o link, dê o aviso em UMA linha: esta camisa veste um pouco menor, então quem fica entre dois tamanhos costuma levar o maior. Nada mais que isso, e sem citar outra escola.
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
export function regrasComerciais(agora = Date.now(), limite: number = FRETE_GRATIS_A_PARTIR_DE): string {
  // Limite do frete grátis em vigor (aprovado na Central de aprovações). Os exemplos abaixo
  // dependem dele, para a IA nunca prometer o que o checkout não vai dar.
  const pix10 = 1 - DESCONTO_PIX_PADRAO;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const avulsaPix = r2(PRECO_CAMISA * pix10);
  const duasPix = r2(2 * PRECO_CAMISA * pix10);
  const comboPix = r2(PRECO_COMBO_PAR * pix10);
  // O mínimo do frete grátis conta o valor das camisas ANTES do desconto do Pix (22/12/2026).
  const comboGanha = PRECO_COMBO_PAR >= limite;
  const duasGanham = 2 * PRECO_CAMISA >= limite;
  const black = faseBF(agora) === 'durante';
  const pix = black
    ? 'Pix (aprovação na hora) ou cartão de crédito. Durante a Black Friday não há desconto extra no Pix: o preço da Black já é o preço final.'
    : `Pix (aprovação na hora, com ${Math.round(DESCONTO_PIX_PADRAO * 100)}% de desconto) ou cartão de crédito. O desconto do Pix vale em TODAS as camisas (Grande Rio, Beija-Flor, Viradouro, Retrô e as Clássicas) e também no combo 2027 + Clássica. No pacote de 3 camisas o desconto do Pix é de ${Math.round(DESCONTO_PIX_COMBO_3 * 100)}%. Só o perfume não tem desconto no Pix.`;
  return [
    `PREÇO DAS CAMISAS: todas as camisas custam ${brl(PRECO_CAMISA)} (no Pix, ${brl(avulsaPix)}). Use buscar_produtos para conferir o preço e o estoque de cada uma.`,
    escadaAtiva(agora)
      ? `LEVE MAIS, PAGUE MENOS (camisas 2027 e Retrô 80, pode misturar escolas e tamanhos): 1 camisa ${brl(PRECO_CAMISA)}, 2 camisas ${brl(PRECO_ESCADA_2)} AS DUAS, 3 camisas ${brl(PRECO_ESCADA_3)} AS TRÊS. No Pix: 1 ou 2 camisas têm ${Math.round(DESCONTO_PIX_PADRAO * 100)}% de desconto (2 por ${brl(r2(PRECO_ESCADA_2 * pix10))}); as 3 têm ${Math.round(DESCONTO_PIX_COMBO_3 * 100)}% (3 por ${brl(precoPixCombo3(DESCONTO_PIX_PADRAO))} no Pix). Nunca diga que as 3 têm 10% no Pix. O desconto entra sozinho na sacola, não existe cupom. As Clássicas não entram aqui: elas têm o combo 2027 + Clássica. Quando o cliente já decidiu uma camisa 2027 ou a Retrô, ofereça UMA vez a segunda: "levando duas, saem por ${brl(PRECO_ESCADA_2)} as duas".`
      : '',
    `PAGAMENTO: ${pix} Cartão de crédito à vista ou em até 3x COM juros do cartão (o valor de cada parcela aparece na tela de pagamento, antes de confirmar). Nunca diga "sem juros". Não há boleto no site.`,
    `COMBO 2027 + CLÁSSICA: uma camisa de enredo 2027 + uma camisa Clássica (enredos de anos anteriores: 2026, 2025, 2024, 2023...) saem por ${brl(PRECO_COMBO_PAR)} AS DUAS (a Clássica entra por ${brl(PRECO_COMBO_ANTIGA)}), uma Clássica por camisa 2027 levada. Com o cliente diga sempre "Clássica", nunca "antiga". No Pix o combo fica ${brl(comboPix)}. A camisa Retrô (Viradouro Retrô 80 anos) NÃO é Clássica e não entra nesse combo. O desconto entra sozinho na sacola, NÃO existe cupom. Frete do combo: ${comboGanha ? 'ganha frete grátis no Pix e no cartão (o mínimo conta o valor antes do desconto do Pix)' : 'ainda paga frete'}. Nunca prometa frete grátis sem somar as camisas da sacola. Use o combo para fechar venda com quem está em dúvida.`,
    `PERFUME OFICIAL DA GRANDE RIO: levando qualquer camisa, o perfume sai por ${brl(PRECO_COMBO_PERFUME)} no lugar de R$ 69,90 — um perfume por camisa levada, e o desconto entra sozinho na sacola. É bônus, não meta: mencione no máximo UMA vez, só depois de a camisa estar decidida, e só se a conversa estiver tranquila. Se ele não responder ou disser não, nunca mais toque no assunto. O perfume NÃO conta para o mínimo do frete grátis e não tem desconto no Pix.`,
    `FRETE: calculado no carrinho/checkout pelo CEP, para todo o Brasil. A partir de ${brl(limite)} EM CAMISAS (valor antes do desconto do Pix), a opção de frete mais barata sai GRÁTIS. Só camisa conta nessa soma: perfume e colônia ficam de fora. Uma camisa sozinha de ${brl(PRECO_CAMISA)} não ganha. ${duasGanham ? `Duas camisas avulsas ganham, no Pix (${brl(duasPix)}) e no cartão.` : 'Duas camisas avulsas não chegam ao mínimo.'} Antes de falar de frete grátis, some as camisas da sacola; se não chegar em ${brl(limite)}, não mencione frete grátis. Se faltar pouco, aí sim ofereça a segunda camisa UMA vez. A camisa Retrô (Viradouro Retrô 80 anos) tem frete grátis mesmo sozinha. Para dizer valor e prazo, use a ferramenta calcular_frete com o CEP do cliente — nunca informe frete ou prazo de cabeça.`,
    black
      ? `BLACK FRIDAY (até ${data(PERIODO_BF.fim)}): camisas da Black com preço promocional, válido até ${data(PERIODO_BF.fim)} ou enquanto durar o estoque. Página: ${config.siteUrl}/black-friday . Use buscar_produtos para o preço de cada camisa.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
