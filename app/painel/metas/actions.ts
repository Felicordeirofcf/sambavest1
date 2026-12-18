'use server';

// Ações da Central de metas. Todas exigem login e ficam no registro de ações.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirLogin } from '../../../lib/painel/auth';
import { auditar } from '../../../lib/painel/registroAcoes';
import { atualizarValorManual, removerMeta, salvarMeta } from '../../../lib/growth/armazem';
import { METRICAS, PERIODOS_META, type Metrica, type PeriodoMeta } from '../../../lib/growth/metasLogica';

const txt = (f: FormData, k: string) => String(f.get(k) || '').trim();
const valor = (f: FormData, k: string) => Number(txt(f, k).replace(/\./g, '').replace(',', '.'));
function voltar(msg: string, tipo: 'ok' | 'erro' = 'ok'): never {
  revalidatePath('/painel/metas');
  revalidatePath('/painel');
  redirect(`/painel/metas?${tipo}=${encodeURIComponent(msg)}`);
}

export async function salvarMetaAcao(f: FormData) {
  await exigirLogin();
  const periodo = txt(f, 'periodo') as PeriodoMeta;
  const metrica = txt(f, 'metrica') as Metrica;
  if (!(periodo in PERIODOS_META) || !(metrica in METRICAS)) voltar('Escolha o período e o que medir.', 'erro');
  const r = await salvarMeta({ id: txt(f, 'id') || undefined, nome: txt(f, 'nome'), periodo, metrica, alvo: valor(f, 'alvo') });
  if (!r.ok) voltar(r.erro, 'erro');
  await auditar('growthMeta', r.meta.nome);
  voltar('Meta salva.');
}

export async function valorManualAcao(f: FormData) {
  await exigirLogin();
  const erro = await atualizarValorManual(txt(f, 'id'), valor(f, 'valor'));
  if (erro) voltar(erro, 'erro');
  await auditar('growthMetaValor');
  voltar('Número atualizado.');
}

export async function removerMetaAcao(f: FormData) {
  await exigirLogin();
  await removerMeta(txt(f, 'id'));
  await auditar('growthMetaRemover');
  voltar('Meta removida.');
}
