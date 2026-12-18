'use server';

// Ações da Central de aprovações. Decidir registra a decisão. Pedidos com uma mudança liberada
// (hoje, só o limite do frete grátis: lib/growth/execucaoLogica.ts) são aplicados na loja ao
// aprovar, com botão Desfazer. Preço, cupom, anúncio e custo continuam só registrando.
// Tudo fica no histórico do pedido e no registro de ações.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirLogin } from '../../../lib/painel/auth';
import { auditar } from '../../../lib/painel/registroAcoes';
import { decidirAprovacao, pedirAprovacao, salvarAutonomia } from '../../../lib/growth/armazem';
import { aplicarAprovada, desfazerAplicacao } from '../../../lib/growth/execucao';
import { pedidoMudarFrete, validarExecucao } from '../../../lib/growth/execucaoLogica';
import { lerLimiteFrete } from '../../../lib/configLoja';
import { ACOES_APROVACAO, MODULOS, type AcaoAprovacao, type Modulo } from '../../../lib/growth/aprovacoesLogica';

const txt = (f: FormData, k: string) => String(f.get(k) || '').trim();
function voltar(msg: string, tipo: 'ok' | 'erro' = 'ok'): never {
  revalidatePath('/painel/aprovacoes');
  revalidatePath('/painel', 'layout');
  redirect(`/painel/aprovacoes?${tipo}=${encodeURIComponent(msg)}`);
}

export async function novaAprovacao(f: FormData) {
  await exigirLogin();
  const modulo = txt(f, 'modulo') as Modulo;
  const custoTxt = txt(f, 'custo').replace(/\./g, '').replace(',', '.');
  const r = await pedirAprovacao({
    titulo: txt(f, 'titulo'),
    modulo: modulo in MODULOS ? modulo : 'outro',
    descricao: txt(f, 'descricao'),
    motivo: txt(f, 'motivo'),
    impacto: txt(f, 'impacto') || undefined,
    risco: txt(f, 'risco') || undefined,
    custo: custoTxt ? Number(custoTxt) : undefined,
    origem: 'painel',
  });
  if (!r.ok) voltar(r.erro, 'erro');
  await auditar('growthAprovacaoNova', r.aprovacao.titulo);
  voltar('Pedido criado na fila.');
}

const MSG: Record<AcaoAprovacao, string> = {
  aprovar: 'Aprovado. Registrei a sua decisão.',
  recusar: 'Recusado. Registrei a sua decisão.',
  adiar: 'Adiado. Volta para a fila na data escolhida.',
  nova_versao: 'Pedido marcado para nova versão.',
  editar: 'Pedido editado e de volta na fila.',
  reabrir: 'Pedido reaberto.',
};

export async function decidir(f: FormData) {
  await exigirLogin();
  const acao = txt(f, 'acao') as AcaoAprovacao;
  if (!ACOES_APROVACAO.includes(acao)) voltar('Ação desconhecida.', 'erro');
  const data = txt(f, 'adiarAte');
  const adiarAte = /^\d{4}-\d{2}-\d{2}$/.test(data) ? Date.parse(`${data}T09:00:00-03:00`) : undefined;
  const edicao =
    acao === 'editar'
      ? { titulo: txt(f, 'titulo'), descricao: txt(f, 'descricao'), motivo: txt(f, 'motivo'), impacto: txt(f, 'impacto'), risco: txt(f, 'risco') }
      : undefined;
  const r = await decidirAprovacao(txt(f, 'id'), acao, { nota: txt(f, 'nota'), adiarAte, edicao });
  if (!r.ok) voltar(r.erro, 'erro');
  await auditar('growthAprovacao', `${acao}: ${r.aprovacao.titulo}`);
  if (acao === 'aprovar' && r.aprovacao.execucao) await aplicarEVoltar(r.aprovacao.id);
  voltar(MSG[acao]);
}

/** Aplica a mudança de um pedido aprovado e volta com o resultado. */
async function aplicarEVoltar(id: string): Promise<never> {
  const a = await aplicarAprovada(id);
  if (!a.ok) voltar(`Aprovado, mas não apliquei: ${a.erro}`, 'erro');
  if (!a.aprovacao.aplicacao?.ok) {
    await auditar('growthAplicarFalhou', `${a.aprovacao.titulo}: ${a.resumo}`);
    voltar(`Aprovado, mas a mudança não foi aplicada (${a.aprovacao.aplicacao?.detalhe}). Nada mudou na loja. Tente aplicar de novo.`, 'erro');
  }
  await auditar('growthAplicar', a.resumo);
  voltar(`Aprovado e aplicado: ${a.resumo}. A loja mostra o novo valor em até 1 minuto; o checkout já cobra assim.`);
}

export async function aplicarDeNovo(f: FormData) {
  await exigirLogin();
  await aplicarEVoltar(txt(f, 'id'));
}

export async function desfazer(f: FormData) {
  await exigirLogin();
  const r = await desfazerAplicacao(txt(f, 'id'));
  if (!r.ok) voltar(r.erro, 'erro');
  await auditar('growthDesfazer', r.resumo);
  voltar(`Desfeito: ${r.resumo}.`);
}

/** Pede para mudar o limite do frete grátis. Cria o pedido; nada muda até você aprovar. */
export async function pedirMudancaFrete(f: FormData) {
  await exigirLogin();
  const e = validarExecucao('frete_gratis_limite', txt(f, 'valor'));
  if ('erro' in e) voltar(e.erro, 'erro');
  const atual = await lerLimiteFrete(true);
  if (e.para === atual) voltar('O frete grátis já começa nesse valor.', 'erro');
  const r = await pedirAprovacao({ ...pedidoMudarFrete(e.para, atual, txt(f, 'motivo')), origem: 'painel' });
  if (!r.ok) voltar(r.erro, 'erro');
  await auditar('growthAprovacaoNova', r.aprovacao.titulo);
  voltar('Pedido criado. A mudança só vale quando você aprovar.');
}

export async function mudarAutonomia(f: FormData) {
  await exigirLogin();
  const modulo = txt(f, 'modulo') as Modulo;
  if (!(modulo in MODULOS)) voltar('Área desconhecida.', 'erro');
  const pedido = Number(txt(f, 'nivel'));
  const nivel = await salvarAutonomia(modulo, pedido);
  await auditar('growthAutonomia', `${modulo}: ${nivel}`);
  voltar(nivel < pedido ? 'Essa área tem teto: ficou no nível máximo permitido.' : 'Nível salvo.');
}
