// As 4 peças de demonstração da etapa 1 (só no ambiente de testes). Cada fato tem fonte lida em 18/12/2026;
// nada de samba-enredo protegido. Entram como rascunho: gerar vídeo, gerar imagem, aprovar ou não é com ele.
// Camisas: preço, link, estoque e fotos são lidos da loja na hora de "Gerar vídeo" (nada escrito aqui).

import type { Fonte, NovoConteudo } from './conteudoLogica.ts';

const h = (dia: number, hora: string) => Date.parse(`2026-12-${String(dia).padStart(2, '0')}T${hora}:00-03:00`);
const IG_FB = ['instagram', 'facebook'] as NovoConteudo['plataformas'];

const EMBRATUR: Fonte = {
  nome: 'Diário do Rio: Embratur garante R$ 12 milhões para as escolas do Grupo Especial',
  url: 'https://diariodorio.com/carnaval/2026/12/07/embratur-garante-rs-12-milhoes-para-escolas-de-samba-do-grupo-especial-do-rio-no-carnaval-2027.html',
  data: '07/12/2026',
};
const PRACA_ONZE: Fonte = {
  nome: 'Diário do Rio (Felipe Lucena): Quando as agremiações carnavalescas viraram escolas de samba',
  url: 'https://diariodorio.com/quando-as-agremiacoes-carnavalescas-viraram-escolas-de-samba/',
  data: '27/01/2026',
};
const SAMBODROMO: Fonte = {
  nome: 'National Geographic Brasil: 5 curiosidades sobre o Sambódromo da Marquês de Sapucaí',
  url: 'https://www.nationalgeographicbrasil.com/historia/2025/02/carnaval-no-rio-de-janeiro-as-5-curiosidades-sobre-o-sambodromo-da-marques-de-sapucai',
  data: '28/02/2025, atualizada em 12/02/2026',
};

const d = (chave: string, n: Omit<NovoConteudo, 'chave' | 'origem' | 'formato' | 'plataformas'>): NovoConteudo => ({
  ...n,
  formato: 'reel',
  plataformas: IG_FB,
  chave: `demo-etapa1:${chave}`,
  origem: 'painel',
});

