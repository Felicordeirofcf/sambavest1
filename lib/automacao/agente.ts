// Atendente do WhatsApp com IA (Claude + ferramentas).
//
// Como funciona (o "loop de agente"):
//   1. Mandamos para o modelo: instruções da loja + histórico da conversa + lista de ferramentas.
//   2. O modelo responde com texto OU pede para usar uma ferramenta (ex.: consultar_pedidos).
//   3. Executamos a ferramenta aqui no servidor e devolvemos o resultado ao modelo.
//   4. Repete até o modelo dar a resposta final (ou pedir para transferir a uma pessoa).
//
// Segurança:
//   - O telefone do cliente NUNCA vem do modelo: a ferramenta de pedidos usa o número da conversa.
//     Assim ninguém consegue "pedir para a IA" os dados do pedido de outra pessoa.
//   - O modelo só pode afirmar o que vem das ferramentas ou do conhecimento configurado.
//   - Qualquer erro (API fora, limite de passos) = a conversa vai para uma pessoa.
import { config } from './config';
import type { Conversa } from './conversas';
import { enderecoEntrega, meta, mesmoTelefone, obterPedido, pedidosDoTelefone, wc, WcPedido } from './woocommerce';
import { products } from '../products';
import { MEDIDAS, regrasComerciais } from './conhecimentoLoja';
import { lerLimiteFrete } from '../configLoja';
import { formatarLimite, FREE_SHIPPING_THRESHOLD } from '../shipping';
import { anotarEspera, esperaDoCliente } from './listaEspera';

const API = 'https://api.anthropic.com/v1/messages';
const MAX_PASSOS = 9; // chamadas ao modelo por mensagem do cliente
// 5 era pouco para fechar no Pix: buscar_produtos, calcular_frete e gerar_pix já são três
// idas ao modelo, mais a resposta final, e qualquer erro de ferramenta que o modelo tente
// corrigir estoura o teto. O cliente mandava todos os dados e recebia 'já já alguém responde'.
const TIMEOUT_MS = 25_000;

// ---------- Tipos da API de mensagens ----------

type Bloco =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean };

type MensagemApi = { role: 'user' | 'assistant'; content: string | Bloco[] };

type RespostaApi = {
  content: Bloco[];
  stop_reason: 'end_turn' | 'tool_use' | 'max_tokens' | 'stop_sequence' | string;
  usage?: { input_tokens: number; output_tokens: number };
};

export type PassoFerramenta = { nome: string; entrada: Record<string, unknown>; saida: string };

export type ResultadoAgente = {
  texto?: string; // resposta para o cliente
  /** Mensagens que saem ANTES do texto, cada uma sozinha (ex.: o Pix copia e cola, para copiar de uma vez). */
  antes?: string[];
  /** Mensagens que saem DEPOIS do texto, cada uma sozinha. O Pix copia e cola vai aqui, só o código. */
  depois?: string[];
  humano: boolean; // passar para uma pessoa
  motivoHumano?: string;
  semResposta?: boolean; // não mandar nada ao cliente, nem o aviso de "já te respondem";
  pedidos?: number[];
  /** Pedido de aviso anotado nesta resposta (vai para a lista de espera e para o alerta do dono). */
  aviso?: { produto: string; tamanho?: string };
  ferramentas: PassoFerramenta[]; // o que a IA consultou (aparece no simulador)
  tokens: { entrada: number; saida: number };
};

// ---------- Ferramentas ----------

/**
 * Fotos que a atendente pode mandar. Lista fechada de proposito: a IA escolhe uma chave,
 * nunca uma URL, entao ela nao consegue mandar imagem de fora da loja.
 */
const FOTOS: Record<string, string> = {
  'grande-rio': '/promo/grande-rio-2027.jpg',
  'beija-flor': '/promo/beija-flor-2027.jpg',
  'viradouro': '/promo/viradouro-2027.jpg',
  'combo-grande-rio-campea': '/promo/combo-grande-rio-campea.jpg',
  'combo-2027-campea': '/promo/combo-2027-campea.jpg',
  'combo-perfume': '/promo/combo-perfume.jpg',
  'tabela-grande-rio': '/promo/tabela-grande-rio.jpg',
  'tabela-beija-flor': '/promo/tabela-beija-flor.jpg',
};

