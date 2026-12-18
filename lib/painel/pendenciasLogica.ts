// Pendências a enviar: regras puras (sem rede) da tela /painel/pendencias.
//
// Pendente = pedido pago ("Pago · a enviar", status processing) e ainda sem código de rastreio.
// Quando o rastreio aparece, a automação conclui o pedido e ele sai da lista.
// A tela só lê: não gera nota, não compra etiqueta e não avisa cliente.
import type { PedidoResumo } from './dados.ts';

type MetaItem = { key: string; value: unknown; display_key?: string; display_value?: unknown };

const TAMANHO = /^(PP|P|M|G|GG|XG|XGG|EG|EGG|G\d|XG\d|\d{1,2}|U|ÚNICO|UNICO)$/i;

const limpar = (v: unknown) =>
  String(v ?? '')
    .replace(/<[^>]*>/g, '')
    .trim();

/** Tamanho da peça: atributo da variação no item do pedido; senão, o fim do nome ("Camisa X - G"). */
export function tamanhoDoItem(nome: string, meta?: MetaItem[]): string {
  for (const m of meta || []) {
    if (/tamanho|size/i.test(m.display_key || '') || /^(pa_)?(tamanho|size)$/i.test(m.key)) {
      const v = limpar(m.display_value ?? m.value);
      if (v) return v.toUpperCase();
    }
  }
  const fim = nome.split(/\s[-–]\s/).pop()?.trim() || '';
  return fim !== nome.trim() && TAMANHO.test(fim) ? fim.toUpperCase() : '';
}

/** Nome do produto sem o tamanho no fim ("Camisa X - G" → "Camisa X"). */
export function nomeSemTamanho(nome: string, tamanho: string): string {
  if (!tamanho) return nome.trim();
  const partes = nome.split(/\s[-–]\s/);
  if (partes.length > 1 && partes[partes.length - 1].trim().toUpperCase() === tamanho.toUpperCase()) {
    return partes.slice(0, -1).join(' - ').trim();
  }
  return nome.trim();
}

/** Nome do serviço de frete sem a marca de frete grátis. */
export function servicoFrete(freteNome: string): string {
  return freteNome.replace(/\s*\(FRETE GR[ÁA]TIS\)\s*/i, '').trim() || 'Frete não informado';
}

export const freteGratis = (freteNome: string) => /FRETE GR[ÁA]TIS/i.test(freteNome);

export type Situacao = { texto: string; ok: boolean | 'meio' };

/** Onde está a nota fiscal, pelo que o pedido guarda (o painel não consulta nem mexe no Bling). */
export function situacaoNota(m: PedidoResumo['marcas']): Situacao {
  if (m.nfeChave) return { texto: 'NF-e autorizada', ok: true };
  if (m.nfe && m.nfeEnviada) return { texto: 'NF-e enviada, sem autorização ainda', ok: 'meio' };
  if (m.nfe) return { texto: 'NF-e gerada, não transmitida', ok: 'meio' };
  if (m.bling) return { texto: 'Só o pedido no Bling, sem nota', ok: false };
  return { texto: 'Não está no Bling', ok: false };
}

/** Onde está a etiqueta, pelo que o pedido guarda. Etiqueta feita direto no site do Melhor Envio só aparece quando o rastreio chega. */
export function situacaoEtiqueta(m: PedidoResumo['marcas']): Situacao {
  if (m.etiqueta) return { texto: 'Etiqueta comprada', ok: true };
  if (m.envio) return { texto: 'No carrinho do Melhor Envio', ok: 'meio' };
  return { texto: 'Etiqueta não registrada no pedido', ok: false };
}

export const ehPendente = (p: PedidoResumo) => p.status === 'processing' && !p.marcas.rastreio;

/** Pedidos pagos sem rastreio, do pago há mais tempo para o mais novo. */
export function pendentesAEnviar(lista: PedidoResumo[]): PedidoResumo[] {
  return lista.filter(ehPendente).sort((a, b) => (a.pago || a.criado) - (b.pago || b.criado));
}

export type LinhaPeca = { produto: string; tamanho: string; qtd: number };
export type ResumoPendencias = {
  pedidos: number;
  pecas: number;
  freteCobrado: number;
  porServico: { servico: string; pedidos: number; gratis: number; frete: number }[];
  porPeca: LinhaPeca[];
};

export function resumoPendencias(pendentes: PedidoResumo[]): ResumoPendencias {
  const servicos = new Map<string, { servico: string; pedidos: number; gratis: number; frete: number }>();
  const pecas = new Map<string, LinhaPeca>();
  let totalPecas = 0;
  let frete = 0;
  for (const p of pendentes) {
    frete += p.frete;
    const nome = servicoFrete(p.freteNome);
    const s = servicos.get(nome) || { servico: nome, pedidos: 0, gratis: 0, frete: 0 };
    s.pedidos += 1;
    s.frete += p.frete;
    if (freteGratis(p.freteNome)) s.gratis += 1;
    servicos.set(nome, s);
    for (const i of p.itens) {
      const tamanho = i.tamanho ?? tamanhoDoItem(i.nome);
      const produto = nomeSemTamanho(i.nome, tamanho);
      const chave = `${produto}|${tamanho}`;
      const l = pecas.get(chave) || { produto, tamanho, qtd: 0 };
      l.qtd += i.qtd;
      pecas.set(chave, l);
      totalPecas += i.qtd;
    }
  }
  return {
    pedidos: pendentes.length,
    pecas: totalPecas,
    freteCobrado: Math.round(frete * 100) / 100,
    porServico: [...servicos.values()].sort((a, b) => b.pedidos - a.pedidos || a.servico.localeCompare(b.servico)),
    porPeca: [...pecas.values()].sort((a, b) => a.produto.localeCompare(b.produto) || ordemTamanho(a.tamanho) - ordemTamanho(b.tamanho)),
  };
}

const ORDEM = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'G1', 'G2', 'G3', 'G4', 'XGG', 'EG', 'EGG'];
function ordemTamanho(t: string): number {
  const i = ORDEM.indexOf(t.toUpperCase());
  return i >= 0 ? i : 100 + (Number(t) || 0);
}

/** Dias inteiros desde o pagamento (ou a criação, se não tiver data de pagamento). */
export const diasEsperando = (p: PedidoResumo, agora = Date.now()) => Math.max(0, Math.floor((agora - (p.pago || p.criado)) / 86_400_000));
