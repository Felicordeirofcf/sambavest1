// Gerador de telas (imagens do feed) a partir do texto das Telas de uma peça. Regras puras, sem banco.
//
// Cada linha das Telas vira uma imagem 1080x1350 na identidade da Samba Vest (rota /api/midia).
// O texto é lido assim:
//   "Domingo 7/2: Maricá (Darcy Ribeiro) · Beija-Flor (Zeneida)"  → título "Domingo 7/2" e uma lista
//   "Carnaval 2027: os 12 enredos"                                 → chamada "Carnaval 2027" e título
//   "Qual enredo você quer ver? Salva para não esquecer"            → título e frase de apoio
// Nada de escudos ou fotos de terceiros: só texto, cores e a logo da loja.

import type { Conteudo, Formato } from './conteudoLogica';
import { telasDoReel } from './modalidadesLogica.ts';

export type ItemTela = { numero?: string; nome: string; detalhe?: string };
export type Tela = {
  /** Linha curta acima do título (ex.: "Carnaval 2027"). */
  chamada?: string;
  titulo: string;
  /** Frase menor abaixo do título. */
  apoio?: string;
  itens: ItemTela[];
  /** Stories: adesivo do Instagram que entra na hora de postar (enquete, caixinha, link...). */
  adesivo?: Adesivo;
  /** Stories: a linha original do roteiro, para mostrar embaixo da prévia. */
  original?: string;
};

export type TipoAdesivo = 'enquete' | 'pergunta' | 'quiz' | 'link' | 'contagem' | 'slider';
export type Adesivo = { tipo: TipoAdesivo; texto?: string; opcoes: string[] };

export const TAMANHO_FEED = { largura: 1080, altura: 1350 } as const;
export const TAMANHO_STORY = { largura: 1080, altura: 1920 } as const;
/** Quantos stories a prévia desenha no máximo. */
export const MAX_TELAS_STORIES = 10;
/** O Instagram aceita de 2 a 10 imagens num carrossel. */
export const MAX_TELAS_CARROSSEL = 10;

const SEPARADOR_ITENS = /\s+·\s+/;

function maiuscula(s: string): string {
  const t = s.trim();
  return t ? t[0].toLocaleUpperCase('pt-BR') + t.slice(1) : t;
}

function lerItem(parte: string): ItemTela {
  let resto = parte.trim();
  let numero: string | undefined;
  const n = resto.match(/^(\d{1,2})\s+(.+)$/);
  if (n) {
    numero = n[1];
    resto = n[2];
  }
  const d = resto.match(/^(.+?)\s*\((.+)\)\s*$/);
  if (d) return { numero, nome: d[1].trim(), detalhe: maiuscula(d[2]) };
  return { numero, nome: resto };
}

/** Separa a primeira frase do resto quando a linha tem duas (pergunta + convite, por exemplo). */
function separarFrases(texto: string): { titulo: string; apoio?: string } {
  const m = texto.match(/^(.+?[?!.])\s+(\S.*)$/);
  if (m && m[1].length >= 8) return { titulo: m[1].trim(), apoio: maiuscula(m[2]) };
  return { titulo: texto.trim() };
}

/**
 * Lê uma linha das Telas. `tituloPeca` entra no lugar de uma chamada que só descreve o card
 * ("Card com as 4 datas"), que não deve aparecer na imagem.
 */
export function interpretarTela(texto: string, tituloPeca?: string): Tela {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  const doisPontos = limpo.indexOf(': ');
  let chamada: string | undefined;
  let corpo = limpo;
  if (doisPontos > 0 && doisPontos <= 60 && !limpo.slice(0, doisPontos).includes('·')) {
    chamada = limpo.slice(0, doisPontos).trim();
    corpo = limpo.slice(doisPontos + 2).trim();
  }
  if (chamada && /^card\b/i.test(chamada)) {
    chamada = tituloPeca ? maiuscula(tituloPeca.replace(/^card\s*:\s*/i, '')) : undefined;
  }

  const partes = corpo.split(SEPARADOR_ITENS).filter(Boolean);
  if (partes.length >= 2) {
    return { titulo: chamada ?? '', itens: partes.map(lerItem) };
  }

  const { titulo, apoio } = separarFrases(corpo);
  if (!chamada) return { titulo: maiuscula(titulo), apoio, itens: [] };
  return { chamada, titulo: maiuscula(titulo), apoio, itens: [] };
}

/** Formatos que o gerador cobre hoje. Stories só como prévia (não vão para a Meta); reel pede vídeo. */
export function geraTelas(formato: Formato): boolean {
  return formato === 'carrossel' || formato === 'post' || formato === 'stories';
}

export type PlanoTelas = { telas: Tela[]; fonte?: string; motivo?: string };

type PecaTelas = Pick<Conteudo, 'formato' | 'telas' | 'titulo' | 'fontes'> & Partial<Pick<Conteudo, 'roteiro' | 'producao' | 'geracao' | 'publicarComo'>>;

