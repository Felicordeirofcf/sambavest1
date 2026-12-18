// Limite do frete grátis em vigor, para as telas da loja (components/frete/LimiteFrete.tsx).
// O valor que vale para cobrar é o que o /api/checkout lê na hora; este aqui só mostra.
// Fica 30 s no cache da Vercel para não gerar uma execução por visita.
import { NextResponse } from 'next/server';
import { lerLimiteFrete } from '../../../lib/configLoja';

export const dynamic = 'force-dynamic';

export async function GET() {
  const limite = await lerLimiteFrete(true);
  return NextResponse.json(
    { limite },
    { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' } }
  );
}
