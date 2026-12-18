// Configuração da loja que pode mudar sem novo deploy, depois de aprovada na
// Central de aprovações (lib/growth/execucao.ts). Hoje só o limite do frete grátis.
//
// Segurança: se a leitura falhar, ou o valor salvo for inválido, vale o padrão do código
// (FREE_SHIPPING_THRESHOLD). O checkout lê sempre o valor fresco; as telas leem com cache curto.
import { kvGet, kvGetCacheado, kvSet } from './automacao/kv';
import { FREE_SHIPPING_THRESHOLD, limiteFreteValido } from './shipping';

export const CHAVE_CONFIG_LOJA = 'growth:config:loja';

export type ConfigLoja = {
  freteGratisLimite?: number;
  atualizadoEm?: number;
};

async function ler(fresco: boolean): Promise<ConfigLoja> {
  try {
    const c = fresco ? await kvGet<ConfigLoja>(CHAVE_CONFIG_LOJA) : await kvGetCacheado<ConfigLoja>(CHAVE_CONFIG_LOJA, 30);
    return c && typeof c === 'object' ? c : {};
  } catch {
    return {};
  }
}

/** Limite do frete grátis em vigor. `fresco` ignora o cache (use no checkout e no painel). */
export async function lerLimiteFrete(fresco = false): Promise<number> {
  const c = await ler(fresco);
  return limiteFreteValido(c.freteGratisLimite) ? c.freteGratisLimite : FREE_SHIPPING_THRESHOLD;
}

/** Grava o novo limite e devolve o anterior. Recusa valor fora da faixa permitida. */
export async function salvarLimiteFrete(novo: number): Promise<{ anterior: number; novo: number }> {
  if (!limiteFreteValido(novo)) throw new Error('Limite fora da faixa permitida.');
  const atual = await ler(true);
  const anterior = limiteFreteValido(atual.freteGratisLimite) ? atual.freteGratisLimite : FREE_SHIPPING_THRESHOLD;
  await kvSet(CHAVE_CONFIG_LOJA, { ...atual, freteGratisLimite: novo, atualizadoEm: Date.now() } satisfies ConfigLoja);
  return { anterior, novo };
}
