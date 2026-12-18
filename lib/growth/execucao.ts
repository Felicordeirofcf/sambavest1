// Aplica na loja a mudança de um pedido aprovado, e desfaz quando pedido.
// Só os tipos de execucaoLogica.ts (hoje, o limite do frete grátis). Cada passo fica no
// histórico do pedido; quem chama registra também no registro de ações do painel.
import { lerLimiteFrete, salvarLimiteFrete } from '../configLoja';
import { formatarLimite } from '../shipping';
import { atualizarAprovacao } from './armazem';
import type { Aprovacao } from './aprovacoesLogica';
import { execucaoValida, podeAplicar, podeDesfazer, registrarAplicacao, registrarDesfeita } from './execucaoLogica';

type Resultado = { ok: true; aprovacao: Aprovacao; resumo: string } | { ok: false; erro: string };
const reais = (v: number) => `R$ ${formatarLimite(v)}`;

export async function aplicarAprovada(id: string): Promise<Resultado> {
  let resumo = '';
  const r = await atualizarAprovacao(id, async (a) => {
    const bloqueio = podeAplicar(a);
    if (bloqueio) return { erro: bloqueio };
    if (!execucaoValida(a.execucao)) return { erro: 'A mudança deste pedido não é válida.' };
    try {
      const { anterior, novo } = await salvarLimiteFrete(a.execucao.para);
      resumo = `frete grátis ${reais(anterior)} → ${reais(novo)}`;
      return registrarAplicacao(a, { ok: true, de: anterior, para: novo }, Date.now());
    } catch (e) {
      resumo = `falhou: ${(e as Error).message}`;
      return registrarAplicacao(a, { ok: false, detalhe: (e as Error).message }, Date.now());
    }
  });
  return r.ok ? { ...r, resumo } : r;
}

export async function desfazerAplicacao(id: string): Promise<Resultado> {
  let resumo = '';
  const r = await atualizarAprovacao(id, async (a) => {
    const atual = await lerLimiteFrete(true);
    const bloqueio = podeDesfazer(a, atual);
    if (bloqueio) return { erro: bloqueio };
    const de = a.aplicacao!.de!;
    await salvarLimiteFrete(de);
    resumo = `frete grátis ${reais(atual)} → ${reais(de)}`;
    return registrarDesfeita(a, Date.now());
  });
  return r.ok ? { ...r, resumo } : r;
}
