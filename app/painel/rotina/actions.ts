'use server';

// Ações da Minha rotina. Todas exigem login e ficam no registro de ações.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirLogin } from '../../../lib/painel/auth';
import { auditar } from '../../../lib/painel/registroAcoes';
import { alterarRotina, salvarPerfil } from '../../../lib/growth/armazem';
import { marcarTarefa, validarPerfil } from '../../../lib/growth/rotinaLogica';

const txt = (f: FormData, k: string) => String(f.get(k) || '').trim();
const num = (f: FormData, k: string) => {
  const v = txt(f, k).replace(/\./g, '').replace(',', '.');
  return v === '' ? undefined : Number(v);
};
function voltar(msg: string, tipo: 'ok' | 'erro' = 'ok', ancora = ''): never {
  revalidatePath('/painel/rotina');
  revalidatePath('/painel');
  redirect(`/painel/rotina?${tipo}=${encodeURIComponent(msg)}${ancora}`);
}

export async function salvarPerfilRotina(f: FormData) {
  await exigirLogin();
  const perfil = {
    horaInicio: txt(f, 'horaInicio'),
    horaFim: txt(f, 'horaFim'),
    minutosPorDia: Number(txt(f, 'minutosPorDia')),
    diasDeFolga: f.getAll('folga').map(Number).filter((n) => n >= 0 && n <= 6),
    compromissos: txt(f, 'compromissos').replace(/[<>]/g, '').slice(0, 500),
    coberturasPorSemana: num(f, 'coberturas'),
    metaFaturamentoMes: num(f, 'metaMes'),
    orcamentoMaxMes: num(f, 'orcamento'),
  };
  const erro = validarPerfil(perfil);
  if (erro) voltar(erro, 'erro', '#perfil');
  const falha = await salvarPerfil(perfil);
  if (falha) voltar(falha, 'erro', '#perfil');
  await auditar('growthPerfil');
  // Gera a rotina de hoje de novo com o perfil novo (mantém o que já foi marcado)
  try {
    const { lerEstado } = await import('../../../lib/growth/contexto');
    const { rotinaDoDia } = await import('../../../lib/growth/rotina');
    await rotinaDoDia(await lerEstado(), true);
  } catch {
    voltar('Perfil salvo. Não consegui refazer a rotina agora; tente o botão Gerar de novo.', 'erro');
  }
  voltar('Perfil salvo e rotina de hoje refeita.');
}

export async function gerarDeNovo() {
  await exigirLogin();
  await auditar('growthGerarRotina');
  try {
    const { lerEstado } = await import('../../../lib/growth/contexto');
    const { rotinaDoDia } = await import('../../../lib/growth/rotina');
    await rotinaDoDia(await lerEstado(), true);
  } catch (e) {
    voltar(`Não consegui gerar: ${(e as Error).message}`, 'erro');
  }
  voltar('Rotina atualizada com os dados de agora. O que você já marcou ficou como estava.');
}

export async function acaoTarefa(f: FormData) {
  await exigirLogin();
  const dia = txt(f, 'dia');
  const id = txt(f, 'id');
  const acao = txt(f, 'acao') as 'feita' | 'pulada' | 'remarcar' | 'desfazer';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !id || !['feita', 'pulada', 'remarcar', 'desfazer'].includes(acao)) voltar('Pedido inválido.', 'erro');
  const erro = await alterarRotina(dia, (r) => marcarTarefa(r, id, acao, { resultado: txt(f, 'resultado'), para: txt(f, 'para') }, Date.now()));
  if (erro) voltar(erro, 'erro');
  await auditar('growthTarefa', `${acao}: ${id}`);
  const msg = { feita: 'Tarefa concluída.', pulada: 'Tarefa pulada.', remarcar: 'Tarefa remarcada.', desfazer: 'Tarefa voltou para a lista.' }[acao];
  voltar(msg, 'ok', `#t-${encodeURIComponent(id)}`);
}