/** Reel que pediu imagem (botão Gerar imagem, ou escolheu sair como imagem). */
export const reelComImagem = (c: Pick<PecaTelas, 'formato' | 'geracao' | 'publicarComo'>) => c.formato === 'reel' && (!!c.geracao?.imagemEm || c.publicarComo === 'imagem');

/** O que o gerador faria para a peça, ou por que não faz. */
export function planejarTelas(c: PecaTelas): PlanoTelas {
  if (c.formato === 'reel') {
    if (!reelComImagem(c)) return { telas: [], motivo: 'Toque em Gerar imagem para ter a versão em imagem deste Reel.' };
    const linhas = telasDoReel({ titulo: c.titulo, telas: c.telas, roteiro: c.roteiro ?? [], producao: c.producao }).map((t) => t.trim()).filter(Boolean);
    if (!linhas.length) return { telas: [], motivo: 'Escreva as Telas ou o roteiro para gerar as imagens.' };
    return { telas: linhas.slice(0, MAX_TELAS_CARROSSEL).map((l) => interpretarTela(l, c.titulo)), fonte: textoFonte(c.fontes) };
  }
  if (!geraTelas(c.formato)) return { telas: [], motivo: 'Este formato precisa de vídeo ou foto, que o gerador não cria.' };
  if (c.formato === 'stories') {
    const passos = (c.roteiro ?? []).map((t) => t.trim()).filter(Boolean);
    if (!passos.length) return { telas: [], motivo: 'Escreva a sequência dos stories (um por linha) para ver a prévia.' };
    return { telas: passos.slice(0, MAX_TELAS_STORIES).map((l) => interpretarStory(l, c.titulo)), fonte: textoFonte(c.fontes) };
  }
  const linhas = c.telas.map((t) => t.trim()).filter(Boolean);
  if (!linhas.length) return { telas: [], motivo: 'Escreva as Telas da peça (uma por linha) para gerar as imagens.' };
  if (c.formato === 'carrossel' && linhas.length < 2) return { telas: [], motivo: 'Um carrossel precisa de pelo menos 2 telas.' };
  const usar = linhas.slice(0, c.formato === 'post' ? 1 : MAX_TELAS_CARROSSEL);
  return { telas: usar.map((l) => interpretarTela(l, c.titulo)), fonte: textoFonte(c.fontes) };
}

/** "Fonte: Brasil de Fato, 14/12/2026", sem a observação entre parênteses. */
export function textoFonte(fontes: Conteudo['fontes']): string | undefined {
  const f = fontes[0];
  if (!f?.nome) return undefined;
  const nome = f.nome.replace(/\s*\(.*\)\s*$/, '').trim();
  return `Fonte: ${nome}${f.data ? `, ${f.data}` : ''}`;
}

// ---------- Stories ----------
//
// Cada passo da sequência dos stories vira uma prévia 1080x1920. O passo costuma vir assim:
//   "Tela 1: arte verde e branca com o texto 'Papo de Samba: Mocidade 2027'. Fala: 'Hoje o papo é...'"
//   "Tela 6: enquete 'Já ouviu o samba?' com as opções 'Já sei de cor' e 'Vou ouvir agora'."
// O texto entre aspas da descrição vai para a tela; a fala vira a frase de apoio (ou o título, se a
// descrição não tiver texto entre aspas). Enquete, caixinha, link etc. viram um adesivo marcado.

const ASPAS = /['"\u2018\u2019\u201C\u201D]([^'"\u2018\u2019\u201C\u201D]{2,}?)['"\u2018\u2019\u201C\u201D](?=[\s.,;:!?)]|$)/g;

function entreAspas(texto: string): string[] {
  return [...texto.matchAll(ASPAS)].map((m) => m[1].trim()).filter(Boolean);
}

function semPontoFinal(s: string): string {
  return s.trim().replace(/[.;,]+$/, '').trim();
}

function tipoAdesivo(descricao: string): TipoAdesivo | undefined {
  const d = descricao.toLocaleLowerCase('pt-BR');
  if (/\benquete\b|\bvota[çc][ãa]o\b/.test(d)) return 'enquete';
  if (/\bquiz\b|\bteste\b/.test(d)) return 'quiz';
  if (/caixinha|caixa de pergunta|\bperguntas?\b.*\badesivo|adesivo de pergunta/.test(d)) return 'pergunta';
  if (/contagem regressiva|\bcontagem\b/.test(d)) return 'contagem';
  if (/\bslider\b|barra de emoji|emoji deslizante/.test(d)) return 'slider';
  if (/\blink\b/.test(d)) return 'link';
  return undefined;
}

