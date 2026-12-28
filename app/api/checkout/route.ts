import { NextResponse } from 'next/server';
import { cotarFrete, freteGratis } from '../../../lib/frete';
import { lerLimiteFrete } from '../../../lib/configLoja';
import { dentroDoLimite, ipDe } from '../../../lib/automacao/kv';
import { metaDadosRastreio, metaOrigem } from '../../../lib/automacao/meta';
import { modoTeste } from '../../../lib/automacao/config';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Formas de pagamento aceitas. A chave é o que o checkout do site envia; `gateway` é o ID real
// do método no WooCommerce (WooCommerce → Configurações → Pagamentos → abrir o método → "&section=ID").
// Se o plugin da AppMax mudar os IDs, ajuste APPMAX_GATEWAY_PIX / APPMAX_GATEWAY_CARTAO na Vercel.
const METODOS: Record<string, { gateway: string; titulo: string; desconto: number }> = {
  appmax_pix: {
    gateway: process.env.APPMAX_GATEWAY_PIX?.trim() || 'pagamentos_para_woocommerce_com_appmax_pix',
    titulo: 'Pix -- AppMax',
    desconto: DESCONTO_PIX_PADRAO, // durante a Black Friday vale descontoPixAtual() = 0
  },
  appmax_credit: {
    gateway: process.env.APPMAX_GATEWAY_CARTAO?.trim() || 'pagamentos_para_woocommerce_com_appmax_credit_card',
    titulo: 'Cartão de Crédito -- AppMax',
    desconto: 0,
  },
};

import { descontoPixAtual, descontoPixItem, DESCONTO_PIX_PADRAO } from '../../../lib/pix';
import { calcularCombo, precoVitrine, valorCombo, fatorPixCombo } from '../../../lib/combo';
import { contaParaMinimoFrete } from '../../../lib/shipping';
import { documentoValido } from '../../../lib/documento';
import { registrarFalha } from '../../../lib/automacao/monitor';
import { marcarConvertido } from '../../../lib/automacao/abandono';

const MAX_ITENS = 20;
const MAX_QTD_POR_ITEM = 20;

const centavos = (v: number) => Math.round(v * 100) / 100;

type ProdutoWc = {
  id: number;
  parent_id?: number;
  name: string;
  /** Usado para saber se o produto fica de fora do desconto do Pix (lib/pix.ts). */
  sku?: string;
  status: string;
  price: string;
  purchasable: boolean;
  stock_status: string;
  manage_stock?: boolean | 'parent';
  stock_quantity?: number | null;
  backorders?: string;
};

class ErroCheckout extends Error {}

