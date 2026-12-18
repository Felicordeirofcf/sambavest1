// O motor avisa sobre um pedido da fila: pegou, terminou (vídeo no Blob) ou falhou.
// O vídeo pronto entra na peça como rascunho/revisão: aprovar e publicar seguem com o Felipe.
import { NextResponse } from 'next/server';
import { auditar } from '@/lib/painel/registroAcoes';
import { growthLigado } from '@/lib/growth/flag';
import { motorAutorizado } from '@/lib/growth/motorVideo';
import { respostaDeCortesNaPeca, respostaDoMotorNaPeca } from '@/lib/growth/conteudo';
import { lerCortes } from '@/lib/growth/cortesLogica';
import { urlDeTranscricao } from '@/lib/growth/enviosLogica';
import { lerPronto } from '@/lib/growth/modalidadesLogica';
import { urlDoBlob } from '@/lib/growth/motorVideoLogica';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!growthLigado()) return NextResponse.json({ erro: 'Growth desligado.' }, { status: 503 });
  const auth = motorAutorizado(req.headers.get('authorization'));
  if (auth === 'sem_chave') return NextResponse.json({ erro: 'MOTOR_VIDEO_TOKEN não configurada na Vercel.' }, { status: 503 });
  if (auth === 'negado') return NextResponse.json({ erro: 'Não autorizado.' }, { status: 401 });
  const { id } = await ctx.params;
  const body = ((await req.json().catch(() => null)) || {}) as Record<string, unknown>;
  const acao = body.acao;
  if (acao !== 'pegar' && acao !== 'pronto' && acao !== 'falhou') return NextResponse.json({ erro: 'acao: pegar, pronto ou falhou.' }, { status: 400 });
  const versao = Number(body.versao);
  if (!Number.isInteger(versao) || versao < 1) return NextResponse.json({ erro: 'versao inválida.' }, { status: 400 });

  // Resposta de cortes (tipo "cortes"): sugestões de trechos da entrevista, nunca publica nada.
  if (body.tipo === 'cortes') {
    let rc;
    if (acao === 'pronto') {
      const pronto = lerCortes(body, urlDeTranscricao);
      if ('erro' in pronto) {
        await auditar('growthMotorCortesRecusado', `${id}: ${pronto.erro}`.slice(0, 200));
        return NextResponse.json(pronto, { status: 400 });
      }
      rc = await respostaDeCortesNaPeca(id, 'pronto', { versao, pronto });
    } else {
      const erro = typeof body.erro === 'string' ? body.erro.slice(0, 300) : undefined;
      rc = await respostaDeCortesNaPeca(id, acao, { versao, erro });
    }
    if (!rc.ok) {
      await auditar('growthMotorCortesRecusado', `${id}: ${rc.erro}`.slice(0, 200));
      return NextResponse.json({ erro: rc.erro }, { status: 409 });
    }
    await auditar(`growthMotorCortes_${acao}`, `${id} v${versao}`);
    const g = rc.conteudo.geracao?.cortes;
    return NextResponse.json({ id, tipo: 'cortes', status: g?.status, versao: g?.versao, cortes: g?.cortes.length ?? 0, link: `/painel/conteudo/${id}` });
  }

  let r;
  if (acao === 'pronto') {
    const pronto = lerPronto(body, urlDoBlob);
    if ('erro' in pronto) {
      await auditar('growthMotorPedidoRecusado', `${id}: ${pronto.erro}`.slice(0, 200));
      return NextResponse.json(pronto, { status: 400 });
    }
    r = await respostaDoMotorNaPeca(id, 'pronto', { versao, pronto });
  } else {
    const erro = typeof body.erro === 'string' ? body.erro.slice(0, 300) : undefined;
    r = await respostaDoMotorNaPeca(id, acao, { versao, erro });
  }
  if (!r.ok) {
    await auditar('growthMotorPedidoRecusado', `${id}: ${r.erro}`.slice(0, 200));
    return NextResponse.json({ erro: r.erro }, { status: 409 });
  }
  await auditar(`growthMotorPedido_${acao}`, `${id} v${versao}`);
  const g = r.conteudo.geracao?.video;
  return NextResponse.json({ id, status: g?.status, versao: g?.versao, link: `/painel/conteudo/${id}` });
}
