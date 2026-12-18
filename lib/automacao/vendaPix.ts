// Venda fechada dentro do WhatsApp: cria o pedido de verdade e devolve o Pix copia-e-cola.
//
// Por que passar pelo /api/checkout em vez de criar o pedido na mão: é lá que moram as regras
// comerciais (desconto Pix, combo, frete grátis a partir do mínimo), a cotação de frete refeita no
// servidor e a validação de CPF, CEP e estoque. Duplicar isso aqui seria criar uma segunda verdade
// que uma hora diverge da do site.
import { config } from './config';
import { obterPedido } from './woocommerce';

export type VendaPix = {
  ok: boolean;
  erro?: string;
  pedido?: number;
  total?: number;
  codigo?: string;
  imagem?: string;
  link?: string;
};

export type DadosVenda = {
  variacao_id: number;
  quantidade?: number;
  frete_id: number;
  nome: string;
  cpf: string;
  email: string;
  cep: string;
  rua: string;
  numero: string;
  complemento?: string;
  bairro: string;
  cidade: string;
  uf: string;
  telefone: string;
};

const soDigitos = (v: string) => (v || '').replace(/\D/g, '');

/** Confere os dígitos verificadores do CPF (o checkout também confere, mas aqui o erro sai legível para a IA). */
function cpfValido(valor: string): boolean {
  const c = soDigitos(valor);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (ate: number) => {
    let soma = 0;
    for (let i = 0; i < ate; i++) soma += Number(c[i]) * (ate + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

function faltando(d: DadosVenda): string[] {
  const campos: [keyof DadosVenda, string][] = [
    ['nome', 'nome completo'],
    ['cpf', 'CPF'],
    ['email', 'e-mail'],
    ['cep', 'CEP'],
    ['rua', 'rua'],
    ['numero', 'número da casa'],
    ['bairro', 'bairro'],
    ['cidade', 'cidade'],
    ['uf', 'estado (UF)'],
  ];
  return campos.filter(([k]) => !String(d[k] || '').trim()).map(([, r]) => r);
}

/**
 * Cria o pedido e gera o Pix. Devolve `ok: false` com um motivo em português
 * sempre que algo faltar — a IA repassa esse motivo ao cliente.
 */
export async function venderComPix(dados: DadosVenda): Promise<VendaPix> {
  return venderNoWhatsapp(dados, 'pix');
}

/**
 * Cria o pedido no cartão e devolve o link de pagamento da AppMax (o mesmo para onde o
 * checkout do site manda quem escolhe cartão). O número do cartão o cliente digita no
 * link, nunca no WhatsApp.
 */
export async function venderComCartao(dados: DadosVenda): Promise<VendaPix> {
  return venderNoWhatsapp(dados, 'cartao');
}

async function venderNoWhatsapp(dados: DadosVenda, forma: 'pix' | 'cartao'): Promise<VendaPix> {
  const pendentes = faltando(dados);
  if (pendentes.length) return { ok: false, erro: `Ainda falta: ${pendentes.join(', ')}.` };
  if (!cpfValido(dados.cpf)) return { ok: false, erro: 'O CPF não confere. Peça para o cliente conferir os números.' };
  if (soDigitos(dados.cep).length !== 8) return { ok: false, erro: 'O CEP precisa ter 8 dígitos.' };
  if (!/^[A-Za-z]{2}$/.test(dados.uf.trim())) return { ok: false, erro: 'O estado precisa ser a sigla de 2 letras (ex.: RJ).' };
  if (!Number.isInteger(dados.variacao_id) || dados.variacao_id <= 0) return { ok: false, erro: 'Faltou o produto ou o tamanho escolhido.' };
  if (!Number.isInteger(dados.frete_id) || dados.frete_id <= 0) return { ok: false, erro: 'Calcule o frete antes (calcular_frete devolve o id da opção).' };

  const site = (config.siteUrl || '').replace(/\/$/, '');
  const quantidade = Math.min(Math.max(Number(dados.quantidade) || 1, 1), 20);

  let criado: { success?: boolean; error?: string; orderId?: number; total?: string; paymentUrl?: string };
  try {
    const r = await fetch(`${site}/api/checkout`, {
      method: 'POST',
      cache: 'no-store',
      signal: AbortSignal.timeout(60_000),
      headers: {
        'Content-Type': 'application/json',
        // Dispensa o limite por IP: todas as vendas do WhatsApp sairiam do mesmo IP da Vercel
        // e a partir da décima o checkout recusaria clientes legítimos.
        'x-sv-origem': 'whatsapp',
        'x-sv-token': config.evolution.webhookToken || '',
        'x-sv-chave-limite': soDigitos(dados.telefone) || 'whatsapp',
      },
      body: JSON.stringify({
        paymentMethod: forma === 'cartao' ? 'appmax_credit' : 'appmax_pix',
        // Marca a venda como vinda do atendimento do WhatsApp. Sem isto o pedido
        // nasce sem origem e some dos relatorios por canal do painel.
        origem: { source: 'whatsapp', medium: 'ia', campaign: 'atendimento' },
        items: [{ id: dados.variacao_id, quantity: quantidade }],
        shipping: { id: dados.frete_id },
        cliente: {
          nome: dados.nome.trim(),
          email: dados.email.trim(),
          telefone: dados.telefone,
          numeroDocumento: soDigitos(dados.cpf),
          endereco: dados.rua.trim(),
          numero: dados.numero.trim(),
          complemento: (dados.complemento || '').trim(),
          bairro: dados.bairro.trim(),
          cidade: dados.cidade.trim(),
          cep: soDigitos(dados.cep),
          uf: dados.uf.trim().toUpperCase(),
        },
      }),
    });
    criado = await r.json();
  } catch (e) {
    return { ok: false, erro: `Não consegui criar o pedido agora (${(e as Error).message}). Chame uma pessoa da loja.` };
  }
  if (!criado?.success || !criado.orderId) {
    return { ok: false, erro: criado?.error || 'O checkout recusou o pedido.' };
  }

  const numero = Number(criado.orderId);
  if (forma === 'cartao') {
    const url = String(criado.paymentUrl || '');
    const link = url.startsWith('http') ? url : url ? `${site}${url.startsWith('/') ? '' : '/'}${url}` : '';
    if (!link) return { ok: false, pedido: numero, erro: `O pedido ${numero} foi criado, mas o link do cartão não veio. Chame uma pessoa da loja.` };
    return { ok: true, pedido: numero, total: Number(criado.total) || undefined, link };
  }
  let chave = '';
  try {
    chave = String((await obterPedido(numero))?.order_key || '');
  } catch {
    // segue sem a chave: cai no link de pagamento
  }
  if (!chave) {
    return { ok: true, pedido: numero, total: Number(criado.total) || undefined, link: `${site}/pagamento/pix/${numero}` };
  }

  const { gerarPix } = await import('../pagamento/pix');
  const pix = await gerarPix(numero, chave);
  if (!pix.ok || !pix.codigo) {
    // O pedido existe; só o Pix não saiu. Manda o cliente para a tela de pagamento em vez de perder a venda.
    return { ok: true, pedido: numero, total: Number(criado.total) || undefined, link: `${site}/pagamento/pix/${numero}?k=${encodeURIComponent(chave)}` };
  }
  return {
    ok: true,
    pedido: numero,
    total: pix.total ?? (Number(criado.total) || undefined),
    codigo: pix.codigo,
    imagem: pix.imagem,
    link: `${site}/pagamento/pix/${numero}?k=${encodeURIComponent(chave)}`,
  };
}
