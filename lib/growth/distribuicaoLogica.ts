// Inteligência de distribuição (etapa 3). Regras puras, sem banco.
//
// 1. Escolha da modalidade: para cada pauta, a regra que o Felipe deu em 18/12/2026:
//    notícia recente → Notícia; vídeo antigo → Memória; entrevista longa → Cortes; material enviado
//    por ele → Bastidores; lançamento de camisa → Camisas; fato histórico interessante → Você Sabia?.
// 2. Divisão editorial configurável, começando em 25/20/15/15/15/10, comparada com o calendário.
// 3. Ajuste pelos resultados: só sugere mudar a divisão quando há métricas reais de peças publicadas
//    (nunca número inventado), e nunca deixa a página virar só propaganda (camisas no máximo 20%).

import type { Conteudo } from './conteudoLogica.ts';
import { MODALIDADES, type Modalidade } from './modalidadesLogica.ts';

export type Mix = Record<Modalidade, number>;

/** Divisão inicial pedida por ele (em %). */
export const MIX_INICIAL: Mix = { noticia: 25, memoria: 20, entrevista: 15, bastidores: 15, camisas: 15, curiosidade: 10 };
export const ORDEM_MODALIDADES: Modalidade[] = ['noticia', 'memoria', 'entrevista', 'bastidores', 'camisas', 'curiosidade'];
/** Teto de camisas para a página não virar só propaganda. */
export const MAX_CAMISAS = 20;
export const MIN_POR_MODALIDADE = 5;

export function normalizarMix(bruto: Partial<Record<string, unknown>>): Mix | { erro: string } {
  const mix = {} as Mix;
  for (const m of ORDEM_MODALIDADES) {
    const v = Number(bruto[m]);
    if (!Number.isInteger(v) || v < 0 || v > 100) return { erro: `${MODALIDADES[m].rotulo}: use um número inteiro de 0 a 100.` };
    mix[m] = v;
  }
  const soma = ORDEM_MODALIDADES.reduce((s, m) => s + mix[m], 0);
  if (soma !== 100) return { erro: `A soma precisa dar 100% (está em ${soma}%).` };
  if (mix.camisas > MAX_CAMISAS) return { erro: `Camisas vai até ${MAX_CAMISAS}%, para a página não virar só propaganda.` };
  return mix;
}

// ---------- Escolha da modalidade ----------

export type Pauta = {
  texto: string;
  /** Data do fato ou da matéria (ms), se souber. */
  dataFato?: number;
  /** Tem vídeo? Qual a duração e de quando é o material. */
  videoSeg?: number;
  anoDoMaterial?: number;
  /** Veio pela página Enviar do celular. */
  enviadoPeloCelular?: boolean;
  /** O material é uma entrevista (fala de uma pessoa). */
  ehEntrevista?: boolean;
  /** Tem produto da loja ligado. */
  produto?: boolean;
};

export type Escolha = { modalidade: Modalidade; motivo: string; confianca: 'alta' | 'media' | 'baixa' };

const DIA = 86_400_000;
const ENTREVISTA_LONGA_S = 3 * 60;

const RX = {
  camisa: /\b(camisa|camiseta|lan[çc]amento da (camisa|cole[çc][ãa]o)|cole[çc][ãa]o|modelo novo|nova camisa|vitrine|loja)\b/i,
  entrevista: /\b(entrevista|bate-papo|papo com|conversa com|depoimento|disse em entrevista)\b/i,
  bastidor: /\b(barrac[ãa]o|ensaio|bastidor(es)?|prepara[çc][ãa]o|fantasia(s)? (em|na) produ[çc][ãa]o|visita|ateli[êe])\b/i,
  curiosidade: /\b(voc[êe] sabia|curiosidade|origem d[oa]s?|significado|por que (a|o)|de onde vem|pouca gente sabe|primeir[oa] (escola|vez))\b/i,
  memoria: /\b(lembra|relembre|mem[óo]ria|desfile (hist[óo]rico|marcante)|campe[ãa] de \d{4}|em \d{4}|anos \d0|arquivo)\b/i,
  noticia: /\b(anuncia|anunciou|confirma|confirmou|divulga|divulgou|apresenta|apresentou|hoje|ontem|nesta (segunda|ter[çc]a|quarta|quinta|sexta)|neste (s[áa]bado|domingo)|novo carnavalesco|enredo de \d{4}|ingressos?|resultado)\b/i,
};

