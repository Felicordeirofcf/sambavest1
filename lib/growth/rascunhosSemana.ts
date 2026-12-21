// Agente de Conteúdo: cria os rascunhos da semana seguinte no domingo (rota /api/cron/rascunhos, chamada
// pelo GitHub Actions a cada 30 min). Regras em rascunhosSemanaLogica.ts.
// Travas: AGENTE_RASCUNHOS=true na Vercel, só domingo das 8h em diante, no máximo 3 por rodada e 25 por
// semana, uma rodada por vez. Só RASCUNHO: nada vai para aprovação, nada é aprovado nem publicado.
import { adquirirTrava, kvGet, kvSet, liberarTrava } from '../automacao/kv';
import { criarPecaUnica, editarPeca, garantirModalidade, lerConteudo, listarConteudo, pedirVideoDaPeca } from './conteudo';
import { MODALIDADES } from './modalidadesLogica';
import { lerProdutoDaLoja } from './produtoLoja';
import { chaveDaVaga, ideiaDaVaga, MAX_POR_RODADA, modalidadeParaVideo, pecasParaRefazer, quandoDaVaga, semanaAlvo, vagasVazias, type Vaga } from './rascunhosSemanaLogica';
import { lerSugestao, sugerirPeca } from './sugerirIA';

export const modeloRascunhos = () => process.env.AGENTE_RASCUNHOS_MODELO?.trim() || 'claude-sonnet-5-5';
export const rascunhosLigado = () => process.env.AGENTE_RASCUNHOS === 'true';

const K_RODADAS = 'growth:agente:rascunhos:rodadas';
const TRAVA = 'growth:agente:rascunhos';

type Item = { vaga: Vaga; quando: number; ok: boolean; titulo?: string; id?: string; erro?: string; tokens?: { entrada: number; saida: number }; buscas?: number; valores?: unknown; avisos?: string[] };
export type Rodada = { em: number; semana?: number; modelo: string; seco: boolean; itens: Item[]; pulada?: string; restam?: number };

/**
 * Uma rodada. `seco` = só gera as sugestões e devolve (prévia/teste), sem criar peça.
 * `semana` (segunda 00:00 SP em ms) força a semana; sem ela vale a regra do domingo.
 */
