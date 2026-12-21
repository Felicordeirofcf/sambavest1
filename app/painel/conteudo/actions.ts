'use server';

// Ações do calendário editorial. Todas exigem login e ficam no registro de ações.
// Nada aqui publica, a não ser "Publicar agora", que só funciona com a Meta conectada pelo painel,
// SOCIAL_PUBLICAR=true na Vercel e numa peça aprovada.
import { buscarNoticias } from '../../../lib/growth/noticias';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirLogin } from '../../../lib/painel/auth';
import { auditar } from '../../../lib/painel/registroAcoes';
import { decidirAprovacao } from '../../../lib/growth/armazem';
import { modoTeste } from '../../../lib/automacao/config';
import { lerProdutoDaLoja } from '../../../lib/growth/produtoLoja';
import { enviarEscudo, salvarEscola } from '../../../lib/growth/escolas';
import {
  AUDIOS,
  ESTILOS_LEGENDA,
  MODALIDADES,
  PUBLICAR_COMO,
  SIGILOS,
  type Audio,
  type EstiloLegenda,
  type Modalidade,
  type Producao,
  type PublicarComo,
  type Sigilo,
} from '../../../lib/growth/modalidadesLogica';
import { salvarMix } from '../../../lib/growth/distribuicao';
import { registrarEnvio } from '../../../lib/growth/envios';
import type { FormEnvio } from '../../../lib/growth/enviosLogica';
import {
  criarPecaDoCanal,
  criarPecasDosCortes,
  escolherCortesDaPeca,
  pedirCortesDaPeca,
  usarModalidadeSugerida,
  garantirModalidade,
  copiarPecasDaProducao,
  criarDemosDaEtapa1,
  criarPeca,
  duplicarPeca,
  pedirImagemDaPeca,
  pedirVideoDaPeca,
  publicarComoDaPeca,
  editarPeca,
  enviarParaAprovacao,
  importarSemana,
  lerConteudo,
  mudarStatus,
  registrarMembros,
  registrarMetricas,
} from '../../../lib/growth/conteudo';
import {
  ACOES_CONTEUDO,
  DIREITOS,
  FORMATOS,
  PILARES,
  PLATAFORMAS,
  QUADROS,
  STATUS_CONTEUDO,
  msDoCampo,
  textoParaCopiar,
  type AcaoConteudo,
  type Direito,
  type EdicaoConteudo,
  type Fonte,
  type Formato,
  type Midia,
  type Pilar,
  type Plataforma,
  type Quadro,
} from '../../../lib/growth/conteudoLogica';
import { avisoStoriesManuais, estadoPublicacao, publicarAgora } from '../../../lib/growth/metaPublicar';
import { autoLigado } from '../../../lib/growth/metaConexao';
import { lerPedido } from '../../../lib/growth/sugerirLogica';
import { lerSugestao, sugerirPeca } from '../../../lib/growth/sugerirIA';
import { outraVersaoDaPeca } from '../../../lib/growth/rascunhosSemana';

const txt = (f: FormData, k: string) => String(f.get(k) || '').trim();
const num = (f: FormData, k: string) => {
  const t = txt(f, k).replace(/\./g, '');
  return t === '' ? undefined : Number(t);
};

function voltar(caminho: string, msg: string, tipo: 'ok' | 'erro' = 'ok'): never {
  revalidatePath('/painel/conteudo');
  revalidatePath('/painel', 'layout');
  const sep = caminho.includes('?') ? '&' : '?';
  redirect(`${caminho}${sep}${tipo}=${encodeURIComponent(msg)}`);
}

/** Lê os campos do editor (novo ou edição). */
function lerCampos(f: FormData): EdicaoConteudo {
  const formato = txt(f, 'formato') as Formato;
  const pilar = txt(f, 'pilar') as Pilar;
  const quadro = txt(f, 'quadro') as Quadro;
  const plataformas = f.getAll('plataformas').map(String).filter((p): p is Plataforma => p in PLATAFORMAS);
  const midias: Midia[] = [0, 1, 2].map((i) => ({
    descricao: txt(f, `midia_desc_${i}`),
    url: txt(f, `midia_url_${i}`) || undefined,
    direitos: (txt(f, `midia_dir_${i}`) in DIREITOS ? txt(f, `midia_dir_${i}`) : 'verificar') as Direito,
  }));
  const fontes: Fonte[] = [0, 1, 2].map((i) => ({ nome: txt(f, `fonte_nome_${i}`), url: txt(f, `fonte_url_${i}`) || undefined, data: txt(f, `fonte_data_${i}`) || undefined }));
  const quando = txt(f, 'quando');
  return {
    ...lerProducao(f),
    titulo: txt(f, 'titulo'),
    formato: formato in FORMATOS ? formato : undefined,
    plataformas: formato === 'canal' ? ['canal'] : plataformas,
    pilar: pilar in PILARES ? pilar : undefined,
    quadro: quadro in QUADROS ? quadro : undefined,
    escola: txt(f, 'escola'),
    produto: txt(f, 'produto'),
    legenda: String(f.get('legenda') || ''),
    hashtags: txt(f, 'hashtags').split(/\s+/),
    roteiro: String(f.get('roteiro') || '').split('\n'),
    telas: String(f.get('telas') || '').split('\n'),
    midias,
    fontes,
    quando: quando ? msDoCampo(quando) : undefined,
  };
}

