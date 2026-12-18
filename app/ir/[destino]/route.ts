// Link curto que conta de onde veio o clique e leva ao destino (hoje, só o canal do WhatsApp).
// Ex.: /ir/canal?o=bio. Só destinos da lista fixa em lib/growth/conteudo.ts: nada de redirecionar
// para endereço vindo da URL. Clique não é membro novo; o número de membros é digitado no painel.
import { NextResponse } from 'next/server';
import { contarClique, DESTINOS, type Destino } from '../../../lib/growth/conteudo';
import { dentroDoLimite, ipDe } from '../../../lib/automacao/kv';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ destino: string }> }) {
  const { destino } = await params;
  if (!(destino in DESTINOS)) return NextResponse.redirect(new URL('/', request.url), 302);
  const alvo = DESTINOS[destino as Destino];
  const origem = (new URL(request.url).searchParams.get('o') || '').slice(0, 20);
  // Robôs e cliques repetidos do mesmo IP não inflam a conta (até 5 por hora por IP)
  const robo = /bot|crawl|spider|preview|facebookexternalhit|whatsapp/i.test(request.headers.get('user-agent') || '');
  if (!robo && (await dentroDoLimite(`ir:${destino}:${ipDe(request)}`, 5, 3600))) {
    await contarClique(destino as Destino, origem).catch(() => undefined);
  }
  return NextResponse.redirect(alvo.url, 302);
}
