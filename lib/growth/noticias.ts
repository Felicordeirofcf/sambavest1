// Busca automática de notícias: chama o Claude com a busca na web limitada aos veículos aceitos,
// confere cada notícia (noticiasLogica.ts) e cria os rascunhos. Cada rascunho já vai para a fila do
// motor (vídeo de texto com trilha) e marca as imagens. Nada é enviado, aprovado nem publicado aqui.
// Por enquanto só roda na cópia de testes (pedido do Felipe em 18/12: produção só com o sim dele).
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { config } from '../automacao/config';
import { adquirirTrava, dentroDoLimite, kvGet, kvSet, liberarTrava } from '../automacao/kv';
import { anotarNaPeca, criarPecaUnica, listarConteudo, pedirImagemDaPeca, pedirVideoDaPeca } from './conteudo';
import { listarEscolas } from './escolas';
import {
  FONTES_NOTICIAS,
  MAX_BUSCAS_NOTICIAS,
  NoticiasIA,
  SISTEMA_NOTICIAS,
  cobertasDe,
  conferirNoticia,
  cortarNaFrase,
  ignoradasConferidas,
  montarMensagemNoticias,
  type PaginaBusca,
  type RodadaNoticias,
} from './noticiasLogica';
import { modeloSugestao } from './sugerirIA';

/** Modelo da busca de notícias. NOTICIAS_IA_MODELO troca só esta busca; sem ela, segue o das sugestões. */
export const modeloNoticias = () => process.env.NOTICIAS_IA_MODELO?.trim() || modeloSugestao();
/** O Haiku não tem troca automática de modelo quando recusa; os outros têm. */
const temFallback = (m: string) => !m.startsWith('claude-haiku');

const K_RODADAS = 'growth:noticias:rodadas';
const K_TRAVA = 'growth:noticias:trava';
const K_LIMITE = 'growth:noticias:limite';
/** Rodadas por dia, para o gasto com a IA ficar baixo e previsível. */
export const RODADAS_POR_DIA = 4;
const FERRAMENTA = 'entregar_noticias';

/** Só roda quando ele aperta o botão no painel: não há busca agendada. */
export const buscaDeNoticiasLiberada = () => true;

function esquemaEstrito(): Anthropic.Beta.Messages.BetaTool.InputSchema {
  const js = z.toJSONSchema(NoticiasIA) as Record<string, unknown>;
  delete js.$schema;
  const fechar = (n: unknown): void => {
    if (!n || typeof n !== 'object') return;
    const o = n as Record<string, unknown>;
    if (o.type === 'object') o.additionalProperties = false;
    for (const v of Object.values(o)) {
      if (Array.isArray(v)) v.forEach(fechar);
      else fechar(v);
    }
  };
  fechar(js);
  return js as Anthropic.Beta.Messages.BetaTool.InputSchema;
}

function paginasDaBusca(conteudo: Anthropic.Beta.Messages.BetaContentBlock[]): PaginaBusca[] {
  const r: PaginaBusca[] = [];
  for (const b of conteudo) {
    if (b.type !== 'web_search_tool_result' || !Array.isArray(b.content)) continue;
    for (const x of b.content) if (x.type === 'web_search_result' && x.url) r.push({ url: x.url, idade: x.page_age || undefined });
  }
  return r;
}

export async function listarRodadas(): Promise<RodadaNoticias[]> {
  return (await kvGet<RodadaNoticias[]>(K_RODADAS).catch(() => null)) || [];
}

async function guardar(r: RodadaNoticias) {
  const lista = await listarRodadas();
  await kvSet(K_RODADAS, [r, ...lista].slice(0, 30));
}

export type ResultadoBusca = { ok: true; rodada: RodadaNoticias } | { ok: false; erro: string };

