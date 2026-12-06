import { NextRequest, NextResponse } from 'next/server';
import { config } from '../../../../lib/automacao/config';
import { listarPedidos } from '../../../../lib/automacao/woocommerce';

export const dynamic = 'force-dynamic';

/**
 * Telefones que o disparo de campanha NÃO deve procurar: quem já comprou e quem tem
 * pedido em aberto. Sem isto a campanha oferece a camisa para quem acabou de comprá-la,
 * e manda promoção para quem está com um Pix pendente, em vez de cobrar o Pix.
 *
 * Responde só os últimos 8 dígitos de cada telefone, que é o suficiente para casar com a
 * lista e evita devolver a base de contatos inteira para quem tiver o token.
 */
const STATUS = ['processing', 'completed', 'on-hold', 'pending'].join(',');

export async function GET(request: NextRequest) {
  const token = config.evolution.webhookToken;
  if (!token || request.headers.get('x-sv-token') !== token) {
    return NextResponse.json({ erro: 'token inválido' }, { status: 401 });
  }
  const dias = Math.min(400, Math.max(1, Number(request.nextUrl.searchParams.get('dias')) || 365));
  try {
    const pedidos = await listarPedidos(STATUS, new Date(Date.now() - dias * 86_400_000), 600);
    const fins = new Set<string>();
    for (const p of pedidos) {
      for (const t of [p.billing?.phone, p.shipping?.phone]) {
        const d = (t || '').replace(/\D/g, '');
        if (d.length >= 8) fins.add(d.slice(-8));
      }
    }
    return NextResponse.json({ dias, pedidos: pedidos.length, telefones: [...fins] });
  } catch (e) {
    return NextResponse.json({ erro: String(e) }, { status: 500 });
  }
}