/** Quadro "Produção" do editor. Só entra quando o formulário tem o quadro (campo prod_presente). */
function lerProducao(f: FormData): Pick<EdicaoConteudo, 'producao' | 'publicarComo'> {
  if (txt(f, 'prod_presente') !== '1') return {};
  const escolha = <T extends string>(k: string, opcoes: Record<string, unknown>) => (txt(f, k) in opcoes ? (txt(f, k) as T) : undefined);
  const embargo = txt(f, 'prod_embargo');
  const producao: Producao = {
    modalidade: escolha<Modalidade>('prod_modalidade', MODALIDADES),
    assunto: txt(f, 'prod_assunto') || undefined,
    objetivo: txt(f, 'prod_objetivo') || undefined,
    publico: txt(f, 'prod_publico') || undefined,
    duracaoSeg: num(f, 'prod_duracao'),
    template: txt(f, 'prod_template') || undefined,
    audio: escolha<Audio>('prod_audio', AUDIOS),
    estiloLegenda: escolha<EstiloLegenda>('prod_legenda', ESTILOS_LEGENDA),
    autorizacao: txt(f, 'prod_autorizacao') || undefined,
    sigilo: escolha<Sigilo>('prod_sigilo', SIGILOS),
    embargoAte: embargo ? msDoCampo(embargo) : undefined,
  };
  return { producao, publicarComo: escolha<PublicarComo>('prod_publicar_como', PUBLICAR_COMO) };
}

export async function novaPecaAcao(f: FormData) {
  await exigirLogin();
  const c = lerCampos(f);
  if (txt(f, 'quando') && c.quando === undefined) voltar('/painel/conteudo/novo', 'Horário inválido.', 'erro');
  const r = await criarPeca({ ...c, titulo: c.titulo || '', formato: c.formato!, pilar: c.pilar!, plataformas: c.plataformas || [], origem: 'painel' });
  if (!r.ok) voltar('/painel/conteudo/novo', r.erro, 'erro');
  await auditar('growthConteudo', `criou: ${r.conteudo.titulo}`);
  voltar(`/painel/conteudo/${r.conteudo.id}`, 'Rascunho criado. Quando estiver pronto, envie para aprovação.');
}

/**
 * "Sugerir com IA": preenche o formulário para o dono revisar. Na Nova peça, ou num rascunho que já existe
 * ("Completar com IA", campo ia_peca). Não grava no calendário nem publica: o dono clica em Criar rascunho ou Salvar.
 */
export async function sugerirPecaAcao(f: FormData) {
  await exigirLogin();
  const idPeca = txt(f, 'ia_peca');
  const peca = idPeca ? await lerConteudo(idPeca) : null;
  if (idPeca && !peca) voltar('/painel/conteudo', 'Peça não encontrada.', 'erro');
  const origem = peca ? `/painel/conteudo/${peca.id}` : '/painel/conteudo/novo';
  if (peca && peca.status !== 'rascunho') voltar(origem, 'A IA só completa peça em rascunho.', 'erro');
  const p = lerPedido({
    formato: txt(f, 'ia_formato'),
    pilar: txt(f, 'ia_pilar'),
    escola: txt(f, 'ia_escola'),
    produto: txt(f, 'ia_produto'),
    ideia: String(f.get('ia_ideia') || ''),
    fato: String(f.get('ia_fato') || ''),
    buscar: txt(f, 'ia_buscar'),
  });
  if (typeof p === 'string') voltar(origem, p, 'erro');
  if (peca) {
    p.rascunho = {
      id: peca.id,
      titulo: peca.titulo,
      quadro: peca.quadro,
      plataformas: peca.plataformas,
      quando: peca.quando,
      legenda: peca.legenda || '',
      roteiro: peca.roteiro || [],
      telas: peca.telas || [],
      fontes: peca.fontes || [],
    };
  }
  const r = await sugerirPeca(p);
  if (!r.ok) voltar(origem, r.erro, 'erro');
  await auditar('growthConteudoIA', peca ? `completou: ${peca.titulo}` : r.titulo);
  if (peca) voltar(`${origem}?editar=1&sugestao=${r.id}`, 'A IA completou a peça abaixo. Revise tudo e clique em "Salvar": nada foi salvo nem publicado ainda.');
  voltar(`/painel/conteudo/novo?sugestao=${r.id}`, 'Sugestão pronta. Revise tudo e clique em "Criar rascunho": nada foi salvo nem publicado.');
}

