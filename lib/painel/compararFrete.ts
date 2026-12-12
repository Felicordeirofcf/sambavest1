// Comparação do frete de um pedido com tudo o que o Melhor Envio cotaria hoje (só leitura).
//
// Recota o mesmo pacote do checkout (pacote() em lib/automacao/melhorenvio.ts) para o CEP do
// pedido, SEM o filtro MELHOR_ENVIO_SERVICOS: assim aparece o que a loja não oferece no site
// (ex.: com só o Loggi Express ligado, mostra quanto sairiam PAC, SEDEX, Jadlog...).
// Não mexe no checkout, no carrinho do Melhor Envio nem compra nada.
//
// A decisão é uma conta fixa, sem IA: o "melhor" é o mais barato entre os que chegam no mesmo
// prazo (ou antes) do serviço usado.
import { config } from '../automacao/config';
import { kvGet, kvSet } from '../automacao/kv';
import { me, pacote, servicoDoPedido } from '../automacao/melhorenvio';
import { enderecoEntrega, WcPedido } from '../automacao/woocommerce';

export type OpcaoFrete = {
  id: number;
  nome: string;
  preco: number;
  prazo: number;
};

export type ComparacaoFrete = {
  cep: string;
  pecas: number;
  opcoes: OpcaoFrete[];
  /** Serviço do pedido, se ele apareceu na cotação de hoje. */
  usado: OpcaoFrete | null;
  /** Id gravado no pedido (pode não ter vindo na cotação). */
  idUsado: number | null;
  maisBarato: OpcaoFrete | null;
  maisRapido: OpcaoFrete | null;
  /** Mais barato com prazo igual ou menor que o usado, quando economiza pelo menos R$ 1. */
  melhorNoPrazo: OpcaoFrete | null;
  veredito: { tipo: 'ok' | 'alerta' | 'info'; texto: string };
};

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dias = (n: number) => `${n} dia${n === 1 ? '' : 's'}`;

/** Diferença mínima para o painel avisar (abaixo disso é ruído da cotação). */
const ECONOMIA_MINIMA = 1;

export async function compararFretePedido(pedido: WcPedido): Promise<ComparacaoFrete> {
  const cepOrigem = (config.melhorEnvio.remetente.cep || '').replace(/\D/g, '');
  if (!config.melhorEnvio.token || !cepOrigem) {
    throw new Error('Faltam credenciais do Melhor Envio (MELHOR_ENVIO_TOKEN / CEP_ORIGEM).');
  }
  const cep = (enderecoEntrega(pedido).cep || '').replace(/\D/g, '');
  if (cep.length !== 8) throw new Error('Pedido sem CEP válido.');

  const pecas = pedido.line_items.reduce((s, i) => s + Number(i.quantity || 0), 0);
  const valor = pedido.line_items.reduce((s, i) => s + Number(i.total || 0), 0);
  const idUsado = servicoDoPedido(pedido);

  const chave = `frete:todos:v1:${cep}:${pecas}:${Math.ceil(valor / 50)}`;
  let opcoes = await kvGet<OpcaoFrete[]>(chave).catch(() => null);
  if (!opcoes) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await me<any>('/me/shipment/calculate', {
      method: 'POST',
      body: {
        from: { postal_code: cepOrigem },
        to: { postal_code: cep },
        package: pacote(pecas),
        options: { insurance_value: Number(valor.toFixed(2)), receipt: false, own_hand: false },
      },
    });
    const lista: unknown[] = Array.isArray(data) ? data : data && typeof data === 'object' ? [data] : [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    opcoes = (lista as any[])
      .filter((c) => !c.error && Number(c.price) > 0)
      .map((c) => ({
        id: Number(c.id),
        nome: `${c.company?.name || ''} - ${c.name || c.id}`.replace(/^ - /, ''),
        preco: Number(c.price),
        prazo: Number(c.delivery_time) || 0,
      }))
      .sort((a, b) => a.preco - b.preco || a.prazo - b.prazo);
    if (opcoes.length) await kvSet(chave, opcoes, 600).catch(() => undefined);
  }

  const usado = (idUsado && opcoes.find((o) => o.id === idUsado)) || null;
  const maisBarato = opcoes[0] || null;
  const maisRapido = [...opcoes].sort((a, b) => a.prazo - b.prazo || a.preco - b.preco)[0] || null;
  const melhorNoPrazo = usado
    ? opcoes.find((o) => o.id !== usado.id && o.prazo <= usado.prazo && usado.preco - o.preco >= ECONOMIA_MINIMA) || null
    : null;

  let veredito: ComparacaoFrete['veredito'];
  if (!opcoes.length) {
    veredito = { tipo: 'info', texto: 'O Melhor Envio não devolveu nenhuma opção para este CEP agora.' };
  } else if (!usado) {
    veredito = {
      tipo: 'info',
      texto: idUsado
        ? 'O serviço deste pedido não apareceu na cotação de hoje. Compare pela tabela.'
        : 'O pedido não tem o serviço do Melhor Envio gravado. Compare pela tabela.',
    };
  } else if (melhorNoPrazo) {
    veredito = {
      tipo: 'alerta',
      texto: `${melhorNoPrazo.nome} sai ${brl(usado.preco - melhorNoPrazo.preco)} mais barato, em ${dias(melhorNoPrazo.prazo)} (o usado leva ${dias(usado.prazo)}).`,
    };
  } else if (maisBarato && maisBarato.id !== usado.id && usado.preco - maisBarato.preco >= ECONOMIA_MINIMA) {
    veredito = {
      tipo: 'ok',
      texto: `O usado é o melhor no prazo. ${maisBarato.nome} sai ${brl(usado.preco - maisBarato.preco)} mais barato, mas leva ${dias(maisBarato.prazo - usado.prazo)} a mais.`,
    };
  } else {
    veredito = { tipo: 'ok', texto: 'O frete usado é o melhor preço x prazo na cotação de hoje.' };
  }

  return { cep, pecas, opcoes, usado, idUsado, maisBarato, maisRapido, melhorNoPrazo, veredito };
}
