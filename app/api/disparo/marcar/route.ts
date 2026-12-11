import { NextRequest, NextResponse } from 'next/server';
import { config } from '../../../../lib/automacao/config';
import { marcarSaidaDoRobo } from '../../../../lib/automacao/atendimento';

export const dynamic = 'force-dynamic';

/**
 * Avisa a loja que o disparo de campanha vai mandar este texto para este número.
 *
 * O script da campanha digita no WhatsApp Web pelo Playwright, fora do sistema. Sem este
 * aviso, o eco "fromMe" que volta pelo webhook parece uma pessoa assumindo a conversa: o
 * atendimento grava humanoAte e a IA fica muda por WHATSAPP_HUMANO_SILENCIO_HORAS — ou
 * seja, a campanha desligava a IA em cada lead que ela mesma criava.
 *
 * Chamar SEMPRE imediatamente antes de digitar, com o texto exatamente como vai ser
 * enviado: a marca é por número + hash do texto.
 *
 * POST /api/disparo/marcar
 *   header: x-sv-token: <EVOLUTION_WEBHOOK_TOKEN>
 *   body:   { "numero": "5521999999999", "texto": "Oi Fulano, ..." }
 */
export async function POST(request: NextRequest) {
  const token = config.evolution.webhookToken;
  if (!token || request.headers.get('x-sv-token') !== token) {
    return NextResponse.json({ erro: 'token inválido' }, { status: 401 });
  }
  // Envio em massa pausado (restrição no número): avisa o script da campanha para parar.
  if (config.whatsapp.pausaEmMassa) {
    return NextResponse.json({ erro: 'disparo pausado: envio em massa desligado (WHATSAPP_PAUSA_EM_MASSA)', pausado: true }, { status: 423 });
  }
  let corpo: { numero?: unknown; texto?: unknown };
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erro: 'json inválido' }, { status: 400 });
  }
  const numero = String(corpo?.numero || '').replace(/\D/g, '');
  const texto = String(corpo?.texto || '');
  if (numero.length < 10 || numero.length > 15 || !texto.trim() || texto.length > 4000) {
    return NextResponse.json({ erro: 'numero ou texto inválido' }, { status: 400 });
  }
  try {
    await marcarSaidaDoRobo(numero, texto);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error)?.message || 'falha ao marcar' }, { status: 500 });
  }
}
