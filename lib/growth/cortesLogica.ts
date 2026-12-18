// Entrevistas e cortes (etapa 2). Regras puras, sem banco.
//
// Fluxo: a peça "mãe" é a entrevista longa (modalidade entrevista, com o vídeo-fonte e a autorização).
// "Sugerir cortes" põe um pedido na fila do motor. O motor (PC do Felipe) transcreve a fala inteira,
// acha os melhores trechos e devolve cada um com início, fim, a fala exata e a justificativa editorial.
// Ele escolhe os cortes no painel e "Criar peças dos cortes" gera um rascunho por corte. Cada rascunho
// pede o vídeo normalmente: o motor corta, reenquadra a pessoa na vertical (9:16) e põe legenda.
// O sentido da fala não muda: o corte leva a citação literal e a justificativa fica à vista na aprovação.
// Nada aqui publica.

import type { Conteudo, Midia, NovoConteudo } from './conteudoLogica.ts';

export const CORTE_MIN_S = 15;
export const CORTE_MAX_S = 90;
export const MAX_CORTES = 12;
export const TIPOS_CORTE = { reel: 'Reel', stories: 'Stories', shorts: 'Shorts' } as const;
export type TipoCorte = keyof typeof TIPOS_CORTE;

/** Onde a pessoa está no quadro (0 a 1), para o reenquadramento vertical. Sem foco, o motor acha o rosto. */
export type Foco = { x: number; y: number };

export type Corte = {
  id: string;
  inicioSeg: number;
  fimSeg: number;
  /** A fala exata, tirada da transcrição. */
  citacao: string;
  /** Por que esse trecho vale um corte (editorial). */
  justificativa: string;
  falante?: string;
  tipo: TipoCorte;
  foco?: Foco;
  escolhido?: boolean;
  /** Peça criada a partir deste corte. */
  pecaId?: string;
};

export const STATUS_CORTES = { na_fila: 'Na fila do motor', gerando: 'Motor transcrevendo', pronto: 'Cortes sugeridos', falhou: 'Falhou' } as const;
export type StatusCortes = keyof typeof STATUS_CORTES;

export type PedidoCortes = {
  status: StatusCortes;
  versao: number;
  pedidoEm: number;
  pegoEm?: number;
  prontoEm?: number;
  /** Duração da entrevista inteira, medida pelo motor. */
  duracaoFonteSeg?: number;
  resumo?: string;
  /** Transcrição completa guardada no Blob (texto), quando o motor manda. */
  transcricaoUrl?: string;
  cortes: Corte[];
  erro?: string;
};

/** O que a peça de um corte guarda sobre ele (vai para o motor no pedido de vídeo). */
export type CorteDaPeca = { origemId: string; corteId: string; inicioSeg: number; fimSeg: number; citacao: string; falante?: string; foco?: Foco; fonteUrl: string };

type Mudanca = Conteudo | { erro: string };

const limpar = (t: unknown, max: number) => (typeof t === 'string' ? t.replace(/[<>]/g, '').replace(/\r\n/g, '\n').trim().slice(0, max) : '');
const ehVideo = (u?: string) => !!u && /^https:\/\/[^/]+\/.+\.(mp4|mov|webm)(\?.*)?$/i.test(u);

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Vídeo-fonte da entrevista: o primeiro vídeo com direito de uso (nunca "a verificar"). */
export function fonteDaEntrevista(c: Pick<Conteudo, 'midias'>): Midia | undefined {
  return c.midias.find((m) => ehVideo(m.url) && m.direitos !== 'verificar');
}

