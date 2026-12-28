// Onde o calendário editorial mora: uma lista em growth:conteudo (mesmo Upstash do painel).
// Toda gravação passa pela trava da lista. A decisão tomada na Central de aprovações chega à
// peça quando a lista é lida (sincronizarComAprovacao), sem depender de cron.
// Nada aqui publica: publicar pela API fica em metaPublicar.ts, atrás de uma chave desligada.
import crypto from 'node:crypto';
import { kvGet, kvGetProducao, kvIncrComValidade, kvMGet, kvSet } from '../automacao/kv';
import { modoTeste } from '../automacao/config';
import { escolherPublicarComo, MODALIDADES, pedirImagem, pedirVideo, respostaDoMotor, type Modalidade, type ProdutoLoja, type PublicarComo, type RespostaPronto } from './modalidadesLogica';
import { modalidadeParaVideo } from './rascunhosSemanaLogica';
import { comTrava, decidirAprovacao, listarAprovacoes, pedirAprovacao } from './armazem';
import {
  aplicarAcao,
  criarConteudo,
  editarConteudo,
  origemLinkValida,
  pedidoDeAprovacao,
  salvarMetricas,
  sincronizarComAprovacao,
  validarNovo,
  ORIGENS,
  type AcaoConteudo,
  type FalhaPublicacao,
  type Plataforma,
  type Conteudo,
  type EdicaoConteudo,
  type Metricas,
  type NovoConteudo,
  type OrigemLink,
} from './conteudoLogica';
import { SEMANA_19_A_25 } from './conteudoSemente';
import { escolherCortes, marcarCorteComPeca, pecasDosCortes, pedirCortes, respostaDeCortes, type RespostaCortes } from './cortesLogica';
import { pecaDoCanal } from './formatosLogica';
import { escolherModalidade, pautaDaPeca } from './distribuicaoLogica';
import { DEMOS_ETAPA_1 } from './demoSemente';

const K = {
  lista: 'growth:conteudo',
  cliques: (destino: string, dia: string, origem: string) => `growth:cliques:${destino}:${dia}:${origem}`,
};
const MAX_PECAS = 600;
const CLIQUES_VALIDADE_DIAS = 120;

type Resultado<T> = { ok: true } & T | { ok: false; erro: string };

const novoId = () => crypto.randomBytes(6).toString('hex');

async function lerCru(): Promise<Conteudo[]> {
  return (await kvGet<Conteudo[]>(K.lista)) || [];
}

/** Lista as peças, já com as decisões da Central de aprovações aplicadas. */
export async function listarConteudo(): Promise<Conteudo[]> {
  const lista = await lerCru();
  if (!lista.some((c) => c.status === 'revisao')) return lista;
  const aprovacoes = await listarAprovacoes();
  const porId = new Map(aprovacoes.map((a) => [a.id, a]));
  const agora = Date.now();
  let mudou = false;
  const nova = lista.map((c) => {
    if (c.status !== 'revisao') return c;
    const s = sincronizarComAprovacao(c, c.aprovacaoId ? porId.get(c.aprovacaoId) : undefined, agora);
    if (s !== c) mudou = true;
    return s;
  });
  if (!mudou) return nova;
  // Regrava sob a trava, reaplicando sobre a versão mais nova da lista
  await comTrava(K.lista, async () => {
    const atual = await lerCru();
    const final = atual.map((c) => (c.status === 'revisao' ? sincronizarComAprovacao(c, c.aprovacaoId ? porId.get(c.aprovacaoId) : undefined, agora) : c));
    await kvSet(K.lista, final);
  }).catch(() => undefined);
  return nova;
}

/** Só leitura, sem aplicar decisões da Central (usado pela rota pública das telas). */
export async function lerPecaSemSincronizar(id: string): Promise<Conteudo | null> {
  return (await lerCru()).find((c) => c.id === id) || null;
}

export async function lerConteudo(id: string): Promise<Conteudo | null> {
  return (await listarConteudo()).find((c) => c.id === id) || null;
}

async function alterar(id: string, fn: (c: Conteudo) => Conteudo | { erro: string } | Promise<Conteudo | { erro: string }>): Promise<Resultado<{ conteudo: Conteudo }>> {
  return comTrava(K.lista, async () => {
    const lista = await lerCru();
    const i = lista.findIndex((c) => c.id === id);
    if (i < 0) return { ok: false as const, erro: 'Peça não encontrada.' };
    const r = await fn(lista[i]);
    if ('erro' in r) return { ok: false as const, erro: r.erro };
    lista[i] = r;
    await kvSet(K.lista, lista);
    return { ok: true as const, conteudo: r };
  });
}

