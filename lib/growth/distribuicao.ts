// Divisão de conteúdo por modalidade (25/20/15/15/15/10 no começo), guardada em growth:mix.
// Muda só quando ele salva; a sugestão de ajuste pelos resultados aparece no painel e não se aplica sozinha.
import { kvGet, kvSet } from '../automacao/kv';
import { MIX_INICIAL, normalizarMix, type Mix } from './distribuicaoLogica';

const K = 'growth:mix';

export async function lerMix(): Promise<Mix> {
  const salvo = await kvGet<Mix>(K);
  if (!salvo) return MIX_INICIAL;
  const n = normalizarMix(salvo);
  return 'erro' in n ? MIX_INICIAL : n;
}

export async function salvarMix(bruto: Partial<Record<string, unknown>>): Promise<{ ok: true; mix: Mix } | { ok: false; erro: string }> {
  const n = normalizarMix(bruto);
  if ('erro' in n) return { ok: false, erro: n.erro };
  await kvSet(K, n);
  return { ok: true, mix: n };
}
