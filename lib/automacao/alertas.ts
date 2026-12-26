// Alertas para o celular do dono: venda paga, pagamento recusado, erro em pedido,
// Pix parado, tamanho acabando e resumo do dia.
//
// Canais (usa todos os que estiverem ligados):
//   • Telegram: TELEGRAM_BOT_TOKEN + chat conectado pelo painel (/painel/alertas)
//   • WhatsApp pessoal: ALERTA_WHATSAPP_NUMERO, enviado pela Evolution (só 1 mensagem para você,
//     nunca para clientes)
// O e-mail da loja (EMAIL_ADMIN) continua recebendo os alertas de sempre (notificacoes.alertarLoja).
import { telefoneWhatsapp } from './whatsapp';
import { config, integracoes } from './config';
import { enviarTextoEvolution } from './evolution';
import { adquirirTrava, kvGet, kvSet, travasExistentes } from './kv';
import { registrarExecucao } from './monitor';
import { listarPedidos, WcPedido } from './woocommerce';

const CHAVE_CHAT = 'alertas:telegram:chat';
const CHAVE_PREFS = 'alertas:preferencias';

export const TIPOS_ALERTA = {
  venda: { nome: 'Venda paga', padrao: false },
  recusado: { nome: 'Pagamento recusado', padrao: true },
  erro: { nome: 'Erro em pedido (Bling, etiqueta)', padrao: true },
  pix: { nome: 'Pix parado sem pagamento', padrao: true },
  estoque: { nome: 'Tamanho acabando', padrao: true },
  resumo: { nome: 'Resumo do dia', padrao: true },
  anuncio: { nome: 'Anúncio reprovado ou conta parada', padrao: true },
  melhoria: { nome: 'Melhorias nos anúncios (a cada 3 h, das 8h às 22h)', padrao: true },
  saude: { nome: 'Loja, WooCommerce ou frete fora do ar', padrao: true },
  semanal: { nome: 'Relatório da semana (segunda-feira)', padrao: true },
} as const;
export type TipoAlerta = keyof typeof TIPOS_ALERTA;

/** Quais alertas estão ligados (o aviso de venda começa pausado). */
export async function preferenciasAlertas(): Promise<Record<TipoAlerta, boolean>> {
  const salvas = (await kvGet<Partial<Record<TipoAlerta, boolean>>>(CHAVE_PREFS).catch(() => null)) || {};
  const r = {} as Record<TipoAlerta, boolean>;
  for (const t of Object.keys(TIPOS_ALERTA) as TipoAlerta[]) r[t] = salvas[t] ?? TIPOS_ALERTA[t].padrao;
  return r;
}

export async function salvarPreferenciasAlertas(p: Record<TipoAlerta, boolean>): Promise<void> {
  await kvSet(CHAVE_PREFS, p);
}

async function ligado(tipo: TipoAlerta): Promise<boolean> {
  if (!alertasLigados()) return false;
  return (await preferenciasAlertas())[tipo];
}
const CHAVE_CODIGO = 'alertas:telegram:codigo';

const brl = (v: number | string) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fuso = 'America/Sao_Paulo';
export const diaLocal = (ms = Date.now()) => new Date(ms).toLocaleDateString('en-CA', { timeZone: fuso });
const horaLocal = (ms = Date.now()) => Number(new Date(ms).toLocaleString('en-US', { timeZone: fuso, hour: 'numeric', hour12: false })) % 24;
const linkPainel = (caminho: string) => `${config.siteUrl.replace(/\/$/, '')}${caminho}`;

// ---------------- Telegram ----------------

async function telegram<T = unknown>(metodo: string, corpo?: unknown): Promise<T> {
  const token = config.alertas.telegramToken;
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN não configurado');
  const res = await fetch(`https://api.telegram.org/bot${token}/${metodo}`, {
    method: corpo ? 'POST' : 'GET',
    headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
    cache: 'no-store',
  });
  const j = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!res.ok || !j?.ok) throw new Error(`Telegram ${res.status}: ${j?.description || 'falhou'}`);
  return j.result as T;
}