export async function POST(request: Request) {
  // Ambiente de testes (cópia do painel): nenhum pedido de verdade é criado na loja.
  if (modoTeste()) return NextResponse.json({ error: 'Checkout desligado no ambiente de testes.' }, { status: 503 });
  try {
    // Até 10 pedidos a cada 15 minutos por IP: cliente real não chega perto; robô criando
    // pedidos falsos (e disparando lembretes de Pix para terceiros) para aqui.
    // Chamada interna do atendente de WhatsApp: o limite nao pode ser por IP, porque todas as
    // vendas sairiam do mesmo IP da Vercel e a partir da decima o checkout recusaria cliente real.
    // Com o token do webhook conferido, o limite passa a ser por numero de telefone do cliente.
    const tokenInterno = (process.env.EVOLUTION_WEBHOOK_TOKEN || '').trim();
    const interno =
      request.headers.get('x-sv-origem') === 'whatsapp' &&
      Boolean(tokenInterno) &&
      request.headers.get('x-sv-token') === tokenInterno;
    const chaveLimite = interno
      ? `checkout:wa:${(request.headers.get('x-sv-chave-limite') || 'wa').replace(/\D/g, '').slice(0, 15) || 'wa'}`
      : `checkout:${ipDe(request)}`;
    if (!(await dentroDoLimite(chaveLimite, 10, 900))) {
      return NextResponse.json(
        { success: false, error: 'Muitas tentativas de pedido. Aguarde alguns minutos ou fale com a gente no WhatsApp.' },
        { status: 429 }
      );
    }
    const body = await request.json();
    const { cliente, items, shipping, paymentMethod } = body;
    const listaItens = items || body.itens;

    if (!listaItens || !Array.isArray(listaItens) || listaItens.length === 0) {
      return NextResponse.json(
        { success: false, error: 'O carrinho está vazio ou os itens não foram enviados.' },
        { status: 400 }
      );
    }
    if (listaItens.length > MAX_ITENS) {
      return NextResponse.json({ success: false, error: 'Carrinho com itens demais.' }, { status: 400 });
    }

    const eventId =
      typeof body.eventId === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(body.eventId) ? body.eventId : undefined;

    const metodoEscolhido = paymentMethod || 'appmax_pix';
    const metodo = METODOS[metodoEscolhido];
    if (!metodo) {
      return NextResponse.json({ success: false, error: 'Forma de pagamento inválida.' }, { status: 400 });
    }

    const txt = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    const clienteFinal = {
      nome: txt(cliente?.nome),
      email: txt(cliente?.email),
      telefone: txt(cliente?.telefone),
      numeroDocumento: txt(cliente?.numeroDocumento),
      endereco: txt(cliente?.endereco),
      numero: txt(cliente?.numero),
      complemento: txt(cliente?.complemento),
      bairro: txt(cliente?.bairro),
      cidade: txt(cliente?.cidade),
      cep: txt(cliente?.cep),
      uf: txt(cliente?.uf).toUpperCase(),
    };

    // Confere os digitos verificadores, nao so o tamanho: CPF errado virava cobranca
    // que a AppMax recusava depois, com o cliente achando que a loja falhou.
    const docOk = documentoValido(clienteFinal.numeroDocumento);
    const cepValido = clienteFinal.cep.replace(/\D/g, '').length === 8;
    const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clienteFinal.email);
    const ufValida = /^[A-Z]{2}$/.test(clienteFinal.uf);
    if (
      !clienteFinal.nome ||
      !emailValido ||
      !cepValido ||
      !clienteFinal.endereco ||
      !clienteFinal.numero ||
      !ufValida ||
      !clienteFinal.bairro ||
      !clienteFinal.cidade
    ) {
      return NextResponse.json(
        { success: false, error: 'Preencha nome, e-mail, endereço completo (com número), bairro, cidade, estado e CEP válidos.' },
        { status: 400 }
      );
    }
    if (!docOk) {
      return NextResponse.json(
        { success: false, error: 'CPF ou CNPJ inválido. Confira os números e tente de novo.' },
        { status: 400 }
      );
    }

    // Agrupa por produto/variação e valida quantidades (o navegador só informa ID e quantidade).
    const quantidades = new Map<number, number>();
    for (const item of listaItens) {
      const id = Number(item?.id);
      const qtd = Number(item?.quantity ?? item?.quantidade ?? 1);
      if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(qtd) || qtd < 1 || qtd > MAX_QTD_POR_ITEM) {
        return NextResponse.json({ success: false, error: 'Item do carrinho inválido.' }, { status: 400 });
      }
      quantidades.set(id, (quantidades.get(id) || 0) + qtd);
    }

    const wcUrl = process.env.NEXT_PUBLIC_WC_URL || 'https://api.sambavest.com';
    const consumerKey = process.env.WC_CONSUMER_KEY;
    const consumerSecret = process.env.WC_CONSUMER_SECRET;

    if (!consumerKey || !consumerSecret) {
      return NextResponse.json(
        { success: false, error: 'Credenciais do WooCommerce não configuradas no servidor.' },
        { status: 500 }
      );
    }

    const authHeader = 'Basic ' + Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');

    const partesNome = clienteFinal.nome.trim().split(' ');
    const firstName = partesNome[0] || 'Cliente';
    const lastName = partesNome.slice(1).join(' ') || 'Da Loja';
    const documentoLimpo = clienteFinal.numeroDocumento.replace(/\D/g, '');
    const cepLimpo = clienteFinal.cep.replace(/\D/g, '');
    // Rua, número, complemento e bairro em campos separados: o Bling (integração com o WooCommerce)
    // lê número e bairro dos campos do "Brazilian Market" e acusa "bairro vazio" se vierem dentro da rua.
    const pessoaJuridica = documentoLimpo.length === 14;

    // 💰 PREÇOS DO SERVIDOR: busca o preço atual de cada produto/variação no WooCommerce.
    // O preço enviado pelo navegador é ignorado; o desconto do Pix é aplicado aqui.
    const produtos = await Promise.all(
      [...quantidades.keys()].map(async (id) => {
        const res = await fetch(`${wcUrl}/wp-json/wc/v3/products/${id}`, {
          headers: { Authorization: authHeader, Accept: 'application/json' },
          cache: 'no-store',
        });
        if (res.status === 404) throw new ErroCheckout('Um dos produtos do carrinho não existe mais. Atualize a sacola.');
        if (!res.ok) throw new Error(`WooCommerce ${res.status} ao consultar o produto ${id}`);
        return (await res.json()) as ProdutoWc;
      })
    );

    let subtotalProdutos = 0;
    let subtotalMinimoFrete = 0;
    // Pix: 10% fora da Black Friday, 0% durante (o preço já é o da Black).
    // O desconto é por item: produtos de preço já promocional ficam de fora (lib/pix.ts).
    const metodoTemDesconto = metodo.desconto > 0;
    // Combo: 2027 + Clássica por R$ 199,90, escada das atuais (2 por 249,90, 3 por 329,90, desde
    // 22/12/2026) e perfume por R$ 44,90 com camisa (lib/combo.ts).
    // Calculado aqui, no servidor, a partir do preço do WooCommerce --- o navegador não decide.
    const combos = calcularCombo(
      produtos.map((p) => ({ name: p.name, price: precoVitrine(Number(p.price), p.name), quantity: quantidades.get(p.id)! }))
    );
    const lineItems = produtos.map((p, indice) => {
      const preco = precoVitrine(Number(p.price), p.name);
      if (p.status !== 'publish' || !p.purchasable || p.stock_status === 'outofstock' || !(preco > 0)) {
        throw new ErroCheckout(`"${p.name}" não está disponível para compra no momento.`);
      }
      const pedida = quantidades.get(p.id)!;
      const controla = p.manage_stock === true || p.manage_stock === 'parent';
      if (controla && p.backorders === 'no' && typeof p.stock_quantity === 'number' && p.stock_quantity < pedida) {
        throw new ErroCheckout(
          p.stock_quantity > 0
            ? `Só temos ${p.stock_quantity} unidade(s) de "${p.name}". Ajuste a quantidade na sacola.`
            : `"${p.name}" acabou de esgotar.`
        );
      }
      const quantity = quantidades.get(p.id)!;
      const cheio = centavos(preco * quantity);
      const descontoDoItem = metodoTemDesconto ? descontoPixItem({ sku: p.sku, name: p.name }) : 0;
      // Desde 22/12/2026 o Pix vale em cima de tudo, combo incluído (Felipe: "sim"). O perfume
      // continua sem Pix porque descontoPixItem devolve 0 para ele (lib/pix.ts).
      const combo = combos[indice];
      // No Combo 3 camisas o Pix e 5% (Felipe, 27/12/2026): fatorPixCombo da a parte que vale.
      const noCombo = centavos(valorCombo(combo) * (1 - descontoDoItem * fatorPixCombo(combo)));
      const fora = centavos(preco * (quantity - combo.unidades) * (1 - descontoDoItem));
      const comDesconto = centavos(noCombo + fora);
      subtotalProdutos += comDesconto;
      // O perfume não soma para o mínimo do frete grátis (contaParaMinimoFrete, lib/shipping.ts).
      // Desde 22/12/2026 o mínimo conta o valor ANTES do desconto do Pix (Felipe: "Contar antes do
      // Pix"): assim o combo de R$ 199,90 ganha frete grátis no Pix e no cartão.
      if (contaParaMinimoFrete(p.name)) subtotalMinimoFrete += centavos(valorCombo(combo) + preco * (quantity - combo.unidades));
      const parentId = Number(p.parent_id || 0);
      return {
        product_id: parentId > 0 ? parentId : p.id,
        ...(parentId > 0 && { variation_id: p.id }),
        quantity,
        // subtotal = preço cheio; total = com desconto. O WooCommerce mostra a diferença como desconto.
        subtotal: cheio.toFixed(2),
        total: comDesconto.toFixed(2),
      };
    });
    subtotalProdutos = centavos(subtotalProdutos);

    // 🚚 FRETE DO SERVIDOR: refaz a cotação no Melhor Envio e usa o preço dela, não o do navegador.
    const servicoId = Number(shipping?.id);
    if (!Number.isInteger(servicoId) || servicoId <= 0) {
      await registrarFalha('checkout-recusado', 'frete não escolhido');
      return NextResponse.json({ success: false, error: 'Calcule e escolha o frete antes de finalizar.' }, { status: 400 });
    }
    const cotacoes = await cotarFrete(
      cepLimpo,
      produtos.map((p) => ({ quantity: quantidades.get(p.id)!, price: Number(p.price) }))
    );
    const cotacao = cotacoes.find((c) => c.id === servicoId);
    if (!cotacao) {
      await registrarFalha('checkout-recusado', 'frete escolhido não está mais disponível');
      return NextResponse.json(
        { success: false, error: 'A opção de frete escolhida não está mais disponível. Calcule o frete de novo.' },
        { status: 400 }
      );
    }
    const pecas = [...quantidades.values()].reduce((s, q) => s + q, 0);
    subtotalMinimoFrete = centavos(subtotalMinimoFrete);
    // Limite em vigor (aprovado na Central de aprovações); se a leitura falhar, vale o padrão do código.
    const limiteFrete = await lerLimiteFrete(true);
    const gratis = freteGratis(cotacao, subtotalMinimoFrete, pecas, produtos.map((p) => p.name), limiteFrete);
    const valorFrete = gratis ? 0 : centavos(cotacao.price);

    // O numero da casa tambem vai no endereco padrao do WooCommerce, e nao so no
    // metadado _billing_number: pedido editado a mao no wp-admin nao preenche o
    // metadado, e a etiqueta saia "S/N" (foi o que aconteceu no pedido #1170).
    const ruaComNumero = `${clienteFinal.endereco}, ${clienteFinal.numero}`;

    // 🛍️ PEDIDO CRIADO COMO CONVIDADO (Garante acesso direto à chave de pagamento sem login)
    const wcOrderPayload: any = {
      customer_id: 0,
      payment_method: metodo.gateway,
      payment_method_title: metodo.titulo,
      set_paid: false,
      billing: {
        first_name: firstName,
        last_name: lastName,
        address_1: ruaComNumero,
        address_2: clienteFinal.complemento,
        city: clienteFinal.cidade,
        state: clienteFinal.uf,
        postcode: cepLimpo,
        country: 'BR',
        email: clienteFinal.email,
        phone: clienteFinal.telefone,
      },
      shipping: {
        first_name: firstName,
        last_name: lastName,
        address_1: ruaComNumero,
        address_2: clienteFinal.complemento,
        city: clienteFinal.cidade,
        state: clienteFinal.uf,
        postcode: cepLimpo,
        country: 'BR',
      },
      line_items: lineItems,
      shipping_lines: [
        {
          // method_id segue 'flat_rate' porque e o metodo que existe de fato no
          // WooCommerce; o servico real do Melhor Envio vai no meta da linha e em
          // _sv_melhorenvio_servico, para a etiqueta sair na transportadora certa.
          method_id: 'flat_rate',
          method_title: gratis ? `${cotacao.name} (FRETE GRÁTIS)` : cotacao.name,
          total: valorFrete.toFixed(2),
          meta_data: [
            { key: '_melhorenvio_servico_id', value: String(cotacao.id) },
            { key: '_melhorenvio_servico_nome', value: cotacao.name },
          ],
        },
      ],
      meta_data: [
        { key: '_billing_cpf', value: documentoLimpo },
        { key: 'cpf', value: documentoLimpo },
        { key: '_billing_phone', value: clienteFinal.telefone },
        // Usados pelas automações (etiqueta do Melhor Envio, NF-e no Bling)
        { key: '_billing_number', value: clienteFinal.numero },
        { key: '_billing_neighborhood', value: clienteFinal.bairro },
        { key: '_shipping_number', value: clienteFinal.numero },
        { key: '_shipping_neighborhood', value: clienteFinal.bairro },
        { key: '_billing_cellphone', value: clienteFinal.telefone },
        // 1 = pessoa física, 2 = jurídica (padrão do Brazilian Market, lido pelo Bling)
        { key: '_billing_persontype', value: pessoaJuridica ? '2' : '1' },
        ...(pessoaJuridica ? [{ key: '_billing_cnpj', value: documentoLimpo }] : []),
        { key: '_sv_melhorenvio_servico', value: String(cotacao.id) },
        // Meta Ads: cookies do Pixel, IP e navegador, usados no evento Purchase quando o pagamento for aprovado
        ...metaDadosRastreio(request, eventId),
        ...metaOrigem(body.origem, request),
      ]
    };

    const wcResponse = await fetch(`${wcUrl}/wp-json/wc/v3/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify(wcOrderPayload),
    });

    const wcData = await wcResponse.json();

    if (!wcResponse.ok) {
      await registrarFalha('checkout-erro', `WooCommerce ${wcResponse.status}: ${wcData?.message || ''}`);
      return NextResponse.json(
        { success: false, error: wcData.message || 'Erro ao registrar pedido no WooCommerce.' },
        { status: wcResponse.status || 400 }
      );
    }

    let paymentUrl = wcData.payment_url;

    if (wcData.meta_data && Array.isArray(wcData.meta_data)) {
      const gatewayUrlMeta = wcData.meta_data.find(
        (m: any) =>
          m.key === '_appmax_payment_url' ||
          m.key === 'payment_url' ||
          m.key === '_payment_url' ||
          m.key === 'payment_link' ||
          m.key === 'appmax_url'
      );
      if (gatewayUrlMeta && gatewayUrlMeta.value) {
        paymentUrl = gatewayUrlMeta.value;
      }
    }

    if (!paymentUrl || paymentUrl.includes('order-pay')) {
      const wpBaseUrl = process.env.WP_BACKEND_URL || wcUrl;
      paymentUrl = `${wpBaseUrl}/finalizar-compra/order-pay/${wcData.id}/?pay_for_order=true&key=${wcData.order_key}`;
    }

    if (paymentUrl.includes('https://sambavest.com/finalizar-compra')) {
      paymentUrl = paymentUrl.replace('https://sambavest.com', wcUrl);
    }

    // Pix dentro do site (chave PIX_NO_SITE=true na Vercel): o cliente fica no sambavest.com e o Pix é gerado
    // por trás. Se algo falhar, a própria tela abre a página de pagamento do WordPress.
    if (metodoEscolhido === 'appmax_pix' && process.env.PIX_NO_SITE === 'true' && wcData.order_key) {
      paymentUrl = `/pagamento/pix/${wcData.id}?k=${encodeURIComponent(wcData.order_key)}`;
    }

    // Quem finalizou deixa de receber lembrete de carrinho abandonado
    await marcarConvertido(String(clienteFinal.email || ''), Number(wcData.id));

    return NextResponse.json({
      success: true,
      message: 'Pedido gerado com sucesso!',
      paymentUrl,
      orderId: wcData.id,
      total: wcData.total,
    });

  } catch (error: any) {
    if (error instanceof ErroCheckout) {
      await registrarFalha('checkout-recusado', error.message);
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }
    console.error('Erro no checkout:', error);
    await registrarFalha('checkout-erro', error?.message || String(error));
    return NextResponse.json(
      { success: false, error: 'Erro interno ao processar o pedido. Tente novamente em instantes.' },
      { status: 500 }
    );
  }
}