/** "Sugerir cortes": põe a entrevista na fila do motor. */
export function pedirCortes(c: Conteudo, agora: number): Mudanca {
  if (c.status === 'publicado' || c.status === 'arquivado') return { erro: 'Peça publicada ou arquivada não pede cortes.' };
  const m = c.producao?.modalidade;
  if (m !== 'entrevista' && m !== 'bastidores') return { erro: 'Cortes são para Entrevista ou Bastidores. Mude a modalidade em Editar > Produção.' };
  if (c.producao?.corte) return { erro: 'Esta peça já é um corte. Peça os cortes na entrevista original.' };
  if (!fonteDaEntrevista(c)) return { erro: 'Falta o vídeo da entrevista (envie pela página Enviar do celular ou cole o link do vídeo em Mídias).' };
  if (!c.producao?.autorizacao) return { erro: 'Diga de onde vem a autorização para usar a entrevista (licença, termo ou gravação própria).' };
  if (c.producao?.sigilo === 'restrito') return { erro: 'Material restrito: não vira corte para publicar.' };
  const atual = c.geracao?.cortes;
  if (atual && (atual.status === 'na_fila' || atual.status === 'gerando')) return { erro: 'Os cortes desta entrevista já estão na fila do motor.' };
  const versao = (atual?.versao ?? 0) + 1;
  // Pedido novo apaga as sugestões antigas, mas guarda as que já viraram peça.
  const jaViraram = (atual?.cortes || []).filter((x) => x.pecaId);
  return {
    ...c,
    geracao: { ...c.geracao, cortes: { status: 'na_fila', versao, pedidoEm: agora, cortes: jaViraram } },
    atualizadoEm: agora,
    historico: [...c.historico, { em: agora, acao: 'cortes_pedidos', nota: `Versão ${versao}` }],
  };
}

export type PedidoCortesMotor = {
  tipo: 'cortes';
  id: string;
  versao: number;
  status: StatusCortes;
  titulo: string;
  escola?: string;
  fonteUrl: string;
  autorizacao?: string;
  sigilo?: string;
  regras: { minSeg: number; maxSeg: number; maxCortes: number; audio: 'original'; narracao: false; preservarSentido: true };
};

export function pedidoDeCortes(c: Conteudo): PedidoCortesMotor | null {
  const g = c.geracao?.cortes;
  const fonte = fonteDaEntrevista(c);
  if (!g || !fonte?.url || (g.status !== 'na_fila' && g.status !== 'gerando')) return null;
  return {
    tipo: 'cortes',
    id: c.id,
    versao: g.versao,
    status: g.status,
    titulo: c.titulo,
    escola: c.escola,
    fonteUrl: fonte.url,
    autorizacao: c.producao?.autorizacao,
    sigilo: c.producao?.sigilo,
    regras: { minSeg: CORTE_MIN_S, maxSeg: CORTE_MAX_S, maxCortes: MAX_CORTES, audio: 'original', narracao: false, preservarSentido: true },
  };
}

export type RespostaCortes = { versao: number; duracaoFonteSeg?: number; resumo?: string; transcricaoUrl?: string; cortes: Corte[] };

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN);

/** Confere o que o motor mandou. Corte sem fala ou sem justificativa não entra. */
export function lerCortes(body: Record<string, unknown>, urlOk: (u: string) => boolean): RespostaCortes | { erro: string } {
  const versao = Number(body.versao);
  if (!Number.isInteger(versao) || versao < 1) return { erro: 'versao inválida.' };
  if (body.publish !== undefined || body.publicar !== undefined) return { erro: 'O motor não publica.' };
  const duracao = num(body.duracaoFonteSeg);
  const duracaoFonteSeg = duracao > 0 ? Math.round(duracao) : undefined;
  if (!Array.isArray(body.cortes) || !body.cortes.length) return { erro: 'Mande pelo menos um corte.' };
  if (body.cortes.length > MAX_CORTES) return { erro: `No máximo ${MAX_CORTES} cortes por entrevista.` };
  const cortes: Corte[] = [];
  for (const [i, bruto] of body.cortes.entries()) {
    const x = (bruto || {}) as Record<string, unknown>;
    const inicioSeg = num(x.inicioSeg);
    const fimSeg = num(x.fimSeg);
    const n = i + 1;
    if (!(inicioSeg >= 0) || !(fimSeg > inicioSeg)) return { erro: `Corte ${n}: início e fim inválidos.` };
    const dur = fimSeg - inicioSeg;
    if (dur < CORTE_MIN_S || dur > CORTE_MAX_S) return { erro: `Corte ${n}: precisa ter de ${CORTE_MIN_S} a ${CORTE_MAX_S} segundos.` };
    if (duracaoFonteSeg && fimSeg > duracaoFonteSeg + 1) return { erro: `Corte ${n}: passa do fim da entrevista.` };
    const citacao = limpar(x.citacao, 600);
    if (!citacao) return { erro: `Corte ${n}: falta a fala exata (citacao).` };
    const justificativa = limpar(x.justificativa, 400);
    if (!justificativa) return { erro: `Corte ${n}: falta a justificativa editorial.` };
    const tipo = typeof x.tipo === 'string' && x.tipo in TIPOS_CORTE ? (x.tipo as TipoCorte) : 'reel';
    let foco: Foco | undefined;
    if (x.foco && typeof x.foco === 'object') {
      const f = x.foco as Record<string, unknown>;
      const fx = num(f.x);
      const fy = num(f.y);
      if (fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1) foco = { x: Math.round(fx * 1000) / 1000, y: Math.round(fy * 1000) / 1000 };
    }
    cortes.push({ id: `c${n}`, inicioSeg: Math.round(inicioSeg * 10) / 10, fimSeg: Math.round(fimSeg * 10) / 10, citacao, justificativa, falante: limpar(x.falante, 80) || undefined, tipo, foco });
  }
  const t = typeof body.transcricaoUrl === 'string' ? body.transcricaoUrl.trim() : '';
  if (t && !urlOk(t)) return { erro: 'A transcrição precisa estar no Blob do painel.' };
  return { versao, duracaoFonteSeg, resumo: limpar(body.resumo, 800) || undefined, transcricaoUrl: t || undefined, cortes };
}

