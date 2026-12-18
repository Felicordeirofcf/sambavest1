// Tela gerada de uma peça do calendário (PNG 1080x1350; stories 1080x1920, só prévia). Pública para a Meta conseguir buscar na hora
// de publicar, mas só com a assinatura certa (lib/growth/midiaAssinatura.ts): sem ela, 404.
import { senhaPainel } from '../../../../../../lib/painel/auth';
import { lerPecaSemSincronizar } from '../../../../../../lib/growth/conteudo';
import { conferirTela } from '../../../../../../lib/growth/midiaAssinatura';
import { planejarTelas } from '../../../../../../lib/growth/telasLogica';
import { desenharStory, desenharTela } from '../../../../../../lib/growth/telasDesenho';
import { identidadeDaEscola } from '../../../../../../lib/growth/escolas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const nada = () => new Response('Não encontrado', { status: 404, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n: nTexto } = await params;
  const url = new URL(request.url);
  const n = Number(nTexto);
  const marca = Number(url.searchParams.get('t'));
  const assinatura = url.searchParams.get('s') || '';
  const segredo = senhaPainel();
  if (!segredo || !Number.isInteger(n) || n < 1 || !Number.isFinite(marca) || !/^[a-f0-9]{32}$/.test(assinatura)) return nada();
  if (!conferirTela(segredo, id, n, marca, assinatura)) return nada();

  const peca = await lerPecaSemSincronizar(id).catch(() => null);
  // Peça editada depois da assinatura: o endereço antigo não vale mais
  if (!peca || peca.atualizadoEm !== marca) return nada();
  const plano = planejarTelas(peca);
  const tela = plano.telas[n - 1];
  if (!tela) return nada();
  try {
    if (peca.formato === 'stories') return await desenharStory(tela, { fonte: plano.fonte, ultima: n === plano.telas.length });
    const identidade = await identidadeDaEscola(peca.escola).catch(() => undefined);
    return await desenharTela(tela, { n, total: plano.telas.length, fonte: plano.fonte, identidade });
  } catch (e) {
    console.error('[midia] falha ao desenhar tela', id, n, e);
    return new Response('Falha ao gerar a imagem', { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