export async function salvarPecaAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  const c = lerCampos(f);
  if (txt(f, 'quando') && c.quando === undefined) voltar(`/painel/conteudo/${id}?editar=1`, 'Horário inválido.', 'erro');
  const antes = await lerConteudo(id);
  // O produto lido da loja fica guardado enquanto o nome do produto não mudar.
  if (c.producao && antes?.producao?.produtoLoja && (c.produto || '') === (antes.produto || '')) {
    c.producao = { ...c.producao, produtoLoja: antes.producao.produtoLoja };
  }
  const r = await editarPeca(id, c);
  if (!r.ok) voltar(`/painel/conteudo/${id}?editar=1`, r.erro, 'erro');
  await auditar('growthConteudo', `editou: ${r.conteudo.titulo}`);
  const saiu = antes && antes.status !== 'rascunho' && r.conteudo.status === 'rascunho';
  voltar(`/painel/conteudo/${id}`, saiu ? 'Salvo. Como mudou depois de enviada, voltou para rascunho: envie de novo para aprovação.' : 'Salvo.');
}

const fmtQuando = (ms: number) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));

export async function enviarPecaAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  const c = await lerConteudo(id);
  if (!c) voltar('/painel/conteudo', 'Peça não encontrada.', 'erro');
  const r = await enviarParaAprovacao(id, c.quando ? fmtQuando(c.quando) : 'sem horário');
  if (!r.ok) voltar(`/painel/conteudo/${id}`, r.erro, 'erro');
  await auditar('growthConteudoEnviar', r.conteudo.titulo);
  voltar(`/painel/conteudo/${id}`, 'Enviada para aprovação. Você pode decidir aqui mesmo ou na Central de aprovações.');
}

/** Aprovar ou pedir ajuste direto da peça. A decisão fica registrada no pedido da Central. */
export async function decidirPecaAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  const acao = txt(f, 'acao');
  if (acao !== 'aprovar' && acao !== 'nova_versao' && acao !== 'recusar') voltar(`/painel/conteudo/${id}`, 'Ação desconhecida.', 'erro');
  const c = await lerConteudo(id);
  if (!c || c.status !== 'revisao' || !c.aprovacaoId) voltar(`/painel/conteudo/${id}`, 'Esta peça não está esperando aprovação.', 'erro');
  const nota = txt(f, 'nota');
  if (acao === 'nova_versao' && !nota) voltar(`/painel/conteudo/${id}`, 'Escreva o que precisa mudar.', 'erro');
  const r = await decidirAprovacao(c.aprovacaoId, acao, { nota });
  if (!r.ok) voltar(`/painel/conteudo/${id}`, r.erro, 'erro');
  await auditar('growthConteudoDecidir', `${acao}: ${c.titulo}`);
  const sozinha = acao === 'aprovar' && (await autoLigado().catch(() => false)) && (await estadoPublicacao()).ligada;
  const aprovada = sozinha
    ? `Aprovada. ${c.quando ? 'Sai sozinha no horário marcado.' : 'Marque um horário para ela sair sozinha.'}`
    : 'Aprovada. Agora é agendar no Business Suite e marcar como programada.';
  const msg = acao === 'aprovar' ? aprovada : acao === 'recusar' ? 'Recusada. A peça voltou para rascunho.' : 'Pedido de ajuste registrado. A peça voltou para rascunho.';
  voltar(`/painel/conteudo/${id}`, msg);
}