export async function rotinaRascunhosSemana(o: { prazo: number; seco?: boolean; semana?: number; max?: number; agora?: number } = { prazo: Date.now() + 240_000 }): Promise<Rodada> {
  const agora = o.agora ?? Date.now();
  const modelo = modeloRascunhos();
  const seco = !!o.seco;
  const base: Rodada = { em: agora, modelo, seco, itens: [] };
  if (!seco && !rascunhosLigado()) return { ...base, pulada: 'AGENTE_RASCUNHOS desligado' };
  const semana = o.semana ?? semanaAlvo(agora);
  if (semana == null) return { ...base, pulada: 'só no domingo, das 8h em diante' };
  if (!(await adquirirTrava(TRAVA, 290))) return { ...base, semana, pulada: 'outra rodada em andamento' };
  try {
    const pecas = await listarConteudo();
    const vazias = vagasVazias(semana, pecas);
    const max = Math.min(o.max ?? MAX_POR_RODADA, MAX_POR_RODADA);
    const itens: Item[] = [];
    for (const vaga of vazias.slice(0, max)) {
      // Cada sugestão leva de 20 a 70 s: só começa outra com folga no relógio.
      if (o.prazo - Date.now() < 90_000) break;
      const quando = quandoDaVaga(semana, vaga);
      const r = await sugerirPeca(
        { formato: vaga.formato, pilar: 'auto', escola: '', produto: '', ideia: ideiaDaVaga(semana, vaga), fato: '', buscar: vaga.formato !== 'canal' },
        Date.now(),
        { modelo }
      );
      if (!r.ok) {
        itens.push({ vaga, quando, ok: false, erro: r.erro });
        continue;
      }
      const s = await lerSugestao(r.id);
      if (!s) {
        itens.push({ vaga, quando, ok: false, erro: 'sugestão não encontrada' });
        continue;
      }
      const v = s.valores;
      const info = { tokens: s.tokens, buscas: s.buscas, avisos: s.avisos };
      if (seco) {
        itens.push({ vaga, quando, ok: true, titulo: v.titulo, valores: v, ...info });
        continue;
      }
      const c = await criarPecaUnica({
        chave: chaveDaVaga(semana, vaga),
        titulo: v.titulo || 'Peça do agente de Conteúdo',
        formato: vaga.formato,
        plataformas: v.plataformas?.length ? v.plataformas : vaga.formato === 'canal' ? ['canal'] : ['instagram', 'facebook'],
        pilar: v.pilar || 'noticia',
        quadro: v.quadro,
        escola: v.escola,
        produto: v.produto,
        legenda: v.legenda,
        hashtags: v.hashtags,
        roteiro: v.roteiro,
        telas: v.telas,
        midias: v.midias,
        fontes: v.fontes,
        quando,
        origem: 'painel',
        revisao: ['Criada pelo agente de Conteúdo: confira antes de enviar para aprovação.', ...s.avisos].slice(0, 15),
      });
      if (c.ok && !c.jaExistia && vaga.formato === 'reel') await garantirModalidade(c.conteudo.id).catch(() => undefined);
      itens.push(c.ok ? { vaga, quando, ok: true, titulo: c.conteudo.titulo, id: c.conteudo.id, ...info } : { vaga, quando, ok: false, erro: c.erro });
    }
    const rodada: Rodada = { ...base, semana, itens, restam: Math.max(0, vazias.length - itens.filter((i) => i.ok).length) };
    if (!seco) {
      const antigas = (await kvGet<Rodada[]>(K_RODADAS).catch(() => null)) || [];
      const leve = { ...rodada, itens: rodada.itens.map(({ valores: _v, ...i }) => (void _v, i)) };
      await kvSet(K_RODADAS, [leve, ...antigas].slice(0, 30)).catch(() => undefined);
    }
    return rodada;
  } finally {
    await liberarTrava(TRAVA).catch(() => undefined);
  }
}

export const ultimasRodadas = async () => (await kvGet<Rodada[]>(K_RODADAS).catch(() => null)) || [];


/** Pede vídeo ao motor; na Divulgação de camisas lê a camisa na loja antes (o motor precisa do nome e das fotos). */
export async function pedirVideoAuto(id: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  const c = await lerConteudo(id);
  if (!c) return { ok: false, erro: 'Peça não encontrada.' };
  if (c.producao?.modalidade !== 'camisas') {
    const r = await pedirVideoDaPeca(id);
    return r.ok ? { ok: true } : { ok: false, erro: r.erro };
  }
  if (!c.produto) return { ok: false, erro: 'Escreva no campo Produto o nome da camisa como está na loja.' };
  const p = await lerProdutoDaLoja(c.produto).catch(() => null);
  if (!p) return { ok: false, erro: `Não achei "${c.produto}" na loja. Confira o nome do produto.` };
  if (!p.disponivel) return { ok: false, erro: `"${p.nome}" está esgotada na loja: o vídeo não divulga produto indisponível.` };
  const r = await pedirVideoDaPeca(id, p);
  return r.ok ? { ok: true } : { ok: false, erro: r.erro };
}

// ---------- Refazer as peças desta semana no padrão novo (pedido do Felipe em 21/12/2026) ----------

const K_REFEITAS = 'growth:agente:refeitas';
const K_BACKUP = (id: string) => `growth:agente:refazer:backup:${id}`;

export type ItemRefeito = { id: string; titulo: string; formato: string; ok: boolean; erro?: string; video?: string };