/** Lê um passo da sequência dos stories. */
export function interpretarStory(linha: string, tituloPeca?: string): Tela {
  const original = linha.replace(/\s+/g, ' ').trim();
  // Formato do padrão de vídeo (21/12/2026): "0-6s | o que aparece | texto na tela | áudio".
  // A tela mostra o texto na tela; o tempo e o áudio não entram na imagem.
  const partes = original.split('|').map((x) => x.trim());
  if (partes.length >= 3 && /^\d{1,3}\s*[-–]\s*\d{1,3}\s*s$/i.test(partes[0])) {
    const descricao = partes[1];
    const textoTela = partes[2].replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
    const tipoP = tipoAdesivo(descricao + ' ' + textoTela);
    if (!tipoP && textoTela) {
      let titulo = semPontoFinal(textoTela);
      let chamada: string | undefined;
      const dp = titulo.indexOf(': ');
      if (dp > 0 && dp <= 40) {
        chamada = titulo.slice(0, dp).trim();
        titulo = titulo.slice(dp + 2).trim();
      }
      return { chamada, titulo: maiuscula(titulo), itens: [], original };
    }
    if (tipoP) return interpretarStory(`${descricao} "${textoTela}"`, tituloPeca);
  }
  const semPrefixo = original.replace(/^(tela|story|stories|passo|card)\s*\d+\s*[:.\-–]\s*/i, '').trim();
  const iFala = semPrefixo.search(/\b(fala|narra[çc][ãa]o|legenda na tela|voz)\s*:/i);
  const descricao = iFala >= 0 ? semPrefixo.slice(0, iFala).trim() : semPrefixo;
  const falaBruta = iFala >= 0 ? semPrefixo.slice(iFala).replace(/^[^:]+:\s*/, '').trim() : '';
  const fala = falaBruta ? semPontoFinal(entreAspas(falaBruta)[0] ?? falaBruta) : '';

  const citacoes = entreAspas(descricao);
  const tipo = tipoAdesivo(descricao);
  let adesivo: Adesivo | undefined;
  let titulo: string;
  let apoio: string | undefined;
  let chamada: string | undefined;

  if (tipo) {
    const [pergunta, ...opcoes] = citacoes;
    adesivo = { tipo, texto: pergunta, opcoes: tipo === 'enquete' || tipo === 'quiz' ? opcoes.slice(0, 4) : [] };
    titulo = fala || (tipo === 'enquete' ? 'Vota aí' : tipo === 'pergunta' ? 'Manda a sua' : tipo === 'link' ? 'Toca no link' : tituloPeca || '');
  } else if (citacoes.length) {
    titulo = citacoes[0];
    apoio = fala || citacoes[1];
  } else if (fala) {
    titulo = fala;
    const parenteses = descricao.match(/\(([^)]{3,})\)/);
    if (parenteses) apoio = parenteses[1].trim();
  } else {
    titulo = semPontoFinal(descricao);
  }

  // "Papo de Samba: Mocidade 2027" → chamada e título
  const dp = titulo.indexOf(': ');
  if (dp > 0 && dp <= 40) {
    chamada = titulo.slice(0, dp).trim();
    titulo = titulo.slice(dp + 2).trim();
  }
  return { chamada, titulo: maiuscula(titulo), apoio: apoio ? maiuscula(apoio) : undefined, itens: [], adesivo, original };
}

const NOME_FIGURINHA: Record<TipoAdesivo, string> = {
  enquete: 'enquete',
  pergunta: 'caixinha',
  quiz: 'quiz',
  link: 'link',
  contagem: 'contagem regressiva',
  slider: 'figurinha de nota',
};

export type OrdemStories = { automaticas: number[]; manuais: number[]; erro?: string };

/**
 * Quais stories o painel publica sozinho pela Meta. A API não põe figurinha (enquete, caixinha,
 * link...), então a tela com figurinha fica para ele postar pelo Instagram. Como o story sai na
 * ordem em que é publicado, essas telas precisam estar no fim da sequência.
 */
export function ordemStories(telas: Pick<Tela, 'adesivo'>[]): OrdemStories {
  const automaticas: number[] = [];
  const manuais: number[] = [];
  telas.forEach((t, i) => (t.adesivo ? manuais : automaticas).push(i + 1));
  if (!telas.length) return { automaticas, manuais, erro: 'Escreva a sequência dos stories.' };
  if (!automaticas.length) return { automaticas, manuais, erro: 'Todas as telas têm figurinha do Instagram: poste pelo Instagram.' };
  const primeira = manuais[0];
  if (primeira && automaticas.some((n) => n > primeira)) {
    const nome = NOME_FIGURINHA[telas[primeira - 1].adesivo!.tipo];
    return { automaticas, manuais, erro: `A tela ${primeira} tem ${nome} e as telas depois dela sairiam antes. Deixe enquete e caixinha no fim da sequência.` };
  }
  return { automaticas, manuais };
}

/** "6", "6 e 7", "5, 6 e 7". */
/** Passos da sequência dos stories que têm figurinha do Instagram (contados a partir de 1). */
export function telasComFigurinha(roteiro: string[]): number[] {
  const r: number[] = [];
  roteiro.forEach((l, i) => {
    if (interpretarStory(l).adesivo) r.push(i + 1);
  });
  return r;
}

export function listaTelas(ns: number[]): string {
  return ns.length <= 1 ? ns.join('') : `${ns.slice(0, -1).join(', ')} e ${ns[ns.length - 1]}`;
}