/** Aprovar direto do rascunho: envia e aprova num clique (o pedido fica registrado na Central de aprovações). */
export async function aprovarPecaAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  let c = await lerConteudo(id);
  if (!c) voltar('/painel/conteudo', 'Peça não encontrada.', 'erro');
  if (c.status === 'rascunho') {
    const e = await enviarParaAprovacao(id, c.quando ? fmtQuando(c.quando) : 'sem horário');
    if (!e.ok) voltar(`/painel/conteudo/${id}`, e.erro, 'erro');
    c = e.conteudo;
  }
  if (c.status !== 'revisao' || !c.aprovacaoId) voltar(`/painel/conteudo/${id}`, 'Esta peça não está pronta para aprovar.', 'erro');
  const r = await decidirAprovacao(c.aprovacaoId, 'aprovar', {});
  if (!r.ok) voltar(`/painel/conteudo/${id}`, r.erro, 'erro');
  await auditar('growthConteudoDecidir', `aprovar: ${c.titulo}`);
  if (c.formato === 'youtube') voltar(`/painel/conteudo/${id}`, 'Aprovada. O painel não publica no YouTube: baixe o vídeo e suba pelo YouTube Studio com a descrição da peça.');
  const sozinha = (await autoLigado().catch(() => false)) && (await estadoPublicacao()).ligada;
  voltar(
    `/painel/conteudo/${id}`,
    sozinha ? `Aprovada. ${c.quando ? 'Sai sozinha no horário marcado.' : 'Marque um horário para ela sair sozinha.'}` : 'Aprovada. Agora é agendar no Business Suite e marcar como programada.'
  );
}

/** Pedir outra versão: a IA refaz roteiro e legenda (com o pedido, se houver) e, no Reel, pede vídeo novo. */
export async function outraVersaoAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  const nota = txt(f, 'nota');
  let c = await lerConteudo(id);
  if (!c) voltar('/painel/conteudo', 'Peça não encontrada.', 'erro');
  // Em revisão: registra o ajuste (volta a rascunho) e refaz em seguida.
  if (c.status === 'revisao' && c.aprovacaoId) {
    const d = await decidirAprovacao(c.aprovacaoId, 'nova_versao', { nota: nota || 'Outra versão pedida pelo painel.' });
    if (!d.ok) voltar(`/painel/conteudo/${id}`, d.erro, 'erro');
    c = await lerConteudo(id);
  }
  const r = await outraVersaoDaPeca(id, nota);
  if (!r.ok) voltar(`/painel/conteudo/${id}`, r.erro, 'erro');
  await auditar('growthConteudoIA', `outra versão: ${c?.titulo || id}`);
  voltar(`/painel/conteudo/${id}`, r.video ? 'Nova versão escrita e vídeo pedido ao motor. Ele aparece aqui quando o PC fizer.' : 'Nova versão escrita. Confira abaixo.');
}

const MSG_STATUS: Partial<Record<AcaoConteudo, string>> = {
  programar: 'Marcada como programada.',
  publicado: 'Marcada como publicada.',
  falhou: 'Marcada como falha. Dá para programar de novo.',
  arquivar: 'Arquivada.',
  restaurar: 'Restaurada como rascunho.',
  voltar_rascunho: 'Voltou para rascunho.',
  pendente: 'Rede marcada como não publicada. Use o botão para publicar só nela.',
};

export async function statusPecaAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  const acao = txt(f, 'acao') as AcaoConteudo;
  if (!ACOES_CONTEUDO.includes(acao) || acao === 'enviar' || acao === 'completou') voltar(`/painel/conteudo/${id}`, 'Ação desconhecida.', 'erro');
  const plataforma = txt(f, 'plataforma');
  const r = await mudarStatus(id, acao as Exclude<AcaoConteudo, 'enviar'>, {
    link: txt(f, 'link') || undefined,
    nota: txt(f, 'nota') || undefined,
    plataforma: plataforma === 'instagram' || plataforma === 'facebook' ? plataforma : undefined,
  });
  if (!r.ok) voltar(`/painel/conteudo/${id}`, r.erro, 'erro');
  await auditar('growthConteudo', `${STATUS_CONTEUDO[r.conteudo.status]}: ${r.conteudo.titulo}`);
  voltar(acao === 'arquivar' ? '/painel/conteudo' : `/painel/conteudo/${id}`, MSG_STATUS[acao] || 'Pronto.');
}

export async function metricasPecaAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  const r = await registrarMetricas(id, { visualizacoes: num(f, 'visualizacoes'), interacoes: num(f, 'interacoes'), seguidores: num(f, 'seguidores'), cliques: num(f, 'cliques') });
  if (!r.ok) voltar(`/painel/conteudo/${id}`, r.erro, 'erro');
  await auditar('growthConteudo', `métricas: ${r.conteudo.titulo}`);
  voltar(`/painel/conteudo/${id}`, 'Métricas salvas.');
}

