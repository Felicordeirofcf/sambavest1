// Onde o Growth guarda o que é dele: aprovações, metas, rotina, perfil e autonomia.
// Tudo no mesmo Upstash do painel (lib/automacao/kv.ts), em chaves que começam com "growth:".
// Sem tabela nova, sem custo novo. Cada gravação passa por trava para dois cliques ao mesmo
// tempo não apagarem um ao outro.
import crypto from 'node:crypto';
import { adquirirTrava, kvGet, kvSet, liberarTrava } from '../automacao/kv';
import { aplicarDecisao, criarAprovacao, jaExisteAberta, NIVEL_PADRAO, nivelPermitido, reativarAdiadas, validarNova, type AcaoAprovacao, type Aprovacao, type Modulo, type Nivel, type NovaAprovacao } from './aprovacoesLogica';
import { validarMeta, type Meta } from './metasLogica';
import { validarPerfil, type Perfil, type Rotina } from './rotinaLogica';

const K = {
  aprovacoes: 'growth:aprovacoes',
  autonomia: 'growth:autonomia',
  metas: 'growth:metas',
  perfil: 'growth:rotina:perfil',
  rotina: (dia: string) => `growth:rotina:${dia}`,
};
const ROTINA_VALIDADE_S = 60 * 86_400; // 60 dias de histórico para as revisões
const MAX_APROVACOES = 300;