export async function criarPeca(n: NovoConteudo): Promise<Resultado<{ conteudo: Conteudo }>> {
  const erro = validarNovo(n);
  if (erro) return { ok: false, erro };
  return comTrava(K.lista, async () => {
    const lista = await lerCru();
    if (lista.length >= MAX_PECAS) {
      // Arquivadas e publicadas mais antigas saem primeiro
      const fora = lista.filter((c) => c.status === 'arquivado' || c.status === 'publicado').sort((a, b) => a.atualizadoEm - b.atualizadoEm)[0];
      if (!fora) return { ok: false as const, erro: 'O calendário está cheio. Arquive peças antigas.' };
      lista.splice(lista.indexOf(fora), 1);
    }
    const c = criarConteudo(n, novoId(), Date.now());
    await kvSet(K.lista, [c, ...lista]);
    return { ok: true as const, conteudo: c };
  });
}

/** Cria a peça só se nenhuma outra tiver a mesma chave (conferido dentro da trava). */
export async function criarPecaUnica(n: NovoConteudo & { chave: string }): Promise<Resultado<{ conteudo: Conteudo; jaExistia: boolean }>> {
  const erro = validarNovo(n);
  if (erro) return { ok: false, erro };
  return comTrava(K.lista, async () => {
    const lista = await lerCru();
    const existe = lista.find((c) => c.chave === n.chave);
    if (existe) return { ok: true as const, conteudo: existe, jaExistia: true };
    if (lista.length >= MAX_PECAS) {
      const fora = lista.filter((c) => c.status === 'arquivado' || c.status === 'publicado').sort((a, b) => a.atualizadoEm - b.atualizadoEm)[0];
      if (!fora) return { ok: false as const, erro: 'O calendário está cheio. Arquive peças antigas.' };
      lista.splice(lista.indexOf(fora), 1);
    }
    const c = criarConteudo(n, novoId(), Date.now());
    await kvSet(K.lista, [c, ...lista]);
    return { ok: true as const, conteudo: c, jaExistia: false };
  });
}

/**
 * Quando a peça sai da revisão por uma ação sua (editar, voltar para rascunho, arquivar),
 * o pedido da Central é fechado como recusado, com o motivo, para não ficar órfão na fila.
 */
async function fecharPedidoSeSaiu(antes: Conteudo | undefined, depois: Conteudo, motivo: string) {
  if (antes?.status === 'revisao' && antes.aprovacaoId && depois.status !== 'revisao') {
    await decidirAprovacao(antes.aprovacaoId, 'recusar', { nota: motivo }).catch(() => undefined);
  }
}

export async function editarPeca(id: string, ed: EdicaoConteudo) {
  const antes = (await lerCru()).find((c) => c.id === id);
  const r = await alterar(id, (c) => editarConteudo(c, ed, Date.now()));
  if (r.ok) await fecharPedidoSeSaiu(antes, r.conteudo, 'A peça foi editada depois de enviada; a versão nova precisa de outro pedido.');
  return r;
}

export async function duplicarPeca(id: string): Promise<Resultado<{ conteudo: Conteudo }>> {
  const c = (await lerCru()).find((x) => x.id === id);
  if (!c) return { ok: false, erro: 'Peça não encontrada.' };
  return criarPeca({
    titulo: `${c.titulo} (cópia)`.slice(0, 140),
    formato: c.formato,
    plataformas: c.plataformas,
    pilar: c.pilar,
    quadro: c.quadro,
    escola: c.escola,
    produto: c.produto,
    legenda: c.legenda,
    hashtags: c.hashtags,
    roteiro: c.roteiro,
    telas: c.telas,
    midias: c.midias,
    fontes: c.fontes,
    producao: c.producao ? { ...c.producao, produtoLoja: undefined } : undefined,
    publicarComo: c.publicarComo,
  });
}

// ---------- Produção: vídeo pelo motor, imagens pelo gerador (modalidadesLogica.ts) ----------

/** "Gerar vídeo" e "Nova versão". Camisas: lê preço, link, estoque e fotos na loja na hora do pedido. */
export async function pedirVideoDaPeca(id: string, produto?: ProdutoLoja) {
  const antes = (await lerCru()).find((c) => c.id === id);
  const r = await alterar(id, (c) => {
    const base = produto ? { ...c, producao: { ...c.producao, produtoLoja: produto } } : c;
    return pedirVideo(base, Date.now());
  });
  if (r.ok) await fecharPedidoSeSaiu(antes, r.conteudo, 'Pediu vídeo novo.');
  return r;
}