export async function duplicarPecaAcao(f: FormData) {
  await exigirLogin();
  const r = await duplicarPeca(txt(f, 'id'));
  if (!r.ok) voltar('/painel/conteudo', r.erro, 'erro');
  await auditar('growthConteudo', `duplicou: ${r.conteudo.titulo}`);
  voltar(`/painel/conteudo/${r.conteudo.id}?editar=1`, 'Cópia criada como rascunho, sem horário.');
}

export async function importarSemanaAcao() {
  await exigirLogin();
  const r = await importarSemana();
  await auditar('growthConteudoImportar', `semana 19-25/12: ${r.criadas} novas`);
  voltar(
    '/painel/conteudo?ver=mes&semana=2026-12-19',
    r.criadas ? `${r.criadas} peças da semana de 19 a 25/12 entraram como rascunho.${r.jaTinha ? ` ${r.jaTinha} já estavam no calendário.` : ''}` : 'A semana de 19 a 25/12 já estava no calendário.'
  );
}

export async function publicarAgoraAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  const c = await lerConteudo(id);
  if (!c) voltar('/painel/conteudo', 'Peça não encontrada.', 'erro');
  // Publicada em parte: tenta de novo só onde falhou.
  if (c.status === 'publicado' && c.faltou?.length) {
    const r = await publicarAgora(c, textoParaCopiar(c), c.faltou.map((x) => x.plataforma));
    if (r.ok.length) {
      await mudarStatus(id, 'completou', { nota: `Saiu em ${r.ok.map((p) => PLATAFORMAS[p]).join(' e ')}`, faltou: r.falhas });
      await auditar('growthConteudoPublicar', `${c.titulo}: completou ${r.ok.join(', ')}`);
    }
    if (r.falhas.length) voltar(`/painel/conteudo/${id}`, `Não saiu em ${r.falhas.map((x) => `${PLATAFORMAS[x.plataforma]} (${x.erro})`).join('; ')}.`, 'erro');
    voltar(`/painel/conteudo/${id}`, `Publicada em ${r.ok.map((p) => PLATAFORMAS[p]).join(' e ')}.`);
  }
  const r = await publicarAgora(c, textoParaCopiar(c));
  const aviso = r.ok.length ? avisoStoriesManuais(c) : undefined;
  if (r.ok.length && !r.falhas.length) {
    await mudarStatus(id, 'publicado', aviso ? { nota: aviso } : {});
    await auditar('growthConteudoPublicar', `${c.titulo}: ${r.ok.join(', ')}${aviso ? `; ${aviso}` : ''}`);
    voltar(`/painel/conteudo/${id}`, `Publicada em ${r.ok.map((p) => PLATAFORMAS[p]).join(' e ')}.${aviso ? ` ${aviso}` : ''}`);
  }
  if (r.ok.length) {
    // Saiu em parte: marca como publicada (não repetir onde já saiu) e guarda onde falhou.
    await mudarStatus(id, 'publicado', { nota: [`Falhou em ${r.falhas.map((x) => `${x.plataforma} (${x.erro})`).join(', ')}`, aviso].filter(Boolean).join('. '), faltou: r.falhas });
    await auditar('growthConteudoPublicar', `${c.titulo}: ok ${r.ok.join(', ')}; falhou ${r.falhas.map((x) => x.plataforma).join(', ')}`);
    voltar(`/painel/conteudo/${id}`, `Publicada em ${r.ok.map((p) => PLATAFORMAS[p]).join(' e ')}, mas falhou em ${r.falhas.map((x) => `${PLATAFORMAS[x.plataforma]} (${x.erro})`).join('; ')}.${aviso ? ` ${aviso}` : ''}`, 'erro');
  }
  if (c.status === 'programado') await mudarStatus(id, 'falhou');
  voltar(`/painel/conteudo/${id}`, r.falhas[0]?.erro || 'Não publiquei.', 'erro');
}

export async function membrosCanalAcao(f: FormData) {
  await exigirLogin();
  const n = num(f, 'membros');
  const erro = await registrarMembros(n === undefined ? NaN : n);
  if (erro) voltar('/painel/conteudo/links', erro, 'erro');
  await auditar('growthCanalMembros', String(n));
  voltar('/painel/conteudo/links', 'Número de membros salvo.');
}

// ---------- Produção: gerar vídeo, gerar imagem, imagem ou vídeo ----------