export async function chatTelegram(): Promise<string | undefined> {
  if (config.alertas.telegramChatId) return config.alertas.telegramChatId;
  return (await kvGet<string>(CHAVE_CHAT).catch(() => null)) || undefined;
}

/** Gera o link que conecta o seu Telegram: abrir e tocar em "Começar". */
export async function linkConexaoTelegram(): Promise<{ link: string; codigo: string }> {
  const eu = await telegram<{ username: string }>('getMe');
  const codigo = `sv${Math.random().toString(36).slice(2, 10)}`;
  await kvSet(CHAVE_CODIGO, codigo, 30 * 60);
  return { link: `https://t.me/${eu.username}?start=${codigo}`, codigo };
}

/** Procura a mensagem "/start <código>" enviada ao robô e guarda esse chat como o seu. */
export async function confirmarConexaoTelegram(): Promise<string> {
  const codigo = await kvGet<string>(CHAVE_CODIGO);
  if (!codigo) throw new Error('O código expirou. Gere o link de novo.');
  const atualizacoes = await telegram<{ message?: { text?: string; chat?: { id: number; type: string; first_name?: string } } }[]>(
    'getUpdates',
    { limit: 100, allowed_updates: ['message'] }
  );
  const achou = [...atualizacoes].reverse().find((u) => u.message?.text?.includes(codigo) && u.message.chat?.type === 'private');
  if (!achou?.message?.chat) throw new Error('Ainda não recebi sua mensagem. Abra o link no celular e toque em "Começar".');
  const chat = String(achou.message.chat.id);
  await kvSet(CHAVE_CHAT, chat);
  await kvSet(CHAVE_CODIGO, '', 1);
  await telegram('sendMessage', { chat_id: chat, text: '✅ Pronto! A partir de agora os alertas da Samba Vest chegam aqui.' });
  return achou.message.chat.first_name || chat;
}

// ---------------- Envio ----------------

/**
 * Manda o alerta para os canais ligados. Nunca lança erro.
 * `chave`: não repete o mesmo alerta (ex.: "venda:1187") durante `ttlS` segundos.
 */
export async function alertarCelular(texto: string, opcoes: { chave?: string; ttlS?: number } = {}): Promise<string[]> {
  // Sem canal configurado: não "gasta" a trava, para o aviso sair assim que um canal for ligado
  if (!alertasLigados()) return [];
  try {
    if (opcoes.chave && !(await adquirirTrava(`alerta:${opcoes.chave}`, opcoes.ttlS ?? 3 * 86_400))) return [];
  } catch (e) {
    // Sem banco não dá para saber se este alerta já saiu: segura, em vez de repetir a cada rodada.
    // A trava não foi gravada, então ele sai na primeira rodada depois que o banco voltar.
    console.error('[alertas] segurado (sem banco)', opcoes.chave, (e as Error).message);
    return [];
  }
  const canais: string[] = [];
  const erros: string[] = [];
  if (integracoes.telegram()) {
    try {
      const chat = await chatTelegram();
      if (chat) {
        await telegram('sendMessage', { chat_id: chat, text: texto.slice(0, 4000), disable_web_page_preview: true });
        canais.push('telegram');
      }
    } catch (e) {
      erros.push((e as Error).message);
    }
  }
  if (integracoes.evolution() && config.alertas.whatsappNumero) {
    try {
      await enviarTextoEvolution(config.alertas.whatsappNumero, texto);
      canais.push('whatsapp');
    } catch (e) {
      erros.push((e as Error).message);
    }
  }
  if (canais.length || erros.length) await registrarExecucao('alerta', erros.length === 0, erros.join(' | ') || canais.join(','));
  if (erros.length) console.error('[alertas] falha ao enviar', erros.join(' | '));
  return canais;
}