export async function buscarNoticias(agora = Date.now()): Promise<ResultadoBusca> {
  if (!buscaDeNoticiasLiberada()) return { ok: false, erro: 'A busca automática de notícias ainda está só na cópia de testes.' };
  if (!config.whatsapp.ia.chave) return { ok: false, erro: 'Aguardando integração: falta a chave da IA (ANTHROPIC_API_KEY) nesta cópia.' };
  if (!(await dentroDoLimite(K_LIMITE, RODADAS_POR_DIA, 24 * 3600))) return { ok: false, erro: `Limite de ${RODADAS_POR_DIA} buscas por dia. Tente amanhã.` };
  if (!(await adquirirTrava(K_TRAVA, 300))) return { ok: false, erro: 'Já tem uma busca rodando. Espere uns minutos.' };

  const modelo = modeloNoticias();
  const rodada: RodadaNoticias = { em: agora, modelo, tokens: { entrada: 0, saida: 0 }, buscas: 0, criadas: [], descartadas: [] };
  try {
    const [pecas, escolas] = await Promise.all([listarConteudo(), listarEscolas()]);
    const client = new Anthropic({ apiKey: config.whatsapp.ia.chave, timeout: 240_000, maxRetries: 0 });
    const tools: Anthropic.Beta.Messages.BetaToolUnion[] = [
      {
        type: 'web_search_20260318',
        name: 'web_search',
        max_uses: MAX_BUSCAS_NOTICIAS,
        allowed_domains: [...FONTES_NOTICIAS],
        user_location: { type: 'approximate', country: 'BR', city: 'Rio de Janeiro', timezone: 'America/Sao_Paulo' },
      },
      { name: FERRAMENTA, description: 'Entrega as peças de notícia. Chame uma única vez, no fim.', input_schema: esquemaEstrito(), strict: true },
    ];
    const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: 'user', content: montarMensagemNoticias(agora, pecas) }];
    const paginas: PaginaBusca[] = [];
    let entregue: unknown;
    let insistiu = false;

    for (let volta = 0; volta < 6 && entregue === undefined; volta++) {
      const r = await client.beta.messages.create({
        model: modelo,
        max_tokens: 16000,
        ...(temFallback(modelo) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
        system: SISTEMA_NOTICIAS,
        tools,
        tool_choice: { type: 'auto' },
        messages,
        output_config: { effort: 'low' },
      });
      rodada.tokens.entrada += r.usage.input_tokens + (r.usage.cache_read_input_tokens || 0) + (r.usage.cache_creation_input_tokens || 0);
      rodada.tokens.saida += r.usage.output_tokens;
      rodada.buscas += r.usage.server_tool_use?.web_search_requests || 0;
      paginas.push(...paginasDaBusca(r.content));
      if (r.stop_reason === 'refusal') throw new Error('A IA recusou a busca.');
      if (r.stop_reason === 'max_tokens') throw new Error('A resposta da IA veio incompleta.');
      const chamada = r.content.find((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === 'tool_use' && b.name === FERRAMENTA);
      if (chamada) {
        entregue = chamada.input;
        break;
      }
      messages.push({ role: 'assistant', content: r.content });
      if (r.stop_reason === 'pause_turn') continue;
      if (insistiu) break;
      insistiu = true;
      messages.push({ role: 'user', content: `Entregue agora chamando a ferramenta ${FERRAMENTA}.` });
    }

    const lida = NoticiasIA.safeParse(entregue);
    if (!lida.success) throw new Error('A resposta da IA veio incompleta.');
    rodada.ignoradas = ignoradasConferidas(lida.data.ignoradas, paginas);
    if (!lida.data.noticias.length) rodada.semNoticia = cortarNaFrase(lida.data.sem_noticia_motivo || '', 600) || 'A IA não achou notícia recente e confiável.';

    const jaCobertas = cobertasDe(pecas);
    for (const n of lida.data.noticias.slice(0, 3)) {
      const c = conferirNoticia(n, { agora, paginas, jaCobertas, escolas });
      if (!c.ok) {
        rodada.descartadas.push({ titulo: c.titulo, motivo: c.motivo });
        continue;
      }
      const criada = await criarPecaUnica(c.peca);
      if (!criada.ok) {
        rodada.descartadas.push({ titulo: c.peca.titulo, motivo: criada.erro });
        continue;
      }
      if (criada.jaExistia) {
        rodada.descartadas.push({ titulo: c.peca.titulo, motivo: 'já virou peça antes' });
        continue;
      }
      jaCobertas.add(c.peca.chave);
      const id = criada.conteudo.id;
      // Vídeo na fila do motor e imagens marcadas: chega pronta para ele ver e aprovar.
      await pedirVideoDaPeca(id).catch(() => undefined);
      await pedirImagemDaPeca(id).catch(() => undefined);
      rodada.criadas.push({ id, titulo: c.peca.titulo });
      await anotarNaPeca(id, c.avisos.length ? `Notícia automática. Conferir antes de aprovar: ${c.avisos.join(' ')}` : 'Notícia automática: fonte e data conferidas.').catch(() => undefined);
    }
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionTimeoutError) rodada.erro = 'A IA demorou demais para responder.';
    else if (e instanceof Anthropic.RateLimitError) rodada.erro = 'Muitos pedidos à IA agora.';
    else if (e instanceof Anthropic.APIError) rodada.erro = `A IA não respondeu (${e.status ?? 'erro'}).`;
    else rodada.erro = e instanceof Error ? e.message.slice(0, 200) : 'Erro na busca.';
  } finally {
    await liberarTrava(K_TRAVA).catch(() => undefined);
  }
  await guardar(rodada).catch(() => undefined);
  if (rodada.erro && !rodada.criadas.length) return { ok: false, erro: rodada.erro };
  return { ok: true, rodada };
}
