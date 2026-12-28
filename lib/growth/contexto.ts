// Junta o estado REAL da loja para a Central de comando, a rotina e as metas.
// Cada fonte é lida à parte: se uma falhar (WooCommerce lento, Meta fora), as outras seguem
// e a tela diz o que ficou de fora. Nada aqui grava na loja.
import { listarAbandonos, type Abandono } from '../automacao/abandono';
import { config, integracoes } from '../automacao/config';
import { listarConversas } from '../automacao/conversas';
import { listarEspera } from '../automacao/listaEspera';
import { acabandoPrimeiro, rankingCamisas } from '../painel/analytics';
import { estoque as lerEstoque, pedidosRecentes, type LinhaEstoque, type PedidoResumo } from '../painel/dados';
import { somaFunil } from '../painel/funil';
import { calcularLucro } from '../painel/lucro';
import { ehPedidoInterno, lucroDoPedido } from '../painel/margem';
import { diaLocal, pago, pendencias } from '../painel/metricas';
import { contaParaMinimoFrete } from '../shipping';
import { lerLimiteFrete } from '../configLoja';
import { listarAprovacoes, listarMetas } from './armazem';
import type { Funil, PedidoFrete } from './comandoLogica';
import { intervaloMeta, type Meta, type PeriodoMeta, type ValoresPeriodo } from './metasLogica';
import type { Automacao, Contexto } from './rotinaLogica';
import { listarConteudo } from './conteudo';
import { resumoDoDia } from './conteudoLogica';

const DIA = 86_400_000;

async function tentar<T>(nome: string, falhas: string[], fn: () => Promise<T>, reserva: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    falhas.push(`${nome}: ${(e as Error).message}`.slice(0, 160));
    return reserva;
  }
}

/** Valores de um intervalo, sempre separando faturamento de lucro estimado. */
export function valoresDoIntervalo(pedidos: PedidoResumo[], inicio: number, fim: number): ValoresPeriodo {
  const pagos = pedidos.filter((p) => pago(p) && !ehPedidoInterno(p)).filter((p) => {
    const t = p.pago || p.criado;
    return t >= inicio && t < fim;
  });
  const faturamento = pagos.reduce((s, p) => s + p.total, 0);
  const lucro = pagos.reduce((s, p) => s + lucroDoPedido(p).lucro, 0);
  const pecas = pagos.reduce((s, p) => s + p.itens.reduce((t, i) => t + i.qtd, 0), 0);
  return { faturamento, lucro, pedidos: pagos.length, pecas, ticket: pagos.length ? faturamento / pagos.length : 0 };
}

/** Subtotal que conta para o frete grátis (perfume fica de fora), por pedido. */
const baseFrete = (p: PedidoResumo) => p.itens.reduce((s, i) => s + (contaParaMinimoFrete(i.nome) ? i.total : 0), 0);
const baseCarrinho = (a: Abandono) => a.itens.reduce((s, i) => s + (contaParaMinimoFrete(i.nome) ? i.preco * i.qtd : 0), 0);

export type Estado = {
  agora: number;
  dia: string;
  pedidos: PedidoResumo[];
  estoque: LinhaEstoque[] | null;
  falhas: string[];
  hoje: ValoresPeriodo;
  ontem: ValoresPeriodo;
  semana: ValoresPeriodo;
  semanaAnterior: ValoresPeriodo;
  mes: ValoresPeriodo;
  funil7d: Funil | null;
  pedidosComErro: number;
  aDespachar: number;
  pixParados: { qtd: number; valor: number };
  conversasEsperando: number;
  carrinhos: Abandono[];
  listaEspera: number;
  aprovacoesPendentes: number;
  metas: Meta[];
  campea?: string;
  campeaAcabando?: string;
  estoqueAcabando: string[];
  anuncios7d: { gasto: number; noPrejuizo: boolean; roas: number | null; roasEquilibrio: number | null; lucroDepoisDosAnuncios: number } | null;
  freteParaSimular: { pagos: PedidoFrete[]; carrinhos: number[] };
  quaseFreteGratis: { pedidos: number; carrinhos: number };
  /** Limite do frete grátis em vigor (configuração aprovada, ou o padrão do código). */
  limiteFrete: number;
  automacoes: Automacao[];
  conteudoHoje?: Contexto['conteudoHoje'];
};