/** Recomenda a modalidade de uma pauta, com o motivo à vista. Ele pode trocar. */
export function escolherModalidade(p: Pauta, agora: number): Escolha {
  const t = p.texto || '';
  const anoAtual = new Date(agora).getUTCFullYear();
  if (p.enviadoPeloCelular) {
    if ((p.ehEntrevista || RX.entrevista.test(t)) && (p.videoSeg ?? 0) >= ENTREVISTA_LONGA_S) return { modalidade: 'entrevista', motivo: 'Entrevista longa enviada por você: vira cortes.', confianca: 'alta' };
    return { modalidade: 'bastidores', motivo: 'Material enviado por você pelo celular.', confianca: 'alta' };
  }
  if ((p.ehEntrevista || RX.entrevista.test(t)) && (p.videoSeg ?? 0) >= ENTREVISTA_LONGA_S) return { modalidade: 'entrevista', motivo: 'Entrevista longa: rende vários cortes.', confianca: 'alta' };
  if (p.produto || RX.camisa.test(t)) return { modalidade: 'camisas', motivo: 'Fala de camisa ou lançamento da loja.', confianca: p.produto ? 'alta' : 'media' };
  const recente = p.dataFato !== undefined && agora - p.dataFato <= 7 * DIA && p.dataFato <= agora + DIA;
  if (recente) return { modalidade: 'noticia', motivo: 'Fato dos últimos 7 dias: formato jornalístico.', confianca: 'alta' };
  const antigoPorAno = p.anoDoMaterial !== undefined && p.anoDoMaterial <= anoAtual - 2;
  const antigoPorData = p.dataFato !== undefined && agora - p.dataFato > 365 * DIA;
  if ((p.videoSeg ?? 0) > 0 && (antigoPorAno || antigoPorData)) return { modalidade: 'memoria', motivo: 'Vídeo antigo: memória histórica.', confianca: 'alta' };
  if (RX.curiosidade.test(t)) return { modalidade: 'curiosidade', motivo: 'Fato histórico ou curiosidade: Você Sabia?.', confianca: 'media' };
  if (antigoPorAno || antigoPorData || RX.memoria.test(t)) return { modalidade: 'memoria', motivo: 'Acontecimento antigo: memória histórica.', confianca: 'media' };
  if (RX.bastidor.test(t)) return { modalidade: 'bastidores', motivo: 'Fala de barracão, ensaio ou preparação.', confianca: 'baixa' };
  if (RX.noticia.test(t)) return { modalidade: 'noticia', motivo: 'Parece notícia atual. Confira a data.', confianca: 'media' };
  return { modalidade: 'noticia', motivo: 'Sem sinal claro: começa como notícia. Confira.', confianca: 'baixa' };
}

/** Sinais da própria peça para a escolha automática. */
export function pautaDaPeca(c: Conteudo): Pauta {
  const datas = c.fontes.map((f) => (f.data ? Date.parse(f.data) : Number.NaN)).filter((d) => Number.isFinite(d));
  const anos = [c.titulo, ...c.roteiro].join(' ').match(/\b(19[5-9]\d|20[0-4]\d)\b/g)?.map(Number);
  const temVideo = c.midias.some((m) => m.url && /\.(mp4|mov|webm)(\?|$)/i.test(m.url));
  return {
    texto: [c.titulo, c.legenda, ...c.roteiro].join('\n'),
    dataFato: datas.length ? Math.max(...datas) : undefined,
    videoSeg: temVideo ? (c.producao?.duracaoSeg ?? 1) : undefined,
    anoDoMaterial: anos?.length ? Math.min(...anos) : undefined,
    enviadoPeloCelular: !!c.producao?.envio,
    ehEntrevista: c.producao?.modalidade === 'entrevista',
    produto: !!c.produto,
  };
}

// ---------- Divisão x calendário ----------

export type LinhaMix = { modalidade: Modalidade; rotulo: string; alvo: number; quantidade: number; real: number; diferenca: number };

/** Peças com modalidade no período (sem arquivadas), comparadas com a divisão. */
export function compararMix(pecas: Conteudo[], mix: Mix, inicio: number, fim: number): { linhas: LinhaMix[]; total: number; semModalidade: number } {
  const noPeriodo = pecas.filter((c) => c.status !== 'arquivado' && c.quando !== undefined && c.quando >= inicio && c.quando < fim && c.formato !== 'canal');
  const com = noPeriodo.filter((c) => c.producao?.modalidade);
  const total = com.length;
  const linhas = ORDEM_MODALIDADES.map((m) => {
    const quantidade = com.filter((c) => c.producao!.modalidade === m).length;
    const real = total ? Math.round((quantidade / total) * 100) : 0;
    return { modalidade: m, rotulo: MODALIDADES[m].rotulo, alvo: mix[m], quantidade, real, diferenca: real - mix[m] };
  });
  return { linhas, total, semModalidade: noPeriodo.length - total };
}