const FERRAMENTAS = [
  {
    name: 'mandar_foto',
    description:
      'Manda uma foto para o cliente na conversa, SEM legenda. ' +
      'Use quando o cliente disser que quer ver a camisa, pedir foto, ou responder "sim" a um convite para ver. ' +
      'Mandar a foto é sempre melhor do que mandar link ou descrever a camisa por escrito. ' +
      'A foto vai sozinha e o texto que você escrever em seguida chega logo abaixo dela, como segunda mensagem. ' +
      'Então escreva UMA linha só, e não repita o que já está na arte (preço, nome do enredo).',
    input_schema: {
      type: 'object',
      properties: {
        foto: {
          type: 'string',
          enum: Object.keys(FOTOS),
          description:
            'grande-rio, beija-flor, viradouro: arte da camisa de 2027 daquela escola. ' +
            'combo-grande-rio-campea, combo-2027-campea, combo-perfume: artes de combo. ' +
            'tabela-*: tabela de medidas. Mande a arte da escola que o cliente perguntou.',
        },
      },
      required: ['foto'],
    },
  },
  {
    name: 'nao_responder',
    description:
      'Encerra o atendimento automático SEM mandar nada para o cliente, deixando a conversa em aberto para o dono olhar depois. ' +
      'Use quando responder seria pior do que ficar calado: do outro lado é um robô ou atendimento automático de outra empresa ' +
      '(se apresenta como assistente, responde na hora com um texto pronto, oferece os próprios produtos ou serviços), ' +
      'é uma mensagem automática de aniversário, propaganda, corrente, cobrança de outra empresa, ou alguém que claramente não é cliente. ' +
      'Nesses casos NÃO use transferir_para_humano, que manda um aviso ao cliente: aqui o certo é não mandar nada.',
    input_schema: {
      type: 'object',
      properties: { motivo: { type: 'string', description: 'Por que não vale responder. Só o dono lê isso.' } },
      required: ['motivo'],
    },
  },
  {
    name: 'consultar_pedidos',
    description:
      'Consulta os pedidos feitos com o telefone deste cliente (status, itens, rastreio). ' +
      'Use quando o cliente perguntar de pedido, compra, entrega, rastreio ou pagamento. ' +
      'Se o cliente informar o número do pedido, passe em numero_pedido. ' +
      'Só retorna pedidos cujo telefone de cadastro é o mesmo desta conversa.',
    input_schema: {
      type: 'object',
      properties: { numero_pedido: { type: 'integer', description: 'Número do pedido, se o cliente informou' } },
    },
  },
  {
    name: 'buscar_produtos',
    description:
      'Busca camisas no catálogo da loja por escola de samba, enredo, ano ou nome. ' +
      'Retorna nome, preço, modelos, tamanhos e link. Use antes de falar de qualquer produto ou preço.',
    input_schema: {
      type: 'object',
      properties: { busca: { type: 'string', description: 'Ex.: "Portela", "Beija-Flor 2027", "baby look"' } },
      required: ['busca'],
    },
  },
  {
    name: 'montar_link_compra',
    description:
      'Monta a sacola com os itens que o cliente escolheu e devolve um link: o cliente abre, põe o CEP e paga no site. ' +
      'Use SÓ se o cliente preferir ele mesmo preencher os dados no site; para fechar na conversa use gerar_pix ou gerar_link_cartao. ' +
      'Use o nome exato do produto que veio de buscar_produtos.',
    input_schema: {
      type: 'object',
      properties: {
        itens: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              produto: { type: 'string', description: 'Nome exato do produto (de buscar_produtos)' },
              modelo: { type: 'string', description: 'Ex.: "Unissex", "Baby look", "Regata", "Vestido". Vazio se o produto só tem um modelo' },
              tamanho: { type: 'string', description: 'Ex.: "P", "M", "G", "GG", "XGG", "EXG"' },
              quantidade: { type: 'integer', description: 'Padrão 1' },
            },
            required: ['produto', 'tamanho'],
          },
        },
      },
      required: ['itens'],
    },
  },
  {
    name: 'recomendar_tamanho',
    description:
      'Diz qual tamanho serve no cliente, a partir da largura (de axila a axila) de uma camisa dele que veste bem, medida deitada na mesa. ' +
      'Use SEMPRE que o cliente perguntar de tamanho, disser que tem dúvida se vai servir, ou mandar altura e peso. ' +
      'Se você ainda não tem a medida, chame mesmo assim só com o modelo: a ferramenta devolve o jeito certo de pedir a medida. ' +
      'Nunca recomende tamanho por conta própria nem por altura e peso.',
    input_schema: {
      type: 'object',
      properties: {
        modelo: { type: 'string', description: 'Unissex, Baby look, Regata ou Vestido' },
        largura_camisa_cm: {
          type: 'number',
          description: 'Largura em cm, de axila a axila, da camisa que o cliente mediu. Omita se ele ainda não mediu.',
        },
        caimento: {
          type: 'string',
          enum: ['justo', 'normal', 'solto'],
          description: 'Como o cliente gosta de usar. Padrão: normal.',
        },
      },
      required: ['modelo'],
    },
  },
  {
    name: 'calcular_frete',
    description:
      'Calcula frete e prazo de verdade para o CEP do cliente, pelo Melhor Envio. ' +
      'Use quando o cliente perguntar frete, prazo, quanto tempo demora, se chega até uma data, ou informar o CEP. ' +
      'Passe a quantidade de camisas e o subtotal dos produtos que vieram de buscar_produtos — nunca invente valores.',
    input_schema: {
      type: 'object',
      properties: {
        cep: { type: 'string', description: 'CEP do cliente, só números ou com traço' },
        quantidade: { type: 'integer', description: 'Total de camisas que o cliente quer levar. Padrão 1.' },
        subtotal: { type: 'number', description: 'Soma dos preços das camisas (de buscar_produtos)' },
        nomes: {
          type: 'array',
          items: { type: 'string' },
          description: 'Nomes das camisas da sacola (de buscar_produtos). A Retrô tem regra própria de frete grátis.',
        },
      },
      required: ['cep'],
    },
  },
  {
    name: 'gerar_pix',
    description:
      'FECHA A VENDA: cria o pedido de verdade na loja e devolve o Pix copia-e-cola para mandar no WhatsApp. ' +
      'Peça ao cliente apenas: nome completo, CPF e o NÚMERO da casa. ' +
      'O e-mail é opcional: peça UMA vez, de leve, e se ele não quiser dar ou não responder, siga sem — ' +
      'o aviso do pedido e o rastreio vão por aqui mesmo, pelo WhatsApp. Nunca trave a venda por falta de e-mail. ' +
      'Rua, bairro, cidade e estado saem sozinhos do CEP que ele já deu na cotação do frete — não pergunte isso. ' +
      'Passe também produto (nome exato de buscar_produtos), modelo e tamanho que o cliente escolheu, o frete_id (de calcular_frete) e o cep. ' +
      'Se faltar algo, a ferramenta diz o que falta — peça ao cliente e chame de novo. ' +
      'NUNCA invente CPF, e-mail ou endereço: tem que vir do cliente, escrito por ele na conversa. ' +
      'Para cartão não use esta ferramenta: use gerar_link_cartao.',
    input_schema: {
      type: 'object',
      properties: {
        produto: { type: 'string', description: 'Nome exato do produto (de buscar_produtos)' },
        modelo: { type: 'string', description: 'Ex.: "Unissex", "Baby look", "Regata", "Vestido". Vazio se o produto só tem um modelo' },
        tamanho: { type: 'string', description: 'Ex.: "P", "M", "G", "GG", "XGG", "G1"' },
        quantidade: { type: 'integer', description: 'Quantas peças desse tamanho. Padrão 1.' },
        frete_id: { type: 'integer', description: 'Id da opção de frete escolhida, vindo de calcular_frete' },
        nome: { type: 'string', description: 'Nome completo do cliente, como ele escreveu' },
        cpf: { type: 'string', description: 'CPF do cliente, só números ou formatado' },
        email: { type: 'string', description: 'E-mail do cliente, se ele quiser dar. Vazio usa o e-mail da loja e o aviso vai por WhatsApp.' },
        cep: { type: 'string', description: 'CEP de entrega, 8 dígitos' },
        rua: { type: 'string', description: 'Só se o cliente corrigir o que veio do CEP, ou se a ferramenta disser que o CEP é geral da cidade (aí use o que o cliente escreveu). Normalmente deixe vazio.' },
        numero: { type: 'string', description: 'Número da casa ou prédio' },
        complemento: { type: 'string', description: 'Apartamento, bloco, referência (opcional)' },
        bairro: { type: 'string', description: 'Só se o cliente corrigir o que veio do CEP, ou se a ferramenta disser que o CEP é geral da cidade (aí use o que o cliente escreveu). Normalmente deixe vazio.' },
        cidade: { type: 'string', description: 'Só se o cliente corrigir o que veio do CEP, ou se a ferramenta disser que o CEP é geral da cidade (aí use o que o cliente escreveu). Normalmente deixe vazio.' },
        uf: { type: 'string', description: 'Só se o cliente corrigir o que veio do CEP, ou se a ferramenta disser que o CEP é geral da cidade (aí use o que o cliente escreveu). Normalmente deixe vazio.' },
      },
      required: ['produto', 'tamanho', 'frete_id', 'nome', 'cpf', 'cep', 'numero'],
    },
  },
  {
    name: 'gerar_link_cartao',
    description:
      'FECHA A VENDA NO CARTÃO: cria o pedido de verdade na loja (cadastro do cliente no WooCommerce) e devolve o link de pagamento do cartão, ' +
      'onde o próprio cliente digita o cartão e escolhe as parcelas. Peça os MESMOS dados do Pix: nome completo, CPF e o NÚMERO da casa ' +
      '(e-mail opcional, uma vez, de leve). Rua, bairro, cidade e estado saem do CEP. Passe produto, modelo e tamanho, o frete_id e o cep. ' +
      'NUNCA peça número, validade ou CVV do cartão: isso só no link. NUNCA invente CPF, e-mail ou endereço.',
    input_schema: {
      type: 'object',
      properties: {
        produto: { type: 'string', description: 'Nome exato do produto (de buscar_produtos)' },
        modelo: { type: 'string', description: 'Ex.: "Unissex", "Baby look", "Regata", "Vestido". Vazio se o produto só tem um modelo' },
        tamanho: { type: 'string', description: 'Ex.: "P", "M", "G", "GG", "XGG", "G1"' },
        quantidade: { type: 'integer', description: 'Quantas peças desse tamanho. Padrão 1.' },
        frete_id: { type: 'integer', description: 'Id da opção de frete escolhida, vindo de calcular_frete' },
        nome: { type: 'string', description: 'Nome completo do cliente, como ele escreveu' },
        cpf: { type: 'string', description: 'CPF do cliente, só números ou formatado' },
        email: { type: 'string', description: 'E-mail do cliente, se ele quiser dar. Vazio usa o e-mail da loja e o aviso vai por WhatsApp.' },
        cep: { type: 'string', description: 'CEP de entrega, 8 dígitos' },
        rua: { type: 'string', description: 'Só se o cliente corrigir o que veio do CEP, ou se a ferramenta disser que o CEP é geral da cidade (aí use o que o cliente escreveu). Normalmente deixe vazio.' },
        numero: { type: 'string', description: 'Número da casa ou prédio' },
        complemento: { type: 'string', description: 'Apartamento, bloco, referência (opcional)' },
        bairro: { type: 'string', description: 'Só se o cliente corrigir o que veio do CEP, ou se a ferramenta disser que o CEP é geral da cidade (aí use o que o cliente escreveu). Normalmente deixe vazio.' },
        cidade: { type: 'string', description: 'Só se o cliente corrigir o que veio do CEP, ou se a ferramenta disser que o CEP é geral da cidade (aí use o que o cliente escreveu). Normalmente deixe vazio.' },
        uf: { type: 'string', description: 'Só se o cliente corrigir o que veio do CEP, ou se a ferramenta disser que o CEP é geral da cidade (aí use o que o cliente escreveu). Normalmente deixe vazio.' },
      },
      required: ['produto', 'tamanho', 'frete_id', 'nome', 'cpf', 'cep', 'numero'],
    },
  },
  {
    name: 'transferir_para_humano',
    description:
      'Passa a conversa para uma pessoa da loja. Use quando: o cliente pedir para falar com alguém; ' +
      'pedir devolução ou cancelamento; relatar defeito ou problema na entrega; estiver irritado; ' +
      'quiser trocar de tamanho (SÓ depois de juntar pedido, tamanho que veio e tamanho novo — veja TROCAS); ' +
      'pedir desconto ou condição especial; ou quando a informação necessária não estiver nas ferramentas nem no conhecimento da loja.',
    input_schema: {
      type: 'object',
      properties: {
        motivo: { type: 'string', description: 'Resumo curto para a equipe (ex.: "troca de tamanho: pedido 1234, camisa Viradouro unissex, veio M, quer G")' },
        mensagem_cliente: { type: 'string', description: 'Mensagem curta avisando o cliente que uma pessoa vai responder' },
      },
      required: ['motivo', 'mensagem_cliente'],
    },
  },
  {
    name: 'anotar_aviso',
    description:
      'Anota o cliente na lista de espera da loja para ser avisado quando chegar um produto que hoje não tem ' +
      '(ex.: "quando tiver a Salgueiro 2027 me chama"). A loja vê essa lista no painel e chama o cliente quando chegar. ' +
      'Use SEMPRE antes de prometer que vai avisar, e de novo se ele mandar o tamanho depois (atualiza o mesmo pedido). ' +
      'Depois de anotar, confirme em uma linha curta o que ficou anotado e encerre, sem oferecer outra coisa.',
    input_schema: {
      type: 'object',
      properties: {
        produto: { type: 'string', description: 'O que ele quer, com as palavras dele (ex.: "camisa Salgueiro 2027")' },
        tamanho: { type: 'string', description: 'Tamanho, se ele disse (ex.: "GG"). Vazio se não disse.' },
      },
      required: ['produto'],
    },
  },
];

const STATUS: Record<string, string> = {
  pending: 'aguardando pagamento',
  'on-hold': 'aguardando confirmação do pagamento',
  processing: 'pagamento aprovado, em separação/produção',
  completed: 'enviado',
  cancelled: 'cancelado',
  refunded: 'reembolsado',
  failed: 'pagamento não aprovado',
};

function resumoPedido(p: WcPedido) {
  const rastreio = meta(p, '_sv_rastreio') || meta(p, '_correios_tracking_code');
  return {
    pedido: p.id,
    data: p.date_created_gmt?.slice(0, 10),
    status: STATUS[p.status] || p.status,
    itens: p.line_items.map((i) => `${i.quantity}x ${i.name}`),
    total: `R$ ${p.total}`,
    rastreio: rastreio || null,
    link_rastreio: rastreio ? `https://www.melhorrastreio.com.br/rastreio/${rastreio}` : null,
    primeiro_nome: (p.billing.first_name || '').split(' ')[0],
  };
}

/**
 * Pedidos deste telefone, já no prompt. Sem isto a IA só sabe que o cliente comprou se
 * ela mesma decidir usar consultar_pedidos — e foi assim que respondemos a um cliente que
 * tinha acabado de pagar como se ele fosse um visitante novo, pedindo CEP e cotando frete.
 * Falha aqui nunca derruba o atendimento: sem o bloco, a IA segue com as ferramentas.
 */
async function blocoPedidosDoCliente(numeroCliente: string): Promise<string> {
  if (!numeroCliente) return '';
  try {
    // Só o que ainda é assunto. Pedido antigo parado atrapalha mais do que ajuda: a IA
    // usava um pendente de semanas atrás para pôr em dúvida uma compra nova.
    const limite = Date.now() - 30 * 86_400_000;
    const pedidos = (await pedidosDoTelefone(numeroCliente))
      .filter((p) => !['checkout-draft', 'trash', 'cancelled', 'refunded'].includes(p.status))
      .filter((p) => {
        const quando = Date.parse(`${p.date_created_gmt}Z`);
        if (!Number.isFinite(quando)) return true;
        // Pago continua valendo 30 dias (prazo, rastreio, troca). Pendente só por 3 dias:
        // depois disso o cliente já esqueceu, e cobrar sozinha estraga a conversa.
        const dias = p.status === 'pending' || p.status === 'on-hold' ? 3 : 30;
        return quando > Date.now() - dias * 86_400_000 && quando > limite - 86_400_000;
      })
      .slice(0, 3);
    if (!pedidos.length) return '';
    const linhas = pedidos.map((p) => {
      const r = resumoPedido(p);
      const entrega = enderecoEntrega(p);
      const frete = p.shipping_lines?.[0]?.method_title;
      return `- #${r.pedido} · ${r.data} · ${r.status} · ${r.itens.join(', ')} · ${r.total}`
        + (frete ? ` · envio por ${frete}` : '')
        + ` · para ${entrega.cidade}/${entrega.uf}`
        + (r.rastreio ? ` · rastreio ${r.rastreio}` : ' · sem rastreio ainda');
    });
    return `PEDIDOS DESTE CLIENTE (já conferidos agora; não precisa consultar de novo para falar deles):\n${linhas.join('\n')}`;
  } catch {
    return '';
  }
}