export function alertasLigados(): boolean {
  return integracoes.telegram() || (integracoes.evolution() && Boolean(config.alertas.whatsappNumero));
}

// ---------------- Textos ----------------

function nomeCliente(p: WcPedido): string {
  return `${p.billing?.first_name || ''} ${(p.billing?.last_name || '').slice(0, 1)}${p.billing?.last_name ? '.' : ''}`.trim() || 'Cliente';
}

function metodoCurto(p: WcPedido): string {
  return p.payment_method.includes('pix') ? 'Pix' : p.payment_method.includes('credit') || p.payment_method.includes('card') ? 'Cartão' : p.payment_method_title || '';
}

/** Vendas pagas de hoje (inclui o pedido atual se o cache ainda não tiver ele). */
async function totaisDeHoje(incluir?: WcPedido): Promise<{ qtd: number; valor: number }> {
  const { pedidosRecentes } = await import('../painel/dados');
  const hoje = diaLocal();
  const pagos = (await pedidosRecentes(2)).filter((p) => ['processing', 'completed'].includes(p.status) && diaLocal(p.pago || p.criado) === hoje);
  let qtd = pagos.length;
  let valor = pagos.reduce((s, p) => s + p.total, 0);
  if (incluir && !pagos.some((p) => p.id === incluir.id)) {
    qtd += 1;
    valor += Number(incluir.total) || 0;
  }
  return { qtd, valor };
}

export async function alertaVenda(p: WcPedido): Promise<void> {
  if (!(await ligado('venda'))) return;
  const itens = p.line_items.map((i) => `• ${i.quantity}x ${i.name}`).join('\n');
  let hoje = '';
  try {
    const t = await totaisDeHoje(p);
    hoje = `\nHoje: ${t.qtd} ${t.qtd === 1 ? 'venda' : 'vendas'} · ${brl(t.valor)}`;
  } catch {
    // sem o total do dia
  }
  const local = [p.shipping?.city || p.billing?.city, p.shipping?.state || p.billing?.state].filter(Boolean).join('/');
  await alertarCelular(
    `💰 Venda paga! #${p.id} · ${brl(p.total)} (${metodoCurto(p)})\n${itens}\n${nomeCliente(p)}${local ? ` · ${local}` : ''}${hoje}\n${linkPainel(`/painel/pedidos/${p.id}`)}`,
    { chave: `venda:${p.id}` }
  );
}

export async function alertaPagamentoRecusado(p: WcPedido): Promise<void> {
  if (!(await ligado('recusado'))) return;
  await alertarCelular(
    `❌ Pagamento recusado · pedido #${p.id} · ${brl(p.total)} (${metodoCurto(p)})\n${nomeCliente(p)}${telefoneLink(p, `Oi! Vi que o pagamento do seu pedido #${p.id} na Samba Vest não passou. Posso te ajudar a concluir?`)}\n${linkPainel(`/painel/pedidos/${p.id}`)}`,
    { chave: `recusado:${p.id}` }
  );
}

export async function alertaErroPedido(id: number, erros: string[]): Promise<void> {
  if (!(await ligado('erro'))) return;
  const resumo = erros.join(' | ').slice(0, 500);
  // Mesmo erro no mesmo pedido avisa uma vez por dia
  await alertarCelular(`⚠️ Erro no pedido #${id}\n${erros.map((e) => `• ${e}`).join('\n').slice(0, 1500)}\n${linkPainel(`/painel/pedidos/${id}`)}`, {
    chave: `erro:${id}:${resumo.length}:${resumo.slice(0, 40)}`,
    ttlS: 86_400,
  });
}

function telefoneLink(p: WcPedido, mensagem: string): string {
  const numero = telefoneWhatsapp(p.billing?.phone || '');
  if (!numero) return '';
  return `\nChamar no WhatsApp: https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`;
}

// ---------------- Rotina (cron a cada 15 min) ----------------

export type ResultadoAlertas = { pix: number; estoque: number; resumo: boolean; anuncios: number; semanal: boolean; melhorias?: number };