export async function lerEstado(agora = Date.now()): Promise<Estado> {
  const falhas: string[] = [];
  const dia = diaLocal(agora);
  const dias7 = Array.from({ length: 7 }, (_, i) => diaLocal(agora - i * DIA));
  // Tudo ao mesmo tempo: antes os pedidos vinham primeiro e o resto esperava por eles.
  const [pedidos, estoque, conversas, carrinhos, espera, aprovacoes, metas, limiteFrete, funilSite, anunciosTotais, conteudo] = await Promise.all([
    tentar('Pedidos', falhas, () => pedidosRecentes(60, { rapido: true }), [] as PedidoResumo[]),
    tentar('Estoque', falhas, () => lerEstoque({ rapido: true }), null as LinhaEstoque[] | null),
    tentar('WhatsApp', falhas, () => listarConversas(100), []),
    tentar('Carrinhos', falhas, () => listarAbandonos(24 * 30), [] as Abandono[]),
    tentar('Lista de espera', falhas, () => listarEspera(), []),
    tentar('Aprovações', falhas, () => listarAprovacoes(), []),
    tentar('Metas', falhas, () => listarMetas(), [] as Meta[]),
    lerLimiteFrete(true),
    tentar('Funil', falhas, () => somaFunil(dias7), null),
    // Anúncios: só leitura, últimos 7 dias
    integracoes.metaAds()
      ? tentar(
          'Anúncios',
          falhas,
          async () => {
            const { totais } = await import('../automacao/metaAds');
            return totais({ desde: dias7[6], ate: dias7[0] });
          },
          null
        )
      : Promise.resolve(null),
    tentar('Conteúdo', falhas, () => listarConteudo(), null as Awaited<ReturnType<typeof listarConteudo>> | null),
  ]);

  const int = (p: PeriodoMeta) => intervaloMeta(p, agora);
  const hojeI = int('dia');
  const semanaI = int('semana');
  const mesI = int('mes');
  const hoje = valoresDoIntervalo(pedidos, hojeI.inicio, hojeI.fim);
  const ontem = valoresDoIntervalo(pedidos, hojeI.inicio - DIA, hojeI.inicio);
  const semana = valoresDoIntervalo(pedidos, semanaI.inicio, semanaI.fim);
  const semanaAnterior = valoresDoIntervalo(pedidos, semanaI.inicio - 7 * DIA, semanaI.inicio - 7 * DIA + (agora - semanaI.inicio));
  const mes = valoresDoIntervalo(pedidos, mesI.inicio, mesI.fim);

  // Funil dos últimos 7 dias (contadores anônimos do site) + pagos no mesmo intervalo
  const funil7d: Funil | null = funilSite
    ? { ...funilSite, pago: pedidos.filter((p) => pago(p) && dias7.includes(diaLocal(p.pago || p.criado))).length }
    : null;

  const pend = pendencias(pedidos, { bling: integracoes.bling(), envios: integracoes.melhorEnvio() }, agora);
  const qtd = (tipo: string) => pend.find((p) => p.tipo === tipo)?.pedidos || [];
  const pix = qtd('pix');

  // Conversa esperando: a última mensagem é do cliente, nos últimos 3 dias
  const conversasEsperando = conversas.filter((c) => {
    const ultima = c.mensagens[c.mensagens.length - 1];
    if (ultima?.id && ultima.id === c.semRespostaId) return false; // robô ou propaganda: a IA calou de propósito
    return ultima && ultima.de === 'cliente' && agora - ultima.em < 3 * DIA;
  }).length;

  const pagos14 = pedidos.filter((p) => pago(p) && agora - (p.pago || p.criado) < 14 * DIA && !ehPedidoInterno(p));
  const top = rankingCamisas(pagos14, 3).filter((x) => /camisa/i.test(x.nome));
  const campea = top[0]?.nome;
  const acabando = estoque ? acabandoPrimeiro(pedidos, estoque, agora, 6).filter((l) => l.q <= 3) : [];
  const estoqueAcabando = acabando.map((l) => `${l.produto.replace(/\s+-\s+.*$/, '')} ${l.variacao}`.trim());
  const campeaAcabando = campea ? acabando.find((l) => l.produto.toUpperCase().startsWith(campea.toUpperCase().slice(0, 20))) : undefined;

  let anuncios7d: Estado['anuncios7d'] = null;
  if (anunciosTotais) {
    const pagos7 = pedidos.filter((p) => pago(p) && dias7.includes(diaLocal(p.pago || p.criado)));
    const l = calcularLucro(pagos7, anunciosTotais.gasto);
    anuncios7d = { gasto: anunciosTotais.gasto, noPrejuizo: l.noPrejuizo, roas: l.roas, roasEquilibrio: l.roasEquilibrio, lucroDepoisDosAnuncios: l.lucro };
  }

  // Frete grátis: pedidos e carrinhos dos últimos 30 dias
  const pagos30 = pedidos.filter((p) => pago(p) && agora - (p.pago || p.criado) < 30 * DIA && !ehPedidoInterno(p));
  const freteParaSimular = {
    pagos: pagos30.map((p) => ({ base: baseFrete(p), fretePago: p.frete })),
    carrinhos: carrinhos.filter((a) => !a.convertido).map(baseCarrinho),
  };
  const quase = (v: number) => v >= limiteFrete - 15 && v < limiteFrete;
  const quaseFreteGratis = {
    pedidos: freteParaSimular.pagos.filter((p) => quase(p.base) && p.fretePago > 0).length,
    carrinhos: freteParaSimular.carrinhos.filter(quase).length,
  };

  const automacoes: Automacao[] = [
    { nome: 'Atendimento automático no WhatsApp', ligada: config.whatsapp.ia.ativa && Boolean(config.whatsapp.ia.chave), detalhe: 'Responde dúvidas, gera Pix e link de cartão.' },
    { nome: 'E-mail de carrinho abandonado', ligada: integracoes.email(), detalhe: 'Lembretes 1 h e 24 h depois de quem parou no checkout.' },
    { nome: 'Lembretes pelo WhatsApp (Pix e carrinho)', ligada: process.env.WHATSAPP_LEMBRETES === 'true', detalhe: 'No máximo 20 por dia.' },
    { nome: 'Pedido e nota no Bling', ligada: integracoes.bling() && config.bling.enviarPedidos, detalhe: 'Cada pedido pago vai para o Bling sozinho.' },
    { nome: 'Alertas no celular', ligada: integracoes.telegram(), detalhe: 'Venda, Pix parado, estoque e resumo do dia.' },
  ];

  return {
    agora,
    dia,
    pedidos,
    estoque,
    falhas,
    hoje,
    ontem,
    semana,
    semanaAnterior,
    mes,
    funil7d,
    pedidosComErro: qtd('erro').length,
    aDespachar: qtd('envio').length,
    pixParados: { qtd: pix.length, valor: pix.reduce((s, p) => s + p.total, 0) },
    conversasEsperando,
    carrinhos,
    listaEspera: espera.length,
    aprovacoesPendentes: aprovacoes.filter((a) => a.status === 'pendente' || a.status === 'nova_versao').length,
    metas,
    campea,
    campeaAcabando: campeaAcabando ? `${campeaAcabando.produto.replace(/\s+-\s+.*$/, '')} ${campeaAcabando.variacao}` : undefined,
    estoqueAcabando,
    anuncios7d,
    freteParaSimular,
    quaseFreteGratis,
    limiteFrete,
    automacoes,
    conteudoHoje: conteudo ? resumoDoDia(conteudo, agora) : undefined,
  };
}

