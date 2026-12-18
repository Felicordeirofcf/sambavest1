// Checagem de qualidade de cada peça (etapa 3). Regras puras, sem banco.
//
// Onze itens. O painel confere o que dá para conferir pelo texto e pelos dados: fontes, datas, direitos,
// créditos, informação comercial, identidade visual e legenda. O motor confere no vídeo pronto o que só
// dá para ver na imagem (enquadramento, sincronia, sobreposição de textos, continuidade) e manda junto.
// Falha grave trava o envio para aprovação. Aviso só fica à vista para ele decidir.

import type { Conteudo } from './conteudoLogica.ts';
import { ITENS_QC_MOTOR, bloqueioDeSigilo, MODALIDADES, type ItemMotor } from './modalidadesLogica.ts';

export const ITENS_QC = {
  fontes: 'Fontes',
  datas: 'Datas',
  direitos: 'Direitos autorais',
  creditos: 'Créditos',
  comercial: 'Informações comerciais',
  identidade: 'Identidade visual',
  legendas: 'Legendas',
  enquadramento: 'Enquadramento',
  sincronizacao: 'Sincronização',
  sobreposicao: 'Sobreposição de textos',
  continuidade: 'Continuidade narrativa',
} as const;
export type ItemQc = keyof typeof ITENS_QC;

export type EstadoQc = 'ok' | 'aviso' | 'falha' | 'motor' | 'nao_se_aplica';
export type ResultadoQc = { item: ItemQc; rotulo: string; estado: EstadoQc; nota: string; grave?: boolean };

export type ContextoQc = {
  agora: number;
  /** A escola da peça está na biblioteca? (undefined = peça sem escola) */
  escolaNaBiblioteca?: boolean;
};

const DIA = 86_400_000;

/** Valores em R$ citados no texto, só os números ("119,90"). */
export function precosNoTexto(t: string): string[] {
  return [...t.matchAll(/R\$\s?(\d{1,3}(?:\.\d{3})*(?:,\d{2})?)/g)].map((m) => m[1].replace(/\./g, ''));
}
const soNumero = (preco: string) => (preco.match(/\d{1,3}(?:\.\d{3})*(?:,\d{2})?/)?.[0] || '').replace(/\./g, '');

function itemFontes(c: Conteudo): ResultadoQc {
  const m = c.producao?.modalidade;
  const base = { item: 'fontes' as const, rotulo: ITENS_QC.fontes };
  const exige = m === 'noticia' || m === 'memoria' || m === 'curiosidade';
  if (exige && !c.fontes.length) return { ...base, estado: 'falha', grave: true, nota: `${MODALIDADES[m].rotulo} sem fonte: nenhum fato sai sem fonte.` };
  if (!c.fontes.length) return { ...base, estado: c.pilar === 'noticia' ? 'aviso' : 'nao_se_aplica', nota: c.pilar === 'noticia' ? 'Sem fonte: confira os fatos antes de aprovar.' : 'Peça sem fatos a citar.' };
  const semLink = c.fontes.filter((f) => !f.url).length;
  if (m === 'noticia' && !/fonte:/i.test(c.legenda)) return { ...base, estado: 'aviso', nota: 'A legenda não diz a fonte. Notícia deve citar de onde veio.' };
  if (semLink) return { ...base, estado: 'aviso', nota: `${semLink} fonte(s) sem link para conferir.` };
  return { ...base, estado: 'ok', nota: `${c.fontes.length} fonte(s) com link.` };
}

function itemDatas(c: Conteudo, ctx: ContextoQc): ResultadoQc {
  const base = { item: 'datas' as const, rotulo: ITENS_QC.datas };
  const m = c.producao?.modalidade;
  if (c.quando && c.quando < ctx.agora - 60 * 60_000 && c.status !== 'publicado') return { ...base, estado: 'falha', grave: true, nota: 'O horário da peça já passou.' };
  if (m === 'noticia') {
    const datas = c.fontes.map((f) => (f.data ? Date.parse(f.data) : Number.NaN)).filter((d) => Number.isFinite(d));
    if (!datas.length) return { ...base, estado: 'aviso', nota: 'Notícia sem a data da matéria. Confira se é atual.' };
    const idade = ctx.agora - Math.max(...datas);
    if (idade > 7 * DIA) return { ...base, estado: 'aviso', nota: 'A matéria tem mais de 7 dias: marque como notícia histórica ou troque a pauta.' };
    return { ...base, estado: 'ok', nota: 'Matéria recente, com data.' };
  }
  if (m === 'memoria') {
    const texto = [c.titulo, c.legenda, ...c.roteiro].join(' ');
    if (!/\b(19|20)\d{2}\b/.test(texto)) return { ...base, estado: 'aviso', nota: 'Memória sem o ano identificado no texto.' };
    return { ...base, estado: 'ok', nota: 'O ano do acontecimento aparece no texto.' };
  }
  return { ...base, estado: c.quando ? 'ok' : 'aviso', nota: c.quando ? 'Horário definido.' : 'Sem dia e horário.' };
}