export async function rotinaAlertas(prazo: number): Promise<ResultadoAlertas> {
  const r: ResultadoAlertas = { pix: 0, estoque: 0, resumo: false, anuncios: 0, semanal: false };
  if (!alertasLigados()) {
    // Sem celular conectado: as melhorias continuam sendo calculadas para o painel
    if (integracoes.metaAds() && horaLocal() >= 8 && horaLocal() < 22) {
      r.melhorias = await rotinaMelhorias(false).catch((e) => (console.error('[alertas] melhorias', (e as Error).message), 0));
    }
    return r;
  }
  const prefs = await preferenciasAlertas();

  // 1) Pix gerado e não pago há mais de X minutos (até 6 h: depois disso o lembrete ao cliente cuida)
  const agora = Date.now();
  const min = config.alertas.pixMinutos;
  const pendentes = prefs.pix ? await listarPedidos('pending', new Date(agora - 6 * 3_600_000), 100) : [];
  for (const p of pendentes) {
    if (Date.now() > prazo) break;
    if (!p.payment_method.includes('pix')) continue;
    const idadeMin = (agora - new Date(p.date_created_gmt + 'Z').getTime()) / 60_000;
    if (idadeMin < min) continue;
    const enviados = await alertarCelular(
      `⏳ Pix parado há ${Math.round(idadeMin)} min · pedido #${p.id} · ${brl(p.total)}\n${p.line_items.map((i) => `• ${i.quantity}x ${i.name}`).join('\n')}\n${nomeCliente(p)}${telefoneLink(p, `Oi ${p.billing?.first_name || ''}! Vi que o Pix do seu pedido #${p.id} na Samba Vest ainda está em aberto. Posso te ajudar a finalizar?`)}`,
      { chave: `pix:${p.id}` }
    );
    if (enviados.length) r.pix++;
  }

  // 2) Tamanho acabando (produtos da Black Friday durante a campanha; fora dela, todos)
  if (prefs.estoque && Date.now() < prazo) {
    try {
      const { estoque } = await import('../painel/dados');
      const { produtosBF, faseBF } = await import('../blackfriday');
      const idsBF = faseBF() === 'durante' ? new Set((await produtosBF()).map((p) => p.wooId).filter(Boolean)) : null;
      const linhas = (await estoque()).filter(
        (l) => l.gerencia && typeof l.quantidade === 'number' && l.quantidade < config.alertas.estoqueMinimo && (!idsBF || idsBF.has(l.produtoId))
      );
      const chaveEstoque = (l: (typeof linhas)[number]) => `estoque:${l.variacaoId || l.produtoId}:${l.quantidade}`;
      // Quase todos já foram avisados: uma leitura só separa os novos
      const jaAvisados = await travasExistentes(linhas.map((l) => `alerta:${chaveEstoque(l)}`));
      for (const l of linhas.filter((x) => !jaAvisados.has(`alerta:${chaveEstoque(x)}`))) {
        const q = l.quantidade as number;
        // Avisa de novo quando o número muda (2 → 1 → 0)
        const enviados = await alertarCelular(
          q <= 0 ? `🚫 Esgotou: ${l.produto} · ${l.variacao}` : `📦 Estoque acabando: ${l.produto} · ${l.variacao} · restam ${q}`,
          { chave: chaveEstoque(l), ttlS: 7 * 86_400 }
        );
        if (enviados.length) r.estoque++;
      }
    } catch (e) {
      console.error('[alertas] estoque', (e as Error).message);
    }
  }

  // 3) Anúncios: reprovado, com problema ou conta parada (ex.: saldo acabou)
  if (prefs.anuncio && integracoes.metaAds() && Date.now() < prazo) {
    try {
      const { anuncios, contaAnuncios, STATUS_CONTA } = await import('./metaAds');
      const hoje = diaLocal();
      const [conta, lista] = await Promise.all([contaAnuncios(), anuncios({ desde: hoje, ate: hoje })]);
      if (conta.status !== 1) {
        const enviados = await alertarCelular(
          `📣 Conta de anúncios parada: ${STATUS_CONTA[conta.status] || `situação ${conta.status}`}${conta.saldo ? ` · ${conta.saldo}` : ''}\nOs anúncios não estão rodando. Confira o saldo/pagamento no Gerenciador de Anúncios.\n${linkPainel('/painel/anuncios')}`,
          { chave: `conta-anuncios:${conta.status}:${hoje}`, ttlS: 2 * 86_400 }
        );
        if (enviados.length) r.anuncios++;
      }
      // Só anúncios recentes (últimos 30 dias): os antigos, de campanhas paradas, não interessam
      const recentes = lista.filter((x) => !x.criadoEm || Date.now() - x.criadoEm < 30 * 86_400_000);
      for (const a of recentes.filter((x) => x.status === 'DISAPPROVED' || x.status === 'WITH_ISSUES')) {
        const enviados = await alertarCelular(
          `📣 Anúncio ${a.status === 'DISAPPROVED' ? 'REPROVADO' : 'com problema'}: ${a.nome}${a.motivoReprovacao ? `\nMotivo: ${a.motivoReprovacao.slice(0, 400)}` : ''}\n${linkPainel('/painel/anuncios')}`,
          { chave: `anuncio:${a.id}:${a.status}`, ttlS: 7 * 86_400 }
        );
        if (enviados.length) r.anuncios++;
      }
    } catch (e) {
      console.error('[alertas] anúncios', (e as Error).message);
    }
  }

  // 3b) Melhorias dos anúncios: a cada 3 h, das 8h às 22h
  if (integracoes.metaAds() && Date.now() < prazo && horaLocal() >= 8 && horaLocal() < 22) {
    try {
      r.melhorias = await rotinaMelhorias(prefs.melhoria);
    } catch (e) {
      console.error('[alertas] melhorias', (e as Error).message);
    }
  }

  // 5) Relatório da semana: segunda-feira a partir das 9h
  const diaSemana = new Date().toLocaleDateString('en-US', { timeZone: fuso, weekday: 'short' });
  if (prefs.semanal && Date.now() < prazo && diaSemana === 'Mon' && horaLocal() >= 9) {
    try {
      const enviados = await alertarCelular(await textoSemanal(), { chave: `semanal:${diaLocal()}`, ttlS: 3 * 86_400 });
      r.semanal = enviados.length > 0;
    } catch (e) {
      console.error('[alertas] semanal', (e as Error).message);
    }
  }

  // 4) Resumo do dia (a partir da hora configurada, uma vez por dia)
  if (prefs.resumo && Date.now() < prazo && horaLocal() >= config.alertas.horaResumo) {
    const hoje = diaLocal();
    try {
      const texto = await textoResumoDoDia();
      const enviados = await alertarCelular(texto, { chave: `resumo:${hoje}`, ttlS: 2 * 86_400 });
      r.resumo = enviados.length > 0;
    } catch (e) {
      console.error('[alertas] resumo', (e as Error).message);
    }
  }
  return r;
}