/** Contexto que a rotina usa, a partir do estado. */
export function contextoDaRotina(e: Estado): Contexto {
  const metaDia = e.metas.find((m) => m.ativa && m.periodo === 'dia' && m.metrica === 'faturamento');
  const nomeDia = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short' }).format(new Date(e.agora));
  const semana = Math.max(0, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(nomeDia));
  return {
    dia: e.dia,
    diaSemana: semana,
    pedidosComErro: e.pedidosComErro,
    aDespachar: e.aDespachar,
    conversasEsperando: e.conversasEsperando,
    pixParados: e.pixParados,
    carrinhosAbandonados: (() => {
      const recentes = e.carrinhos.filter((a) => !a.convertido && e.agora - a.atualizadoEm < 3 * DIA);
      return { qtd: recentes.length, valor: recentes.reduce((s, a) => s + a.total, 0) };
    })(),
    listaEspera: e.listaEspera,
    aprovacoesPendentes: e.aprovacoesPendentes,
    estoqueAcabando: e.estoqueAcabando,
    campea: e.campea ? { nome: e.campea } : undefined,
    vendasOntem: { pedidos: e.ontem.pedidos, faturamento: e.ontem.faturamento },
    metaDoDia: metaDia ? { alvo: metaDia.alvo, atual: e.hoje.faturamento } : undefined,
    automacoes: e.automacoes,
    conteudoHoje: e.conteudoHoje,
  };
}

