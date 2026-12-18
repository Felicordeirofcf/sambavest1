// Gerador de telas (imagens do feed) a partir do texto das Telas de uma peça. Regras puras, sem banco.
//
// Cada linha das Telas vira uma imagem 1080x1350 na identidade da Samba Vest (rota /api/midia).
// O texto é lido assim:
//   "Domingo 7/2: Maricá (Darcy Ribeiro) · Beija-Flor (Zeneida)"  → título "Domingo 7/2" e uma lista
//   "Carnaval 2027: os 12 enredos"                                 → chamada "Carnaval 2027" e título
//   "Qual enredo você quer ver? Salva para não esquecer"            → título e frase de apoio
// Nada de escudos ou fotos de terceiros: só texto, cores e a logo da loja.

import type { Conteudo, Formato } from './conteudoLogica';

export type ItemTela = { numero?: string; nome: string; detalhe?: string };
export type Tela = {
  /** Linha curta acima do título (ex.: "Carnaval 2027"). */
  chamada?: string;
  titulo: string;
  /** Frase menor abaixo do título. */
  apoio?: string;
  itens: ItemTela[];
};

export const TAMANHO_FEED = { largura: 1080, altura: 1350 } as const;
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

/** Formatos que o gerador cobre hoje. Reel e stories pedem vídeo ou foto, e o canal é só texto. */
export function geraTelas(formato: Formato): boolean {
  return formato === 'carrossel' || formato === 'post';
}

export type PlanoTelas = { telas: Tela[]; fonte?: string; motivo?: string };

/** O que o gerador faria para a peça, ou por que não faz. */
export function planejarTelas(c: Pick<Conteudo, 'formato' | 'telas' | 'titulo' | 'fontes'>): PlanoTelas {
  if (!geraTelas(c.formato)) return { telas: [], motivo: 'Este formato precisa de vídeo ou foto, que o gerador não cria.' };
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
