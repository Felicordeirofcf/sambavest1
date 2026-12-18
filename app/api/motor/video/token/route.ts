// Token curto (1 h) para o motor subir um mp4 direto ao Vercel Blob, só naquele caminho.
import { NextResponse } from 'next/server';
import { growthLigado } from '@/lib/growth/flag';
import { motorAutorizado, tokenDeEnvio } from '@/lib/growth/motorVideo';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!growthLigado()) return NextResponse.json({ erro: 'Growth desligado.' }, { status: 503 });
  const auth = motorAutorizado(req.headers.get('authorization'));
  if (auth === 'sem_chave') return NextResponse.json({ erro: 'MOTOR_VIDEO_TOKEN não configurada na Vercel.' }, { status: 503 });
  if (auth === 'negado') return NextResponse.json({ erro: 'Não autorizado.' }, { status: 401 });
  const body = await req.json().catch(() => null);
  const r = await tokenDeEnvio(body).catch((e: unknown) => ({ status: 500, corpo: { erro: e instanceof Error ? e.message : 'erro ao gerar o token' } }));
  return NextResponse.json(r.corpo, { status: r.status });
}