/**
 * Reescreve o roteiro (Reel e Stories desta semana, em rascunho ou revisão) com a IA no padrão novo, até 3 por
 * rodada. Guarda a versão antiga por 30 dias. Com `video`, pede vídeo novo ao motor para os Reels já refeitos.
 * Peça em revisão volta a rascunho ao ser editada (como no painel). Nada é aprovado nem publicado.
 */
export async function refazerSemana(o: { prazo: number; video?: boolean; agora?: number }): Promise<{ itens: ItemRefeito[]; restam: number; videos: ItemRefeito[]; pulada?: string }> {
  const agora = o.agora ?? Date.now();
  if (!(await adquirirTrava(TRAVA, 290))) return { itens: [], restam: -1, videos: [], pulada: 'outra rodada em andamento' };
  try {
    const refeitasLista = (await kvGet<string[]>(K_REFEITAS).catch(() => null)) || [];
    const refeitas = new Set(refeitasLista);
    const pecas = await listarConteudo();
    const fila = pecasParaRefazer(pecas, agora, refeitas);
    const itens: ItemRefeito[] = [];
    for (const c of fila.slice(0, MAX_POR_RODADA)) {
      if (o.prazo - Date.now() < 90_000) break;
      await kvSet(K_BACKUP(c.id), { em: Date.now(), roteiro: c.roteiro, legenda: c.legenda, fontes: c.fontes, midias: c.midias, revisao: c.revisao }, 30 * 86_400).catch(() => undefined);
      const r = await sugerirPeca(
        {
          formato: c.formato,
          pilar: c.pilar,
          escola: c.escola || '',
          produto: c.produto || '',
          ideia: `Reescreva o roteiro desta peça no padrão profissional de vídeo, mantendo o assunto "${c.titulo}" e os fatos já com fonte.`,
          fato: c.fontes.map((f) => [f.nome, f.url, f.data].filter(Boolean).join(' - ')).join('\n').slice(0, 4000),
          buscar: false,
          rascunho: { id: c.id, titulo: c.titulo, quadro: c.quadro, plataformas: c.plataformas, quando: c.quando, legenda: c.legenda || '', roteiro: [], telas: c.telas || [], fontes: c.fontes || [] },
        },
        Date.now(),
        { modelo: modeloRascunhos() }
      );
      const s = r.ok ? await lerSugestao(r.id) : null;
      const roteiro = s?.valores.roteiro?.filter((l) => l.trim()) || [];
      if (!s || !roteiro.length) {
        itens.push({ id: c.id, titulo: c.titulo, formato: c.formato, ok: false, erro: r.ok ? 'IA sem roteiro' : r.erro });
        continue;
      }
      const urls = new Set(c.fontes.map((f) => f.url).filter(Boolean));
      const nomes = new Set(c.fontes.map((f) => `${f.nome.trim().toLowerCase()}|${f.data || ''}`));
      const fontes = [...c.fontes, ...(s.valores.fontes || []).filter((f) => (f.url ? !urls.has(f.url) : !nomes.has(`${f.nome.trim().toLowerCase()}|${f.data || ''}`)))];
      const descricoes = new Set(c.midias.map((m) => m.descricao));
      const midias = [...c.midias, ...(s.valores.midias || []).filter((m) => !descricoes.has(m.descricao))].slice(0, 12);
      const ed = await editarPeca(c.id, {
        roteiro,
        fontes,
        midias,
        revisao: [...new Set(['Roteiro refeito no padrão novo de vídeo em 21/12: confira antes de enviar.', ...(c.revisao || []), ...s.avisos])].slice(0, 15),
      });
      if (ed.ok) refeitas.add(c.id);
      itens.push({ id: c.id, titulo: c.titulo, formato: c.formato, ok: ed.ok, erro: ed.ok ? undefined : ed.erro });
    }
    await kvSet(K_REFEITAS, [...refeitas].slice(-200), 30 * 86_400).catch(() => undefined);

    const videos: ItemRefeito[] = [];
    if (o.video) {
      const atuais = await listarConteudo();
      for (const c of atuais.filter((x) => refeitas.has(x.id) && x.formato === 'reel' && x.status === 'rascunho' && !!x.producao?.modalidade)) {
        const v = c.geracao?.video;
        if (v && (v.status === 'na_fila' || v.status === 'gerando')) continue;
        if (v && v.pedidoEm > Date.parse('2026-12-21T12:00:00Z')) continue; // já pediu vídeo depois de refazer
        const pv = await pedirVideoAuto(c.id);
        videos.push({ id: c.id, titulo: c.titulo, formato: c.formato, ok: pv.ok, erro: pv.ok ? undefined : pv.erro, video: pv.ok ? 'pedido' : undefined });
      }
    }
    const restam = pecasParaRefazer(await listarConteudo(), agora, refeitas).length;
    return { itens, restam, videos };
  } finally {
    await liberarTrava(TRAVA).catch(() => undefined);
  }
}

