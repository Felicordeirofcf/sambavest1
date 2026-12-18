'use server';

// Ações da Central de aprovações. Decidir aqui só registra a decisão: nada é publicado,
// gasto ou mudado de preço automaticamente nesta etapa. Tudo fica no histórico e no registro.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirLogin } from '../../../lib/painel/auth';
import { auditar } from '../../../lib/painel/registroAcoes';
import { decidirAprovacao, pedirAprovacao, salvarAutonomia } from '../../../lib/growth/armazem';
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
  voltar(MSG[acao]);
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
