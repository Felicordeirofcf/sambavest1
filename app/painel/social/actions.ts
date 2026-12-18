'use server';

// Respostas da Central social. Cada resposta só sai quando o Felipe aperta Enviar; fica no registro.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirLogin } from '../../../lib/painel/auth';
import { auditar } from '../../../lib/painel/registroAcoes';
import { responderComentario, responderMensagem } from '../../../lib/growth/social';
import { validarResposta } from '../../../lib/growth/socialLogica';
import { lerPedidoDaTela } from '../../../lib/growth/respostaLogica';
import { sugerirResposta } from '../../../lib/growth/respostaIA';

function voltar(aba: string, msg: string, tipo: 'ok' | 'erro' = 'ok'): never {
  revalidatePath('/painel/social');
  redirect(`/painel/social?aba=${aba}&${tipo}=${encodeURIComponent(msg)}`);
}

export async function responderComentarioAcao(f: FormData) {
  await exigirLogin();
  const rede = f.get('rede') === 'facebook' ? 'facebook' : 'instagram';
  const id = String(f.get('id') || '');
  const autor = String(f.get('autor') || '').slice(0, 60);
  const v = validarResposta(f.get('texto'), 'comentario');
  if (!v.ok) voltar('comentarios', v.erro, 'erro');
  let erro = '';
  try {
    await responderComentario(rede, id, v.texto);
  } catch (e) {
    erro = e instanceof Error ? e.message : String(e);
  }
  if (erro) voltar('comentarios', `Não foi: ${erro}`, 'erro');
  await auditar('growthSocialResponder', `comentário ${rede} de ${autor || 'perfil sem nome'}: ${v.texto}`);
  voltar('comentarios', `Resposta enviada no ${rede === 'instagram' ? 'Instagram' : 'Facebook'}.`);
}

export async function responderMensagemAcao(f: FormData) {
  await exigirLogin();
  const rede = f.get('rede') === 'facebook' ? 'facebook' : 'instagram';
  const contato = String(f.get('contato') || '');
  const nome = String(f.get('nome') || '').slice(0, 60);
  const v = validarResposta(f.get('texto'), 'mensagem');
  if (!v.ok) voltar('mensagens', v.erro, 'erro');
  let erro = '';
  try {
    await responderMensagem(contato, v.texto);
  } catch (e) {
    erro = e instanceof Error ? e.message : String(e);
  }
  if (erro) voltar('mensagens', `Não foi: ${erro}`, 'erro');
  await auditar('growthSocialResponder', `mensagem ${rede} para ${nome || 'cliente'}: ${v.texto}`);
  voltar('mensagens', `Mensagem enviada para ${nome || 'o cliente'}.`);
}

/** Sugestão da IA para um comentário. Só devolve o texto para a caixa: não envia nada. */
export async function sugerirRespostaAcao(pedido: unknown): Promise<{ ok: true; resposta: string; avisos: string[] } | { ok: false; erro: string }> {
  await exigirLogin();
  const c = lerPedidoDaTela(pedido);
  if (!c) return { ok: false, erro: 'Comentário sem texto: escreva a resposta à mão.' };
  try {
    const r = await sugerirResposta(c);
    return r.ok ? { ok: true, resposta: r.sugestao.resposta, avisos: r.sugestao.avisos } : r;
  } catch {
    return { ok: false, erro: 'A IA falhou agora. Tente de novo.' };
  }
}
