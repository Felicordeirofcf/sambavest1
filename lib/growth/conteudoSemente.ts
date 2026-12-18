// Semana de 19 a 25/12/2026, aprovada pelo Felipe no diagnóstico em 18/12 ("Pode seguir").
// Textos copiados da seção "Peças prontas para agendar" do doc de diagnóstico, sem fato novo.
// Entram como rascunho: enviar para aprovação, agendar e publicar continuam com ele.
// A chave evita importar a mesma peça duas vezes.

import type { Fonte, Midia, NovoConteudo } from './conteudoLogica.ts';

const ENREDOS: Fonte = { nome: 'Brasil de Fato (enredos e dias de desfile)', data: '14/12/2026' };
const ENSAIOS: Fonte = { nome: 'Diário do Rio (calendário dos ensaios técnicos)' };
const EMBRATUR: Fonte = { nome: 'Diário do Rio (repasse da Embratur)', data: '07/12/2026' };

const gravacao = (camisa?: string): Midia => ({ descricao: camisa ? `Gravação própria com a camisa ${camisa}` : 'Gravação própria', direitos: 'propria' });
const arte = (arquivo: string): Midia => ({ descricao: `Arte pronta: artes-carnaval/${arquivo}`, direitos: 'autorizada' });

const h = (dia: number, hora: string) => Date.parse(`2026-12-${String(dia).padStart(2, '0')}T${hora}:00-03:00`);
const IG_FB = ['instagram', 'facebook'] as NovoConteudo['plataformas'];
const IG = ['instagram'] as NovoConteudo['plataformas'];
const CANAL = ['canal'] as NovoConteudo['plataformas'];

const p = (chave: string, n: Omit<NovoConteudo, 'chave' | 'origem'>): NovoConteudo => ({ ...n, chave: `semana-19-25:${chave}`, origem: 'importado' });