// ---------- Legendas das peças refeitas (pedido do Felipe em 21/12/2026, "Refazer legendas") ----------

const K_LEGENDAS = 'growth:agente:refeitas:legendas';
const K_BACKUP_LEG = (id: string) => `growth:agente:refazer:legenda:${id}`;

/** Reescreve legenda e hashtags das peças já refeitas (rascunho), até 3 por rodada, combinando com o roteiro novo. */
export async function refazerLegendas(o: { prazo: number }): Promise<{ itens: ItemRefeito[]; restam: number; pulada?: string }> {
  if (!(await adquirirTrava(TRAVA, 290))) return { itens: [], restam: -1, pulada: 'outra rodada em andamento' };
  try {
    const refeitas = new Set((await kvGet<string[]>(K_REFEITAS).catch(() => null)) || []);
    const feitas = new Set((await kvGet<string[]>(K_LEGENDAS).catch(() => null)) || []);
    const fila = () => listarConteudo().then((ps) => ps.filter((c) => refeitas.has(c.id) && !feitas.has(c.id) && c.status === 'rascunho'));
    const itens: ItemRefeito[] = [];
    for (const c of (await fila()).slice(0, MAX_POR_RODADA)) {
      if (o.prazo - Date.now() < 90_000) break;
      await kvSet(K_BACKUP_LEG(c.id), { em: Date.now(), legenda: c.legenda, hashtags: c.hashtags }, 30 * 86_400).catch(() => undefined);
      const r = await sugerirPeca(
        {
          formato: c.formato,
          pilar: c.pilar,
          escola: c.escola || '',
          produto: c.produto || '',
          ideia: `Escreva a legenda e as hashtags desta peça ("${c.titulo}") combinando com o roteiro que já está pronto. Devolva o roteiro igual, sem mudar. Mantenha só os fatos que já têm fonte.`,
          fato: c.fontes.map((f) => [f.nome, f.url, f.data].filter(Boolean).join(' - ')).join('\n').slice(0, 4000),
          buscar: false,
          rascunho: { id: c.id, titulo: c.titulo, quadro: c.quadro, plataformas: c.plataformas, quando: c.quando, legenda: '', roteiro: c.roteiro || [], telas: c.telas || [], fontes: c.fontes || [] },
        },
        Date.now(),
        { modelo: modeloRascunhos() }
      );
      const s = r.ok ? await lerSugestao(r.id) : null;
      const legenda = s?.valores.legenda?.trim() || '';
      if (!s || !legenda) {
        itens.push({ id: c.id, titulo: c.titulo, formato: c.formato, ok: false, erro: r.ok ? 'IA sem legenda' : r.erro });
        continue;
      }
      const mod = c.formato === 'reel' && !c.producao?.modalidade ? modalidadeParaVideo({ ...c, legenda }, Date.now()) : null;
      const ed = await editarPeca(c.id, {
        legenda,
        ...(s.valores.hashtags?.length ? { hashtags: s.valores.hashtags } : {}),
        fontes: c.fontes.filter((f, i, xs) => xs.findIndex((g) => (g.url || '') === (f.url || '') && g.nome.trim().toLowerCase() === f.nome.trim().toLowerCase() && (g.data || '') === (f.data || '')) === i),
        ...(mod ? { producao: { ...(c.producao || {}), modalidade: mod.modalidade } } : {}),
        revisao: [
          ...new Set([
            'Legenda refeita para combinar com o roteiro novo em 21/12: confira antes de enviar.',
            ...(mod ? [`Modalidade escolhida pelo painel: ${MODALIDADES[mod.modalidade].rotulo}. ${mod.motivo}`] : []),
            ...(c.revisao || []),
            ...s.avisos,
          ]),
        ].slice(0, 15),
      });
      if (ed.ok) feitas.add(c.id);
      itens.push({ id: c.id, titulo: c.titulo, formato: c.formato, ok: ed.ok, erro: ed.ok ? undefined : ed.erro });
    }
    await kvSet(K_LEGENDAS, [...feitas].slice(-200), 30 * 86_400).catch(() => undefined);
    return { itens, restam: (await fila()).length };
  } finally {
    await liberarTrava(TRAVA).catch(() => undefined);
  }
}