/** Motor avisa sobre os cortes: pegou, terminou ou falhou. */
export function respostaDeCortes(c: Conteudo, acao: 'pegar' | 'pronto' | 'falhou', dados: { versao: number; pronto?: RespostaCortes; erro?: string }, agora: number): Mudanca {
  const g = c.geracao?.cortes;
  if (!g) return { erro: 'Esta peça não pediu cortes.' };
  if (dados.versao !== g.versao) return { erro: `Versão ${dados.versao} já foi trocada pela ${g.versao}.` };
  const hist = (a: string, nota?: string) => [...c.historico, { em: agora, acao: a, nota }];
  if (acao === 'pegar') {
    if (g.status !== 'na_fila') return { erro: 'Este pedido não está na fila.' };
    return { ...c, geracao: { ...c.geracao, cortes: { ...g, status: 'gerando', pegoEm: agora } }, atualizadoEm: agora, historico: hist('cortes_gerando') };
  }
  if (g.status !== 'na_fila' && g.status !== 'gerando') return { erro: 'Este pedido já foi encerrado.' };
  if (acao === 'falhou') {
    const erro = limpar(dados.erro, 300) || 'O motor não conseguiu sugerir cortes.';
    return { ...c, geracao: { ...c.geracao, cortes: { ...g, status: 'falhou', erro } }, atualizadoEm: agora, historico: hist('cortes_falhou', erro) };
  }
  const p = dados.pronto;
  if (!p) return { erro: 'Faltam os cortes.' };
  const viraram = g.cortes.filter((x) => x.pecaId);
  // Ids novos não colidem com os cortes que já viraram peça.
  const usados = new Set(viraram.map((x) => x.id));
  let seq = 0;
  const novos = p.cortes.map((x) => {
    let id = x.id;
    while (usados.has(id)) id = `v${g.versao}c${++seq}`;
    usados.add(id);
    return { ...x, id };
  });
  return {
    ...c,
    geracao: {
      ...c.geracao,
      cortes: { ...g, status: 'pronto', prontoEm: agora, duracaoFonteSeg: p.duracaoFonteSeg, resumo: p.resumo, transcricaoUrl: p.transcricaoUrl, cortes: [...viraram, ...novos], erro: undefined },
    },
    atualizadoEm: agora,
    historico: hist('cortes_prontos', `${novos.length} corte(s) sugerido(s)`),
  };
}

/** Marca quais cortes ele quer. Os que já viraram peça ficam como estão. */
export function escolherCortes(c: Conteudo, ids: string[], agora: number): Mudanca {
  const g = c.geracao?.cortes;
  if (!g || g.status !== 'pronto') return { erro: 'Ainda não há cortes sugeridos.' };
  const quer = new Set(ids);
  const cortes = g.cortes.map((x) => (x.pecaId ? x : { ...x, escolhido: quer.has(x.id) }));
  return { ...c, geracao: { ...c.geracao, cortes: { ...g, cortes } }, atualizadoEm: agora };
}