/** Camisas: lê nome, preço, link, estoque e fotos na loja agora. Erro em texto se não der. */
async function produtoParaVideo(id: string): Promise<{ produto?: import('../../../lib/growth/modalidadesLogica').ProdutoLoja; erro?: string }> {
  const c = await lerConteudo(id);
  if (!c || c.producao?.modalidade !== 'camisas') return {};
  if (!c.produto) return { erro: 'Escreva no campo Produto o nome da camisa como está na loja.' };
  const p = await lerProdutoDaLoja(c.produto).catch((e: Error) => ({ erro: `Não consegui ler a loja: ${e.message}` }));
  if (!p) return { erro: `Não achei "${c.produto}" na loja. Confira o nome do produto.` };
  if ('erro' in p) return { erro: p.erro };
  if (!p.disponivel) return { erro: `"${p.nome}" está esgotada ou fora do ar na loja: o vídeo não divulga produto indisponível.` };
  return { produto: p };
}

/**
 * Gerar vídeo com o roteiro vazio: a IA (a mesma do "Completar com IA", com busca na web) escreve o roteiro
 * e a peça segue para o motor. Só em rascunho; fatos só com fonte, e o que a IA pedir para conferir vai para a revisão.
 * Nada é aprovado nem publicado por isso.
 */
async function roteiroPelaIA(id: string): Promise<string | null> {
  const c = await lerConteudo(id);
  if (!c || c.roteiro.length) return null;
  if (c.status !== 'rascunho') return 'Escreva o roteiro (um passo por linha) antes de gerar o vídeo.';
  const p = lerPedido({
    formato: c.formato === 'stories' ? 'stories' : 'reel',
    pilar: c.pilar,
    escola: c.escola || '',
    produto: c.produto || '',
    ideia: c.titulo,
    fato: '',
    buscar: 'sim',
  });
  if (typeof p === 'string') return p;
  p.rascunho = {
    id: c.id,
    titulo: c.titulo,
    quadro: c.quadro,
    plataformas: c.plataformas,
    quando: c.quando,
    legenda: c.legenda || '',
    roteiro: [],
    telas: c.telas || [],
    fontes: c.fontes || [],
  };
  const r = await sugerirPeca(p);
  if (!r.ok) return `A IA não conseguiu escrever o roteiro: ${r.erro}`;
  const s = await lerSugestao(r.id);
  const roteiro = s?.valores.roteiro?.filter((l) => l.trim()) || [];
  if (!s || !roteiro.length) return 'A IA não conseguiu escrever o roteiro. Tente de novo ou use o Completar com IA.';
  const urls = new Set(c.fontes.map((f) => f.url).filter(Boolean));
  const fontes = [...c.fontes, ...(s.valores.fontes || []).filter((f) => !f.url || !urls.has(f.url))];
  const ed = await editarPeca(id, {
    roteiro,
    fontes,
    ...(c.legenda ? {} : { legenda: s.valores.legenda || '' }),
    ...(c.hashtags.length ? {} : { hashtags: s.valores.hashtags || [] }),
    ...(s.avisos.length ? { revisao: [...new Set([...(c.revisao || []), ...s.avisos])] } : {}),
  });
  if (!ed.ok) return ed.erro;
  await auditar('growthConteudoIA', `roteiro automático: ${c.titulo}`);
  return null;
}

async function pedirVideoOuVoltar(id: string): Promise<void> {
  const semRoteiro = await roteiroPelaIA(id);
  if (semRoteiro) voltar(`/painel/conteudo/${id}`, semRoteiro, 'erro');
  await garantirModalidade(id); // sem modalidade, o painel escolhe pelo conteúdo e deixa o motivo em "O que fazer agora"
  const { produto, erro } = await produtoParaVideo(id);
  if (erro) voltar(`/painel/conteudo/${id}`, erro, 'erro');
  const r = await pedirVideoDaPeca(id, produto);
  if (!r.ok) voltar(`/painel/conteudo/${id}`, r.erro, 'erro');
  await auditar('growthConteudoVideo', `pediu v${r.conteudo.geracao?.video?.versao}: ${r.conteudo.titulo}`);
}

/** Gerar vídeo e Nova versão: põem a peça na fila do motor. */
export async function gerarVideoAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  await pedirVideoOuVoltar(id);
  voltar(`/painel/conteudo/${id}`, 'Pedido na fila do motor. Se faltava roteiro, a IA escreveu com fontes (confira abaixo). Quando o PC estiver ligado ele gera e o vídeo aparece aqui para você ver antes de aprovar.');
}

export async function gerarImagemAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  const r = await pedirImagemDaPeca(id);
  if (!r.ok) voltar(`/painel/conteudo/${id}`, r.erro, 'erro');
  await auditar('growthConteudoImagem', r.conteudo.titulo);
  voltar(`/painel/conteudo/${id}#imagens`, 'Imagens geradas a partir do roteiro. Veja abaixo.');
}