/** Correção de 21/12: Reels refeitos que ficaram como "camisas" sem camisa escolhida voltam à modalidade lida do conteúdo. */
export async function corrigirModalidades(): Promise<{ corrigidas: number; videos: number }> {
  const refeitas = new Set((await kvGet<string[]>(K_REFEITAS).catch(() => null)) || []);
  let corrigidas = 0;
  let videos = 0;
  for (const c of (await listarConteudo()).filter((x) => refeitas.has(x.id) && x.formato === 'reel' && x.status === 'rascunho' && x.producao?.modalidade === 'camisas')) {
    const e = modalidadeParaVideo(c, Date.now());
    if (e.modalidade === 'camisas') {
      // É vídeo de camisa de verdade: pede de novo lendo a camisa na loja.
      if (c.geracao?.video?.status === 'falhou' && (await pedirVideoAuto(c.id)).ok) videos++;
      continue;
    }
    const ed = await editarPeca(c.id, {
      producao: { ...(c.producao || {}), modalidade: e.modalidade },
      revisao: [`Modalidade escolhida pelo painel: ${MODALIDADES[e.modalidade].rotulo}. ${e.motivo}`, ...(c.revisao || []).filter((l) => !l.startsWith('Modalidade escolhida pelo painel:'))].slice(0, 15),
    });
    if (!ed.ok) continue;
    corrigidas++;
    // Vídeo que o motor já fez (ou falhou) como camisas: pede de novo. Na fila, o motor lê a modalidade nova ao pegar.
    const v = ed.conteudo.geracao?.video;
    if (v && (v.status === 'pronto' || v.status === 'falhou')) {
      const pv = await pedirVideoAuto(c.id);
      if (pv.ok) videos++;
    }
  }
  return { corrigidas, videos };
}

// ---------- Painel no automático (Felipe, 21/12/2026: "gerar tudo automático pra eu apenas aprovar ou não") ----------

const sem = (t: string) => t.trim().toLowerCase();

/**
 * "Pedir outra versão": a IA reescreve roteiro e legenda (com o pedido do dono, se houver), o painel escolhe a
 * modalidade e, no Reel, pede vídeo novo ao motor. Só rascunho. Nada é aprovado nem publicado.
 */
