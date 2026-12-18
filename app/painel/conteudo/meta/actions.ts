'use server';

// Ações da tela de conexão com a Meta. Exigem login e ficam no registro de ações.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirLogin } from '../../../../lib/painel/auth';
import { auditar } from '../../../../lib/painel/registroAcoes';
import { desconectar, lerCandidatas, ligarAuto, resumoConexao, salvarConexao } from '../../../../lib/growth/metaConexao';

function voltar(msg: string, tipo: 'ok' | 'erro' = 'ok'): never {
  revalidatePath('/painel/conteudo/meta');
  revalidatePath('/painel/conteudo');
  redirect(`/painel/conteudo/meta?${tipo}=${encodeURIComponent(msg)}`);
}

export async function escolherPaginaAcao(f: FormData) {
  await exigirLogin();
  const id = String(f.get('pagina') || '');
  const p = (await lerCandidatas()).find((x) => x.id === id);
  if (!p) voltar('A lista de Páginas venceu. Toque em Conectar Meta de novo.', 'erro');
  const c = await salvarConexao(p);
  await auditar('growthMetaConectar', `${c.paginaNome}${c.igUsuario ? ` e @${c.igUsuario}` : ' (sem Instagram ligado)'}`);
  voltar(`Conectado: ${c.paginaNome}${c.igUsuario ? ` e @${c.igUsuario}` : ''}.`);
}

export async function autoPublicarAcao(f: FormData) {
  await exigirLogin();
  const ligar = f.get('ligar') === '1';
  if (ligar && !(await resumoConexao())) voltar('Conecte a Meta antes de ligar a publicação no horário.', 'erro');
  await ligarAuto(ligar);
  await auditar('growthSocialAuto', ligar ? 'ligou' : 'desligou');
  voltar(ligar ? 'Publicação no horário ligada.' : 'Publicação no horário desligada. Nada sai sozinho.');
}

export async function desconectarMetaAcao() {
  await exigirLogin();
  await desconectar();
  await auditar('growthMetaDesconectar');
  voltar('Desconectado do painel. Para tirar o acesso do app na Meta, use Configurações > Integrações comerciais no Facebook.');
}
