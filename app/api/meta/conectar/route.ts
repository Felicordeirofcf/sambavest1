// Botão "Conectar Meta" do painel: leva ao login da própria Meta, onde o Felipe entra e concede
// as permissões listadas na tela. Só com o painel logado.
import { NextResponse } from 'next/server';
import { logado } from '../../../../lib/painel/auth';
import { appMeta, urlDeLogin } from '../../../../lib/growth/metaConexao';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const voltar = (req: Request, msg: string) =>
  NextResponse.redirect(new URL(`/painel/conteudo/meta?erro=${encodeURIComponent(msg)}`, req.url), 303);

export async function GET(req: Request) {
  if (!(await logado())) return NextResponse.redirect(new URL('/painel/entrar', req.url), 303);
  if (!appMeta()) return voltar(req, 'Falta configurar o app da Meta (META_APP_ID e META_APP_SECRET) na Vercel.');
  return NextResponse.redirect(await urlDeLogin(), 303);
}