export async function textoResumoDoDia(): Promise<string> {
  const { pedidosRecentes } = await import('../painel/dados');
  const { nomeBase } = await import('../painel/metricas');
  const { PERIODO_BF, faseBF, diasAteFimBF } = await import('../blackfridayPeriodo');
  const lista = await pedidosRecentes(30);
  const hoje = diaLocal();
  const pagosHoje = lista.filter((p) => ['processing', 'completed'].includes(p.status) && diaLocal(p.pago || p.criado) === hoje);
  const valor = pagosHoje.reduce((s, p) => s + p.total, 0);
  const pecas = new Map<string, number>();
  for (const p of pagosHoje) for (const i of p.itens) pecas.set(nomeBase(i.nome), (pecas.get(nomeBase(i.nome)) || 0) + i.qtd);
  const top = [...pecas].sort((a, b) => b[1] - a[1])[0];
  const pixAbertos = lista.filter((p) => p.status === 'pending' && p.metodo.includes('pix') && diaLocal(p.criado) === hoje).length;
  let black = '';
  if (faseBF() === 'durante') {
    const desde = PERIODO_BF.inicio.getTime();
    const pagosBF = lista.filter((p) => ['processing', 'completed'].includes(p.status) && (p.pago || p.criado) >= desde);
    const pecasBF = pagosBF.reduce((s, p) => s + p.itens.reduce((t, i) => t + i.qtd, 0), 0);
    const dias = diasAteFimBF();
    black = `\n🖤 Black: ${pecasBF} peças · ${brl(pagosBF.reduce((s, p) => s + p.total, 0))} · ${dias === 0 ? 'hoje é o último dia!' : `faltam ${dias} dia(s)`}`;
  }
  const [, mes, dia] = hoje.split('-');
  return (
    `📊 Resumo de hoje (${dia}/${mes})\n` +
    `Vendas: ${pagosHoje.length} · ${brl(valor)}\n` +
    `Ticket médio: ${brl(pagosHoje.length ? valor / pagosHoje.length : 0)}\n` +
    (top ? `Mais vendida: ${top[0]} (${top[1]})\n` : '') +
    `Pix em aberto hoje: ${pixAbertos}` +
    black +
    `\n${linkPainel('/painel')}`
  );
}