async function comTrava<T>(nome: string, fn: () => Promise<T>): Promise<T> {
  const trava = `trava:${nome}`;
  for (let i = 0; i < 20; i++) {
    if (await adquirirTrava(trava, 10)) {
      try {
        return await fn();
      } finally {
        await liberarTrava(trava);
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Outra gravação está em andamento. Tente de novo em instantes.');
}

const novoId = () => crypto.randomBytes(6).toString('hex');

// ---------- Aprovações ----------

export async function listarAprovacoes(): Promise<Aprovacao[]> {
  const lista = (await kvGet<Aprovacao[]>(K.aprovacoes)) || [];
  const { lista: nova, mudou } = reativarAdiadas(lista, Date.now());
  if (mudou) await kvSet(K.aprovacoes, nova).catch(() => undefined);
  return nova;
}

/** Quantos pedidos esperam decisão (selo do menu). Só lê; não grava nada. */
export async function contarPendentes(): Promise<number> {
  const lista = (await kvGet<Aprovacao[]>(K.aprovacoes)) || [];
  const agora = Date.now();
  return lista.filter((a) => a.status === 'pendente' || (a.status === 'adiada' && (!a.adiadaAte || a.adiadaAte <= agora))).length;
}

/** Cria um pedido de aprovação. Com chave, não cria outro se já houver um em aberto. */
export async function pedirAprovacao(n: NovaAprovacao): Promise<{ ok: true; aprovacao: Aprovacao; jaExistia: boolean } | { ok: false; erro: string }> {
  const erro = validarNova(n);
  if (erro) return { ok: false, erro };
  return comTrava(K.aprovacoes, async () => {
    const lista = (await kvGet<Aprovacao[]>(K.aprovacoes)) || [];
    if (jaExisteAberta(lista, n.chave)) {
      return { ok: true as const, aprovacao: lista.find((a) => a.chave === n.chave)!, jaExistia: true };
    }
    const a = criarAprovacao(n, novoId(), Date.now());
    // Guarda os mais recentes; decididos antigos saem primeiro
    const nova = [a, ...lista].slice(0, MAX_APROVACOES);
    await kvSet(K.aprovacoes, nova);
    return { ok: true as const, aprovacao: a, jaExistia: false };
  });
}

export async function decidirAprovacao(id: string, acao: AcaoAprovacao, opcoes: Parameters<typeof aplicarDecisao>[2]): Promise<{ ok: true; aprovacao: Aprovacao } | { ok: false; erro: string }> {
  return comTrava(K.aprovacoes, async () => {
    const lista = (await kvGet<Aprovacao[]>(K.aprovacoes)) || [];
    const i = lista.findIndex((a) => a.id === id);
    if (i < 0) return { ok: false as const, erro: 'Pedido não encontrado.' };
    const r = aplicarDecisao(lista[i], acao, opcoes, Date.now());
    if ('erro' in r) return { ok: false as const, erro: r.erro };
    lista[i] = r;
    await kvSet(K.aprovacoes, lista);
    return { ok: true as const, aprovacao: r };
  });
}

/**
 * Muda um pedido sob a trava da fila (usado pela aplicação automática em execucao.ts).
 * `fn` devolve o pedido novo, ou um erro que deixa tudo como estava.
 */
export async function atualizarAprovacao(
  id: string,
  fn: (a: Aprovacao) => Promise<Aprovacao | { erro: string }>
): Promise<{ ok: true; aprovacao: Aprovacao } | { ok: false; erro: string }> {
  return comTrava(K.aprovacoes, async () => {
    const lista = (await kvGet<Aprovacao[]>(K.aprovacoes)) || [];
    const i = lista.findIndex((a) => a.id === id);
    if (i < 0) return { ok: false as const, erro: 'Pedido não encontrado.' };
    const r = await fn(lista[i]);
    if ('erro' in r) return { ok: false as const, erro: r.erro };
    lista[i] = r;
    await kvSet(K.aprovacoes, lista);
    return { ok: true as const, aprovacao: r };
  });
}

export async function lerAutonomia(): Promise<Record<Modulo, Nivel>> {
  const salvo = (await kvGet<Partial<Record<Modulo, Nivel>>>(K.autonomia)) || {};
  const r = { ...NIVEL_PADRAO };
  for (const m of Object.keys(r) as Modulo[]) if (salvo[m] !== undefined) r[m] = nivelPermitido(m, salvo[m] as number);
  return r;
}

export async function salvarAutonomia(modulo: Modulo, nivel: number): Promise<Nivel> {
  return comTrava(K.autonomia, async () => {
    const atual = await lerAutonomia();
    atual[modulo] = nivelPermitido(modulo, nivel);
    await kvSet(K.autonomia, atual);
    return atual[modulo];
  });
}

// ---------- Metas ----------

export async function listarMetas(): Promise<Meta[]> {
  return (await kvGet<Meta[]>(K.metas)) || [];
}

export async function salvarMeta(m: Omit<Meta, 'id' | 'criadaEm' | 'ativa'> & { id?: string }): Promise<{ ok: true; meta: Meta } | { ok: false; erro: string }> {
  const erro = validarMeta(m);
  if (erro) return { ok: false, erro };
  return comTrava(K.metas, async () => {
    const lista = await listarMetas();
    const i = m.id ? lista.findIndex((x) => x.id === m.id) : -1;
    const base = i >= 0 ? lista[i] : { id: novoId(), criadaEm: Date.now(), ativa: true };
    const meta: Meta = {
      ...base,
      nome: String(m.nome).replace(/[<>]/g, '').trim().slice(0, 80),
      periodo: m.periodo,
      metrica: m.metrica,
      alvo: Number(m.alvo),
      valorManual: m.metrica === 'manual' ? (i >= 0 ? lista[i].valorManual : undefined) : undefined,
      valorManualEm: m.metrica === 'manual' ? (i >= 0 ? lista[i].valorManualEm : undefined) : undefined,
    };
    if (i >= 0) lista[i] = meta;
    else lista.push(meta);
    await kvSet(K.metas, lista.slice(0, 40));
    return { ok: true as const, meta };
  });
}

export async function atualizarValorManual(id: string, valor: number): Promise<string | null> {
  if (!Number.isFinite(valor) || valor < 0) return 'Informe um número válido.';
  return comTrava(K.metas, async () => {
    const lista = await listarMetas();
    const m = lista.find((x) => x.id === id);
    if (!m) return 'Meta não encontrada.';
    if (m.metrica !== 'manual') return 'Esta meta é calculada pelos pedidos e não aceita número digitado.';
    m.valorManual = valor;
    m.valorManualEm = Date.now();
    await kvSet(K.metas, lista);
    return null;
  });
}

export async function removerMeta(id: string): Promise<void> {
  await comTrava(K.metas, async () => {
    const lista = await listarMetas();
    await kvSet(K.metas, lista.filter((x) => x.id !== id));
  });
}

// ---------- Rotina ----------

export async function lerPerfil(): Promise<Perfil | null> {
  return kvGet<Perfil>(K.perfil);
}

export async function salvarPerfil(p: Omit<Perfil, 'respondidoEm'>): Promise<string | null> {
  const erro = validarPerfil(p);
  if (erro) return erro;
  await kvSet(K.perfil, { ...p, compromissos: p.compromissos.replace(/[<>]/g, '').slice(0, 600), respondidoEm: Date.now() });
  return null;
}

export async function lerRotina(dia: string): Promise<Rotina | null> {
  return kvGet<Rotina>(K.rotina(dia));
}

export async function salvarRotina(r: Rotina): Promise<void> {
  await kvSet(K.rotina(r.dia), r, ROTINA_VALIDADE_S);
}

export async function alterarRotina(dia: string, fn: (r: Rotina) => Rotina | { erro: string }): Promise<string | null> {
  return comTrava(K.rotina(dia), async () => {
    const r = await lerRotina(dia);
    if (!r) return 'A rotina deste dia ainda não foi gerada.';
    const nova = fn(r);
    if ('erro' in nova) return nova.erro;
    await salvarRotina(nova);
    return null;
  });
}

export { comTrava };
