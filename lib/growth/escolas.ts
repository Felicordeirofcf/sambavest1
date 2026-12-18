// Onde a biblioteca de identidade visual das escolas mora: growth:escolas no mesmo Upstash do painel.
// Sem nada salvo, a lista começa com as 12 do Grupo Especial (cores a confirmar, sem escudo).
// O escudo que ele sobe vai para o Vercel Blob do projeto (plano grátis), numa pasta só de escudos.
import { put } from '@vercel/blob';
import { modoTeste } from '../automacao/config';
import { kvGet, kvSet } from '../automacao/kv';
import { comTrava } from './armazem';
import { acharEscola, aplicarDados, ESCOLAS_INICIAIS, identidadeDe, slugDe, type DadosEscola, type Escola, type Identidade } from './escolasLogica';

const K = 'growth:escolas';
// Abaixo de 1 MB: é o limite padrão de envio das ações do Next.
const ESCUDO_MAX_BYTES = 900 * 1024;
const TIPOS_ESCUDO: Record<string, string> = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' };

type Resultado<T> = ({ ok: true } & T) | { ok: false; erro: string };

export async function listarEscolas(): Promise<Escola[]> {
  const salvas = await kvGet<Escola[]>(K);
  if (salvas?.length) return salvas;
  return ESCOLAS_INICIAIS.map((e) => ({ ...e, atualizadoEm: 0 }));
}

export async function identidadeDaEscola(nome?: string): Promise<Identidade | undefined> {
  if (!nome) return undefined;
  return identidadeDe(acharEscola(await listarEscolas(), nome));
}

async function alterarLista(fn: (lista: Escola[]) => Escola[] | { erro: string }): Promise<Resultado<{ lista: Escola[] }>> {
  return comTrava(K, async () => {
    const r = fn(await listarEscolas());
    if ('erro' in r) return { ok: false as const, erro: r.erro };
    await kvSet(K, r);
    return { ok: true as const, lista: r };
  });
}

/** Salva uma escola (slug vazio = nova). */
export async function salvarEscola(slug: string, d: DadosEscola): Promise<Resultado<{ escola: Escola }>> {
  let salva: Escola | undefined;
  const r = await alterarLista((lista) => {
    const novo = !slug;
    const s = novo ? slugDe(d.nome) : slug;
    if (!s) return { erro: 'Dê o nome da escola.' };
    if (novo && lista.some((e) => e.slug === s)) return { erro: 'Essa escola já está na biblioteca.' };
    const atual = lista.find((e) => e.slug === s);
    if (!novo && !atual) return { erro: 'Escola não encontrada.' };
    const e = aplicarDados(atual, s, d, Date.now());
    if ('erro' in e) return e;
    salva = e;
    return novo ? [...lista, e] : lista.map((x) => (x.slug === s ? e : x));
  });
  if (!r.ok) return r;
  return { ok: true, escola: salva! };
}

/**
 * Sobe o escudo enviado por ele. Só entra na arte com "tenho autorização" marcado.
 * O arquivo fica como ele mandou: o painel não recorta, não recolore e não redesenha.
 */
export async function enviarEscudo(slug: string, arquivo: File, autorizado: boolean): Promise<Resultado<{ escola: Escola }>> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return { ok: false, erro: 'Armazenamento (Vercel Blob) não ligado ao projeto.' };
  const ext = TIPOS_ESCUDO[arquivo.type];
  if (!ext) return { ok: false, erro: 'Envie o escudo em PNG, WEBP ou JPG.' };
  if (arquivo.size > ESCUDO_MAX_BYTES) return { ok: false, erro: 'O arquivo passa de 900 KB. Exporte o PNG menor (500 a 800 px basta).' };
  if (!(await listarEscolas()).some((e) => e.slug === slug)) return { ok: false, erro: 'Escola não encontrada.' };
  const pasta = modoTeste() ? 'teste/escudos' : 'escudos';
  const blob = await put(`${pasta}/${slug}.${ext}`, arquivo, { access: 'public', addRandomSuffix: true, contentType: arquivo.type });
  let salva: Escola | undefined;
  const r = await alterarLista((lista) =>
    lista.map((e) => {
      if (e.slug !== slug) return e;
      salva = { ...e, escudoUrl: blob.url, escudoAutorizado: autorizado, atualizadoEm: Date.now() };
      return salva;
    })
  );
  if (!r.ok) return r;
  return { ok: true, escola: salva! };
}