function itemDireitos(c: Conteudo, ctx: ContextoQc): ResultadoQc {
  const base = { item: 'direitos' as const, rotulo: ITENS_QC.direitos };
  const m = c.producao?.modalidade;
  if (c.midias.some((x) => x.direitos === 'verificar')) return { ...base, estado: 'falha', grave: true, nota: 'Há mídia com direitos "a verificar".' };
  const sig = bloqueioDeSigilo(c, ctx.agora);
  if (sig) return { ...base, estado: 'falha', grave: true, nota: sig };
  if ((m === 'entrevista' || m === 'bastidores') && !c.producao?.autorizacao) return { ...base, estado: 'falha', grave: true, nota: 'Falta dizer de onde vem a autorização do material.' };
  if (/samba[- ]enredo/i.test([c.legenda, ...c.roteiro].join(' ')) && c.producao?.audio !== 'original') return { ...base, estado: 'aviso', nota: 'Cita samba-enredo: a trilha não pode usar samba protegido.' };
  if (c.producao?.sigilo === 'exclusivo') return { ...base, estado: 'aviso', nota: 'Material exclusivo: publicar só com o seu sim, sem repasse.' };
  return { ...base, estado: 'ok', nota: c.midias.length ? 'Todas as mídias com direito de uso.' : 'Arte gerada pelo painel.' };
}

function itemCreditos(c: Conteudo): ResultadoQc {
  const base = { item: 'creditos' as const, rotulo: ITENS_QC.creditos };
  const deFora = c.midias.filter((x) => x.direitos === 'licenciada' || x.direitos === 'autorizada');
  const m = c.producao?.modalidade;
  if (m === 'entrevista' && c.producao?.corte && !c.producao.corte.falante) return { ...base, estado: 'aviso', nota: 'Corte sem o nome de quem fala: identifique o entrevistado.' };
  if (!deFora.length) return { ...base, estado: 'nao_se_aplica', nota: 'Sem material de terceiros.' };
  if (!/(cr[ée]dito|foto:|imagens?:|v[íi]deo:|fonte:|arquivo)/i.test(c.legenda)) return { ...base, estado: 'aviso', nota: 'Há material de terceiros e a legenda não dá crédito.' };
  return { ...base, estado: 'ok', nota: 'Crédito na legenda.' };
}

function itemComercial(c: Conteudo, ctx: ContextoQc): ResultadoQc {
  const base = { item: 'comercial' as const, rotulo: ITENS_QC.comercial };
  const precos = precosNoTexto([c.legenda, ...c.telas, ...c.roteiro].join('\n'));
  if (c.producao?.modalidade !== 'camisas') {
    if (precos.length) return { ...base, estado: 'aviso', nota: 'Cita preço fora de uma peça de camisa: confira o valor.' };
    return { ...base, estado: 'nao_se_aplica', nota: 'Peça sem venda.' };
  }
  const loja = c.producao.produtoLoja;
  if (!loja) return { ...base, estado: 'aviso', nota: 'O painel ainda não leu a camisa na loja (lê ao gerar o vídeo).' };
  if (!loja.disponivel) return { ...base, estado: 'falha', grave: true, nota: 'A camisa está sem estoque: não divulgar.' };
  const daLoja = loja.preco ? soNumero(loja.preco) : '';
  const errado = daLoja && precos.find((p) => p !== daLoja);
  if (errado) return { ...base, estado: 'falha', grave: true, nota: `O texto diz R$ ${errado}, mas a loja mostra R$ ${daLoja}.` };
  if (ctx.agora - loja.lidoEm > DIA) return { ...base, estado: 'aviso', nota: 'Preço e estoque lidos há mais de 1 dia: gere de novo para atualizar.' };
  if (/promo[çc][ãa]o|desconto|cupom|% off/i.test(c.legenda)) return { ...base, estado: 'aviso', nota: 'Fala de promoção: confira se ela ainda vale.' };
  return { ...base, estado: 'ok', nota: `Preço${daLoja ? ` R$ ${daLoja}` : ''} e estoque conferidos na loja.` };
}