export async function outraVersaoDaPeca(id: string, nota = ''): Promise<{ ok: true; video: boolean } | { ok: false; erro: string }> {
  const c = await lerConteudo(id);
  if (!c) return { ok: false, erro: 'Peça não encontrada.' };
  if (c.status !== 'rascunho') return { ok: false, erro: 'Só rascunho ganha outra versão. Peça ajuste na aprovação primeiro.' };
  if (c.formato === 'reel' || c.formato === 'stories') {
    const pedido = nota.trim() ? ` O dono pediu: "${nota.trim().slice(0, 300)}".` : '';
    const r = await sugerirPeca(
      {
        formato: c.formato,
        pilar: c.pilar,
        escola: c.escola || '',
        produto: c.produto || '',
        ideia: `Faça outra versão desta peça sobre "${c.titulo}", com roteiro e legenda novos no padrão profissional de vídeo.${pedido} Mantenha só os fatos que já têm fonte.`,
        fato: c.fontes.map((f) => [f.nome, f.url, f.data].filter(Boolean).join(' - ')).join('\n').slice(0, 4000),
        buscar: false,
        rascunho: { id: c.id, titulo: c.titulo, quadro: c.quadro, plataformas: c.plataformas, quando: c.quando, legenda: '', roteiro: [], telas: c.telas || [], fontes: c.fontes || [] },
      },
      Date.now(),
      { modelo: modeloRascunhos() }
    );
    const s = r.ok ? await lerSugestao(r.id) : null;
    const roteiro = s?.valores.roteiro?.filter((l) => l.trim()) || [];
    if (!s || !roteiro.length) return { ok: false, erro: r.ok ? 'A IA não conseguiu escrever a nova versão. Tente de novo.' : r.erro };
    const nomes = new Set(c.fontes.map((f) => `${f.url || ''}|${sem(f.nome)}|${f.data || ''}`));
    const ed = await editarPeca(id, {
      roteiro,
      ...(s.valores.legenda?.trim() ? { legenda: s.valores.legenda.trim() } : {}),
      ...(s.valores.hashtags?.length ? { hashtags: s.valores.hashtags } : {}),
      fontes: [...c.fontes, ...(s.valores.fontes || []).filter((f) => !nomes.has(`${f.url || ''}|${sem(f.nome)}|${f.data || ''}`))],
      revisao: [...new Set([`Outra versão feita pela IA${nota.trim() ? ` (pedido: ${nota.trim().slice(0, 120)})` : ''}: confira antes de aprovar.`, ...s.avisos])].slice(0, 15),
    });
    if (!ed.ok) return { ok: false, erro: ed.erro };
  }
  if (c.formato !== 'reel') return { ok: true, video: false };
  await garantirModalidade(id);
  const atual = await lerConteudo(id);
  const v = atual?.geracao?.video;
  if (v && (v.status === 'na_fila' || v.status === 'gerando')) return { ok: true, video: true };
  const pv = await pedirVideoAuto(id);
  return pv.ok ? { ok: true, video: true } : { ok: false, erro: pv.erro };
}

/**
 * Rodada automática (cron a cada 30 min): Reel em rascunho dos próximos 8 dias, com roteiro, ganha modalidade e
 * vídeo sozinho. Vídeo que falhou não é pedido de novo aqui (fica o botão "Pedir outra versão").
 */
export async function prepararPecas(o: { prazo: number; agora?: number; max?: number }): Promise<{ videos: number; modalidades: number }> {
  const agora = o.agora ?? Date.now();
  let videos = 0;
  let modalidades = 0;
  const alvo = (await listarConteudo()).filter(
    (c) => c.formato === 'reel' && c.status === 'rascunho' && c.roteiro.length > 0 && !!c.quando && c.quando > agora && c.quando < agora + 8 * 86_400_000 && !c.geracao?.video
  );
  for (const c of alvo.sort((a, b) => (a.quando || 0) - (b.quando || 0)).slice(0, o.max ?? 4)) {
    if (o.prazo - Date.now() < 30_000) break;
    if (!c.producao?.modalidade && (await garantirModalidade(c.id))) modalidades++;
    const pv = await pedirVideoAuto(c.id);
    if (pv.ok) videos++;
  }
  return { videos, modalidades };
}