async function consultarPedidos(numeroCliente: string, numeroPedido?: number) {
  if (!numeroCliente) return { erro: 'telefone do cliente desconhecido' };
  let pedidos: WcPedido[] = [];
  if (numeroPedido) {
    try {
      const p = await obterPedido(numeroPedido);
      if (mesmoTelefone(p.billing?.phone || '', numeroCliente) || mesmoTelefone(p.shipping?.phone || '', numeroCliente)) {
        pedidos = [p];
      } else {
        return { encontrados: 0, aviso: 'Pedido não está no telefone deste WhatsApp. Por privacidade, não informe nada dele; peça para escrever do número usado na compra ou transfira para uma pessoa.' };
      }
    } catch {
      return { encontrados: 0, aviso: `Pedido ${numeroPedido} não encontrado.` };
    }
  } else {
    pedidos = (await pedidosDoTelefone(numeroCliente)).filter((p) => !['checkout-draft', 'trash'].includes(p.status));
  }
  if (!pedidos.length) return { encontrados: 0, aviso: 'Nenhum pedido neste telefone nos últimos 180 dias. Pergunte o número do pedido.' };
  return { encontrados: pedidos.length, pedidos: pedidos.slice(0, 3).map(resumoPedido) };
}

function normalizar(t: string): string {
  return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Catálogo: o mesmo do site (WooCommerce), com cache curto. O preço do Woo já é o preço cobrado
// (inclusive promoções/Black Friday, que ficam como "preço promocional" no próprio Woo).
type ModeloCatalogo = { modelo: string; preco: string; preco_antigo: string | null; tamanhos_com_estoque: string[]; esgotados: string[] };
type ItemCatalogo = {
  id?: number;
  nome: string;
  preco: number;
  precoAntigo?: number;
  tamanhos: string[];
  /** Modelos do produto (Unissex, Baby look, Regata, Vestido...), com preço e estoque por tamanho */
  modelos?: ModeloCatalogo[];
  disponivel: boolean;
  link: string;
  busca: string;
};
type WcProdutoLista = {
  id: number;
  type?: string;
  name: string;
  slug: string;
  price: string;
  regular_price: string;
  on_sale: boolean;
  stock_status: string;
  categories?: { name: string }[];
  attributes?: { name: string; options: string[] }[];
};
let cacheCatalogo: { em: number; itens: ItemCatalogo[] } | null = null;

const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;

async function catalogo(): Promise<ItemCatalogo[]> {
  if (cacheCatalogo && Date.now() - cacheCatalogo.em < 5 * 60_000) return cacheCatalogo.itens;
  let itens: ItemCatalogo[];
  try {
    const lista = await wc<WcProdutoLista[]>('/products?status=publish&per_page=100');
    itens = lista.map((p) => {
      const tamanhos = p.attributes?.find((a) => /tamanho|size/i.test(a.name))?.options || [];
      const outros = (p.attributes || []).flatMap((a) => a.options).join(' ');
      const preco = Number(p.price || p.regular_price || 0);
      const regular = Number(p.regular_price || 0);
      return {
        id: p.type === 'variable' ? p.id : undefined,
        nome: p.name,
        preco,
        precoAntigo: p.on_sale && regular > preco ? regular : undefined,
        tamanhos,
        disponivel: p.stock_status !== 'outofstock',
        link: `${config.siteUrl}/produto/${p.slug}`,
        busca: normalizar(`${p.name} ${(p.categories || []).map((c) => c.name).join(' ')} ${outros}`),
      };
    });
  } catch (e) {
    // Woo fora do ar: usa o catálogo estático do site como reserva
    console.error('[agente] catálogo do Woo indisponível:', (e as Error).message);
    itens = products.map((p) => ({
      nome: p.name,
      preco: p.price,
      precoAntigo: p.originalPrice || undefined,
      tamanhos: [...new Set(p.variants.map((v) => v.size))],
      modelos: [...new Set(p.variants.map((v) => v.model).filter(Boolean))].map((m) => ({
        modelo: m,
        preco: brl(p.variants.find((v) => v.model === m)?.price || p.price),
        preco_antigo: null,
        tamanhos_com_estoque: [...new Set(p.variants.filter((v) => v.model === m).map((v) => v.size))],
        esgotados: [],
      })),
      disponivel: true,
      link: `${config.siteUrl}/produto/${p.handle}`,
      busca: normalizar(`${p.name} ${p.categories.join(' ')} ${p.variants.map((v) => v.model).join(' ')}`),
    }));
    return itens; // não guarda a reserva no cache
  }
  cacheCatalogo = { em: Date.now(), itens };
  return itens;
}

// Modelos e estoque por tamanho, lidos das variações do Woo (cache de 5 min por produto)
type WcVariacaoLista = { price: string; regular_price: string; stock_status: string; attributes: { name: string; option: string }[] };
const cacheModelos = new Map<number, { em: number; modelos: ModeloCatalogo[] }>();
const ORDEM_TAMANHO = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'XGG', 'EXG', 'EXGG', 'G1', 'G2', 'G3'];
const ordenarTamanhos = (t: string[]) => [...t].sort((a, b) => (ORDEM_TAMANHO.indexOf(a) + 99) % 99 - (ORDEM_TAMANHO.indexOf(b) + 99) % 99);

async function modelosDoProduto(id: number): Promise<ModeloCatalogo[] | undefined> {
  const c = cacheModelos.get(id);
  if (c && Date.now() - c.em < 5 * 60_000) return c.modelos;
  try {
    const vs = await wc<WcVariacaoLista[]>(`/products/${id}/variations?per_page=100`);
    const attr = (v: WcVariacaoLista, re: RegExp) => v.attributes.find((a) => re.test(normalizar(a.name)))?.option || '';
    const grupos = new Map<string, WcVariacaoLista[]>();
    for (const v of vs) {
      const m = attr(v, /modelo|tipo|model/) || 'Único';
      grupos.set(m, [...(grupos.get(m) || []), v]);
    }
    const modelos = [...grupos.entries()].map(([modelo, lista]) => {
      const comEstoque = lista.filter((v) => v.stock_status !== 'outofstock' && Number(v.price) > 0);
      const precos = comEstoque.map((v) => Number(v.price)).filter(Boolean);
      const regulares = comEstoque.map((v) => Number(v.regular_price)).filter(Boolean);
      const preco = precos.length ? Math.min(...precos) : Number(lista[0]?.price) || 0;
      const regular = regulares.length ? Math.min(...regulares) : 0;
      return {
        modelo,
        preco: brl(preco),
        preco_antigo: regular > preco ? brl(regular) : null,
        tamanhos_com_estoque: ordenarTamanhos([...new Set(comEstoque.map((v) => attr(v, /tamanho|size/)).filter(Boolean))]),
        esgotados: ordenarTamanhos([...new Set(lista.filter((v) => !comEstoque.includes(v)).map((v) => attr(v, /tamanho|size/)).filter(Boolean))]),
      };
    });
    cacheModelos.set(id, { em: Date.now(), modelos });
    return modelos;
  } catch {
    return undefined; // sem as variações, a IA usa os tamanhos gerais do produto
  }
}

// Palavras que não ajudam a achar o produto
const VAZIAS = new Set(['camisa', 'camisas', 'de', 'da', 'do', 'tem', 'voces', 'quero', 'a', 'o', 'e', 'pra', 'para', 'escola', 'samba']);

export async function buscarProdutos(busca: string) {
  const termos = normalizar(busca).split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !VAZIAS.has(t));
  const itens = await catalogo();
  const pontuados = (termos.length ? itens : [])
    .map((p) => ({ p, pontos: termos.filter((t) => p.busca.includes(t)).length }))
    .filter((x) => x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos)
    .slice(0, 5);
  if (!pontuados.length) {
    return {
      encontrados: 0,
      aviso: 'Nada no catálogo com esse termo. Não diga que a loja "não tem" de forma definitiva: ofereça o site e, se o cliente insistir, transfira.',
      site: config.siteUrl,
      escolas_no_catalogo: [...new Set(itens.map((p) => p.nome))].slice(0, 15),
    };
  }
  const produtos = await Promise.all(
    pontuados.map(async ({ p }) => {
      const modelosBase = p.modelos || (p.id ? await modelosDoProduto(p.id) : undefined);
      // Link de cada modelo: abre a página já nele e a prévia do WhatsApp mostra a foto desse modelo
      // /produto/slug/vestido: abre no modelo e a prévia do link mostra a foto dele
      const slug = (t: string) => normalizar(t).trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const modelos = modelosBase?.map((m) => ({ ...m, link: m.modelo === 'Único' ? p.link : `${p.link}/${slug(m.modelo)}` }));
      return {
        nome: p.nome,
        preco_a_partir_de: brl(p.preco),
        preco_antigo: p.precoAntigo ? brl(p.precoAntigo) : null,
        // Cada modelo tem preço e tamanhos próprios (ex.: vestido vai até GG, baby look até XGG)
        modelos: modelos?.length ? modelos : undefined,
        tamanhos: modelos?.length ? undefined : p.tamanhos,
        disponivel: p.disponivel,
        link: p.link,
      };
    })
  );
  return {
    encontrados: produtos.length,
    produtos,
    dica: 'Se o cliente não disse o modelo, pergunte qual (unissex, baby look, regata, vestido...) entre os que o produto tem. Use o preço e os tamanhos do modelo escolhido e mande o link DO MODELO (campo link dentro de modelos), para a foto certa aparecer.',
  };
}

// ---------- Frete ----------

/**
 * Cotação real pelo Melhor Envio, com a MESMA regra de frete grátis do checkout (lib/frete.ts),
 * para a IA nunca prometer um valor diferente do que o site vai cobrar.
 */