export const SEMANA_19_A_25: NovoConteudo[] = [
  // ---------- Sábado, 19/12 (o doc chamou de sexta) ----------
  p('19-canal-9h', {
    titulo: 'Canal: bom dia e Sankofa',
    formato: 'canal',
    plataformas: CANAL,
    pilar: 'noticia',
    escola: 'Grande Rio',
    quando: h(19, '09:00'),
    legenda: 'Bom dia, folia! 🥁 Faltam 52 dias para o desfile da Grande Rio. Você sabe o que é Sankofa? Hoje às 18h30 tem vídeo explicando no nosso Instagram.',
    fontes: [ENREDOS],
  }),
  p('19-carrossel', {
    titulo: 'Os 12 enredos de 2027',
    formato: 'carrossel',
    plataformas: IG_FB,
    pilar: 'noticia',
    quadro: 'por_dentro',
    quando: h(19, '12:30'),
    telas: [
      'Carnaval 2027: os 12 enredos do Grupo Especial em 1 frase',
      'Domingo 7/2: União de Maricá (Darcy Ribeiro) · Beija-Flor (Zeneida, a pajé do Marajó) · Tuiuti (Tia Ciata) · Vila Isabel (Torto Arado)',
      'Segunda 8/2: Mocidade (América Latina) · Tijuca (A cabeça do santo) · Salgueiro (Xica da Silva) · Imperatriz (o sumiço de Dona Júlia)',
      'Terça 9/2: Portela (Monarco) · Viradouro (Griô) · Grande Rio (Sankofa) · Mangueira (Iansã)',
      'Qual enredo você quer ver na avenida? Salva para não esquecer',
    ],
    legenda: 'Salva esse post 📌 Os 12 enredos do Grupo Especial do Rio em 2027, por dia de desfile. Qual é o seu favorito?\n\n#Carnaval2027 #EscolasDeSamba #CarnavalRJ #Sapucaí #SambaVest',
    fontes: [ENREDOS],
  }),
  p('19-stories', {
    titulo: 'Stories: enredo da sua escola',
    formato: 'stories',
    plataformas: IG,
    pilar: 'interacao',
    escola: 'Grande Rio',
    quando: h(19, '15:00'),
    roteiro: [
      'Enquete: "Você já conhecia o enredo da sua escola?" Sim / Ainda não',
      'Caixa de pergunta: "Qual enredo de 2027 você quer que a gente explique?"',
      'Repost do reel com "Novo reel 🐦"',
      'Foto da camisa Grande Rio com figurinha de link para a loja',
      'Contagem regressiva: "Desfile da Grande Rio", 9/2',
    ],
  }),
  p('19-reel', {
    titulo: 'Você sabe o que é Sankofa?',
    formato: 'reel',
    plataformas: IG_FB,
    pilar: 'noticia',
    quadro: 'historia',
    escola: 'Grande Rio',
    produto: 'Camisa Grande Rio 2027',
    quando: h(19, '18:30'),
    roteiro: [
      '0-3 s: close na camisa. Texto na tela: "O que esse nome tem a ver com a Grande Rio?"',
      '3-10 s: "Sankofa é um pássaro que olha para trás. É a ideia de voltar às raízes para seguir em frente."',
      '10-20 s: "Em 2027 a Grande Rio conta a história de quem foi escravizado no Brasil e voltou para a Costa do Ouro, onde hoje é Gana."',
      '20-27 s: "O desfile é na terça, 9 de fevereiro. E você vai de quê?"',
      '27-30 s: camisa de costas. Texto: "Camisa do enredo 2027 no link da bio"',
    ],
    legenda:
      'Sankofa 🐦 O pássaro que olha para trás para lembrar de onde veio.\n\nÉ esse o espírito do enredo da Grande Rio para 2027: “Sankofa Tabon: Os retornados da Costa do Ouro e a Estrela Negra da Liberdade”, sobre os brasileiros que voltaram para a África depois da escravidão.\n\nDesfile: terça, 9/2. Já conhecia essa história? Conta nos comentários 👇\n\nA camisa do enredo está no link da bio. Notícias de carnaval todo dia no nosso canal do WhatsApp.\n\n#GrandeRio #Carnaval2027 #Sankofa #EscolaDeSamba #CarnavalRJ #SambaVest',
    midias: [gravacao('Grande Rio')],
    fontes: [ENREDOS],
  }),
  p('19-canal-19h', {
    titulo: 'Canal: os 12 enredos',
    formato: 'canal',
    plataformas: CANAL,
    pilar: 'noticia',
    quando: h(19, '19:00'),
    legenda: 'Os 12 enredos do carnaval 2027 em 1 frase cada: [link do carrossel]',
    fontes: [ENREDOS],
  }),

  // ---------- Domingo, 20/12 ----------
  p('20-canal-9h', {
    titulo: 'Canal: calendário dos ensaios técnicos',
    formato: 'canal',
    plataformas: CANAL,
    pilar: 'noticia',
    quadro: 'agenda',
    quando: h(20, '09:00'),
    legenda:
      'Calendário dos ensaios técnicos 2027 na Sapucaí, todos gratuitos: 23/1 (Maricá, Beija-Flor, Tuiuti), 24/1 (Vila Isabel, Mocidade, Tijuca), 30/1 (Salgueiro, Imperatriz, Portela), 31/1 (Viradouro, Grande Rio, Mangueira).',
    fontes: [ENSAIOS],
  }),
  p('20-post', {
    titulo: 'Card: salve o calendário dos ensaios',
    formato: 'post',
    plataformas: IG_FB,
    pilar: 'noticia',
    quadro: 'agenda',
    quando: h(20, '12:30'),
    legenda: 'Salva e compartilha com o seu bonde 📌',
    telas: ['Card com as 4 datas: 23/1 (Maricá, Beija-Flor, Tuiuti, 20h) · 24/1 (Vila Isabel, Mocidade, Tijuca, 19h) · 30/1 (Salgueiro, Imperatriz, Portela, 20h) · 31/1 (Viradouro, Grande Rio, Mangueira, 19h)'],
    fontes: [ENSAIOS],
  }),
  p('20-stories', {
    titulo: 'Stories: vai a algum ensaio?',
    formato: 'stories',
    plataformas: IG,
    pilar: 'interacao',
    quadro: 'agenda',
    quando: h(20, '15:00'),
    roteiro: ['Enquete: "Vai a algum ensaio?" Vou / Quero ir', 'Teste: "Que dia ensaia a Grande Rio?" 23/1, 24/1, 31/1 (resposta: 31/1)', 'Card com as datas de 23 e 24/1', 'Card com a data de 30/1', 'Card com a data de 31/1'],
    fontes: [ENSAIOS],
  }),
  p('20-reel', {
    titulo: 'Ensaio técnico é de graça',
    formato: 'reel',
    plataformas: IG_FB,
    pilar: 'noticia',
    quadro: 'agenda',
    quando: h(20, '18:30'),
    roteiro: [
      '0-3 s: texto "Você sabia que dá para ver a Sapucaí de graça?"',
      '3-15 s: apontar as datas na tela: "23/1 Beija-Flor, Tuiuti e Maricá. 24/1 Vila Isabel, Mocidade e Tijuca. 30/1 Salgueiro, Imperatriz e Portela. 31/1 Viradouro, Grande Rio e Mangueira."',
      '15-22 s: "Os ensaios técnicos são gratuitos. Marca quem vai com você."',
      '22-25 s: "Calendário completo no nosso canal do WhatsApp"',
    ],
    legenda:
      'A Sapucaí abre de graça em janeiro 🎉 Calendário dos ensaios técnicos do Grupo Especial 2027:\n\n📅 Sábado 23/1, a partir das 20h: União de Maricá, Beija-Flor, Tuiuti\n📅 Domingo 24/1, a partir das 19h: Vila Isabel, Mocidade, Unidos da Tijuca\n📅 Sábado 30/1, a partir das 20h: Salgueiro, Imperatriz, Portela\n📅 Domingo 31/1, a partir das 19h: Viradouro, Grande Rio, Mangueira\n\nMarca quem vai com você 👇\n\n#EnsaioTecnico #Carnaval2027 #Sapucaí #CarnavalRJ #SambaVest',
    midias: [gravacao()],
    fontes: [ENSAIOS],
  }),
  p('20-canal-19h', {
    titulo: 'Canal: enquete do ensaio',
    formato: 'canal',
    plataformas: CANAL,
    pilar: 'interacao',
    quadro: 'agenda',
    quando: h(20, '19:00'),
    legenda: 'Enquete: Qual ensaio você não perde? 23/1 · 24/1 · 30/1 · 31/1',
  }),

  // ---------- Segunda, 21/12 ----------
  p('21-canal-9h', {
    titulo: 'Canal: R$ 12 milhões da Embratur',
    formato: 'canal',
    plataformas: CANAL,
    pilar: 'noticia',
    quadro: 'expresso',
    quando: h(21, '09:00'),
    legenda: '💰 A Embratur vai repassar R$ 12 milhões às 12 escolas do Grupo Especial do Rio para o carnaval 2027, R$ 1 milhão para cada. O acordo com a LIESA foi assinado em 7/12. Fonte: Diário do Rio.',
    fontes: [EMBRATUR],
  }),
  p('21-carrossel', {
    titulo: 'Ordem dos desfiles 2027',
    formato: 'carrossel',
    plataformas: IG_FB,
    pilar: 'noticia',
    quadro: 'agenda',
    quando: h(21, '12:30'),
    telas: [
      'Anota aí: a ordem dos desfiles do Grupo Especial 2027',
      'Domingo 7/2: 1 União de Maricá · 2 Beija-Flor · 3 Tuiuti · 4 Vila Isabel',
      'Segunda 8/2: 5 Mocidade · 6 Unidos da Tijuca · 7 Salgueiro · 8 Imperatriz',
      'Terça 9/2: 9 Portela · 10 Viradouro · 11 Grande Rio · 12 Mangueira',
      'Desfile das campeãs: sábado, 13/2',
    ],
    legenda: 'A ordem dos desfiles 2027 📋 Qual noite você não perde?\n\n#Carnaval2027 #Sapucaí #SambaVest',
    fontes: [ENREDOS],
  }),
  p('21-stories', {
    titulo: 'Stories: fantasia, alegoria ou bateria?',
    formato: 'stories',
    plataformas: IG,
    pilar: 'interacao',
    quando: h(21, '15:00'),
    roteiro: [
      'Enquete: "Fantasia, alegoria ou bateria?"',
      'Vídeo curto embalando um pedido ("mais uma camisa saindo para…"), sem mostrar nome ou endereço do cliente',
      'Caixa de pergunta: "Qual noite de desfile é a sua?"',
      'Repost do reel',
      'Link da loja',
    ],
    midias: [gravacao()],
  }),
  p('21-reel', {
    titulo: 'R$ 1 milhão por escola',
    formato: 'reel',
    plataformas: IG_FB,
    pilar: 'noticia',
    quadro: 'expresso',
    quando: h(21, '18:30'),
    roteiro: [
      '0-4 s: texto "Cada escola do Grupo Especial vai receber R$ 1 milhão para 2027"',
      '4-14 s: "A Embratur assinou com a LIESA no dia 7 de dezembro: R$ 12 milhões para as 12 escolas. Se fosse a sua escola, onde você gastaria?"',
      '14-20 s: texto "Fantasia, alegoria ou bateria? Responde nos comentários"',
    ],
    legenda:
      'R$ 12 milhões para o carnaval 2027 💰 A Embratur e a LIESA assinaram no dia 7/12 o repasse de R$ 1 milhão para cada escola do Grupo Especial do Rio.\n\nSe fosse você no comando da sua escola, onde colocaria esse dinheiro? 👇\n\n#Carnaval2027 #LIESA #EscolasDeSamba #CarnavalRJ #SambaVest',
    midias: [gravacao()],
    fontes: [EMBRATUR],
  }),
  p('21-canal-19h', {
    titulo: 'Canal: ordem dos desfiles',
    formato: 'canal',
    plataformas: CANAL,
    pilar: 'noticia',
    quadro: 'agenda',
    quando: h(21, '19:00'),
    legenda: 'Ordem dos desfiles 2027: domingo 7/2 (Maricá, Beija-Flor, Tuiuti, Vila Isabel), segunda 8/2 (Mocidade, Tijuca, Salgueiro, Imperatriz), terça 9/2 (Portela, Viradouro, Grande Rio, Mangueira).',
    fontes: [ENREDOS],
  }),

  // ---------- Terça, 22/12 ----------
  p('22-canal-9h', {
    titulo: 'Canal: Beija-Flor e Zeneida',
    formato: 'canal',
    plataformas: CANAL,
    pilar: 'noticia',
    escola: 'Beija-Flor',
    quando: h(22, '09:00'),
    legenda: '💙🤍 Beija-Flor 2027: “Zeneida: o sopro do pó de louro”, sobre a pajé Zeneida Lima, da Ilha do Marajó. Desfile domingo, 7/2. Ensaio técnico sábado, 23/1, a partir das 20h.',
    fontes: [ENREDOS, ENSAIOS],
  }),
  p('22-post', {
    titulo: 'Arte Beija-Flor: Nilópolis pronta para 2027',
    formato: 'post',
    plataformas: IG_FB,
    pilar: 'produto',
    quadro: 'vitrine',
    escola: 'Beija-Flor',
    produto: 'Camisa Beija-Flor 2027',
    quando: h(22, '12:30'),
    legenda: 'Nilópolis já está pronta para 2027 💙🤍 Qual nota você dá para essa camisa?\n\n#BeijaFlor2027 #SambaVest',
    midias: [arte('beija-flor_feed-4x5.png')],
  }),
  p('22-stories', {
    titulo: 'Stories: Beija-Flor ou Viradouro?',
    formato: 'stories',
    plataformas: IG,
    pilar: 'interacao',
    escola: 'Beija-Flor',
    quando: h(22, '15:00'),
    roteiro: ['Enquete: "Beija-Flor ou Viradouro?"', 'Repost do reel', 'Foto da camisa Beija-Flor', 'Outra foto da camisa Beija-Flor', 'Link da loja'],
  }),
  p('22-reel', {
    titulo: 'Quem é Zeneida?',
    formato: 'reel',
    plataformas: IG_FB,
    pilar: 'noticia',
    quadro: 'historia',
    escola: 'Beija-Flor',
    produto: 'Camisa Beija-Flor 2027',
    quando: h(22, '18:30'),
    roteiro: [
      '0-3 s: texto "A Beija-Flor vai homenagear uma pajé de 91 anos"',
      '3-15 s: "Zeneida Lima é do povo Sakaka, da Ilha do Marajó. Pajé, ambientalista e educadora."',
      '15-25 s: "O enredo é ‘Zeneida: o sopro do pó de louro’. Desfile no domingo, 7 de fevereiro."',
      '25-30 s: camisa de costas, texto "Camisa do enredo no link da bio"',
    ],
    legenda:
      '💙🤍 Zeneida: o sopro do pó de louro. A Beija-Flor leva para a Sapucaí a história de Zeneida Lima, pajé do povo Sakaka, da Ilha do Marajó, de 91 anos.\n\nDesfile: domingo, 7/2. Ensaio técnico: sábado, 23/1.\n\nVocê já conhecia a Zeneida? 👇 Camisa do enredo no link da bio.\n\n#BeijaFlor #Carnaval2027 #Zeneida #Marajó #SambaVest',
    midias: [gravacao('Beija-Flor')],
    fontes: [ENREDOS, ENSAIOS],
  }),

  // ---------- Quarta, 23/12 ----------
  p('23-canal-9h', {
    titulo: 'Canal: Viradouro e o griô',
    formato: 'canal',
    plataformas: CANAL,
    pilar: 'noticia',
    escola: 'Viradouro',
    quando: h(23, '09:00'),
    legenda: '❤️🤍 Viradouro 2027: “Griô”, sobre os guardiões da memória e da tradição oral africana. Desfile terça, 9/2. Ensaio técnico domingo, 31/1, a partir das 19h.',
    fontes: [ENREDOS, ENSAIOS],
  }),
  p('23-carrossel', {
    titulo: '3 enredos de 2027 sobre a herança africana',
    formato: 'carrossel',
    plataformas: IG_FB,
    pilar: 'noticia',
    quadro: 'historia',
    quando: h(23, '12:30'),
    telas: [
      '3 enredos de 2027 sobre a herança africana',
      'Grande Rio, “Sankofa Tabon”: os retornados à Costa do Ouro',
      'Viradouro, “Griô”: os guardiões da memória',
      'Tuiuti, “Ciata, a mãe preta do samba”: Tia Ciata e as tias quituteiras',
      'Qual desses você quer ver primeiro?',
    ],
    legenda: '3 enredos de 2027 que contam a herança africana: Grande Rio, Viradouro e Tuiuti. Qual desses você quer ver primeiro? 👇\n\n#Carnaval2027 #EscolasDeSamba #SambaVest',
    fontes: [ENREDOS],
  }),
  p('23-stories', {
    titulo: 'Stories: história de carnaval da família',
    formato: 'stories',
    plataformas: IG,
    pilar: 'interacao',
    escola: 'Viradouro',
    quando: h(23, '15:00'),
    roteiro: ['Caixa: "Me conta uma história de carnaval da sua família"', 'Repost do reel', 'Repost do carrossel', 'Foto da camisa Viradouro', 'Link da loja'],
  }),
  p('23-reel', {
    titulo: 'O que é um griô?',
    formato: 'reel',
    plataformas: IG_FB,
    pilar: 'noticia',
    quadro: 'historia',
    escola: 'Viradouro',
    produto: 'Camisa Viradouro 2027',
    quando: h(23, '18:30'),
    roteiro: [
      '0-3 s: texto "Griô: você sabe o que é?"',
      '3-15 s: "Nas culturas africanas, o griô é o guardião da memória. Ele guarda a história do povo e passa adiante falando."',
      '15-22 s: "É o enredo da Viradouro para 2027. Desfile na terça, 9 de fevereiro."',
      '22-25 s: texto "Qual história de carnaval a sua família conta?"',
    ],
    legenda:
      '❤️🤍 Griô: o guardião da memória. O enredo da Viradouro para 2027 exalta quem guarda e passa adiante a tradição oral das culturas africanas.\n\nDesfile: terça, 9/2. Ensaio técnico: domingo, 31/1.\n\nE na sua família, quem é o griô do carnaval? 👇\n\n#Viradouro #Carnaval2027 #Griô #EscolaDeSamba #SambaVest',
    midias: [gravacao('Viradouro')],
    fontes: [ENREDOS, ENSAIOS],
  }),
  p('23-canal-19h', {
    titulo: 'Canal: 3 enredos da herança africana',
    formato: 'canal',
    plataformas: CANAL,
    pilar: 'noticia',
    quando: h(23, '19:00'),
    legenda: '3 enredos de 2027 que contam a herança africana: Grande Rio, Viradouro e Tuiuti. [link do carrossel]',
    fontes: [ENREDOS],
  }),

  // ---------- Quinta, 24/12 ----------
  p('24-canal-9h', {
    titulo: 'Canal: Feliz Natal',
    formato: 'canal',
    plataformas: CANAL,
    pilar: 'canal',
    quadro: 'data',
    quando: h(24, '09:00'),
    legenda: 'Feliz Natal, folia! 🎄 Obrigado por fazer parte do Carnaval na Veia. Amanhã a gente volta com mais carnaval.',
  }),
  p('24-post', {
    titulo: 'Feliz Natal da Samba Vest',
    formato: 'post',
    plataformas: IG_FB,
    pilar: 'interacao',
    quadro: 'data',
    quando: h(24, '12:30'),
    legenda: 'Feliz Natal da Samba Vest 🎄🥁\n\n#FelizNatal #SambaVest',
    midias: [{ descricao: 'Logo quadrada da loja com "Feliz Natal da Samba Vest"', direitos: 'propria' }],
  }),
  p('24-stories', {
    titulo: 'Stories: Natal',
    formato: 'stories',
    plataformas: IG,
    pilar: 'interacao',
    quadro: 'data',
    quando: h(24, '15:00'),
    roteiro: ['Mensagem de Natal', 'Caixa: "O que você pediu ao Papai Noel do samba?"', 'Repost do reel'],
  }),
  p('24-reel', {
    titulo: 'O presente de quem vive esperando fevereiro',
    formato: 'reel',
    plataformas: IG_FB,
    pilar: 'interacao',
    quadro: 'data',
    quando: h(24, '18:30'),
    roteiro: [
      '0-5 s: camisas Grande Rio, Beija-Flor e Viradouro penduradas perto de uma árvore de Natal',
      '5-12 s: texto "Tem gente que pede presente. E tem gente que pede fevereiro."',
      '12-15 s: "Feliz Natal da Samba Vest 🥁🎄"',
    ],
    legenda: 'Feliz Natal, folia! 🎄🥁 Que 2027 chegue com muito samba no pé e a sua escola brilhando na avenida.\n\nObrigado por estar com a gente em 2026 ❤️\n\n#FelizNatal #Carnaval2027 #SambaVest',
    midias: [gravacao()],
  }),

  // ---------- Sexta, 25/12 ----------
  p('25-stories', {
    titulo: 'Stories: resultado das enquetes',
    formato: 'stories',
    plataformas: IG,
    pilar: 'interacao',
    quando: h(25, '15:00'),
    roteiro: ['Resultado das enquetes da semana', '"Qual foi o enredo que mais te surpreendeu?"', 'Link da loja'],
  }),
  p('25-reel', {
    titulo: 'Repost do reel com maior retenção',
    formato: 'reel',
    plataformas: IG_FB,
    pilar: 'interacao',
    quando: h(25, '18:30'),
    roteiro: ['Repostar o reel da semana com maior retenção (Insights > Conteúdo, ordenar por tempo médio de reprodução)'],
    legenda: 'Usar a legenda do reel repostado.',
  }),
  p('25-canal-19h', {
    titulo: 'Canal: qual enredo mais surpreendeu',
    formato: 'canal',
    plataformas: CANAL,
    pilar: 'interacao',
    quando: h(25, '19:00'),
    legenda: 'Depois de uma semana falando dos enredos de 2027: qual mais te surpreendeu? Grande Rio · Beija-Flor · Viradouro · Outro',
  }),
];
