// Formatos derivados de uma peça (etapa 3): YouTube Shorts e canal do WhatsApp. Regras puras.
//
// O vídeo é o mesmo do Reel (9:16). Muda só o texto: o Shorts tem título de até 100 caracteres e
// descrição com a fonte e os créditos; o canal recebe uma mensagem curta, com a fonte, que aponta
// para o post. O painel não tem conexão com o YouTube: o texto fica pronto para ele copiar.
// Nenhum link é inventado: sem o link do post, a mensagem do canal diz onde ele entra.

import type { Conteudo, NovoConteudo } from './conteudoLogica.ts';
import { MODALIDADES } from './modalidadesLogica.ts';

export const SHORTS_TITULO_MAX = 100;
export const SHORTS_DURACAO_MAX_S = 180;
export const CANAL_MAX = 700;

const semHashtags = (t: string) => t.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, '').replace(/[ \t]+\n/g, '\n').trim();
const primeiraFrase = (t: string) => (semHashtags(t).split(/\n+/)[0] || '').trim();
const cortar = (t: string, max: number) => (t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`);
const limparTitulo = (t: string) => t.replace(/^\[[^\]]*\]\s*/, '').replace(/^(Corte|Notícia|Memória):\s*/i, '').trim();

export type Shorts = { titulo: string; descricao: string; hashtags: string[]; avisos: string[] };

export function paraShorts(c: Conteudo): Shorts {
  const avisos: string[] = [];
  if (c.formato !== 'reel') avisos.push('Shorts é vídeo vertical: só sai de um Reel.');
  const dur = c.geracao?.video?.duracaoSeg ?? c.producao?.duracaoSeg;
  if (dur && dur > SHORTS_DURACAO_MAX_S) avisos.push(`O vídeo tem ${Math.round(dur)} s: o Shorts aceita até ${SHORTS_DURACAO_MAX_S} s.`);
  if (c.geracao?.video?.status !== 'pronto') avisos.push('O vídeo ainda não foi gerado.');
  const m = c.producao?.modalidade;
  const assinatura = m ? MODALIDADES[m].assinatura : 'SambaVest';
  const titulo = cortar(limparTitulo(c.titulo), SHORTS_TITULO_MAX);
  // A descrição repete a legenda sem hashtags, mais fonte, créditos e a assinatura do quadro.
  const corpo = semHashtags(c.legenda);
  const fontes = c.fontes.filter((f) => !corpo.includes(f.nome)).map((f) => `Fonte: ${f.nome}${f.data ? `, ${f.data.split('-').reverse().join('/')}` : ''}${f.url ? ` (${f.url})` : ''}`);
  const descricao = [corpo, ...fontes, assinatura].filter(Boolean).join('\n\n').slice(0, 5000);
  // YouTube mostra as 3 primeiras hashtags acima do título.
  const proprias = c.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).filter((h) => h.toLowerCase() !== '#shorts');
  const hashtags = ['#Shorts', ...proprias].slice(0, 3);
  return { titulo, descricao, hashtags, avisos };
}

export type MensagemCanal = { texto: string; avisos: string[] };

export function paraCanal(c: Conteudo): MensagemCanal {
  const avisos: string[] = [];
  const titulo = limparTitulo(c.titulo);
  const resumo = cortar(primeiraFrase(c.legenda) || c.roteiro[0] || '', 280);
  const fonte = c.fontes[0];
  const linhas = [`*${titulo}*`, resumo && resumo !== titulo ? resumo : ''];
  if (fonte && !/fonte:/i.test(resumo)) linhas.push(`Fonte: ${fonte.nome}${fonte.data ? `, ${fonte.data.split('-').reverse().join('/')}` : ''}.`);
  if (c.link) linhas.push(`Veja no Instagram: ${c.link}`);
  else {
    linhas.push(c.formato === 'reel' ? 'Vídeo completo no Instagram da SambaVest.' : 'Mais no Instagram da SambaVest.');
    avisos.push('O link do post entra depois de publicado.');
  }
  const texto = cortar(linhas.filter(Boolean).join('\n\n'), CANAL_MAX);
  if (c.producao?.sigilo && c.producao.sigilo !== 'liberado') avisos.push('Material de bastidores com sigilo: só vai ao canal com o seu sim.');
  return { texto, avisos };
}

/** Rascunho de mensagem do canal a partir da peça (fica esperando aprovação como qualquer peça). */
export function pecaDoCanal(c: Conteudo, quando?: number): NovoConteudo & { chave: string } {
  return {
    chave: `canal:${c.id}`,
    titulo: `Canal: ${limparTitulo(c.titulo)}`.slice(0, 160),
    formato: 'canal',
    plataformas: ['canal'],
    pilar: c.pilar,
    quadro: c.quadro,
    escola: c.escola,
    legenda: paraCanal(c).texto,
    fontes: c.fontes,
    quando,
    producao: c.producao?.sigilo ? { sigilo: c.producao.sigilo, embargoAte: c.producao.embargoAte, autorizacao: c.producao.autorizacao } : undefined,
  };
}