/** Rascunhos, um por corte escolhido que ainda não virou peça. */
export function pecasDosCortes(c: Conteudo): { corteId: string; nova: NovoConteudo & { chave: string } }[] {
  const g = c.geracao?.cortes;
  const fonte = fonteDaEntrevista(c);
  if (!g || g.status !== 'pronto' || !fonte?.url) return [];
  return g.cortes
    .filter((x) => x.escolhido && !x.pecaId)
    .map((x) => {
      const curta = x.citacao.length > 70 ? `${x.citacao.slice(0, 67).trimEnd()}…` : x.citacao;
      const dur = Math.round(x.fimSeg - x.inicioSeg);
      const quem = x.falante ? ` — ${x.falante}` : '';
      const corte: CorteDaPeca = { origemId: c.id, corteId: x.id, inicioSeg: x.inicioSeg, fimSeg: x.fimSeg, citacao: x.citacao, falante: x.falante, foco: x.foco, fonteUrl: fonte.url! };
      const nova: NovoConteudo & { chave: string } = {
        chave: `corte:${c.id}:${x.id}`,
        titulo: `Corte: ${curta}`.slice(0, 160),
        formato: x.tipo === 'stories' ? 'stories' : 'reel',
        plataformas: c.plataformas.filter((p) => p !== 'canal').length ? c.plataformas.filter((p) => p !== 'canal') : ['instagram'],
        pilar: c.pilar,
        quadro: c.quadro ?? 'papo',
        escola: c.escola,
        legenda: `“${x.citacao}”${quem}\n\n${c.fontes.length ? `Fonte: ${c.fontes[0].nome}.` : ''}`.trim(),
        hashtags: c.hashtags,
        roteiro: [
          `Corte de ${mmss(x.inicioSeg)} a ${mmss(x.fimSeg)} da entrevista (${dur} s), áudio original, sem narração.`,
          `Reenquadrar na vertical 9:16${x.foco ? ` com foco em x=${x.foco.x}, y=${x.foco.y}` : ' no rosto de quem fala'}.`,
          `Legenda sincronizada com a fala${x.falante ? ` e identificação de ${x.falante}` : ''}.`,
          `Por que este corte: ${x.justificativa}`,
        ],
        midias: [fonte],
        fontes: c.fontes,
        producao: {
          modalidade: 'entrevista',
          assunto: c.producao?.assunto,
          duracaoSeg: dur,
          audio: 'original',
          estiloLegenda: 'dinamica',
          autorizacao: c.producao?.autorizacao,
          sigilo: c.producao?.sigilo,
          embargoAte: c.producao?.embargoAte,
          corte,
        },
        publicarComo: 'video',
      };
      return { corteId: x.id, nova };
    });
}

/** Liga o corte à peça criada. */
export function marcarCorteComPeca(c: Conteudo, corteId: string, pecaId: string, agora: number): Mudanca {
  const g = c.geracao?.cortes;
  if (!g) return { erro: 'Esta peça não tem cortes.' };
  const cortes = g.cortes.map((x) => (x.id === corteId ? { ...x, pecaId } : x));
  return { ...c, geracao: { ...c.geracao, cortes: { ...g, cortes } }, atualizadoEm: agora };
}

export function normalizarCorteDaPeca(v: unknown): CorteDaPeca | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const x = v as Record<string, unknown>;
  const inicioSeg = num(x.inicioSeg);
  const fimSeg = num(x.fimSeg);
  const fonteUrl = typeof x.fonteUrl === 'string' && /^https:\/\//.test(x.fonteUrl) ? x.fonteUrl.slice(0, 500) : '';
  const origemId = limpar(x.origemId, 40);
  const corteId = limpar(x.corteId, 20);
  const citacao = limpar(x.citacao, 600);
  if (!(inicioSeg >= 0 && fimSeg > inicioSeg) || !fonteUrl || !origemId || !corteId || !citacao) return undefined;
  const f = x.foco as Record<string, unknown> | undefined;
  const foco = f && num(f.x) >= 0 && num(f.x) <= 1 && num(f.y) >= 0 && num(f.y) <= 1 ? { x: num(f.x), y: num(f.y) } : undefined;
  return { origemId, corteId, inicioSeg, fimSeg, citacao, falante: limpar(x.falante, 80) || undefined, foco, fonteUrl };
}
