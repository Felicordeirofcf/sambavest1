// Planilha (CSV) das peças de um período, para agendar no Planner do Business Suite.
// Só com login do painel. Arquivadas ficam de fora.
import { exigirLogin } from '../../../../lib/painel/auth';
import { listarConteudo } from '../../../../lib/growth/conteudo';
import { paraCsv, porDia } from '../../../../lib/growth/conteudoLogica';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  await exigirLogin();
  const u = new URL(request.url);
  const de = u.searchParams.get('de') || '';
  const dias = Math.min(62, Math.max(1, Number(u.searchParams.get('dias')) || 7));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(de)) return new Response('Período inválido', { status: 400 });
  const inicio = Date.parse(`${de}T00:00:00-03:00`);
  const itens = porDia(await listarConteudo(), inicio, dias).flatMap((d) => d.itens);
  return new Response(paraCsv(itens), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="conteudo-${de}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