export async function gerarAmbosAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  const r = await pedirImagemDaPeca(id);
  if (!r.ok) voltar(`/painel/conteudo/${id}`, r.erro, 'erro');
  await pedirVideoOuVoltar(id);
  voltar(`/painel/conteudo/${id}`, 'Imagens prontas abaixo e vídeo na fila do motor.');
}

export async function publicarComoAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  const como = txt(f, 'como');
  if (!(como in PUBLICAR_COMO)) voltar(`/painel/conteudo/${id}`, 'Escolha imagem ou vídeo.', 'erro');
  const r = await publicarComoDaPeca(id, como as PublicarComo);
  if (!r.ok) voltar(`/painel/conteudo/${id}`, r.erro, 'erro');
  await auditar('growthConteudoPublicarComo', `${como}: ${r.conteudo.titulo}`);
  voltar(`/painel/conteudo/${id}`, `Vai sair como ${PUBLICAR_COMO[como as PublicarComo].toLowerCase()}.`);
}

// ---------- Ambiente de testes ----------

export async function copiarProducaoAcao() {
  await exigirLogin();
  if (!modoTeste()) voltar('/painel/conteudo', 'Só no ambiente de testes.', 'erro');
  const r = await copiarPecasDaProducao();
  await auditar('growthTesteCopiar', `${r.copiadas} peças`);
  voltar('/painel/conteudo', r.copiadas ? `${r.copiadas} peças reais copiadas para o teste. A produção não mudou.` : 'Todas as peças reais já estavam na cópia.');
}

export async function criarDemosAcao() {
  await exigirLogin();
  if (!modoTeste()) voltar('/painel/conteudo', 'Só no ambiente de testes.', 'erro');
  const r = await criarDemosDaEtapa1();
  await auditar('growthTesteDemos', `${r.criadas} novas`);
  voltar('/painel/conteudo?ver=mes&semana=2026-12-28', r.criadas ? `${r.criadas} peças de demonstração criadas (28 a 31/12), como rascunho.` : 'As peças de demonstração já estavam no calendário.');
}

export async function buscarNoticiasAcao() {
  await exigirLogin();
  const r = await buscarNoticias();
  if (!r.ok) voltar('/painel/conteudo', r.erro, 'erro');
  const { criadas, descartadas, ignoradas = [], semNoticia, erro } = r.rodada;
  await auditar('growthNoticiasBusca', `${criadas.length} criadas, ${descartadas.length} descartadas`);
  const partes = [
    criadas.length ? `${criadas.length === 1 ? '1 notícia virou rascunho' : `${criadas.length} notícias viraram rascunho`}, com vídeo na fila do motor` : 'Nenhuma notícia nova virou peça',
    descartadas.length + ignoradas.length ? `${descartadas.length + ignoradas.length} ficaram de fora (motivo de cada uma no quadro de notícias)` : '',
    semNoticia || '',
    erro || '',
  ]
    .filter(Boolean)
    .map((p) => p.replace(/[.\s]+$/, ''));
  voltar('/painel/conteudo', `${partes.join('. ')}.`);
}

// ---------- Biblioteca de escolas ----------

export async function salvarEscolaAcao(f: FormData) {
  await exigirLogin();
  const slug = txt(f, 'slug');
  const r = await salvarEscola(slug, {
    nome: txt(f, 'nome'),
    apelidos: txt(f, 'apelidos'),
    grupo: txt(f, 'grupo'),
    cores: String(f.get('cores') || ''),
    coresConfirmadas: f.get('cores_confirmadas') === 'on',
    elementos: String(f.get('elementos') || ''),
    notas: String(f.get('notas') || ''),
    escudoAutorizado: f.get('escudo_autorizado') === 'on',
  });
  if (!r.ok) voltar(`/painel/conteudo/escolas${slug ? `?escola=${slug}` : ''}`, r.erro, 'erro');
  await auditar('growthEscola', `salvou: ${r.escola.nome}`);
  voltar(`/painel/conteudo/escolas?escola=${r.escola.slug}`, 'Escola salva.');
}

export async function enviarEscudoAcao(f: FormData) {
  await exigirLogin();
  const slug = txt(f, 'slug');
  const arquivo = f.get('escudo');
  if (!(arquivo instanceof File) || !arquivo.size) voltar(`/painel/conteudo/escolas?escola=${slug}`, 'Escolha o arquivo do escudo.', 'erro');
  if (f.get('autorizado') !== 'on') voltar(`/painel/conteudo/escolas?escola=${slug}`, 'Marque que o uso deste escudo é autorizado.', 'erro');
  const r = await enviarEscudo(slug, arquivo, true);
  if (!r.ok) voltar(`/painel/conteudo/escolas?escola=${slug}`, r.erro, 'erro');
  await auditar('growthEscola', `escudo: ${r.escola.nome}`);
  voltar(`/painel/conteudo/escolas?escola=${slug}`, 'Escudo salvo. Ele já aparece nas imagens geradas desta escola.');
}

