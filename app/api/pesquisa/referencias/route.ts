// Pesquisa de referências (só na prévia da Vercel, nunca em produção): lê, pela conexão Meta do painel,
// os posts públicos da @sambavest e de perfis de carnaval (Business Discovery) com curtidas e comentários.
// Só leitura: não grava nada no KV, não publica, não responde ninguém.
import { NextResponse } from 'next/server';
import { credenciais, VERSAO_GRAPH } from '@/lib/growth/metaConexao';
import { lerSugestao, sugerirPeca } from '@/lib/growth/sugerirIA';
import type { Formato } from '@/lib/growth/conteudoLogica';
import { rotinaRascunhosSemana } from '@/lib/growth/rascunhosSemana';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const CAMPOS_MIDIA = 'id,caption,media_type,media_product_type,timestamp,like_count,comments_count,permalink,media_url,thumbnail_url';

async function graph(caminho: string, params: Record<string, string>) {
  const u = new URL(`https://graph.facebook.com/${VERSAO_GRAPH}/${caminho}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const res = await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(25_000) });
  const j = await res.json().catch(() => null);
  if (!res.ok || !j || j.error) throw new Error(j?.error?.message || `HTTP ${res.status}`);
  return j;
}

export async function GET(req: Request) {
  if (process.env.VERCEL_ENV !== 'preview') return NextResponse.json({ erro: 'Só na prévia.' }, { status: 404 });
  const url0 = new URL(req.url);
  // Exemplo da IA com o padrão novo de vídeo (só na prévia): gera a sugestão, não cria peça.
  // Agente de rascunhos em modo seco (só prévia): gera as sugestões da semana pedida e devolve, sem criar peça.
  // Lista só de leitura das peças desta semana (prévia): título, formato, status, horário, vídeo.
  if (url0.searchParams.get('semana_atual') === '1') {
    const { listarConteudo } = await import('@/lib/growth/conteudo');
    const { inicioDaSemana } = await import('@/lib/growth/conteudoLogica');
    const ini = inicioDaSemana(Date.now());
    const lista = (await listarConteudo())
      .filter((c) => c.quando && c.quando >= ini && c.quando < ini + 7 * 86_400_000)
      .sort((a, b) => (a.quando || 0) - (b.quando || 0))
      .map((c) => ({ id: c.id, titulo: c.titulo, formato: c.formato, status: c.status, quando: new Date(c.quando!).toISOString(), modalidade: c.producao?.modalidade, video: c.geracao?.video, roteiro: c.roteiro.slice(0, 2) }));
    return NextResponse.json(lista);
  }
  const semanaSeca = url0.searchParams.get('rascunhos_seco');
  if (semanaSeca && /^\d{4}-\d{2}-\d{2}$/.test(semanaSeca)) {
    const r = await rotinaRascunhosSemana({ prazo: Date.now() + 270_000, seco: true, semana: Date.parse(`${semanaSeca}T00:00:00-03:00`), max: Number(url0.searchParams.get('max') || 2) });
    return NextResponse.json(r);
  }
  const exemplo = url0.searchParams.get('exemplo');
  if (exemplo === 'reel' || exemplo === 'stories') {
    const r = await sugerirPeca({
      formato: exemplo as Formato,
      pilar: 'noticia',
      escola: url0.searchParams.get('escola') || '',
      produto: '',
      ideia: url0.searchParams.get('ideia') || '',
      fato: '',
      buscar: url0.searchParams.get('buscar') !== '0',
    });
    if (!r.ok) return NextResponse.json(r, { status: 502 });
    return NextResponse.json(await lerSugestao(r.id));
  }
  const cred = await credenciais();
  if (!cred?.igId) return NextResponse.json({ erro: 'Sem conexão Meta com Instagram.' }, { status: 503 });
  const url = new URL(req.url);
  const contas = (url.searchParams.get('contas') || '').split(',').map((s) => s.trim().replace(/^@/, '')).filter((s) => /^[a-z0-9._]{2,40}$/i.test(s)).slice(0, 12);
  const limite = String(Math.min(Number(url.searchParams.get('limite') || 50), 100));
  const saida: Record<string, unknown> = {};
  if (url.searchParams.get('propria') === '1') {
    try {
      const perfil = await graph(cred.igId, { fields: 'username,followers_count,media_count', access_token: cred.token });
      const lista: unknown[] = [];
      let pagina = await graph(`${cred.igId}/media`, { fields: CAMPOS_MIDIA, limit: '100', access_token: cred.token });
      lista.push(...(pagina.data || []));
      for (let i = 0; i < 2 && pagina.paging?.next && lista.length < Number(url.searchParams.get('maxPropria') || 300); i++) {
        const r = await fetch(pagina.paging.next, { cache: 'no-store', signal: AbortSignal.timeout(25_000) });
        pagina = await r.json();
        if (pagina.error) break;
        lista.push(...(pagina.data || []));
      }
      saida.propria = { perfil, midias: lista };
    } catch (e) {
      saida.propria = { erro: (e as Error).message };
    }
  }
  for (const c of contas) {
    try {
      const r = await graph(cred.igId, {
        fields: `business_discovery.username(${c}){username,name,followers_count,media_count,media.limit(${limite}){${CAMPOS_MIDIA}}}`,
        access_token: cred.token,
      });
      saida[c] = r.business_discovery;
    } catch (e) {
      saida[c] = { erro: (e as Error).message };
    }
  }
  return NextResponse.json(saida);
}
