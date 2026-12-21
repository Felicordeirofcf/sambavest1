// Agente de Conteúdo: cria os rascunhos da semana seguinte no domingo (rota /api/cron/rascunhos, chamada
// pelo GitHub Actions a cada 30 min). Regras em rascunhosSemanaLogica.ts.
// Travas: AGENTE_RASCUNHOS=true na Vercel, só domingo das 8h em diante, no máximo 3 por rodada e 25 por
// semana, uma rodada por vez. Só RASCUNHO: nada vai para aprovação, nada é aprovado nem publicado.
import { adquirirTrava, kvGet, kvSet, liberarTrava } from '../automacao/kv';
import { criarPecaUnica, listarConteudo } from './conteudo';
import { chaveDaVaga, ideiaDaVaga, MAX_POR_RODADA, quandoDaVaga, semanaAlvo, vagasVazias, type Vaga } from './rascunhosSemanaLogica';
import { lerSugestao, sugerirPeca } from './sugerirIA';

export const modeloRascunhos = () => process.env.AGENTE_RASCUNHOS_MODELO?.trim() || 'claude-sonnet-5-5';
export const rascunhosLigado = () => process.env.AGENTE_RASCUNHOS === 'true';

const K_RODADAS = 'growth:agente:rascunhos:rodadas';
const TRAVA = 'growth:agente:rascunhos';

type Item = { vaga: Vaga; quando: number; ok: boolean; titulo?: string; id?: string; erro?: string; tokens?: { entrada: number; saida: number }; buscas?: number; valores?: unknown; avisos?: string[] };
export type Rodada = { em: number; semana?: number; modelo: string; seco: boolean; itens: Item[]; pulada?: string; restam?: number };

/**
 * Uma rodada. `seco` = só gera as sugestões e devolve (prévia/teste), sem criar peça.
 * `semana` (segunda 00:00 SP em ms) força a semana; sem ela vale a regra do domingo.
 */
export async function rotinaRascunhosSemana(o: { prazo: number; seco?: boolean; semana?: number; max?: number; agora?: number } = { prazo: Date.now() + 240_000 }): Promise<Rodada> {
  const agora = o.agora ?? Date.now();
  const modelo = modeloRascunhos();
  const seco = !!o.seco;
  const base: Rodada = { em: agora, modelo, seco, itens: [] };
  if (!seco && !rascunhosLigado()) return { ...base, pulada: 'AGENTE_RASCUNHOS desligado' };
  const semana = o.semana ?? semanaAlvo(agora);
  if (semana == null) return { ...base, pulada: 'só no domingo, das 8h em diante' };
  if (!(await adquirirTrava(TRAVA, 290))) return { ...base, semana, pulada: 'outra rodada em andamento' };
  try {
    const pecas = await listarConteudo();
    const vazias = vagasVazias(semana, pecas);
    const max = Math.min(o.max ?? MAX_POR_RODADA, MAX_POR_RODADA);
    const itens: Item[] = [];
    for (const vaga of vazias.slice(0, max)) {
      // Cada sugestão leva de 20 a 70 s: só começa outra com folga no relógio.
      if (o.prazo - Date.now() < 90_000) break;
      const quando = quandoDaVaga(semana, vaga);
      const r = await sugerirPeca(
        { formato: vaga.formato, pilar: 'auto', escola: '', produto: '', ideia: ideiaDaVaga(semana, vaga), fato: '', buscar: vaga.formato !== 'canal' },
        Date.now(),
        { modelo }
      );
      if (!r.ok) {
        itens.push({ vaga, quando, ok: false, erro: r.erro });
        continue;
      }
      const s = await lerSugestao(r.id);
      if (!s) {
        itens.push({ vaga, quando, ok: false, erro: 'sugestão não encontrada' });
        continue;
      }
      const v = s.valores;
      const info = { tokens: s.tokens, buscas: s.buscas, avisos: s.avisos };
      if (seco) {
        itens.push({ vaga, quando, ok: true, titulo: v.titulo, valores: v, ...info });
        continue;
      }
      const c = await criarPecaUnica({
        chave: chaveDaVaga(semana, vaga),
        titulo: v.titulo || 'Peça do agente de Conteúdo',
        formato: vaga.formato,
        plataformas: v.plataformas?.length ? v.plataformas : vaga.formato === 'canal' ? ['canal'] : ['instagram', 'facebook'],
        pilar: v.pilar || 'noticia',
        quadro: v.quadro,
        escola: v.escola,
        produto: v.produto,
        legenda: v.legenda,
        hashtags: v.hashtags,
        roteiro: v.roteiro,
        telas: v.telas,
        midias: v.midias,
        fontes: v.fontes,
        quando,
        origem: 'painel',
        revisao: ['Criada pelo agente de Conteúdo: confira antes de enviar para aprovação.', ...s.avisos].slice(0, 15),
      });
      itens.push(c.ok ? { vaga, quando, ok: true, titulo: c.conteudo.titulo, id: c.conteudo.id, ...info } : { vaga, quando, ok: false, erro: c.erro });
    }
    const rodada: Rodada = { ...base, semana, itens, restam: Math.max(0, vazias.length - itens.filter((i) => i.ok).length) };
    if (!seco) {
      const antigas = (await kvGet<Rodada[]>(K_RODADAS).catch(() => null)) || [];
      const leve = { ...rodada, itens: rodada.itens.map(({ valores: _v, ...i }) => (void _v, i)) };
      await kvSet(K_RODADAS, [leve, ...antigas].slice(0, 30)).catch(() => undefined);
    }
    return rodada;
  } finally {
    await liberarTrava(TRAVA).catch(() => undefined);
  }
}

export const ultimasRodadas = async () => (await kvGet<Rodada[]>(K_RODADAS).catch(() => null)) || [];