// ---------- Etapas 2 e 3 (por enquanto só na cópia de testes) ----------

function soNoTeste(caminho: string) {
  if (!modoTeste()) voltar(caminho, 'Isso ainda está só na cópia de testes.', 'erro');
}

export async function pedirCortesAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  soNoTeste(`/painel/conteudo/${id}`);
  const r = await pedirCortesDaPeca(id);
  if (!r.ok) voltar(`/painel/conteudo/${id}#cortes`, r.erro, 'erro');
  await auditar('growthCortesPedido', r.conteudo.titulo);
  voltar(`/painel/conteudo/${id}#cortes`, 'Entrevista na fila do motor. Quando o PC estiver ligado, ele transcreve e os cortes sugeridos aparecem aqui, cada um com o motivo.');
}

export async function escolherCortesAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  soNoTeste(`/painel/conteudo/${id}`);
  const ids = f.getAll('corte').map(String);
  const r = await escolherCortesDaPeca(id, ids);
  if (!r.ok) voltar(`/painel/conteudo/${id}#cortes`, r.erro, 'erro');
  if (txt(f, 'criar') === '1') {
    const c = await criarPecasDosCortes(id);
    if (!c.ok) voltar(`/painel/conteudo/${id}#cortes`, c.erro, 'erro');
    await auditar('growthCortesPecas', `${c.criadas} novas: ${r.conteudo.titulo}`);
    voltar(`/painel/conteudo/${id}#cortes`, c.criadas ? `${c.criadas === 1 ? '1 corte virou rascunho' : `${c.criadas} cortes viraram rascunho`}. Abra cada um para gerar o vídeo.` : 'Esses cortes já tinham virado peça.');
  }
  voltar(`/painel/conteudo/${id}#cortes`, `Escolha salva (${ids.length} corte${ids.length === 1 ? '' : 's'}).`);
}

export async function criarPecaDoCanalAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  soNoTeste(`/painel/conteudo/${id}`);
  const r = await criarPecaDoCanal(id);
  if (!r.ok) voltar(`/painel/conteudo/${id}#formatos`, r.erro, 'erro');
  await auditar('growthCanalRascunho', r.conteudo.titulo);
  voltar(`/painel/conteudo/${r.conteudo.id}`, r.jaExistia ? 'A mensagem do canal desta peça já existia.' : 'Mensagem do canal criada como rascunho. Nada foi enviado.');
}

export async function usarModalidadeAcao(f: FormData) {
  await exigirLogin();
  const id = txt(f, 'id');
  soNoTeste(`/painel/conteudo/${id}`);
  const r = await usarModalidadeSugerida(id);
  if (!r.ok) voltar(`/painel/conteudo/${id}`, r.erro, 'erro');
  await auditar('growthModalidadeSugerida', `${r.conteudo.producao?.modalidade}: ${r.conteudo.titulo}`);
  voltar(`/painel/conteudo/${id}`, `Modalidade trocada para ${MODALIDADES[r.conteudo.producao!.modalidade!].rotulo}.`);
}

export async function salvarMixAcao(f: FormData) {
  await exigirLogin();
  const bruto = Object.fromEntries(Object.keys(MODALIDADES).map((m) => [m, num(f, `mix_${m}`)]));
  const r = await salvarMix(bruto);
  if (!r.ok) voltar('/painel/conteudo#divisao', r.erro, 'erro');
  await auditar('growthMix', Object.entries(r.mix).map(([k, v]) => `${k} ${v}`).join(', '));
  voltar('/painel/conteudo#divisao', 'Divisão salva.');
}

/** Chamada pela página Enviar do celular depois que os arquivos subiram. Não publica nada. */
export async function registrarEnvioAcao(dados: FormEnvio): Promise<{ ok: true; id: string } | { ok: false; erro: string }> {
  await exigirLogin();
  const r = await registrarEnvio(dados);
  if (!r.ok) return { ok: false, erro: r.erro };
  await auditar('growthEnvioCelular', `${dados.arquivos.length} arquivo(s): ${r.conteudo.titulo}`);
  revalidatePath('/painel/conteudo');
  return { ok: true, id: r.conteudo.id };
}
