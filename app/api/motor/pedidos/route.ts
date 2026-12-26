// Fila do motor de vídeo: o PC do Felipe busca aqui as peças com "Gerar vídeo" pedido.
// A fila mora no painel (KV), então nada se perde com o PC desligado: ele pega quando ligar.
import { NextResponse } from 'next/server';
import { growthLigado } from '@/lib/growth/flag';
import { motorAutorizado } from '@/lib/growth/motorVideo';
import { filasDoMotor } from '@/lib/growth/conteudo';
import { pedidoDeCortes } from '@/lib/growth/cortesLogica';
import { identidadeDaEscola } from '@/lib/growth/escolas';
import { pedidoDoMotor } from '@/lib/growth/modalidadesLogica';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!growthLigado()) return NextResponse.json({ erro: 'Growth desligado.' }, { status: 503 });
  const auth = motorAutorizado(req.headers.get('authorization'));
  if (auth === 'sem_chave') return NextResponse.json({ erro: 'MOTOR_VIDEO_TOKEN não configurada na Vercel.' }, { status: 503 });
  if (auth === 'negado') return NextResponse.json({ erro: 'Não autorizado.' }, { status: 401 });
  const { videos: fila, cortes: filaCortes } = await filasDoMotor();
  const pedidos = await Promise.all(
    fila.map(async (c) => pedidoDoMotor(c, await identidadeDaEscola(c.escola).catch(() => undefined)))
  );
  // Cortes de entrevista: o motor transcreve, sugere os trechos e responde com tipo "cortes".
  const cortes = filaCortes.map(pedidoDeCortes).filter(Boolean);
  return NextResponse.json({ pedidos: pedidos.filter(Boolean), cortes });
}