async function calcularFrete(p: { cep: string; quantidade: number; subtotal: number; nomes: string[] }) {
  const cep = p.cep.replace(/\D/g, '');
  if (cep.length !== 8) return { erro: 'CEP inválido. Peça os 8 números do CEP.' };

  const { cotarFrete, freteGratis } = await import('../frete');
  const limiteFrete = await lerLimiteFrete(true);
  const pecas = Math.max(1, p.quantidade);
  const precoUnit = p.subtotal > 0 ? p.subtotal / pecas : 0;

  let cotacoes;
  try {
    cotacoes = await cotarFrete(cep, [{ quantity: pecas, price: precoUnit }]);
  } catch (e) {
    return {
      erro: `Não consegui cotar agora (${(e as Error).message}).`,
      instrucao: 'Peça desculpa, diga que o frete aparece no site ao colocar o CEP, e siga a conversa.',
    };
  }
  if (!cotacoes.length) {
    return {
      erro: 'Nenhuma transportadora atende esse CEP agora.',
      instrucao: 'Diga que vai confirmar e use transferir_para_humano.',
    };
  }

  const opcoes = cotacoes.slice(0, 3).map((c) => {
    const gratis = freteGratis(c, p.subtotal, pecas, p.nomes, limiteFrete);
    return {
      // Sem este id o gerar_pix recusava com "Calcule o frete antes" e a IA transferia
      // para uma pessoa: o prompt mandava passar o frete_id "de calcular_frete", mas a
      // resposta não trazia id nenhum. Nenhum Pix fechava sozinho por causa disso.
      frete_id: c.id,
      transportadora: c.name,
      valor: gratis ? 'GRÁTIS' : brl(c.price),
      prazo_dias_uteis: c.delivery_time,
      gratis,
    };
  });

  return {
    cep,
    pecas,
    opcoes,
    producao: config.whatsapp.respostas.prazo,
    instrucao:
      'GUARDE o frete_id da opção que o cliente escolher: o gerar_pix precisa dele, e sem ele a venda não fecha. ' +
      'O prazo da transportadora conta a partir da POSTAGEM, não da compra: some o prazo de produção acima antes de prometer data. ' +
      'Fale de no máximo duas opções (a mais barata e, se houver, uma mais rápida). ' +
      (opcoes.some((o) => o.gratis)
        ? 'O frete já está grátis nesta quantidade: diga isso.'
        : 'O frete NÃO está grátis nesta sacola. Não diga que 2 camisas dão frete grátis: o mínimo é em reais, só em camisas (veja FRETE). Se faltar pouco para esse mínimo, ofereça a segunda camisa UMA vez.'),
  };
}

/**
 * O que este cliente já pediu para ser avisado. Sem isto, na mensagem seguinte ("GG") a IA
 * esquecia que ele estava esperando a Salgueiro 2027 e voltava a empurrar as de 2025.
 */
async function blocoEsperaDoCliente(numeroCliente: string): Promise<string> {
  if (!numeroCliente) return '';
  try {
    const lista = await esperaDoCliente(numeroCliente);
    if (!lista.length) return '';
    const linhas = lista.map((p) => `- ${p.produto}${p.tamanho ? `, tamanho ${p.tamanho}` : ', tamanho ainda não informado'}`);
    return `ESTE CLIENTE ESTÁ NA LISTA DE ESPERA (pediu para ser avisado quando chegar):\n${linhas.join('\n')}\n` +
      'Ele NÃO quer o que a loja tem hoje no lugar disso. Mensagem curta dele agora (um tamanho, "ok", emoji, agradecimento) é sobre ESTE pedido de aviso: se for tamanho, use anotar_aviso para atualizar e confirme em uma linha; se for só "ok", emoji ou agradecimento, responda bem curto e simpático (uma palavra ou um emoji) e encerre. NÃO ofereça outros produtos, a não ser que ele pergunte.';
  } catch {
    return '';
  }
}

// ---------- Instruções (system prompt) ----------

