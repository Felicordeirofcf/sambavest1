// Agente de Conteúdo: rascunhos da semana seguinte (domingo). Chamado pelo GitHub Actions a cada 30 min;
// o site decide se é hora. Só cria RASCUNHOS. Liga com AGENTE_RASCUNHOS=true na Vercel.
import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { config } from '@/lib/automacao/config';
import { growthLigado } from '@/lib/growth/flag';
import { rotinaRascunhosSemana } from '@/lib/growth/rascunhosSemana';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request: Request) {
  const recebido = Buffer.from(request.headers.get('authorization') || '');
  const esperado = Buffer.from(`Bearer ${config.cronSecret}`);
  if (!config.cronSecret || recebido.length !== esperado.length || !crypto.timingSafeEqual(recebido, esperado)) {
    return NextResponse.json({ ok: false, error: 'não autorizado' }, { status: 401 });
  }
  if (!growthLigado()) return NextResponse.json({ ok: true, pulada: 'Growth desligado' });
  const r = await rotinaRascunhosSemana({ prazo: Date.now() + 270_000 });
  // O retorno vai para o log público do GitHub: só contagens, sem títulos nem textos.
  return NextResponse.json({ ok: true, pulada: r.pulada, criadas: r.itens.filter((i) => i.ok).length, falhas: r.itens.filter((i) => !i.ok).length, restam: r.restam });
}
