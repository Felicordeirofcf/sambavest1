// Recebe as mensagens da Evolution API (WhatsApp pelo QR Code) e grava no histórico/CRM.
//
// Configurado sozinho pelo painel (/painel/whatsapp → "Configurar recebimento"):
//   URL: https://SEU-SITE/api/webhooks/evolution?token=<EVOLUTION_WEBHOOK_TOKEN>
//   Evento: MESSAGES_UPSERT
// Mensagem do cliente: segue o mesmo caminho da API oficial (processarMensagem): grava no CRM,
// avisa o dono e, com WHATSAPP_IA=true, a IA responde (envio pela própria Evolution).
// Mensagem sua pelo celular: grava e silencia a IA nessa conversa (uma pessoa assumiu).
import crypto from 'node:crypto';
import { after, NextResponse } from 'next/server';
import { ehSaidaDoRobo, processarMensagem } from '../../../../lib/automacao/atendimento';
import { config } from '../../../../lib/automacao/config';
import { alterarConversa } from '../../../../lib/automacao/conversas';
import { MensagemEvolution, motivoSemTelefone, registrarDiag, telefoneDaMensagem, textoEvolution } from '../../../../lib/automacao/evolution';
import { adquirirTrava } from '../../../../lib/automacao/kv';
import { mensagemDeAnuncio } from '../../../../lib/automacao/triagem';

/** Caractere invisível que o disparo de campanha acrescenta no fim da legenda. */
const MARCA_DISPARO = '\u200c';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function tokenValido(recebido: string | null): boolean {
  const esperado = config.evolution.webhookToken;
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

type CorpoEvolution = { event?: string; instance?: string; data?: MensagemEvolution | MensagemEvolution[] | { messages?: MensagemEvolution[] } };

export async function POST(request: Request) {
  if (!tokenValido(new URL(request.url).searchParams.get('token'))) {
    // Registra no máximo 1 por minuto (qualquer um pode bater nesta URL)
    if (await adquirirTrava('evo:diag:401', 60)) await registrarDiag('recusada: senha (token) do webhook não confere com EVOLUTION_WEBHOOK_TOKEN');
    return NextResponse.json({ ok: false, error: 'não autorizado' }, { status: 401 });
  }
  let corpo: CorpoEvolution;
  try {
    corpo = await request.json();
  } catch {
    await registrarDiag('recusada: corpo não é JSON');
    return NextResponse.json({ ok: false, error: 'json inválido' }, { status: 400 });
  }

  const evento = String(corpo.event || '').toLowerCase().replace(/_/g, '.');
  if (evento !== 'messages.upsert') {
    await registrarDiag(`ignorada: evento ${corpo.event || 'sem nome'}`);
    return NextResponse.json({ ok: true, ignorado: corpo.event || 'sem evento' });
  }
  if (corpo.instance && corpo.instance !== config.evolution.instancia) {
    await registrarDiag(`ignorada: veio da instância "${String(corpo.instance).slice(0, 40)}", o site usa "${config.evolution.instancia}"`);
    return NextResponse.json({ ok: true, ignorado: 'outra instância' });
  }

  const d = corpo.data;
  const lista: MensagemEvolution[] = Array.isArray(d) ? d : d && 'messages' in d && Array.isArray(d.messages) ? d.messages : d ? [d as MensagemEvolution] : [];

  if (!lista.length) await registrarDiag('ignorada: evento sem mensagens no formato esperado');
  const doCliente: { m: MensagemEvolution; numero: string; texto: string; id: string }[] = [];
  let gravadas = 0;
  for (const m of lista) {
    const numero = telefoneDaMensagem(m);
    const texto = textoEvolution(m);
    const id = m.key?.id;
    if (!numero || !texto || !id) {
      await registrarDiag(`ignorada: ${!numero ? motivoSemTelefone(m) : !texto ? 'sem texto (reação/sistema)' : 'sem ID'}`);
      continue;
    }
    await registrarDiag(m.key?.fromMe ? 'recebida: enviada pela loja' : 'recebida: mensagem de cliente');

    if (!m.key?.fromMe) {
      // A trava contra repetição fica dentro de processarMensagem
      doCliente.push({ m, numero, texto, id });
      continue;
    }

    // A Evolution pode reenviar o mesmo evento
    if (!(await adquirirTrava(`wa:msg:${id}`, 3 * 86_400))) continue;
    // Resposta que o robô/IA acabou de mandar: ele mesmo registra na conversa
    if (await ehSaidaDoRobo(numero, texto)) continue;
    const em = Number(m.messageTimestamp) * 1000 || Date.now();
    // Disparo de campanha (script na Evolution): marcado com um caractere invisível no fim.
    // Não é uma pessoa respondendo, então NÃO pode calar a IA — senão a lista inteira
    // fica sem atendimento justamente quando os clientes respondem à campanha.
    const ehDisparo = texto.includes(MARCA_DISPARO);
    const limpo = texto.split(MARCA_DISPARO).join('');
    await alterarConversa(numero, (c) => {
      if (c.mensagens.some((x) => x.id === id)) return;
      c.numero = c.numero || numero;
      c.mensagens.push({ id, de: 'loja', texto: ehDisparo ? `${limpo} (campanha)` : `${limpo} (pelo celular)`, em });
      c.naoLidas = 0;
      // Uma pessoa respondeu pelo celular: a IA fica quieta nesta conversa por um tempo
      // Uma pessoa respondeu pelo celular: a conversa passa a ser dela até alguém
      // devolver para a IA no painel. O disparo de campanha não conta.
      if (!ehDisparo) {
        c.humanoAte = Date.now() + config.whatsapp.respostas.silencioHoras * 3_600_000;
        c.soHumano = true;
        c.aguardaPessoa = undefined;
      }
    });
    gravadas++;
  }

  // A IA pode levar alguns segundos: responde 200 já e processa depois (a Evolution não reenvia à toa).
  if (doCliente.length) {
    // Em paralelo: duas mensagens seguidas do mesmo cliente no mesmo lote precisam estar as
    // duas gravadas durante a espera de processarMensagem, para só a última responder (juntas).
    after(async () => {
      await Promise.all(doCliente.map(async ({ m, numero, texto, id }) => {
        try {
          const msg = (m.message || {}) as Record<string, unknown>;
          const ehTexto = typeof msg.conversation === 'string' || Boolean(msg.extendedTextMessage);
          const r = await processarMensagem(
            { id, from: numero, timestamp: String(m.messageTimestamp || ''), type: ehTexto ? 'text' : m.messageType || 'midia' },
            m.pushName,
            { texto, ehTexto, anuncio: mensagemDeAnuncio(m.message) }
          );
          console.log('[evolution] mensagem', JSON.stringify(r));
        } catch (e) {
          console.error('[evolution] erro ao processar mensagem', id, (e as Error).message);
        }
      }));
    });
  }
  return NextResponse.json({ ok: true, gravadas, clientes: doCliente.length });
}
