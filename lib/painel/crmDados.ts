// Junta o CRM do WhatsApp com os pedidos do WooCommerce (pelo telefone).
import { telefoneWhatsapp } from '../automacao/whatsapp';
import { listarConversas } from '../automacao/conversas';
import { integracoes } from '../automacao/config';
import { kvGet, kvSet } from '../automacao/kv';
import { chaveTelefone } from '../automacao/whatsapp';
import { ContatoCrm, Etapa, importarConversas, listarContatos, obterContato, obterContatos, salvarContato } from './crm';
import { pedidosRecentes, PedidoResumo, STATUS_PAGO } from './dados';

export type ContatoComPedidos = ContatoCrm & {
  pedidosWoo: PedidoResumo[];
  pagos: number;
  gasto: number;
  pendentes: number;
};

/** Importa conversas antigas para o CRM no máximo a cada 10 minutos. */
async function importarSePreciso(): Promise<void> {
  if (!integracoes.kv()) return;
  if (await kvGet<number>('crm:importado').catch(() => null)) return;
  await importarConversas(await listarConversas(300));
  await kvSet('crm:importado', 1, 600);
}

export function pedidosPorTelefone(pedidos: PedidoResumo[]): Map<string, PedidoResumo[]> {
  const mapa = new Map<string, PedidoResumo[]>();
  for (const p of pedidos) {
    const k = chaveTelefone(p.cliente.telefone);
    if (!k) continue;
    mapa.set(k, [...(mapa.get(k) || []), p]);
  }
  return mapa;
}

export function enriquecer(c: ContatoCrm, porTel: Map<string, PedidoResumo[]>): ContatoComPedidos {
  const ps = (porTel.get(c.chave) || []).sort((a, b) => b.criado - a.criado);
  const pagos = ps.filter((p) => STATUS_PAGO.includes(p.status));
  return {
    ...c,
    pedidosWoo: ps,
    pagos: pagos.length,
    gasto: pagos.reduce((s, p) => s + p.total, 0),
    pendentes: ps.filter((p) => p.status === 'pending').length,
  };
}

/** Dias depois do pagamento em que o enviado vira pós-venda (o pedido já deve ter chegado). */
const DIAS_PARA_POS_VENDA = 12;
/** Dias sem pagar em que o pedido gerado vira "não fechou". */
const DIAS_SEM_PAGAR = 3;

/** Em que coluna do quadro o pedido coloca o cliente. */
export function etapaDoPedido(p: PedidoResumo, agora = Date.now()): Etapa | null {
  const dias = (ms: number) => (agora - ms) / 86_400_000;
  if (p.status === 'completed' || p.marcas.rastreio || p.marcas.avisoEnviado)
    return dias(p.pago || p.criado) > DIAS_PARA_POS_VENDA ? 'pos-venda' : 'enviado';
  if (p.status === 'processing') return 'cliente';
  if (p.status === 'pending' || p.status === 'on-hold') return dias(p.criado) > DIAS_SEM_PAGAR ? 'perdido' : 'pagamento';
  if (p.status === 'cancelled' || p.status === 'failed') return 'perdido';
  return null;
}

/** Telefone no formato do WhatsApp (55 + DDD + número). */
function numeroWhatsapp(tel: string): string {
  const d = telefoneWhatsapp(tel);
  if (d) return d;
  const so = tel.replace(/\D/g, '').replace(/^0+/, '');
  return so.startsWith('55') && so.length >= 12 ? so : `55${so}`;
}

/** Quantos dias de pedidos entram sozinhos no quadro. */
const DIAS_NO_QUADRO = 90;

/**
 * Todo pedido (gerado, pago, enviado) vira cartão no quadro, mesmo sem conversa no WhatsApp.
 * O cartão anda sozinho quando o pedido muda de situação; se o pedido não mudou, fica onde a loja
 * arrastou. Só grava no banco o que mudou.
 */
export async function sincronizarPedidosNoCrm(porTel: Map<string, PedidoResumo[]>, agora = Date.now()): Promise<number> {
  let mudou = 0;
  const candidatos: { chave: string; ps: PedidoResumo[]; ultimo: PedidoResumo; etapa: Etapa; marca: string }[] = [];
  for (const [chave, ps] of porTel) {
    const ultimo = [...ps].sort((a, b) => b.criado - a.criado)[0];
    if (!ultimo || agora - ultimo.criado > DIAS_NO_QUADRO * 86_400_000) continue;
    const etapa = etapaDoPedido(ultimo, agora);
    if (!etapa) continue;
    candidatos.push({ chave, ps, ultimo, etapa, marca: `${ultimo.id}:${etapa}` });
  }
  // Uma leitura só para achar quem mudou; quem mudou é lido de novo logo antes de gravar
  const lidos = await obterContatos(candidatos.map((c) => c.chave));
  for (const [i, { chave, ps, ultimo, etapa, marca }] of candidatos.entries()) {
    if (lidos[i]?.marcaPedido === marca) continue;
    const atividade = Math.max(ultimo.criado, ultimo.pago || 0);
    const atual = await obterContato(chave);
    if (atual?.marcaPedido === marca) continue;
    const c: ContatoCrm = atual || {
      chave,
      numero: numeroWhatsapp(ultimo.cliente.telefone),
      nome: ultimo.cliente.nome !== 'Sem nome' ? ultimo.cliente.nome : undefined,
      etapa,
      etiquetas: [],
      notas: [],
      criadoEm: ultimo.criado,
      ultimaAtividade: atividade,
      naoLidas: 0,
      mensagensCliente: 0,
    };
    c.etapa = etapa;
    c.marcaPedido = marca;
    c.ultimaAtividade = Math.max(c.ultimaAtividade || 0, atividade);
    if (!c.nome && ultimo.cliente.nome !== 'Sem nome') c.nome = ultimo.cliente.nome;
    c.pedidos = [...new Set([...(c.pedidos || []), ...ps.map((p) => p.id)])].slice(-20);
    await salvarContato(c);
    mudou++;
  }
  return mudou;
}

export async function contatosCrm(): Promise<{ contatos: ContatoComPedidos[]; erroPedidos: string }> {
  await importarSePreciso().catch(() => undefined);
  let erroPedidos = '';
  let porTel = new Map<string, PedidoResumo[]>();
  try {
    porTel = pedidosPorTelefone(await pedidosRecentes(365, { rapido: true }));
    await sincronizarPedidosNoCrm(porTel).catch(() => undefined);
  } catch (e) {
    erroPedidos = (e as Error).message;
  }
  const lista = await listarContatos(1000);
  return { contatos: lista.map((c) => enriquecer(c, porTel)), erroPedidos };
}
