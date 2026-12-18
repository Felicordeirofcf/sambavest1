// Resposta sugerida pela IA para um comentário da Central social. Guarda a sugestão por 7 dias,
// para a tela abrir com ela já na caixa. Só sugere: enviar é sempre o Felipe, apertando Enviar.
// Sem busca na web (fato só o que está no comentário e no post). Custo: centavos por clique.
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { config } from '../automacao/config';
import { kvMGet, kvSet } from '../automacao/kv';
import { modeloSugestao } from './sugerirIA';
import { RespostaIA, SISTEMA_RESPOSTA, limparSugestao, montarPedidoResposta, type ComentarioParaIA } from './respostaLogica';

export const iaRespostaDisponivel = () => Boolean(config.whatsapp.ia.chave);

const CHAVE = (id: string) => `growth:social:sugestao:${id}`;
const VALIDADE_S = 7 * 24 * 3600;
const FERRAMENTA = 'entregar_resposta';

export type SugestaoResposta = RespostaIA & { em: number; modelo: string };

function esquema(): Anthropic.Tool.InputSchema {
  const js = z.toJSONSchema(RespostaIA) as Record<string, unknown>;
  delete js.$schema;
  js.additionalProperties = false;
  return js as Anthropic.Tool.InputSchema;
}

export async function sugerirResposta(c: ComentarioParaIA, agora = Date.now()): Promise<{ ok: true; sugestao: SugestaoResposta } | { ok: false; erro: string }> {
  if (!iaRespostaDisponivel()) return { ok: false, erro: 'Aguardando integração: falta a chave da IA (ANTHROPIC_API_KEY) na Vercel.' };
  const modelo = modeloSugestao();
  const client = new Anthropic({ apiKey: config.whatsapp.ia.chave, timeout: 50_000, maxRetries: 1 });
  let entregue: unknown;
  try {
    const r = await client.messages.create({
      model: modelo,
      max_tokens: 2000,
      system: SISTEMA_RESPOSTA,
      tools: [{ name: FERRAMENTA, description: 'Entrega a resposta sugerida para o dono revisar.', input_schema: esquema(), strict: true }],
      tool_choice: { type: 'tool', name: FERRAMENTA },
      messages: [{ role: 'user', content: montarPedidoResposta(c) }],
    });
    if (r.stop_reason === 'refusal') return { ok: false, erro: 'A IA não quis sugerir resposta para este comentário. Escreva a sua.' };
    entregue = r.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === FERRAMENTA)?.input;
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionTimeoutError) return { ok: false, erro: 'A IA demorou demais. Tente de novo.' };
    if (e instanceof Anthropic.RateLimitError) return { ok: false, erro: 'Muitos pedidos à IA agora. Espere um minuto e tente de novo.' };
    if (e instanceof Anthropic.APIError) return { ok: false, erro: `A IA não respondeu (${e.status ?? 'erro'}). Tente de novo.` };
    throw e;
  }
  const lida = RespostaIA.safeParse(entregue);
  if (!lida.success) return { ok: false, erro: 'A resposta da IA veio incompleta. Tente de novo.' };
  const sugestao: SugestaoResposta = { ...limparSugestao(lida.data), em: agora, modelo };
  await kvSet(CHAVE(c.id), sugestao, VALIDADE_S).catch(() => undefined);
  return { ok: true, sugestao };
}

/** Sugestões já feitas para estes comentários (para a tela abrir com elas). Falha vira vazio. */
export async function sugestoesSalvas(ids: string[]): Promise<Record<string, SugestaoResposta>> {
  const lista = ids.filter((id) => /^[0-9_]{3,80}$/.test(id)).slice(0, 80);
  if (!lista.length) return {};
  const valores = await kvMGet<SugestaoResposta>(lista.map(CHAVE)).catch(() => [] as (SugestaoResposta | null)[]);
  const out: Record<string, SugestaoResposta> = {};
  lista.forEach((id, i) => {
    const v = valores[i];
    if (v && typeof v.resposta === 'string') out[id] = v;
  });
  return out;
}
