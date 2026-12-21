// "Sugerir com IA": chama o Claude e guarda a sugestão por 1 dia para preencher o formulário
// (Nova peça ou "Completar com IA" num rascunho). Nada é gravado no calendário nem publicado aqui.
// Regras e instruções em sugerirLogica.ts. Custo: centavos por clique; com a busca na web, um pouco mais.
import Anthropic from '@anthropic-ai/sdk';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { config } from '../automacao/config';
import { kvGet, kvSet } from '../automacao/kv';
import { listarConteudo } from './conteudo';
import { SISTEMA, SugestaoIA, figurinhaNaSemana, montarMensagem, paraValores, type PedidoSugestao, type SugestaoPronta } from './sugerirLogica';

/** Modelo da sugestão. Troque por SOCIAL_IA_MODELO na Vercel (ex.: claude-haiku-5-5, mais barato). */
export const modeloSugestao = () => process.env.SOCIAL_IA_MODELO?.trim() || 'claude-opus-5-5';
export const iaSugestaoDisponivel = () => Boolean(config.whatsapp.ia.chave);

const CHAVE = (id: string) => `growth:conteudo:sugestao:${id}`;
const VALIDADE_S = 24 * 3600;
/** Buscas na web por clique (cada uma custa cerca de US$ 0,01 mais o texto lido). */
const MAX_BUSCAS = 4;
const FERRAMENTA = 'entregar_peca';

export type SugestaoSalva = SugestaoPronta & {
  em: number;
  modelo: string;
  tokens: { entrada: number; saida: number };
  buscas: number;
  /** Rascunho completado, quando veio da página da peça. */
  peca?: string;
};

type Resultado = { ok: true; id: string; titulo: string } | { ok: false; erro: string };

/** JSON Schema estrito (todo objeto fechado) para a ferramenta que entrega a peça. */
function esquemaEstrito(): Anthropic.Beta.Messages.BetaTool.InputSchema {
  const js = z.toJSONSchema(SugestaoIA) as Record<string, unknown>;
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

/** Links das páginas que a busca na web devolveu: só estes contam como fonte conferida. */
function paginasDaBusca(conteudo: Anthropic.Beta.Messages.BetaContentBlock[]): string[] {
  const urls: string[] = [];
  for (const b of conteudo) {
    if (b.type !== 'web_search_tool_result' || !Array.isArray(b.content)) continue;
    for (const r of b.content) if (r.type === 'web_search_result' && r.url) urls.push(r.url);
  }
  return urls;
}

export async function sugerirPeca(p: PedidoSugestao, agora = Date.now(), opcoes: { modelo?: string } = {}): Promise<Resultado> {
  if (!iaSugestaoDisponivel()) return { ok: false, erro: 'Aguardando integração: falta a chave da IA (ANTHROPIC_API_KEY) na Vercel.' };
  const pecas = await listarConteudo().catch(() => []);
  const modelo = opcoes.modelo || modeloSugestao();
  const client = new Anthropic({ apiKey: config.whatsapp.ia.chave, timeout: 100_000, maxRetries: 0 });
  const tools: Anthropic.Beta.Messages.BetaToolUnion[] = [
    {
      name: FERRAMENTA,
      description: 'Entrega a peça pronta para o dono revisar. Chame uma única vez, no fim.',
      input_schema: esquemaEstrito(),
      strict: true,
    },
  ];
  if (p.buscar) tools.unshift({ type: 'web_search_20260318', name: 'web_search', max_uses: MAX_BUSCAS, user_location: { type: 'approximate', country: 'BR', city: 'Rio de Janeiro', timezone: 'America/Sao_Paulo' } });

  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: 'user', content: montarMensagem(p, agora, pecas) }];
  const paginas: string[] = [];
  let entrada = 0;
  let saida = 0;
  let buscas = 0;
  let entregue: unknown;
  let pediuDeNovo = false;

  try {
    // Laço curto: retoma turno pausado da busca e insiste uma vez se a IA responder sem a ferramenta.
    for (let volta = 0; volta < 6 && entregue === undefined; volta++) {
      const r = await client.beta.messages.create({
        model: modelo,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: SISTEMA,
        tools,
        tool_choice: { type: 'auto' },
        messages,
        output_config: { effort: 'low' },
      });
      entrada += r.usage.input_tokens + (r.usage.cache_read_input_tokens || 0) + (r.usage.cache_creation_input_tokens || 0);
      saida += r.usage.output_tokens;
      buscas += r.usage.server_tool_use?.web_search_requests || 0;
      paginas.push(...paginasDaBusca(r.content));

      if (r.stop_reason === 'refusal') return { ok: false, erro: 'A IA não quis escrever esta peça. Mude a ideia ou o fato e tente de novo.' };
      if (r.stop_reason === 'max_tokens') return { ok: false, erro: 'A resposta da IA veio incompleta. Tente de novo.' };

      const chamada = r.content.find((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === 'tool_use' && b.name === FERRAMENTA);
      if (chamada) {
        entregue = chamada.input;
        break;
      }
      messages.push({ role: 'assistant', content: r.content });
      if (r.stop_reason === 'pause_turn') continue;
      if (pediuDeNovo) break;
      pediuDeNovo = true;
      messages.push({ role: 'user', content: `Entregue agora a peça chamando a ferramenta ${FERRAMENTA}.` });
    }
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionTimeoutError) return { ok: false, erro: 'A IA demorou demais para responder. Tente de novo.' };
    if (e instanceof Anthropic.RateLimitError) return { ok: false, erro: 'Muitos pedidos à IA agora. Espere um minuto e tente de novo.' };
    if (e instanceof Anthropic.APIError) return { ok: false, erro: `A IA não respondeu (${e.status ?? 'erro'}). Tente de novo.` };
    throw e;
  }

  const lida = SugestaoIA.safeParse(entregue);
  if (!lida.success) return { ok: false, erro: 'A resposta da IA veio incompleta. Tente de novo.' };

  const pronta = paraValores(lida.data, p, agora, paginas, figurinhaNaSemana(pecas, agora, p.rascunho?.id));
  const id = randomBytes(6).toString('hex');
  const salva: SugestaoSalva = { ...pronta, em: agora, modelo, tokens: { entrada, saida }, buscas, peca: p.rascunho?.id };
  await kvSet(CHAVE(id), salva, VALIDADE_S);
  return { ok: true, id, titulo: pronta.valores.titulo || '' };
}

export async function lerSugestao(id: string): Promise<SugestaoSalva | null> {
  if (!/^[0-9a-f]{12}$/.test(id)) return null;
  return kvGet<SugestaoSalva>(CHAVE(id)).catch(() => null);
}
