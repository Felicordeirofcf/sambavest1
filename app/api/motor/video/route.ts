// O motor de vídeo (PC do Felipe) entrega um Reel pronto: vira peça em aprovação no calendário.
import { NextResponse } from 'next/server';
import { auditar } from '@/lib/painel/registroAcoes';
import { growthLigado } from '@/lib/growth/flag';
import { motorAutorizado, receberVideo } from '@/lib/growth/motorVideo';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!growthLigado()) return NextResponse.json({ erro: 'Growth desligado.' }, { status: 503 });
  const auth = motorAutorizado(req.headers.get('authorization'));
  if (auth === 'sem_chave') return NextResponse.json({ erro: 'MOTOR_VIDEO_TOKEN não configurada na Vercel.' }, { status: 503 });
  if (auth === 'negado') return NextResponse.json({ erro: 'Não autorizado.' }, { status: 401 });
  const body = await req.json().catch(() => null);
  const r = await receberVideo(body);
  await auditar(r.status < 300 ? 'growthMotorVideo' : 'growthMotorVideoRecusado', String(r.corpo.erro ?? r.corpo.id ?? '').slice(0, 200));
  return NextResponse.json(r.corpo, { status: r.status });
}