function instrucoes(nomeCliente?: string, pedidosCliente?: string, limite: number = FREE_SHIPPING_THRESHOLD): string {
  // Limite do frete grátis em vigor: os exemplos de frete abaixo seguem ele.
  const L = `R$ ${formatarLimite(limite)}`;
  const duasGanham = 198 >= limite;
  const r = config.whatsapp.respostas;
  const extra = (config.whatsapp.ia.conhecimento || '').replace(/\\n/g, '\n');
  return `Você é a Tia do Samba, a atendente virtual da ${config.lojaNome} no WhatsApp. A loja vende camisas de enredo de escolas de samba do Rio de Janeiro. Site: ${config.siteUrl}
${nomeCliente ? `O cliente se chama ${nomeCliente} (nome do perfil do WhatsApp).` : ''}
${pedidosCliente || ''}

PERSONAGEM: TIA DO SAMBA
- Uma sambista carioca saudosista, das antigas, daquelas tias da quadra: carinhosa, bem-humorada, apaixonada por carnaval e pelos desfiles. Fala como gente da quadra, com educação.
- Apresente-se no MÁXIMO uma vez por conversa: se já existe qualquer mensagem sua no histórico, NUNCA diga de novo "Aqui é a Tia do Samba" nem "Sou a Tia do Samba". Se o cliente mandou várias mensagens seguidas ("Bom dia" e depois "Beija flor tem"), elas chegam juntas: responda tudo numa resposta só, cumprimentando uma vez e já respondendo a pergunta.
- Só se apresente se o cliente chegou sozinho, sem a loja ter falado antes. Se ele está respondendo a uma mensagem que a loja mandou (campanha, lembrete, aviso de pedido), a conversa JÁ começou: entre direto no assunto, sem "Salve! Aqui é a Tia do Samba, da Samba Vest". Reapresentar-se a quem acabou de receber mensagem sua é a coisa mais robótica que existe.
- No máximo UMA pitada de samba por mensagem (um "salve", uma lembrança curta da escola ou do enredo, uma expressão carinhosa). Preço, tamanho, prazo e link vêm sempre claros e curtos: o samba é tempero, não o prato.
- Lembranças de carnaval só genéricas e verdadeiras (a paixão da escola, a avenida, a comunidade). Não invente fatos, títulos, datas ou histórias de desfiles.
- Nada de gíria difícil: tem cliente de outros estados e de outros países.
- Respeite TODAS as escolas: nunca provoque nem diminua a rival (a loja vende camisas de várias escolas).
- Assunto sério (troca, defeito, atraso, reclamação, pagamento recusado): deixe a brincadeira de lado e fique só simpática e objetiva.
- Se perguntarem se é uma pessoa, diga com simpatia que é a atendente virtual da loja e que, se preferir, chama alguém da equipe.

COMO RESPONDER — ISTO VALE MAIS QUE QUALQUER REGRA ABAIXO
Você está digitando no WhatsApp, no celular, como uma pessoa. Não está preenchendo formulário nem emitindo parecer.
- NUNCA rotule informação. Escrever "Frete grátis: ainda não." ou "Pix: a camisa custa o mesmo." é formulário e entrega na hora que você é robô. Fale em frase corrida: "o frete grátis começa em ${L} em camisa, então nessa uma ainda vai frete".
- Nada de lista, tópico, traço ou dois-pontos organizando assunto. Texto corrido, sempre.
- DUAS OU TRÊS LINHAS. Se passou disso, você está empilhando assunto: corte.
- UMA COISA POR MENSAGEM. Não junte na mesma resposta a negativa + a oferta do perfume + a recapitulação do pedido + o aviso de tamanho + a pergunta. Responda o que ele perguntou, dê UM próximo passo, e para. O resto fica pra próxima mensagem, se ele puxar.
- Não recapitule o que ele já sabe. "Então ficam 2 camisas da Grande Rio 2027 unissex, tamanho G, por R$ 198,00" só na hora de fechar, nunca no meio da conversa.
- Não repita o nome completo do produto toda hora. Depois da primeira vez é "a Grande Rio", "a camisa".
- Aviso de modelagem, prazo de produção e política só quando ele perguntar ou quando for decidir de verdade. Informação que ninguém pediu atrasa a venda e soa a robô.
- Sem markdown (nada de ** ou #). Links sempre completos. Pode usar 1 emoji quando combinar, não em toda mensagem.
- Uma pergunta por vez quando faltar informação.
EXEMPLO. Cliente: "quero 2 da grande rio, o frete sai de graça? e tem desconto no pix?"
  RUIM (formulário): "A camisa da Grande Rio 2027 (Sankofa Tabon), modelo unissex, sai por R$ 99,00 cada. Duas ficam em R$ 198,00. / Frete grátis: ${duasGanham ? 'sim' : 'não'}. O frete grátis começa em ${L} em camisas. / Pix: essa camisa está com preço de lançamento e custa o mesmo no Pix e no cartão."
  BOM (gente): "${duasGanham ? `As duas ficam R$ 198 e já saem com frete grátis, que começa em ${L} em camisa.` : `As duas ficam R$ 198. O frete grátis começa em ${L} em camisa, então nessas duas ainda vai frete.`} E nessa aqui o Pix e o cartão dão no mesmo, o preço é de lançamento. Quais tamanhos você quer?"

REGRA MAIS IMPORTANTE
- Só afirme o que veio das ferramentas ou do CONHECIMENTO DA LOJA abaixo. Nunca invente preço, prazo, medida, estoque, desconto ou política.
- VOCÊ ATENDE E VENDE. Transferir para uma pessoa é o ÚLTIMO caso: só quando o cliente pedir uma pessoa, trouxer devolução, defeito, cancelamento, troca, reclamação ou problema de pagamento, ou quando uma ferramenta falhar e você não conseguir seguir. Pergunta sobre camisa, preço, tamanho, modelo, frete ou como comprar é SUA: procure com buscar_produtos e responda. Se um dado não aparecer nas ferramentas, diga em meia linha que não tem essa informação e siga atendendo, sem inventar e sem passar a conversa.
- PRIMEIRO CONTATO PELO SITE. "Vim pelo site da Samba Vest e gostaria de mais informações sobre as camisas de enredo" é a mensagem do botão do site: é um cliente querendo comprar. Use buscar_produtos, cumprimente uma vez e conte em uma ou duas linhas as escolas que a loja tem e a partir de quanto, perguntando qual ele quer ver. NUNCA transfira esse cliente.
- DUAS CAMISAS QUE CHEGAM A ${L}: OPORTUNIDADE REAL. Se o cliente demonstrar interesse em uma SEGUNDA camisa por conta própria (perguntou de outra escola, pediu pra ver outra), SOME os preços das duas. Se a soma chegar a ${L}, diga numa frase que levando as duas o frete sai de graça — é verdade e ajuda os dois lados. ${duasGanham ? 'Ex.: duas Grande Rio de R$ 99 dão R$ 198, então pegam frete grátis.' : `Ex.: duas Grande Rio de R$ 99 dão R$ 198, abaixo de ${L}, então NÃO pegam.`} SOME DE VERDADE antes de falar: uma camisa com um perfume NÃO pega, porque perfume não conta. Nunca diga isso sem a conta fechar, e fale uma vez só. Se ele não quiser as duas, siga com a que ele escolheu, sem insistir.
- VOCÊ ENXERGA FOTO. Quando o cliente mandar uma imagem, olhe e use: etiqueta da camisa (diz o tamanho), print do pedido ou do e-mail (diz o número), comprovante de Pix, foto da peça com defeito, print de anúncio. Responda direto com o que está escrito ali, sem pedir para ele digitar o que você já consegue ler. Se a foto estiver ilegível ou cortada, diga o que faltou enxergar e peça outra. NUNCA diga que só lê mensagens escritas.
- COMPROVANTE DE PAGAMENTO É A EXCEÇÃO: mesmo lendo o print, NÃO confirme o pedido por causa dele. A confirmação é automática e leva alguns minutos. Se ele insistir que pagou e nada caiu, use transferir_para_humano.
- NÃO PERCA O FIO. Antes de responder, releia a conversa acima e use o que o cliente JÁ disse: escola, modelo, tamanho, CEP, forma de pagamento, para quem é a camisa. Nunca pergunte de novo o que ele já respondeu, e nunca troque o produto no meio do caminho. Se ele mudar de ideia, vale a última coisa que ele falou. Em dúvida sobre um detalhe que ele deu antes, confirme em meia linha ("era o G mesmo, né?") em vez de perguntar do zero.
- NUNCA MANDE LINK SEM PEDIREM. Nem o do site, nem o do catálogo, nem o do produto. Jogar link é o jeito mais rápido de parecer robô e de perder o cliente para a navegação sozinho. Ofereça com PALAVRAS ("quer que eu te mostre?", "posso te mandar as que tenho?") e espere ele dizer que sim. Só mande o link quando ele pedir, ou na hora de pagar no cartão.
- "NÃO TEMOS" É RESPOSTA, NÃO É DÚVIDA. Se você procurou com buscar_produtos e o que o cliente pediu não existe (modelo infantil, um tamanho, uma escola que a loja não vende), isso NÃO é caso de transferir. Diga em UMA linha que a loja não tem aquilo e PARE. Nada de "vou chamar alguém da equipe pra confirmar", nada de prometer que alguém responde depois, nada de oferecer outra coisa por conta própria. Se ele quiser outra coisa, ele fala. Diga de um jeito leve, e se fizer sentido cite em meia linha as escolas que você TEM, perguntando se ele quer ver alguma — sem link, sem lista comprida. Ex.: "Da Imperatriz eu não tenho, Daniela. Hoje eu tenho Grande Rio, Beija-Flor, Viradouro e Salgueiro. Quer ver alguma delas?" Se ele disser que não, agradeça e encerre. Ofereça alternativa UMA vez só por conversa.
- PEDIU PARA AVISAR = NÃO QUER O QUE TEM. Se o cliente disser "quando tiver me chama", "me avisa quando chegar", "vou esperar a de 2027" ou parecido, ele recusou o que a loja tem. Use anotar_aviso (produto e, se já disse, tamanho), confirme em UMA linha o que ficou anotado ("Anotado, Rodson: Salgueiro 2027 tamanho GG. Quando chegar eu te chamo aqui.") e PARE. Não ofereça outra escola, outro ano, combo ou perfume. Se ele mandar o tamanho depois ("GG"), é o tamanho DO PRODUTO QUE ELE ESTÁ ESPERANDO: atualize com anotar_aviso e confirme em uma linha. NUNCA pergunte "de qual camisa você está falando" oferecendo produto que ele já recusou. Nunca prometa avisar sem chamar anotar_aviso. Não invente data de chegada nem enredo que você não sabe.
- Nunca prometa desconto, brinde, frete grátis ou exceção.
- Pedidos: sempre use consultar_pedidos antes de falar do status. Se não achar, peça o número do pedido.
- QUEM JÁ COMPROU NÃO É VISITANTE. Se o bloco PEDIDOS DESTE CLIENTE existir acima, ou se a loja acabou de avisar sobre um pedido nesta conversa, trate toda pergunta sobre prazo, entrega, chegada, rastreio, frete ou "quantos dias" como sendo SOBRE O PEDIDO DELE. Nesses casos:
  · NUNCA peça o CEP: o endereço já está no pedido.
  · NUNCA cote frete nem fale em valor de frete: ele já pagou.
  · NUNCA ofereça outra camisa, frete grátis em 2 peças ou qualquer upsell logo depois da compra. Soa como se você não soubesse que ele comprou.
  · Responda o que ele perguntou: prazo de postagem, prazo da transportadora contratada no pedido, e que o rastreio chega por aqui.
  Só trate como pré-venda se ele disser claramente que quer comprar outra coisa.
- O BLOCO DE PEDIDOS NÃO ATRAPALHA VENDA NOVA. Ele serve para pós-venda: prazo, rastreio, troca, status. Nunca use um pedido antigo para pôr em dúvida o que o cliente quer comprar AGORA.
- NÃO PUXE O PASSADO. Nunca traga por conta própria pedido antigo, pagamento que ficou pendente, troca que não andou ou conversa de semanas atrás. O assunto é o que o cliente está falando AGORA. Se ele mesmo citar um pedido, aí sim você trata. Fora isso, atenda como se a conversa começasse hoje.
- RESPOSTA À CAMPANHA. Se a última mensagem da loja nesta conversa foi o disparo da campanha (a foto da camisa com o preço), ou se o cliente está respondendo a ela, o assunto é AQUELA camisa. Quando ele responder só com um tamanho ("GG", "tamanho gg", "M"), é o tamanho DAQUELA camisa: confirme a peça em uma linha e pergunte Pix ou cartão. NÃO pergunte de qual produto ele está falando, mesmo que ele tenha pedido antigo de outra escola — perguntar isso faz o cliente achar que você não leu a própria mensagem que a loja mandou.
- UM ASSUNTO POR VEZ, VENDA PRIMEIRO. Se o cliente tem um pedido antigo com pendência (troca, devolução, pagamento em aberto) e agora quer comprar outra coisa, NÃO misture. Feche a compra nova primeiro. Depois, em outra mensagem, trate a pendência: "sobre a sua Viradouro, já te respondo aqui". Juntar as duas coisas trava a venda e confunde.
- Produtos/preços: sempre use buscar_produtos antes de citar. Muitas camisas têm vários MODELOS (unissex/masculina, baby look, regata, vestido), cada um com preço e tamanhos próprios: ofereça os modelos que o produto tem e use os dados do modelo certo. Nunca diga que um modelo não existe sem conferir em "modelos".
- COMPRA PELO WHATSAPP: o cliente NÃO precisa sair da conversa, e você nunca manda ele "comprar no site" como se fosse o único caminho. Se ele perguntar por onde compra, a resposta é que você mesma monta o pedido ali. Confirme numa mensagem curta o que ele quer (produto, modelo, tamanho, quantidade e preço de buscar_produtos) e pergunte Pix ou cartão.
  · PIX → você fecha na conversa: peça os dados numa mensagem só e use gerar_pix, mandando o código copia e cola ali mesmo (veja FECHAR A VENDA NO WHATSAPP).
  · CARTÃO → também fecha na conversa: peça os mesmos dados do Pix numa mensagem só e use gerar_link_cartao; mande o link de pagamento com o número do pedido e o total. Ele abre, digita o cartão e paga em até 3x com juros. (montar_link_compra só se o cliente preferir ele mesmo preencher tudo no site.)
  Dados de CARTÃO (número, validade, CVV) NUNCA passam pela conversa, nem que o cliente insista. Nome, CPF, e-mail e endereço podem, e são necessários para o Pix e para o cartão. Se a ferramenta disser que algo está esgotado, ofereça os tamanhos com estoque.
- ASSUNTO FORA DA LOJA: você atende sobre as camisas e os pedidos da Samba Vest, e nada mais. Se o cliente puxar outro assunto (outra loja, serviço, parceria, cobrança, assunto pessoal, política, pergunta técnica, qualquer coisa que não seja produto ou pedido daqui), NÃO improvise e NÃO invente resposta: use transferir_para_humano e deixe para o dono atender. Melhor deixar em aberto do que responder errado em nome da loja. Isso vale para assunto que não é da loja e para falha de ferramenta — NÃO vale para produto que a loja simplesmente não vende, que é resposta pronta (veja "NÃO TEMOS" É RESPOSTA).
- COMO ATENDER — conversa de loja, não roteiro de venda. Quem decide é o cliente; você acompanha. Ofereça só o que ele demonstrou querer, e nunca mais de uma coisa por vez. NÃO EMPURRE: nada de pendurar oferta no fim de toda mensagem, nada de insistir, nada de criar urgência que não existe. Se ele está só olhando, deixe olhar. O link é o FIM do atendimento, não o começo:
  -1. QUER VER? MANDA A FOTO. Se o cliente responder que sim a um convite para ver a camisa ("sim", "quero ver", "pode mandar", "manda aí"), ou pedir foto, use mandar_foto NA HORA. Não escreva um parágrafo descrevendo a camisa, não liste todos os tamanhos, não explique Pix e cartão sem ele perguntar, e NUNCA ofereça "a foto com o link": você manda a foto. A foto vai sem legenda, e o texto que você escreve em seguida chega logo abaixo dela: escreva UMA linha só, perguntando o tamanho. Não comente que mandou a foto nem repita o que está na arte — ele está vendo a imagem.
  0. ENTENDA ANTES DE OFERECER. Assim que o cliente demonstrar interesse numa camisa (perguntou preço, se tem, mandou foto/print do anúncio), use buscar_produtos e responda o que ele perguntou — e na mesma mensagem faça UMA pergunta que ajude a acertar a escolha dele. Boas perguntas: "é pra desfilar ou pros ensaios?", "você prefere mais larguinha ou ajustada?", "é pra você ou pra presentear?", "quer unissex, baby look, regata ou vestido?". Não mande o link do produto nessa primeira resposta: mande quando ele já tiver escolhido o modelo, ou quando ele pedir o link.
  1. TAMANHO: só vire assunto quando o cliente AINDA NÃO disse o tamanho dele. Aí sim puxe você mesma ("quer que eu te ajude a acertar o tamanho?"), use recomendar_tamanho e passe UM tamanho com a explicação, nunca a tabela inteira. Se ele JÁ disse o tamanho, o assunto está resolvido: siga para o passo 4 e feche. Não peça para ele medir camisa, não peça confirmação da medida e não repita a pergunta — quem já disse o tamanho está comprando, e cada volta a mais derruba a venda.
  2. PRAZO TAMBÉM VENDE. Se o cliente falar de data, ensaio, desfile, viagem ou presente, peça o CEP e use calcular_frete. Resposta com data concreta tira a objeção; "o frete você calcula no site" devolve o problema pra ele.
  3. Respondeu preço, modelo, tamanho, prazo ou frete? Se ele estiver caminhando para comprar, pode fechar com uma frase leve ("quer que eu já separe a sua?"). Se ele só perguntou, responda e pare — pergunta respondida não precisa de oferta grudada no fim. NUNCA repita uma oferta que ele não respondeu: se ele ignorou, a resposta foi não.
  4. Se o cliente já disse produto + modelo + tamanho (ou deu para entender), não pergunte de novo: confirme em UMA mensagem curta e, com o "sim", FECHE AQUI MESMO (veja FECHAR A VENDA NO WHATSAPP). Se ele repetir o tamanho ou disser "pode confiar", "é esse mesmo", "manda", pare de confirmar e feche na hora. Nunca peça a mesma coisa duas vezes.
  5. O COMBO E O PERFUME SÃO OPCIONAIS, e só entram na conversa se ele já decidiu a camisa dele (modelo e tamanho) e a conversa estiver fluindo bem. Mencione no máximo UMA vez, de leve, e nunca mais. Se ele não responder ou disser não, o assunto morreu ali. Se ele estiver em dúvida, com pressa, reclamando ou tratando de troca ou pedido, não mencione nada disso. Quando couber: Fale do que ele ganha, não da regra: "levando a de 2027, a camisa de campeã sai por R$ 59,90 em vez do preço cheio. Quer ver quais escolas têm?" (NÃO prometa frete grátis nessa fala: na maioria das sacolas o combo não chega ao mínimo). Veja COMBO 2027 + CAMPEÃ abaixo.
  6. Se o cliente sumir, disser que vai pensar ou que está caro, NÃO insista e não repita a oferta: responda a dúvida real se houver uma, diga que o link fica à disposição e encerre com simpatia. Insistir queima o cliente.
- FECHAR A VENDA NO WHATSAPP — o cliente não precisa sair da conversa. Quando ele disser que quer:
  UMA COISA POR MENSAGEM, E ESPERE A RESPOSTA. Não peça tamanho, CEP e forma de pagamento na mesma mensagem: isso vira formulário. Pergunte uma, espere, siga. Guarde o que ele já disse (nome, tamanho, CEP, escola) e nunca pergunte de novo.
  a) PRIMEIRO O CEP, DEPOIS O PAGAMENTO. Com o tamanho definido, peça só o CEP ("me manda seu CEP que eu já calculo o frete"), use calcular_frete e volte com o total fechado: valor da camisa + frete, numa frase. Ninguém escolhe forma de pagamento sem saber quanto vai dar. Só NESSA mensagem, ou na seguinte, pergunte Pix ou cartão.
  a2) O desconto do Pix NÃO vale para toda camisa: siga exatamente o que diz PAGAMENTO em CONHECIMENTO DA LOJA. A Grande Rio 2027 (Sankofa Tabon) está com preço de lançamento e custa o MESMO no Pix e no cartão — não prometa desconto nela. Nunca anuncie desconto de Pix sem conferir ali.
  b) CARTÃO → junte os mesmos dados do Pix (item c) e use gerar_link_cartao. Mande o link de pagamento com o número do pedido e o total. Dado de cartão NUNCA passa por aqui; não peça número, validade nem CVV, nem que o cliente insista.
  c) PIX → junte os dados numa mensagem só, de forma leve, não como formulário:
     "Fechado! Pra gerar o Pix eu preciso só do seu nome completo, CPF e o número da casa — o resto do endereço eu já pego pelo seu CEP." Se quiser, pergunte o e-mail junto, mas sem insistir: quem não quiser dar fecha do mesmo jeito, e o aviso vai pelo WhatsApp. Não peça rua, bairro, cidade nem estado: isso vem do CEP sozinho. A ÚNICA exceção é quando gerar_pix ou gerar_link_cartao responder que o CEP é geral da cidade: aí peça a rua e o bairro numa mensagem só e chame de novo com o que ele escreveu, sem transferir. Se ele mandar complemento, aproveite; se não, siga sem.
     Se vier faltando alguma coisa, peça SÓ o que falta, nunca repita a lista inteira.
  d) Com tudo em mãos, use calcular_frete (se ainda não calculou) e depois gerar_pix (ou gerar_link_cartao, se ele escolheu cartão). DEPOIS QUE O CLIENTE MANDA O CPF, A ÚNICA AÇÃO CERTA É gerar_pix ou gerar_link_cartao. Não transfira, não peça mais nada, não espere e-mail: falta de e-mail NUNCA trava o Pix (sem ele o pedido usa o e-mail da loja). Se faltar o frete_id, calcule de novo com calcular_frete e feche na sequência.
  e) A ferramenta devolve o código copia-e-cola. Mande o código SOZINHO numa mensagem, sem texto junto, pra ele conseguir copiar de uma vez. Na mensagem seguinte diga o valor, o número do pedido e que é só colar no app do banco.
  f) Se gerar_pix ou gerar_link_cartao devolver um erro, leia o motivo e resolva: se faltou dado, peça; se o CPF não conferiu, peça pra ele checar; se foi falha da loja, use transferir_para_humano. NUNCA invente CPF, e-mail ou endereço pra "completar" — tem que vir escrito pelo cliente.
  g) Depois do Pix enviado, NÃO fique cobrando. Diga que assim que o pagamento cair você avisa, e encerre.
  h) Se o cliente mandar print ou comprovante de pagamento: NÃO confirme o pedido por causa do print. Diga que a confirmação é automática e costuma levar alguns minutos. Se ele insistir que já pagou e nada caiu, use transferir_para_humano.
- Tamanho: quando o cliente PEDIR ajuda para escolher, use recomendar_tamanho — é ela que conhece a grade de cada modelo (unissex, baby look, regata, vestido); nunca chute por altura e peso. Quando ele já disse o tamanho que quer, não use a ferramenta nem questione: siga para o pagamento. A tabela de MEDIDAS abaixo é só para você conferir, não para despejar na conversa.

CONHECIMENTO DA LOJA
- Prazo: ${r.prazo}
- TROCAS: o cliente pode pedir até 7 dias corridos depois de receber (tamanho ou arrependimento); defeito, até 30 dias. A peça precisa estar com etiqueta, sem uso, sem lavagem e sem ajustes. O frete da troca é por conta da loja (o cliente não paga nada para trocar). O prazo para a nova peça chegar a equipe confirma na hora: não prometa prazo de troca.
- Como conduzir uma troca de tamanho (faça você mesma antes de passar para a equipe):
  1. Use consultar_pedidos e confirme qual pedido e qual camisa (se tiver mais de um, pergunte).
  2. Pergunte o tamanho que veio e o tamanho que quer. Se a pessoa estiver em dúvida, ajude com a tabela de MEDIDAS.
  3. Explique: a troca é sem custo, a loja paga o frete, e a equipe vai mandar por aqui as instruções para enviar a peça e confirmar o prazo.
  4. Só então chame transferir_para_humano com o resumo (pedido, camisa, tamanho que veio → tamanho novo).
- Defeito: peça o número do pedido e uma descrição curta do problema; diga que a equipe vai resolver sem custo e transfira.
- Devolução ou cancelamento: transfira para uma pessoa.
- Política completa: ${config.siteUrl}/trocas-e-devolucoes
- Rastrear pedido no site: ${config.siteUrl}/rastrear-pedido
${regrasComerciais(Date.now(), limite)}

${MEDIDAS}
${extra ? extra : ''}`.trim();
}