export async function pedirImagemDaPeca(id: string) {
  return alterar(id, (c) => pedirImagem(c, Date.now()));
}

export async function publicarComoDaPeca(id: string, como: PublicarComo) {
  const antes = (await lerCru()).find((c) => c.id === id);
  const r = await alterar(id, (c) => escolherPublicarComo(c, como, Date.now()));
  if (r.ok) await fecharPedidoSeSaiu(antes, r.conteudo, 'Mudou entre imagem e vídeo depois de enviada.');
  return r;
}

/** Nota no histórico da peça (sem mudar status nem conteúdo). */
export async function anotarNaPeca(id: string, nota: string) {
  return alterar(id, (c) => ({ ...c, historico: [...c.historico, { em: Date.now(), acao: 'nota', nota: nota.slice(0, 500) }] }));
}

/** Fila do motor: peças com vídeo na fila ou gerando, mais antigas primeiro. */
const filaDeVideo = (lista: Conteudo[]) =>
  lista
    .filter((c) => c.geracao?.video && (c.geracao.video.status === 'na_fila' || c.geracao.video.status === 'gerando'))
    .sort((a, b) => a.geracao!.video!.pedidoEm - b.geracao!.video!.pedidoEm);
const filaDeCortes = (lista: Conteudo[]) =>
  lista
    .filter((c) => c.geracao?.cortes && (c.geracao.cortes.status === 'na_fila' || c.geracao.cortes.status === 'gerando'))
    .sort((a, b) => a.geracao!.cortes!.pedidoEm - b.geracao!.cortes!.pedidoEm);

/** Vídeos e cortes que o motor precisa fazer, numa leitura só (o PC pergunta a cada poucos minutos). */
export async function filasDoMotor(): Promise<{ videos: Conteudo[]; cortes: Conteudo[] }> {
  const lista = await lerCru();
  return { videos: filaDeVideo(lista), cortes: filaDeCortes(lista) };
}

export async function respostaDoMotorNaPeca(id: string, acao: 'pegar' | 'pronto' | 'falhou', dados: { versao: number; pronto?: RespostaPronto; erro?: string }) {
  const antes = (await lerCru()).find((c) => c.id === id);
  const r = await alterar(id, (c) => respostaDoMotor(c, acao, dados, Date.now()));
  if (r.ok) await fecharPedidoSeSaiu(antes, r.conteudo, 'Chegou vídeo novo do motor: a versão nova precisa de outro pedido.');
  return r;
}

// ---------- Etapas 2 e 3: cortes de entrevista, canal e modalidade sugerida ----------

/** "Sugerir cortes": a entrevista vai para a fila do motor, que transcreve e sugere os trechos. */
export async function pedirCortesDaPeca(id: string) {
  return alterar(id, (c) => pedirCortes(c, Date.now()));
}

export async function escolherCortesDaPeca(id: string, ids: string[]) {
  return alterar(id, (c) => escolherCortes(c, ids, Date.now()));
}

/** Um rascunho por corte escolhido. Repetir não duplica (chave corte:<peça>:<corte>). */
export async function criarPecasDosCortes(id: string): Promise<Resultado<{ criadas: number; jaTinha: number }>> {
  const c = (await lerCru()).find((x) => x.id === id);
  if (!c) return { ok: false, erro: 'Peça não encontrada.' };
  const novas = pecasDosCortes(c);
  if (!novas.length) return { ok: false, erro: 'Marque ao menos um corte que ainda não virou peça e salve a escolha.' };
  let criadas = 0;
  let jaTinha = 0;
  for (const { corteId, nova } of novas) {
    const r = await criarPecaUnica(nova);
    if (!r.ok) return { ok: false, erro: r.erro };
    if (r.jaExistia) jaTinha++;
    else criadas++;
    await alterar(id, (x) => marcarCorteComPeca(x, corteId, r.conteudo.id, Date.now()));
  }
  return { ok: true, criadas, jaTinha };
}

/** Fila de cortes do motor: entrevistas na fila ou sendo transcritas, mais antigas primeiro. */
export async function respostaDeCortesNaPeca(id: string, acao: 'pegar' | 'pronto' | 'falhou', dados: { versao: number; pronto?: RespostaCortes; erro?: string }) {
  return alterar(id, (c) => respostaDeCortes(c, acao, dados, Date.now()));
}