function itemIdentidade(c: Conteudo, ctx: ContextoQc): ResultadoQc {
  const base = { item: 'identidade' as const, rotulo: ITENS_QC.identidade };
  const motor = c.geracao?.video?.qc?.find((i) => i.item === 'identidade');
  if (motor?.estado === 'falha') return { ...base, estado: 'falha', grave: true, nota: motor.nota || 'O motor reprovou a identidade visual.' };
  if (c.escola && ctx.escolaNaBiblioteca === false) return { ...base, estado: 'aviso', nota: `${c.escola} não está na biblioteca de escolas: o vídeo sai sem as cores dela.` };
  return { ...base, estado: 'ok', nota: c.escola ? 'Cores da escola pela biblioteca, sem mexer em escudo.' : 'Identidade SambaVest.' };
}

function itemLegendas(c: Conteudo): ResultadoQc {
  const base = { item: 'legendas' as const, rotulo: ITENS_QC.legendas };
  const m = c.producao?.modalidade;
  const motor = c.geracao?.video?.qc?.find((i) => i.item === 'legendas');
  if (motor?.estado === 'falha') return { ...base, estado: 'falha', grave: true, nota: motor.nota || 'O motor reprovou a legenda do vídeo.' };
  if ((m === 'entrevista' || m === 'bastidores') && c.producao?.estiloLegenda === 'sem') return { ...base, estado: 'aviso', nota: 'Entrevista e bastidores pedem legenda na fala.' };
  if (!c.legenda.trim() && c.formato !== 'stories') return { ...base, estado: 'falha', grave: true, nota: 'Falta o texto da publicação.' };
  if (motor?.estado === 'aviso') return { ...base, estado: 'aviso', nota: motor.nota || 'O motor deixou um aviso na legenda.' };
  return { ...base, estado: 'ok', nota: 'Texto da publicação escrito.' };
}

/** Itens que só o motor vê no vídeo pronto. */
function itemDoMotor(c: Conteudo, item: Extract<ItemQc, ItemMotor>): ResultadoQc {
  const base = { item, rotulo: ITENS_QC[item] };
  const vaiVideo = c.formato === 'reel' && (c.publicarComo ?? 'video') === 'video';
  if (!vaiVideo) return { ...base, estado: 'nao_se_aplica', nota: 'Sai como imagem.' };
  const g = c.geracao?.video;
  if (!g || g.status !== 'pronto') return { ...base, estado: 'motor', nota: 'O motor confere quando gerar o vídeo.' };
  const r = g.qc?.find((i) => i.item === item);
  if (!r) return { ...base, estado: 'aviso', nota: 'O motor não mandou este item. Assista antes de aprovar.' };
  if (r.estado === 'falha') return { ...base, estado: 'falha', grave: true, nota: r.nota || `O motor reprovou: ${ITENS_QC_MOTOR[item].toLowerCase()}.` };
  return { ...base, estado: r.estado, nota: r.nota || (r.estado === 'ok' ? 'Conferido pelo motor.' : 'Aviso do motor.') };
}

export function checarQualidade(c: Conteudo, ctx: ContextoQc): ResultadoQc[] {
  return [
    itemFontes(c),
    itemDatas(c, ctx),
    itemDireitos(c, ctx),
    itemCreditos(c),
    itemComercial(c, ctx),
    itemIdentidade(c, ctx),
    itemLegendas(c),
    itemDoMotor(c, 'enquadramento'),
    itemDoMotor(c, 'sincronizacao'),
    itemDoMotor(c, 'sobreposicao'),
    itemDoMotor(c, 'continuidade'),
  ];
}

/**
 * Falhas graves que ainda não são pendência de outro lugar: preço diferente da loja e item reprovado
 * pelo motor. (Fonte, horário, direitos e sigilo já travam em pendenciasParaRevisao.)
 */
export function bloqueiosDeQualidade(c: Conteudo, agora: number): string[] {
  const itens = checarQualidade(c, { agora });
  return itens
    .filter((i) => i.grave && (i.item === 'comercial' || i.item === 'identidade' || i.item === 'legendas' || i.item in ITENS_QC_MOTOR))
    .filter((i) => !(i.item === 'comercial' && /sem estoque/.test(i.nota)))
    .filter((i) => !(i.item === 'legendas' && /Falta o texto/.test(i.nota)))
    .map((i) => `${i.rotulo}: ${i.nota}`);
}

export function resumoQc(itens: ResultadoQc[]): { falhas: number; avisos: number; ok: number; motor: number } {
  return {
    falhas: itens.filter((i) => i.estado === 'falha').length,
    avisos: itens.filter((i) => i.estado === 'aviso').length,
    ok: itens.filter((i) => i.estado === 'ok').length,
    motor: itens.filter((i) => i.estado === 'motor').length,
  };
}