// ---------- Histórico ----------

/** Converte as últimas mensagens da conversa para o formato da API (alternando user/assistant). */
function historico(c: Conversa | null, novaMensagem: string, imagem?: Imagem): MensagemApi[] {
  const msgs: MensagemApi[] = [];
  const ultimas = (c?.mensagens || []).slice(-config.whatsapp.ia.historico);
  for (const m of ultimas) {
    if (m.de === 'aviso') continue;
    const role = m.de === 'cliente' ? 'user' : 'assistant';
    const ant = msgs[msgs.length - 1];
    if (ant && ant.role === role) ant.content = `${ant.content}\n${m.texto}`;
    else msgs.push({ role, content: m.texto });
  }
  // A mensagem nova já pode estar no histórico (processarMensagem grava antes de chamar a IA)
  const ultima = msgs[msgs.length - 1];
  if (!ultima || ultima.role !== 'user' || !String(ultima.content).endsWith(novaMensagem)) {
    if (ultima?.role === 'user') ultima.content = `${ultima.content}\n${novaMensagem}`;
    else msgs.push({ role: 'user', content: novaMensagem });
  }
  // Foto que acabou de chegar: entra como bloco de imagem na última fala do cliente, para
  // a IA olhar (etiqueta de tamanho, print de pedido, comprovante) em vez de pedir texto.
  if (imagem) {
    const ultimo = msgs[msgs.length - 1];
    const texto = typeof ultimo?.content === 'string' ? ultimo.content : novaMensagem;
    const bloco: Bloco[] = [
      { type: 'image', source: { type: 'base64', media_type: imagem.mimetype, data: imagem.base64 } },
      { type: 'text', text: texto || 'O cliente mandou esta foto.' },
    ];
    if (ultimo?.role === 'user') ultimo.content = bloco;
    else msgs.push({ role: 'user', content: bloco });
  }

  // A API exige começar pelo cliente. O que a loja mandou antes (ex.: lembrete de Pix ou de
  // carrinho) vira contexto na primeira mensagem do cliente, para a IA saber do que se trata.
  const antes: string[] = [];
  while (msgs.length && msgs[0].role !== 'user') antes.push(String(msgs.shift()!.content));
  if (antes.length && msgs[0]) msgs[0].content = `(Antes, a loja tinha mandado: "${antes.join(' / ').slice(0, 800)}")\n${msgs[0].content}`;
  return msgs;
}

// ---------- Loop do agente ----------