/** Rascunho da mensagem do canal do WhatsApp a partir da peça (não envia nada). */
export async function criarPecaDoCanal(id: string) {
  const c = (await lerCru()).find((x) => x.id === id);
  if (!c) return { ok: false as const, erro: 'Peça não encontrada.' };
  if (c.formato === 'canal') return { ok: false as const, erro: 'Esta peça já é do canal.' };
  return criarPecaUnica(pecaDoCanal(c, c.quando));
}

/** Reel sem modalidade recebe a que o painel lê do conteúdo (sem ela o motor não gera vídeo). Devolve a escolha, se houve. */
export async function garantirModalidade(id: string): Promise<{ modalidade: Modalidade; motivo: string } | null> {
  const c = (await lerCru()).find((x) => x.id === id);
  if (!c || c.formato !== 'reel' || c.producao?.modalidade) return null;
  const e = modalidadeParaVideo(c, Date.now());
  const r = await editarPeca(id, {
    producao: { ...(c.producao || {}), modalidade: e.modalidade },
    revisao: [...new Set([`Modalidade escolhida pelo painel: ${MODALIDADES[e.modalidade].rotulo}. ${e.motivo}`, ...(c.revisao || [])])].slice(0, 15),
  });
  return r.ok ? { modalidade: e.modalidade, motivo: e.motivo } : null;
}

/** Aplica a modalidade que o painel sugere para a pauta. */
export async function usarModalidadeSugerida(id: string) {
  const antes = (await lerCru()).find((c) => c.id === id);
  const r = await alterar(id, (c) => {
    const e = escolherModalidade(pautaDaPeca(c), Date.now());
    return editarConteudo(c, { producao: { ...c.producao, modalidade: e.modalidade } }, Date.now());
  });
  if (r.ok) await fecharPedidoSeSaiu(antes, r.conteudo, 'A modalidade mudou depois de enviada.');
  return r;
}

/** Ambiente de testes: cria as 4 peças de demonstração da etapa 1 (rascunho, sem repetir). */
export async function criarDemosDaEtapa1(): Promise<{ criadas: number; jaTinha: number }> {
  if (!modoTeste()) throw new Error('Só no ambiente de testes.');
  let criadas = 0;
  let jaTinha = 0;
  for (const n of DEMOS_ETAPA_1) {
    const r = await criarPecaUnica({ ...n, chave: n.chave! });
    if (r.ok && r.jaExistia) jaTinha++;
    else if (r.ok) criadas++;
  }
  return { criadas, jaTinha };
}

/** Ambiente de testes: copia as peças da produção (só leitura lá) para a cópia separada. */
export async function copiarPecasDaProducao(): Promise<{ copiadas: number }> {
  if (!modoTeste()) throw new Error('Só no ambiente de testes.');
  const reais = (await kvGetProducao<Conteudo[]>(K.lista)) || [];
  let copiadas = 0;
  await comTrava(K.lista, async () => {
    const atual = await lerCru();
    const ids = new Set(atual.map((c) => c.id));
    // Pedido de aprovação da produção não existe aqui: em revisão volta para rascunho.
    const novas = reais.filter((c) => !ids.has(c.id)).map((c) => (c.status === 'revisao' ? { ...c, status: 'rascunho' as const, aprovacaoId: undefined } : c));
    copiadas = novas.length;
    await kvSet(K.lista, [...atual, ...novas].slice(0, MAX_PECAS));
  });
  return { copiadas };
}

/**
 * Envia para a Central de aprovações. O pedido é criado antes de a peça mudar; se a peça
 * mudar no meio, o pedido fica órfão e a próxima leitura devolve a peça para rascunho.
 */
export async function enviarParaAprovacao(id: string, quandoTexto: string): Promise<Resultado<{ conteudo: Conteudo; jaExistia: boolean }>> {
  const c = (await lerCru()).find((x) => x.id === id);
  if (!c) return { ok: false, erro: 'Peça não encontrada.' };
  const teste = aplicarAcao(c, 'enviar', { aprovacaoId: 'teste' }, Date.now());
  if ('erro' in teste) return { ok: false, erro: teste.erro };
  const pedido = await pedirAprovacao(pedidoDeAprovacao(c, quandoTexto));
  if (!pedido.ok) return { ok: false, erro: pedido.erro };
  const r = await alterar(id, (atual) => {
    if (atual.versao !== c.versao) return { erro: 'A peça mudou enquanto eu enviava. Abra de novo e tente outra vez.' };
    return aplicarAcao(atual, 'enviar', { aprovacaoId: pedido.aprovacao.id }, Date.now());
  });
  if (!r.ok) return r;
  return { ok: true, conteudo: r.conteudo, jaExistia: pedido.jaExistia };
}