/** Qual modalidade está mais atrás da divisão (para a próxima pauta). */
export function maisAtrasada(linhas: LinhaMix[]): Modalidade {
  return [...linhas].sort((a, b) => a.diferenca - b.diferenca || b.alvo - a.alvo)[0].modalidade;
}

// ---------- Ajuste pelos resultados ----------

export const MIN_PECAS_PARA_AJUSTE = 3;
export const PASSO_AJUSTE = 5;

export type DesempenhoModalidade = { modalidade: Modalidade; pecas: number; alcanceMedio: number; taxaInteracao: number; seguidores: number; cliques: number };

/** Métricas reais das peças publicadas, por modalidade (só peças com métricas lançadas). */
export function desempenhoPorModalidade(pecas: Conteudo[]): DesempenhoModalidade[] {
  return ORDEM_MODALIDADES.map((m) => {
    const lista = pecas.filter((c) => c.status === 'publicado' && c.producao?.modalidade === m && c.metricas && (c.metricas.visualizacoes ?? 0) > 0);
    const vis = lista.reduce((s, c) => s + (c.metricas!.visualizacoes ?? 0), 0);
    const int = lista.reduce((s, c) => s + (c.metricas!.interacoes ?? 0), 0);
    return {
      modalidade: m,
      pecas: lista.length,
      alcanceMedio: lista.length ? Math.round(vis / lista.length) : 0,
      taxaInteracao: vis ? int / vis : 0,
      seguidores: lista.reduce((s, c) => s + (c.metricas!.seguidores ?? 0), 0),
      cliques: lista.reduce((s, c) => s + (c.metricas!.cliques ?? 0), 0),
    };
  });
}

export type Ajuste = { de: Modalidade; para: Modalidade; pontos: number; novo: Mix; motivo: string } | { semAjuste: string };

/**
 * Sugere passar 5 pontos da modalidade que menos engaja para a que mais engaja, por interação por
 * visualização. Precisa de pelo menos 3 peças publicadas com métricas em cada uma das duas.
 * É só sugestão: ele aplica no painel se quiser.
 */
export function sugerirAjuste(pecas: Conteudo[], mix: Mix): Ajuste {
  const comDados = desempenhoPorModalidade(pecas).filter((d) => d.pecas >= MIN_PECAS_PARA_AJUSTE);
  if (comDados.length < 2) return { semAjuste: `Ainda não há métricas suficientes: são precisas ${MIN_PECAS_PARA_AJUSTE} peças publicadas com números lançados em pelo menos duas modalidades.` };
  const ordem = [...comDados].sort((a, b) => b.taxaInteracao - a.taxaInteracao);
  const pct = (x: number) => `${(x * 100).toFixed(1).replace('.', ',')}%`;
  for (const melhor of ordem) {
    for (const pior of [...ordem].reverse()) {
      if (pior.modalidade === melhor.modalidade || pior.taxaInteracao >= melhor.taxaInteracao) continue;
      if (mix[pior.modalidade] - PASSO_AJUSTE < MIN_POR_MODALIDADE) continue;
      if (melhor.modalidade === 'camisas' && mix.camisas + PASSO_AJUSTE > MAX_CAMISAS) continue;
      const novo = { ...mix, [pior.modalidade]: mix[pior.modalidade] - PASSO_AJUSTE, [melhor.modalidade]: mix[melhor.modalidade] + PASSO_AJUSTE } as Mix;
      return {
        de: pior.modalidade,
        para: melhor.modalidade,
        pontos: PASSO_AJUSTE,
        novo,
        motivo: `${MODALIDADES[melhor.modalidade].rotulo} engaja ${pct(melhor.taxaInteracao)} das visualizações (${melhor.pecas} peças) e ${MODALIDADES[pior.modalidade].rotulo} ${pct(pior.taxaInteracao)} (${pior.pecas} peças).`,
      };
    }
  }
  return { semAjuste: 'As modalidades com métricas engajam parecido, ou a divisão já está no limite.' };
}
