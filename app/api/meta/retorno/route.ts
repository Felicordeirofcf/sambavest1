// Volta do login da Meta. Confere o "state", troca o código por token, escolhe a Página da loja
// (ou pede para ele escolher) e guarda o token cifrado. Nunca mostra o token.
import { NextResponse } from 'next/server';
import { logado } from '../../../../lib/painel/auth';
import { auditar } from '../../../../lib/painel/registroAcoes';
import { consumirEstado, escolherPagina, guardarCandidatas, salvarConexao, trocarCodigo } from '../../../../lib/growth/metaConexao';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ir = (req: Request, busca: string) => NextResponse.redirect(new URL(`/painel/conteudo/meta?${busca}`, req.url), 303);
const erro = (req: Request, msg: string) => ir(req, `erro=${encodeURIComponent(msg)}`);

export async function GET(req: Request) {
  if (!(await logado())) return NextResponse.redirect(new URL('/painel/entrar', req.url), 303);
  const p = new URL(req.url).searchParams;
  const estado = p.get('state') || '';
  if (!(await consumirEstado(estado))) return erro(req, 'O pedido de conexão venceu ou não veio deste painel. Toque em Conectar Meta de novo.');
  if (p.get('error')) return erro(req, 'A conexão foi cancelada na Meta. Nada foi alterado.');
  const codigo = p.get('code');
  if (!codigo) return erro(req, 'A Meta não devolveu o código de acesso. Tente de novo.');
  try {
    const paginas = await trocarCodigo(codigo);
    if (!paginas.length) return erro(req, 'A Meta não liberou nenhuma Página. Conecte de novo e marque a Página da Samba Vest.');
    const escolhida = escolherPagina(paginas);
    if (!escolhida) {
      await guardarCandidatas(paginas);
      return ir(req, 'escolher=1');
    }
    const c = await salvarConexao(escolhida);
    await auditar('growthMetaConectar', `${c.paginaNome}${c.igUsuario ? ` e @${c.igUsuario}` : ' (sem Instagram ligado)'}`);
    return ir(req, `ok=${encodeURIComponent(`Conectado: ${c.paginaNome}${c.igUsuario ? ` e @${c.igUsuario}` : ''}.`)}`);
  } catch (e) {
    return erro(req, e instanceof Error ? e.message.slice(0, 200) : 'Falha ao falar com a Meta.');
  }
}