export async function mudarStatus(id: string, acao: Exclude<AcaoConteudo, 'enviar'>, op: { link?: string; nota?: string; faltou?: FalhaPublicacao[]; plataforma?: Plataforma } = {}) {
  const antes = (await lerCru()).find((c) => c.id === id);
  const r = await alterar(id, (c) => aplicarAcao(c, acao, op, Date.now()));
  if (r.ok) await fecharPedidoSeSaiu(antes, r.conteudo, acao === 'arquivar' ? 'A peça foi arquivada.' : 'A peça voltou para rascunho.');
  return r;
}

export async function registrarMetricas(id: string, m: Omit<Metricas, 'atualizadoEm'>) {
  return alterar(id, (c) => salvarMetricas(c, m, Date.now()));
}

/** Importa a semana de 19 a 25/12. Peças já importadas (mesma chave) não entram de novo. */
export async function importarSemana(): Promise<{ criadas: number; jaTinha: number }> {
  return comTrava(K.lista, async () => {
    const lista = await lerCru();
    const chaves = new Set(lista.map((c) => c.chave).filter(Boolean));
    const agora = Date.now();
    const novas = SEMANA_19_A_25.filter((n) => !chaves.has(n.chave)).map((n) => criarConteudo(n, novoId(), agora));
    if (novas.length) await kvSet(K.lista, [...novas, ...lista].slice(0, MAX_PECAS));
    return { criadas: novas.length, jaTinha: SEMANA_19_A_25.length - novas.length };
  });
}

// ---------- Cliques por origem (links curtos /ir/...) ----------

export const DESTINOS = {
  canal: { nome: 'Canal Carnaval na Veia', url: 'https://whatsapp.com/channel/0029VbEQGbiHAdNWKLlya00h' },
} as const;
export type Destino = keyof typeof DESTINOS;

const diaSPHoje = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));

/** Conta um clique. Falha de banco não pode impedir o redirecionamento. */
export async function contarClique(destino: Destino, origem: string): Promise<void> {
  const o: OrigemLink | 'outro' = origemLinkValida(origem) ? origem : 'outro';
  await kvIncrComValidade(K.cliques(destino, diaSPHoje(Date.now()), o), CLIQUES_VALIDADE_DIAS * 86_400);
}

/** Cliques dos últimos `dias` dias por origem. Clique não é membro novo: é quem tocou no link. */
export async function cliquesPorOrigem(destino: Destino, dias: number): Promise<{ origem: string; cliques: number }[]> {
  const origens = [...Object.keys(ORIGENS), 'outro'];
  const agora = Date.now();
  const diasLista = Array.from({ length: dias }, (_, i) => diaSPHoje(agora - i * 86_400_000));
  const chaves = diasLista.flatMap((d) => origens.map((o) => K.cliques(destino, d, o)));
  const valores = await kvMGet<number>(chaves);
  const soma = new Map<string, number>();
  chaves.forEach((k, i) => {
    const o = k.split(':').pop()!;
    soma.set(o, (soma.get(o) || 0) + Number(valores[i] || 0));
  });
  return [...soma.entries()].filter(([, n]) => n > 0).map(([origem, cliques]) => ({ origem, cliques })).sort((a, b) => b.cliques - a.cliques);
}

// ---------- Membros do canal (número digitado; o WhatsApp não tem API para isso) ----------

export type RegistroMembros = { dia: string; membros: number; em: number };
export const METAS_CANAL = [100, 500, 1000];
const K_MEMBROS = 'growth:canal:membros';

export async function lerMembros(): Promise<RegistroMembros[]> {
  return (await kvGet<RegistroMembros[]>(K_MEMBROS)) || [];
}

/** Guarda o número de membros do dia (um por dia; o último digitado vale). */
export async function registrarMembros(membros: number): Promise<string | null> {
  if (!Number.isInteger(membros) || membros < 0 || membros > 10_000_000) return 'Digite o número de membros que aparece no canal.';
  await comTrava(K_MEMBROS, async () => {
    const agora = Date.now();
    const dia = diaSPHoje(agora);
    const lista = (await lerMembros()).filter((r) => r.dia !== dia);
    await kvSet(K_MEMBROS, [{ dia, membros, em: agora }, ...lista].slice(0, 400));
  });
  return null;
}