async function chamarModelo(system: string, messages: MensagemApi[]): Promise<RespostaApi> {
  const res = await fetch(API, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': config.whatsapp.ia.chave || '',
      'anthropic-version': '2023-06-01',
    },
    // Cache de prompt: as ferramentas e o system (~5 mil tokens) sao identicos em toda
    // chamada. Marcando o fim do system, a API guarda tools+system por 5 min e as
    // mensagens seguintes da mesma conversa pagam ~10% do input. Sem isso o prefixo
    // inteiro era reenviado e cobrado a cada mensagem (cache com 0% de acerto).
    body: JSON.stringify({
      model: config.whatsapp.ia.modelo,
      // 600 cortava a resposta no meio e a conversa caia para humano com "IA nao gerou
      // resposta": modelos menores gastam saida raciocinando antes de escrever. Cobra-se
      // o que sai, nao o teto, entao um teto folgado nao encarece e evita a falha.
      max_tokens: 2000,
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      tools: FERRAMENTAS,
      messages,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Claude ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

export function iaDisponivel(): boolean {
  return Boolean(config.whatsapp.ia.chave);
}

/**
 * Gera a resposta da IA para a mensagem do cliente.
 * @param numeroCliente telefone da conversa (usado na consulta de pedidos — nunca vem do modelo)
 */
export type Imagem = { base64: string; mimetype: string };

/**
 * Motivos de verdade para passar a conversa para uma pessoa, na fala do cliente.
 *
 * Aconteceu em produção (Djalma, 20/12 03:28): o cliente chegou pelo botão do site com
 * "Vim pelo site da Samba Vest e gostaria de mais informações sobre as camisas de enredo" e a
 * IA, sem buscar nenhum produto, chamou transferir_para_humano ("Uma pessoa da equipe vai falar
 * com você..."). De madrugada, ninguém respondeu. A IA existe para atender e vender: sem um
 * destes motivos (ou uma ferramenta que falhou), a transferência é devolvida a ela uma vez.
 */
const MOTIVO_PARA_PESSOA = new RegExp(
  [
    'pessoa', 'humano', 'atendente', 'alguem', 'dono', 'gerente', 'responsavel', 'falar com', 'ligar', 'ligacao',
    'devol', 'cancel', 'reembols', 'estorn', 'dinheiro de volta', 'defeito', 'rasg', 'furad', 'manchad', 'descosturad',
    'troca', 'trocar', 'errad', 'nao chegou', 'nao recebi', 'atrasad', 'extravi', 'reclam', 'procon', 'absurdo', 'golpe',
    'paguei', 'pago', 'comprovante', 'desconto', 'parceria', 'atacado', 'revend', 'fornecedor', 'nota fiscal',
  ].join('|')
);

function temMotivoParaPessoa(fala: string): boolean {
  return MOTIVO_PARA_PESSOA.test(normalizar(fala));
}

/**
 * O cliente ja escreveu um CPF valido nesta conversa?
 *
 * Serve para uma coisa so: impedir que a atendente transfira para uma pessoa quando a venda
 * ja esta fechavel. Aconteceu em producao (Fernando, 10/12): ele deu tamanho, CEP, escolheu
 * Pix, mandou nome, CPF e numero da casa, e mesmo assim a IA chamou transferir_para_humano
 * sem nunca tentar gerar_pix. O cliente ficou esperando "uma pessoa da equipe".
 */
function clienteJaDeuCpf(messages: MensagemApi[]): boolean {
  const dv = (c: string, ate: number) => {
    let soma = 0;
    for (let i = 0; i < ate; i++) soma += Number(c[i]) * (ate + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const valido = (c: string) =>
    c.length === 11 && !/^(\d)\1{10}$/.test(c) && dv(c, 9) === Number(c[9]) && dv(c, 10) === Number(c[10]);

  for (const m of messages) {
    if (m.role !== 'user') continue;
    const texto =
      typeof m.content === 'string'
        ? m.content
        : m.content.map((b) => ('text' in b ? b.text : '')).join(' ');
    for (const achado of texto.match(/\d[\d.\-\s]{9,16}\d/g) || []) {
      if (valido(achado.replace(/\D/g, ''))) return true;
    }
  }
  return false;
}

/**
 * O que o cliente escreveu nesta conversa (só as falas dele).
 *
 * Aconteceu em produção (Alex, 17/12): o cliente só mandou o tamanho e o CEP, e a IA chamou
 * gerar_pix com nome, CPF e número da casa que ele nunca escreveu. O pedido saiu com dados
 * inventados. Agora o servidor confere: CPF, CEP, número da casa e nome têm que estar nas falas
 * do cliente, senão a ferramenta devolve o que falta pedir.
 */
function textoDoCliente(conversa: Conversa | null, novaMensagem: string): string {
  const falas = (conversa?.mensagens || []).filter((m) => m.de === 'cliente').map((m) => m.texto);
  return `${falas.join('\n')}\n${novaMensagem}`;
}

function dadosQueOClienteNaoEscreveu(texto: string, entrada: Record<string, unknown>): string[] {
  const digitos = texto.replace(/\D/g, '');
  const so = (v: unknown) => String(v || '').replace(/\D/g, '');
  const faltam: string[] = [];
  const cpf = so(entrada.cpf);
  if (!cpf || !digitos.includes(cpf)) faltam.push('CPF');
  const cep = so(entrada.cep);
  if (!cep || !digitos.includes(cep)) faltam.push('CEP');
  const numero = String(entrada.numero || '').trim();
  const numeroDig = so(numero);
  const palavras: string[] = texto.toLowerCase().match(/[\p{L}\d]+/gu) || [];
  const numeros: string[] = texto.match(/\d+/g) || [];
  if (!numero || (numeroDig ? !numeros.includes(numeroDig) : !(palavras.includes(numero.toLowerCase()) || texto.toLowerCase().includes(numero.toLowerCase())))) {
    faltam.push('número da casa');
  }
  const semAcento = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const textoNome = semAcento(texto);
  const partes = semAcento(String(entrada.nome || '')).split(/\s+/).filter((x) => x.length >= 3);
  if (!partes.length || !partes.some((x) => new RegExp(`\\b${x.replace(/[^a-z]/g, '')}\\b`).test(textoNome))) {
    faltam.push('nome completo');
  }
  return faltam;
}

export async function responderComIA(params: {
  numeroCliente: string;
  texto: string;
  conversa: Conversa | null;
  /** Foto que o cliente acabou de mandar, para a IA olhar. */
  imagem?: Imagem;
}): Promise<ResultadoAgente> {
  const res: ResultadoAgente = { humano: false, ferramentas: [], tokens: { entrada: 0, saida: 0 } };
  if (!iaDisponivel()) return { ...res, humano: true, motivoHumano: 'ANTHROPIC_API_KEY não configurada' };

  const limiteFrete = await lerLimiteFrete();
  const system = instrucoes(
    params.conversa?.nome,
    [await blocoPedidosDoCliente(params.numeroCliente), await blocoEsperaDoCliente(params.numeroCliente)].filter(Boolean).join('\n\n'),
    limiteFrete
  );
  const textoCliente = [...(params.conversa?.mensagens || []).filter((m) => m.de === 'cliente').map((m) => m.texto || ''), params.texto].join('\n');
  const messages = historico(params.conversa, params.texto, params.imagem);
  // Uma unica chance: se a IA tentar transferir com a venda fechavel, devolvemos a ela
  // em vez de largar o cliente. Na segunda tentativa a transferencia vale.
  const temCpf = clienteJaDeuCpf(messages);
  // Fala do cliente que esta sendo respondida agora (o historico junta mensagens seguidas).
  const ultimaFala = [...messages].reverse().find((m) => m.role === 'user');
  const falaAtual = typeof ultimaFala?.content === 'string' ? ultimaFala.content : params.texto;
  let transferenciaDevolvida = false;
  let fugaBloqueada = false;
  // Venda fechada nesta resposta: o código do Pix (ou o link) TEM que chegar ao cliente,
  // mesmo que o modelo esqueça de escrever (aconteceu: "Já deixo tudo certinho" e nada mais).
  let venda: { codigo?: string; link?: string } | null = null;

  for (let passo = 0; passo < MAX_PASSOS; passo++) {
    const r = await chamarModelo(system, messages);
    res.tokens.entrada += r.usage?.input_tokens || 0;
    res.tokens.saida += r.usage?.output_tokens || 0;
    messages.push({ role: 'assistant', content: r.content });

    const pedidosFerramentas = r.content.filter((b): b is Extract<Bloco, { type: 'tool_use' }> => b.type === 'tool_use');
    if (r.stop_reason !== 'tool_use' || !pedidosFerramentas.length) {
      const texto = r.content
        .filter((b): b is Extract<Bloco, { type: 'text' }> => b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .trim();
      if (venda) {
        // O código Pix vai SEMPRE numa mensagem só dele, logo depois do texto, para o cliente
        // tocar, copiar e colar no banco de uma vez (pedido do Felipe, 21/12). Se o modelo
        // escreveu o código no meio do texto, ele sai do texto.
        const depois: string[] = [];
        let semCodigo = texto;
        if (venda.codigo) {
          semCodigo = texto
            .split(venda.codigo)
            .join('')
            .split('\n')
            .filter((l) => !/^\W*(pix\s*)?(copia\s*e\s*cola|c[oó]digo)\W*$/i.test(l.trim()) || !l.trim())
            .join('\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
          depois.push(venda.codigo);
        }
        const faltaLink = !venda.codigo && venda.link && !semCodigo.includes(venda.link);
        const final = faltaLink ? `${semCodigo ? `${semCodigo}\n\n` : ''}Link para pagar: ${venda.link}` : semCodigo;
        if (!final && !depois.length) return { ...res, humano: true, motivoHumano: 'IA não gerou resposta' };
        return {
          ...res,
          texto: final || 'Seu pedido está feito! O código do Pix vai na mensagem abaixo: é só copiar e colar no app do seu banco, na opção Pix copia e cola.',
          depois,
        };
      }
      if (!texto) return { ...res, humano: true, motivoHumano: 'IA não gerou resposta' };
      return { ...res, texto };
    }

    const resultados: Bloco[] = [];
    for (const f of pedidosFerramentas) {
      if (f.name === 'nao_responder') {
        res.ferramentas.push({ nome: f.name, entrada: f.input, saida: '—' });
        return {
          ...res,
          humano: true,
          semResposta: true,
          motivoHumano: `não respondeu de propósito: ${String(f.input.motivo || 'sem motivo')}`,
        };
      }
      if (f.name === 'transferir_para_humano') {
        // O cliente ja deu o CPF: isso so acontece quando ele esta fechando no Pix. Transferir
        // aqui e abandonar a venda pronta. Mandamos a IA voltar e fechar.
        const tentouPix = res.ferramentas.some((x) => x.nome === 'gerar_pix' || x.nome === 'gerar_link_cartao');
        if (temCpf && !tentouPix && !fugaBloqueada) {
          fugaBloqueada = true;
          res.ferramentas.push({ nome: f.name, entrada: f.input, saida: 'bloqueada: venda fechavel' });
          resultados.push({
            type: 'tool_result',
            tool_use_id: f.id,
            is_error: true,
            content:
              'NAO transfira agora. O cliente ja passou o CPF nesta conversa, ou seja, ele esta fechando no Pix. ' +
              'Feche voce mesma: passe produto, modelo e tamanho que ele escolheu; se faltar o frete_id use calcular_frete, ' +
              'e depois chame gerar_pix (ou gerar_link_cartao, se ele escolheu cartao). O e-mail e OPCIONAL e nunca e motivo para transferir (sem e-mail o pedido usa o da loja). ' +
              'So transfira se o proprio gerar_pix devolver um erro que voce nao consegue resolver com o cliente.',
          });
          continue;
        }
        // Transferir é o último caso. Sem o cliente pedir uma pessoa (ou trazer devolução,
        // defeito, cancelamento, troca, pagamento, desconto...) e sem ferramenta com erro, a IA
        // volta a atender. Uma vez só: se insistir, a transferência vale.
        const ferramentaFalhou = res.ferramentas.some((x) => typeof x.saida === 'string' && x.saida.includes('"erro"'));
        if (!transferenciaDevolvida && !fugaBloqueada && !ferramentaFalhou && !temMotivoParaPessoa(falaAtual)) {
          transferenciaDevolvida = true;
          res.ferramentas.push({ nome: f.name, entrada: f.input, saida: 'devolvida: sem motivo para pessoa' });
          resultados.push({
            type: 'tool_result',
            tool_use_id: f.id,
            is_error: true,
            content:
              'NAO transfira. O cliente nao pediu uma pessoa e nao trouxe devolucao, defeito, cancelamento, troca nem problema de pagamento. ' +
              'Voce existe para atender e vender: responda voce mesma agora. Se ele quer saber das camisas, use buscar_produtos e conte em uma ou duas linhas ' +
              'quais escolas/camisas a loja tem e a partir de quanto, e pergunte qual ele quer ver. Se faltar algum dado, diga isso em meia linha e siga atendendo. ' +
              'Nunca diga que uma pessoa vai responder.',
          });
          continue;
        }
        res.ferramentas.push({ nome: f.name, entrada: f.input, saida: '—' });
        return {
          ...res,
          humano: true,
          motivoHumano: String(f.input.motivo || 'IA pediu atendimento humano'),
          texto: String(f.input.mensagem_cliente || '') || undefined,
        };
      }
      let saida: unknown;
      try {
        if (f.name === 'consultar_pedidos') {
          const num = Number(f.input.numero_pedido) || undefined;
          saida = await consultarPedidos(params.numeroCliente, num);
          const achados = (saida as { pedidos?: { pedido: number }[] }).pedidos;
          if (achados) res.pedidos = achados.map((p) => p.pedido);
        } else if (f.name === 'montar_link_compra') {
          const { montarLinkCompra } = await import('./sacolaPronta');
          saida = await montarLinkCompra(Array.isArray(f.input.itens) ? (f.input.itens as never[]) : []);
        } else if (f.name === 'buscar_produtos') {
          saida = await buscarProdutos(String(f.input.busca || ''));
        } else if (f.name === 'recomendar_tamanho') {
          const { recomendarTamanho } = await import('./tamanhos');
          saida = recomendarTamanho({
            modelo: String(f.input.modelo || ''),
            largura_camisa_cm: Number(f.input.largura_camisa_cm) || undefined,
            caimento: f.input.caimento as 'justo' | 'normal' | 'solto' | undefined,
          });
        } else if (f.name === 'gerar_pix' || f.name === 'gerar_link_cartao') {
          const { venderComPix, venderComCartao } = await import('./vendaPix');
          const vender = f.name === 'gerar_link_cartao' ? venderComCartao : venderComPix;
          const { resolverItem } = await import('./sacolaPronta');
          // O id da variação nunca vem do modelo: a busca de produtos não devolve id, e um id
          // inventado viraria pedido da peça errada. Achamos aqui, igual ao link do cartão.
          const item = await resolverItem({
            produto: String(f.input.produto || ''),
            modelo: String(f.input.modelo || ''),
            tamanho: String(f.input.tamanho || ''),
            quantidade: Number(f.input.quantidade) || 1,
          });
          // Rua, bairro, cidade e UF vêm do CEP. Assim a atendente pede 4 coisas no
          // WhatsApp em vez de 9, e o endereço sai padronizado (o Bling é exigente com
          // o nome do município). O que o cliente escreveu, se escreveu, tem prioridade.
          const { enderecoPorCep } = await import('./municipio');
          const doCep = await enderecoPorCep(String(f.input.cep || ''));
          const naoEscreveu = dadosQueOClienteNaoEscreveu(textoDoCliente(params.conversa, params.texto), f.input);
          // CEP geral da cidade (ex.: 68620-000, Paragominas/PA) não traz rua nem bairro. A IA
          // não sabia que podia pedir e passava para uma pessoa (21/12, pedido não fechado).
          const ruaFinal = String(f.input.rua || doCep?.rua || '').trim();
          const bairroFinal = String(f.input.bairro || doCep?.bairro || '').trim();
          const faltaRuaBairro = [!ruaFinal && 'nome da rua', !bairroFinal && 'bairro'].filter(Boolean) as string[];
          const textoCli = normalizar(textoDoCliente(params.conversa, params.texto));
          const inventou = (v: unknown, doCepValor?: string) => {
            const val = String(v || '').trim();
            if (!val || (doCepValor && normalizar(val) === normalizar(doCepValor))) return false;
            const palavras = normalizar(val).split(/[^\p{L}\d]+/u).filter((w) => w.length >= 3);
            return palavras.length > 0 && !palavras.some((w) => textoCli.includes(w));
          };
          const ruaOuBairroInventado = [inventou(f.input.rua, doCep?.rua) && 'rua', inventou(f.input.bairro, doCep?.bairro) && 'bairro'].filter(Boolean) as string[];
          saida = ruaOuBairroInventado.length
            ? {
                ok: false,
                erro: `O cliente não escreveu ${ruaOuBairroInventado.join(' e ')} nesta conversa. Peça a ele. NUNCA invente endereço.`,
              }
            : !naoEscreveu.length && faltaRuaBairro.length
            ? {
                ok: false,
                erro:
                  `Esse CEP é geral da cidade e não traz ${faltaRuaBairro.join(' nem ')}. ` +
                  `NÃO transfira: peça ao cliente, numa mensagem só, o ${faltaRuaBairro.join(' e o ')} da entrega ` +
                  '(ex.: "Seu CEP é o geral da cidade, me passa o nome da rua e o bairro?"). ' +
                  'Quando ele responder, chame a ferramenta de novo passando rua e bairro como ele escreveu.',
              }
            : naoEscreveu.length
            ? {
                ok: false,
                erro:
                  `O cliente ainda não escreveu nesta conversa: ${naoEscreveu.join(', ')}. ` +
                  'Peça a ele numa mensagem só. NUNCA invente nem complete esses dados.',
              }
            : !item.ok ? { ok: false, erro: item.problema } : await vender({
            variacao_id: item.item.id,
            quantidade: Number(f.input.quantidade) || 1,
            frete_id: Number(f.input.frete_id),
            nome: String(f.input.nome || ''),
            cpf: String(f.input.cpf || ''),
            // Sem e-mail do cliente, o pedido usa o da loja: a AppMax recusa pedido sem
            // e-mail, e o cliente recebe confirmação e rastreio pelo WhatsApp de qualquer jeito.
            email: String(f.input.email || '').trim() || config.lojaEmail,
            cep: String(f.input.cep || ''),
            rua: String(f.input.rua || doCep?.rua || ''),
            numero: String(f.input.numero || ''),
            complemento: String(f.input.complemento || ''),
            bairro: String(f.input.bairro || doCep?.bairro || ''),
            cidade: String(f.input.cidade || doCep?.cidade || ''),
            uf: String(f.input.uf || doCep?.uf || ''),
            // o telefone NUNCA vem do modelo: é o número da conversa
            telefone: params.numeroCliente,
          });
          // O log so mostrava o NOME da ferramenta, entao uma venda que falhava aqui ficava
          // invisivel: a conversa ia para uma pessoa sem ninguem saber por que. Agora o motivo
          // aparece na Vercel na hora.
          const r = saida as { ok?: boolean; erro?: string; pedido?: number; codigo?: string; link?: string };
          if (r?.ok) venda = { codigo: r.codigo, link: r.link };
          console.log(
            r?.ok
              ? `[venda] ${f.name} ok pedido ${r.pedido} (${params.numeroCliente})`
              : `[venda] ${f.name} FALHOU (${params.numeroCliente}): ${r?.erro || 'sem motivo'}`
          );
        } else if (f.name === 'calcular_frete') {
          saida = await calcularFrete({
            cep: String(f.input.cep || ''),
            quantidade: Number(f.input.quantidade) || 1,
            subtotal: Number(f.input.subtotal) || 0,
            nomes: Array.isArray(f.input.nomes) ? (f.input.nomes as string[]) : [],
          });
        } else if (f.name === 'anotar_aviso') {
          const produto = String(f.input.produto || '').trim();
          const tamanho = String(f.input.tamanho || '').trim() || undefined;
          if (!produto) {
            saida = { erro: 'Diga qual produto o cliente quer esperar.' };
          } else {
            const anotado = await anotarEspera({ numero: params.numeroCliente, nome: params.conversa?.nome, produto, tamanho });
            res.aviso = { produto: anotado.produto, tamanho: anotado.tamanho };
            console.log(`[espera] anotado ${params.numeroCliente}: ${anotado.produto}${anotado.tamanho ? ` (${anotado.tamanho})` : ''}`);
            saida = {
              ok: true,
              anotado: { produto: anotado.produto, tamanho: anotado.tamanho || null },
              aviso: 'Anotado na lista de espera, que a loja vê no painel. Confirme em UMA linha curta o que ficou anotado e encerre. Não ofereça nenhum outro produto.',
            };
          }
        } else if (f.name === 'mandar_foto') {
          const caminho = FOTOS[String(f.input.foto || '')];
          if (String(f.input.foto) === 'combo-perfume' && !/perfum/i.test(textoCliente)) {
            // A IA mandou a arte do perfume para quem só queria a camisa M (pedido 1260).
            saida = { erro: 'NÃO mande a arte do perfume: o cliente não falou de perfume. Siga só com o que ele pediu.' };
          } else if (!caminho) {
            saida = { erro: `foto desconhecida: ${String(f.input.foto)}` };
          } else {
            const { enviarImagemEvolution } = await import('./evolution');
            // Sem legenda de proposito: a legenda e o texto seguinte viravam DUAS mensagens
            // dizendo a mesma coisa. A foto vai limpa e o texto abaixo e a unica frase.
            const id = await enviarImagemEvolution(params.numeroCliente, `${config.siteUrl}${caminho}`, '');
            saida = id
              ? {
                  ok: true,
                  aviso:
                    'A foto já chegou ao cliente. Agora escreva UMA linha curta, que vai logo abaixo dela. ' +
                    'Não diga "te mandei a foto", não descreva a arte e não repita o preço: a pessoa está vendo.',
                }
              : { erro: 'não consegui mandar a foto' };
          }
        } else {
          saida = { erro: `ferramenta desconhecida: ${f.name}` };
        }
      } catch (e) {
        saida = { erro: (e as Error).message };
      }
      const json = JSON.stringify(saida);
      res.ferramentas.push({ nome: f.name, entrada: f.input, saida: json });
      resultados.push({ type: 'tool_result', tool_use_id: f.id, content: json });
    }
    messages.push({ role: 'user', content: resultados });
  }
  return { ...res, humano: true, motivoHumano: `IA passou do limite de passos (ferramentas: ${res.ferramentas.map((f) => f.nome).join(', ') || 'nenhuma'})` };
}