export const DEMOS_ETAPA_1: NovoConteudo[] = [
  d('noticia', {
    titulo: '[Demo] Notícia: R$ 12 milhões da Embratur para o Especial',
    pilar: 'noticia',
    quadro: 'expresso',
    quando: h(28, '18:30'),
    legenda:
      'R$ 12 milhões para o Carnaval 2027! 🥁\n\nA Embratur e a Liesa renovaram a parceria: cada uma das 12 escolas do Grupo Especial recebe R$ 1 milhão, repassado pela Liesa. O termo foi assinado em 7 de dezembro, na Cidade do Samba, com os mesmos valores do Carnaval 2026.\n\nFonte: Diário do Rio, 07/12/2026.',
    hashtags: ['#Carnaval2027', '#SambaVest', '#Liesa'],
    roteiro: [
      'Gancho: R$ 12 milhões para o Carnaval 2027',
      'Embratur e Liesa renovaram a parceria',
      'Cada escola do Grupo Especial recebe R$ 1 milhão',
      'Assinado em 7 de dezembro, na Cidade do Samba',
      'Mesmos valores do Carnaval 2026',
      'Fonte: Diário do Rio, 07/12/2026',
    ],
    fontes: [EMBRATUR],
    producao: { modalidade: 'noticia', assunto: 'Repasse da Embratur às escolas do Grupo Especial', objetivo: 'Informar', publico: 'Quem acompanha o Carnaval do Rio', duracaoSeg: 30, audio: 'texto_trilha', estiloLegenda: 'manchete' },
    publicarComo: 'video',
  }),
  d('memoria', {
    titulo: '[Demo] Memória: o primeiro desfile, Praça Onze 1932',
    pilar: 'noticia',
    quadro: 'historia',
    quando: h(29, '18:30'),
    legenda:
      'Onde tudo começou 🕰️\n\nEm 1932, o jornal Mundo Sportivo, de Mário Filho, organizou o primeiro Desfile de Escolas de Samba, na Praça Onze. A ideia foi do jornalista Carlos Pimentel. A Estação Primeira de Mangueira venceu, e o grupo de Oswaldo Cruz, que viraria a Portela, ficou em segundo. O desfile ficou na Praça Onze até 1941.\n\nFonte: Diário do Rio (Felipe Lucena), 27/01/2026.',
    hashtags: ['#MemóriasDoCarnaval', '#SambaVest', '#HistóriaDoSamba'],
    roteiro: [
      'Gancho: onde nasceu o desfile das escolas de samba?',
      '1932, Praça Onze, Rio de Janeiro',
      'O jornal Mundo Sportivo, de Mário Filho, organizou a disputa',
      'A ideia foi do jornalista Carlos Pimentel',
      'Campeã: Estação Primeira de Mangueira',
      'Em segundo: o grupo de Oswaldo Cruz, a futura Portela',
      'O desfile ficou na Praça Onze até 1941',
      'Fonte: Diário do Rio, 27/01/2026',
    ],
    fontes: [PRACA_ONZE],
    producao: { modalidade: 'memoria', assunto: 'Primeiro desfile de escolas de samba (1932)', objetivo: 'Engajar com história', publico: 'Sambistas e curiosos', duracaoSeg: 45, audio: 'texto_trilha', estiloLegenda: 'classica' },
    publicarComo: 'video',
  }),
  d('curiosidade', {
    titulo: '[Demo] Você Sabia? O Sambódromo saiu em 110 dias',
    pilar: 'interacao',
    quadro: 'por_dentro',
    quando: h(30, '18:30'),
    legenda:
      'Você sabia? 🤔\n\nO Sambódromo do Rio foi projetado por Oscar Niemeyer e construído em 110 dias, com cerca de 2.500 operários. Ficou pronto em março de 1984 e tem cerca de 700 metros. O nome oficial é Passarela Professor Darcy Ribeiro.\n\nComenta aí: você já desfilou ou assistiu da arquibancada?\n\nFonte: National Geographic Brasil.',
    hashtags: ['#VocêSabia', '#SambaVest', '#Sapucaí'],
    roteiro: [
      'Gancho: você sabia que o Sambódromo saiu em 110 dias?',
      'Projeto de Oscar Niemeyer',
      'Cerca de 2.500 operários na obra',
      'Pronto em março de 1984',
      'Cerca de 700 metros de pista',
      'Nome oficial: Passarela Professor Darcy Ribeiro',
      'Comenta: já desfilou ou assistiu da arquibancada?',
      'Fonte: National Geographic Brasil',
    ],
    fontes: [SAMBODROMO],
    producao: { modalidade: 'curiosidade', assunto: 'Construção do Sambódromo', objetivo: 'Engajar (comentários)', publico: 'Quem acompanha o Carnaval', duracaoSeg: 30, audio: 'texto_trilha', estiloLegenda: 'dinamica' },
    publicarComo: 'video',
  }),
  d('camisas', {
    titulo: '[Demo] Camisas: Grande Rio 2027',
    pilar: 'produto',
    quadro: 'vitrine',
    escola: 'Grande Rio',
    produto: 'Grande Rio',
    quando: h(31, '12:30'),
    legenda: 'Camisa oficial da Grande Rio para o Carnaval 2027 ❤️💚\n\nProduto licenciado. Tamanhos e preço no link da bio.',
    hashtags: ['#GrandeRio', '#Carnaval2027', '#SambaVest'],
    roteiro: [
      'Gancho: a camisa oficial da Grande Rio para 2027',
      'Fotos reais do produto, sem alterar estampa nem cores',
      'Produto licenciado',
      'Chamada: tamanhos e preço no link da bio',
    ],
    producao: { modalidade: 'camisas', assunto: 'Camisa Grande Rio 2027', objetivo: 'Vender', publico: 'Torcedores da Grande Rio', duracaoSeg: 20, audio: 'texto_trilha', estiloLegenda: 'dinamica', autorizacao: 'Camisa licenciada (autorização total informada pelo Felipe em 13/12)' },
    publicarComo: 'video',
  }),
];
