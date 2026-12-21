// Agente de Conteúdo: rascunhos da semana seguinte (domingo). Chamado pelo GitHub Actions a cada 30 min;
// o site decide se é hora. Só cria RASCUNHOS. Liga com AGENTE_RASCUNHOS=true na Vercel.
import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { config } from '@/lib/automacao/config';
import { growthLigado } from '@/lib/growth/flag';
import { corrigirModalidades, prepararPecas, rascunhosLigado, refazerLegendas, refazerSemana, rotinaRascunhosSemana } from '@/lib/growth/rascunhosSemana';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request: Request) {
  const recebido = Buffer.from(request.headers.get('authorization') || '');
  const esperado = Buffer.from(`Bearer ${config.cronSecret}`);
  if (!config.cronSecret || recebido.length !== esperado.length || !crypto.timingSafeEqual(recebido, esperado)) {
    return NextResponse.json({ ok: false, error: 'não autorizado' }, { status: 401 });
  }
  if (!growthLigado()) return NextResponse.json({ ok: true, pulada: 'Growth desligado' });
  const params = new URL(request.url).searchParams;
  // Refazer as peças desta semana no padrão novo (disparo manual pelo GitHub Actions, tarefa refazer-semana).
  if (params.get('refazer') === '1' && params.get('corrigir') === '1') {
    const f = await corrigirModalidades();
    return NextResponse.json({ ok: true, corrigidas: f.corrigidas, videos: f.videos });
  }
  if (params.get('refazer') === '1' && params.get('legendas') === '1') {
    const f = await refazerLegendas({ prazo: Date.now() + 270_000 });
    return NextResponse.json({ ok: true, pulada: f.pulada, legendas: f.itens.filter((i) => i.ok).length, falhas: f.itens.filter((i) => !i.ok).length, restam: f.restam });
  }
  if (params.get('refazer') === '1') {
    const f = await refazerSemana({ prazo: Date.now() + 270_000, video: params.get('video') === '1' });
    return NextResponse.json({ ok: true, pulada: f.pulada, refeitas: f.itens.filter((i) => i.ok).length, falhas: f.itens.filter((i) => !i.ok).length, videos: f.videos.filter((v) => v.ok).length, restam: f.restam });
  }
  // Painel no automático: Reel em rascunho ganha modalidade e vídeo sem clique.
  const prep = rascunhosLigado() ? await prepararPecas({ prazo: Date.now() + 60_000 }).catch(() => ({ videos: 0, modalidades: 0 })) : { videos: 0, modalidades: 0 };
  const r = await rotinaRascunhosSemana({ prazo: Date.now() + 270_000 });
  // O retorno vai para o log público do GitHub: só contagens, sem títulos nem textos.
  return NextResponse.json({ ok: true, videos_pedidos: prep.videos, pulada: r.pulada, criadas: r.itens.filter((i) => i.ok).length, falhas: r.itens.filter((i) => !i.ok).length, restam: r.restam });
}