/** Relatório da semana: últimos 7 dias × 7 anteriores, anúncios, carrinhos e falhas. */
export async function textoSemanal(): Promise<string> {
  const { pedidosRecentes } = await import('../painel/dados');
  const { nomeBase } = await import('../painel/metricas');
  const { falhasNosDias, TIPOS_FALHA } = await import('./monitor');
  const lista = await pedidosRecentes(30);
  const agora = Date.now();
  const pago = (s: string) => s === 'processing' || s === 'completed';
  const janela = (de: number, ate: number) => lista.filter((p) => pago(p.status) && (p.pago || p.criado) >= agora - de * 86_400_000 && (p.pago || p.criado) < agora - ate * 86_400_000);
  const semana = janela(7, 0);
  const anterior = janela(14, 7);
  const soma = (l: typeof semana) => l.reduce((s, p) => s + p.total, 0);
  const fat = soma(semana);
  const fatAnt = soma(anterior);
  const variacao = fatAnt ? ` (${fat >= fatAnt ? '▲' : '▼'} ${Math.abs(Math.round(((fat - fatAnt) / fatAnt) * 100))}% vs semana anterior)` : '';
  const pecas = new Map<string, number>();
  for (const p of semana) for (const i of p.itens) pecas.set(nomeBase(i.nome), (pecas.get(nomeBase(i.nome)) || 0) + i.qtd);
  const top = [...pecas].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const doAnuncio = semana.filter((p) => p.origem?.source === 'meta');
  let anuncios = '';
  if (integracoes.metaAds()) {
    try {
      const { totais } = await import('./metaAds');
      const t = await totais({ desde: diaLocal(agora - 6 * 86_400_000), ate: diaLocal(agora) });
      const fatAds = soma(doAnuncio);
      anuncios = `\n📣 Anúncios: gasto ${brl(t.gasto)} · ${t.cliquesLink} cliques · ${doAnuncio.length} venda(s) · retorno ${t.gasto ? (fatAds / t.gasto).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '×' : '—'}`;
    } catch {
      // segue sem anúncios
    }
  }
  let carrinhos = '';
  try {
    const { listarAbandonos } = await import('./abandono');
    const ab = await listarAbandonos(7 * 24);
    carrinhos = `\n🛒 Carrinhos abandonados: ${ab.length} · recuperados: ${ab.filter((a) => a.convertido).length}`;
  } catch {
    // sem dados
  }
  const dias = Array.from({ length: 7 }, (_, i) => diaLocal(agora - i * 86_400_000));
  const falhas = await falhasNosDias(dias);
  const comFalha = (Object.keys(falhas) as (keyof typeof falhas)[]).filter((k) => falhas[k] > 0);
  const textoFalhas = comFalha.length ? `\n⚠️ Falhas que impediram compras: ${comFalha.map((k) => `${TIPOS_FALHA[k]}: ${falhas[k]}`).join(' · ')}` : '\n✅ Nenhuma falha de frete/checkout registrada';
  return (
    `📅 Semana da Samba Vest\n` +
    `Vendas: ${semana.length} · ${brl(fat)}${variacao}\n` +
    `Ticket médio: ${brl(semana.length ? fat / semana.length : 0)}\n` +
    (top.length ? `Mais vendidas: ${top.map(([n, q]) => `${n} (${q})`).join(', ')}` : 'Sem vendas na semana') +
    anuncios +
    carrinhos +
    textoFalhas +
    `\n${linkPainel('/painel')}`
  );
}

/** Recalcula as melhorias (no máximo a cada 3 h), salva para o painel e manda as novas do dia. */
export async function rotinaMelhorias(enviar: boolean, forcar = false): Promise<number> {
  const { gerarMelhorias, lerMelhorias, salvarMelhorias, INTERVALO_MELHORIAS_MS } = await import('./melhorias');
  const ultima = await lerMelhorias();
  if (!forcar && ultima && Date.now() - ultima.em < INTERVALO_MELHORIAS_MS) return 0;
  const { anuncios, contaAnuncios } = await import('./metaAds');
  const { somaFunil } = await import('../painel/funil');
  const { PERIODO_BF } = await import('../blackfridayPeriodo');
  const dias = [2, 1, 0].map((d) => diaLocal(Date.now() - d * 86_400_000));
  const { somaSinais } = await import('../painel/comportamentoBF');
  const [conta, ads, site, bf] = await Promise.all([
    contaAnuncios().catch(() => null),
    anuncios({ desde: dias[0], ate: dias[2] }),
    somaFunil(dias, 'meta'),
    somaSinais(dias, 'meta').catch(() => null),
  ]);
  const toques = bf
    ? Object.entries(bf).filter(([k]) => /^toque-(topo|card|barra|camisa-link|pos-voto)/.test(k)).reduce((s, [, v]) => s + v, 0)
    : 0;
  const lista = gerarMelhorias({
    agora: Date.now(),
    conta,
    anuncios: ads,
    siteAnuncio: site,
    capiLigado: integracoes.meta(),
    paginaBlack: bf ? { abriu: bf.abriu, saiu5s: bf.saiu5s, ficou15s: bf.ficou15s, toques } : undefined,
    calendario: {
      inicio: PERIODO_BF.inicio.getTime(),
      fim: PERIODO_BF.fim.getTime(),
      ultimosDias: Date.parse('2026-11-27T00:00:00-03:00'),
      ultimoDia: Date.parse('2026-11-30T00:00:00-03:00'),
    },
  });
  await salvarMelhorias(lista);
  if (!enviar || !lista.length) return 0;
  // Cada sugestão vai para o celular no máximo 1 vez por dia, todas numa mensagem só
  const hoje = diaLocal();
  const novas = [];
  for (const m of lista) if (await adquirirTrava(`alerta:melhoria:${m.id}:${hoje}`, 2 * 86_400).catch(() => false)) novas.push(m);
  if (!novas.length) return 0;
  const icone = { erro: '🔴', atencao: '🟡', ok: '🟢' } as const;
  await alertarCelular(
    `📈 Melhorias nos anúncios\n\n${novas.map((m) => `${icone[m.nivel]} ${m.titulo}\n${m.detalhe}\n👉 ${m.acao}`).join('\n\n')}\n\n${linkPainel('/painel/anuncios')}`.slice(0, 3900)
  );
  return novas.length;
}
