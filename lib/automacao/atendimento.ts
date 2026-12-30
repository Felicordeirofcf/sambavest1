// Atendimento pelo WhatsApp: o que fazer com cada mensagem que chega.
//
// 1. Guarda a mensagem na conversa (Upstash) para o painel /atendimento.
// 2. Avisa o dono (e-mail EMAIL_ADMIN e/ou WhatsApp WHATSAPP_NUMERO_DONO).
// 3. Se WHATSAPP_RESPOSTAS_AUTOMATICAS=true, responde sozinho as dúvidas simples
//    (status do pedido, tabela de tamanhos, prazo). O resto vai para uma pessoa.
//
// Os textos das respostas vêm das variáveis WHATSAPP_RESPOSTA_* (aprovadas pelo dono).
// Resposta sem texto configurado = a dúvida vai para o atendimento humano.
import { responderComIA, iaDisponivel } from './agente';
import { registrarIA } from './registroIA';
import { config, integracoes } from './config';
import { alterarConversa, Conversa, janelaAberta, obterConversa, registrarSaida } from './conversas';
import { enviarTextoEvolution } from './evolution';
import { createHash } from 'node:crypto';
import { adquirirTrava, kvGet, kvSet } from './kv';
import { enviarEmail, escapar } from './notificacoes';
import { chaveTelefone, enviarTemplate, enviarTexto, telefoneWhatsapp } from './whatsapp';
import { meta, mesmoTelefone, obterPedido, pedidosDoTelefone, WcPedido } from './woocommerce';

// ---------- Mensagem recebida (formato do webhook da Meta) ----------

export type MensagemMeta = {
  id: string;
  from: string;
  timestamp: string;
  type: string;
  text?: { body: string };
  button?: { text: string };
  interactive?: { button_reply?: { title: string }; list_reply?: { title: string } };
  image?: { caption?: string };
  video?: { caption?: string };
  document?: { caption?: string; filename?: string };
  location?: { name?: string; address?: string; latitude?: number; longitude?: number };
};

const TIPOS_MIDIA: Record<string, string> = {
  image: 'imagem',
  audio: 'áudio',
  video: 'vídeo',
  document: 'documento',
  sticker: 'figurinha',
  location: 'localização',
  contacts: 'contato',
};

export function textoDaMensagem(m: MensagemMeta): { texto: string; ehTexto: boolean } {
  if (m.type === 'text') return { texto: m.text?.body || '', ehTexto: true };
  if (m.type === 'button') return { texto: m.button?.text || '', ehTexto: true };
  if (m.type === 'interactive') {
    return { texto: m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || '', ehTexto: true };
  }
  const legenda = m.image?.caption || m.video?.caption || m.document?.caption || m.document?.filename || '';
  const local = m.location ? ` ${m.location.name || ''} ${m.location.address || ''}`.trimEnd() : '';
  return { texto: `[${TIPOS_MIDIA[m.type] || m.type}]${legenda ? ' ' + legenda : ''}${local}`, ehTexto: false };
}

// ---------- Entender a dúvida ----------

export type Intencao =
  | { tipo: 'pedido'; numero?: number }
  | { tipo: 'tamanhos' }
  | { tipo: 'prazo' }
  | { tipo: 'saudacao' }
  | { tipo: 'outro' };

function normalizar(t: string): string {
  return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function classificar(textoOriginal: string): Intencao {
  const t = normalizar(textoOriginal).trim();

  const num = t.match(/(?:pedido|compra|n[ºo°.]?|numero|#)\s*:?\s*#?\s*(\d{3,8})\b/) || t.match(/^#?\s*(\d{3,8})$/);
  if (num) return { tipo: 'pedido', numero: Number(num[1]) };

  if (/\b(rastre|rastrei|codigo de rastreio|status|meu pedido|minha compra|minha camisa|ja foi enviad|foi enviad|foi postad|cade|onde esta|chegou|nao chegou)/.test(t)) {
    return { tipo: 'pedido' };
  }
  if (/\b(tamanho|tamanhos|medida|medidas|tabela|veste|vestir|forma pequeno|forma grande|numeracao|pp|gg|exg|xg)\b/.test(t)) {
    return { tipo: 'tamanhos' };
  }
  if (/\b(prazo|demora|quanto tempo|quantos dias|quando chega|chega em|dias uteis|entrega|entregam)\b/.test(t)) {
    return { tipo: 'prazo' };
  }
  if (/^((oi+|ola|opa|e ai|eai|bom dia|boa tarde|boa noite|tudo bem|tudo bom|td bem|hello|hi)[\s!.,?]*)+$/.test(t)) {
    return { tipo: 'saudacao' };
  }
  return { tipo: 'outro' };
}

// ---------- Montar a resposta ----------

const STATUS: Record<string, string> = {
  pending: 'aguardando pagamento',
  'on-hold': 'aguardando a confirmação do pagamento',
  processing: 'pagamento aprovado, em separação',
  completed: 'enviado',
  cancelled: 'cancelado',
  refunded: 'reembolsado',
  failed: 'pagamento não aprovado',
};

function rastreioDoPedido(p: WcPedido): string | undefined {
  return meta(p, '_sv_rastreio') || meta(p, '_correios_tracking_code');
}

function preencher(modelo: string, valores: Record<string, string>): string {
  return modelo
    .replace(/\\n/g, '\n') // permite quebra de linha escrita como \n na variável de ambiente
    .replace(/\{(\w+)\}/g, (_, k: string) => valores[k] ?? '');
}

/** Texto do status de um pedido. Usa WHATSAPP_RESPOSTA_STATUS se o dono configurou. */
function textoStatus(p: WcPedido): string {
  const rastreio = rastreioDoPedido(p);
  const valores = {
    nome: (p.billing.first_name || '').split(' ')[0],
    pedido: String(p.id),
    status: STATUS[p.status] || p.status,
    rastreio: rastreio || '',
    link: rastreio ? `https://www.melhorrastreio.com.br/rastreio/${rastreio}` : '',
    site: config.siteUrl,
  };
  if (config.whatsapp.respostas.status) return preencher(config.whatsapp.respostas.status, valores);
  // Padrão: só os dados do pedido, sem texto de marketing.
  return [
    `Pedido #${valores.pedido}: ${valores.status}.`,
    rastreio ? `Rastreio: ${rastreio}\n${valores.link}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

async function respostaPedido(numeroCliente: string, numeroPedido?: number): Promise<{ texto: string; pedidos: number[] } | null> {
  let pedidos: WcPedido[] = [];
  if (numeroPedido) {
    try {
      const p = await obterPedido(numeroPedido);
      // Só informa o pedido para o telefone que fez a compra (privacidade).
      if (mesmoTelefone(p.billing?.phone || '', numeroCliente) || mesmoTelefone(p.shipping?.phone || '', numeroCliente)) {
        pedidos = [p];
      }
    } catch {
      // pedido não existe
    }
  } else {
    pedidos = (await pedidosDoTelefone(numeroCliente)).filter((p) => !['checkout-draft', 'trash'].includes(p.status));
  }
  if (!pedidos.length) return null; // não achou: passa para uma pessoa
  const recentes = pedidos.slice(0, 3);
  return { texto: recentes.map(textoStatus).join('\n\n'), pedidos: recentes.map((p) => p.id) };
}

export async function montarResposta(
  intencao: Intencao,
  numeroCliente: string
): Promise<{ texto: string; pedidos?: number[] } | null> {
  const r = config.whatsapp.respostas;
  const valores = { site: config.siteUrl, nome: '', pedido: '', status: '', rastreio: '', link: '' };
  switch (intencao.tipo) {
    case 'pedido':
      return respostaPedido(numeroCliente, intencao.numero);
    case 'tamanhos':
      return r.tamanhos ? { texto: preencher(r.tamanhos, valores) } : null;
    case 'prazo':
      return r.prazo ? { texto: preencher(r.prazo, valores) } : null;
    case 'saudacao':
      return r.boasVindas ? { texto: preencher(r.boasVindas, valores) } : null;
    default:
      return null;
  }
}

// ---------- Canal de envio (API oficial ou Evolution) ----------

const hashTexto = (t: string) => createHash('sha1').update(t.trim()).digest('hex').slice(0, 16);
const chaveSaida = (numero: string, texto: string) => `wa:saida-robo:${chaveTelefone(numero)}:${hashTexto(texto)}`;

/**
 * Manda texto ao cliente pelo canal ligado. Na Evolution, a mensagem enviada volta pelo webhook
 * como "fromMe" (igual a uma que você mandou pelo celular); a marca abaixo diz ao webhook que
 * foi o robô, para a IA não se silenciar achando que uma pessoa assumiu a conversa.
 */
export async function enviarAoCliente(numero: string, texto: string): Promise<string | undefined> {
  if (semJanela24h()) {
    await kvSet(chaveSaida(numero, texto), 1, 300);
    return enviarTextoEvolution(numero, texto);
  }
  return enviarTexto(numero, texto);
}

/**
 * Marca um texto como saída da loja ANTES de ele ser enviado por fora do sistema.
 *
 * O disparo de campanha roda no Playwright, digitando direto no WhatsApp Web, então não
 * passa por enviarAoCliente e não deixa a marca que ehSaidaDoRobo procura. Sem ela o eco
 * "fromMe" chega ao webhook como se uma PESSOA tivesse assumido a conversa, o humanoAte é
 * gravado e a IA fica calada justamente no lead que a campanha acabou de criar.
 *
 * A janela é maior que a de enviarAoCliente porque o script digita letra por letra: entre
 * marcar e a mensagem sair pode levar mais de um minuto.
 */
export async function marcarSaidaDoRobo(numero: string, texto: string, segundos = 900): Promise<void> {
  await kvSet(chaveSaida(numero, texto), 1, segundos);
}

/** true se este texto "fromMe" foi o robô/IA que acabou de mandar (Evolution). */
export async function ehSaidaDoRobo(numero: string, texto: string): Promise<boolean> {
  return Boolean(await kvGet<number>(chaveSaida(numero, texto)));
}

/** Pode responder agora? API oficial: só na janela de 24h. Evolution: sempre. */
const podeResponder = (c: Conversa) => semJanela24h() || janelaAberta(c);

// ---------- Dono ----------

const CHAVE_JANELA_DONO = 'wa:dono:ultima';

export function ehDono(numero: string): boolean {
  const dono = config.whatsapp.numeroDono;
  return Boolean(dono && chaveTelefone(dono) === chaveTelefone(numero));
}

async function alertarDonoWhatsapp(c: Conversa, trecho: string, motivo: string): Promise<string | null> {
  const para = telefoneWhatsapp(config.whatsapp.numeroDono || '');
  if (!para) return null;
  const nome = c.nome ? `${c.nome} (+${c.numero})` : `+${c.numero}`;
  if (semJanela24h()) {
    await enviarTextoEvolution(para, `📩 ${motivo}\nDe: ${nome}\n"${trecho}"\n\nPainel: ${config.siteUrl}/atendimento`);
    return 'whatsapp (evolution)';
  }
  const ultimaDono = await kvGet<number>(CHAVE_JANELA_DONO);
  if (ultimaDono && Date.now() - ultimaDono < 24 * 3_600_000 - 60_000) {
    await enviarTexto(
      para,
      `📩 ${motivo}\nDe: ${nome}\n"${trecho}"\n\nResponder: https://wa.me/${c.numero}\nPainel: ${config.siteUrl}/atendimento`
    );
    return 'whatsapp';
  }
  if (config.whatsapp.templateAlertaDono) {
    await enviarTemplate(para, config.whatsapp.templateAlertaDono, [nome, trecho.slice(0, 200)]);
    return 'whatsapp (template)';
  }
  return null;
}

async function alertarDonoEmail(c: Conversa, trecho: string, motivo: string): Promise<string | null> {
  if (!config.email.admin) return null;
  const nome = escapar(c.nome ? `${c.nome} (+${c.numero})` : `+${c.numero}`);
  const ultimas = c.mensagens
    .slice(-8)
    .map((m) => `<p style="margin:4px 0"><b>${m.de === 'cliente' ? 'Cliente' : m.de === 'robo' ? 'Robô' : 'Loja'}:</b> ${escapar(m.texto)}</p>`)
    .join('');
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#222;max-width:560px">
<p><b>${escapar(motivo)}</b> — ${nome}</p>${ultimas}
<p><a href="https://wa.me/${c.numero}">Abrir no WhatsApp</a> · <a href="${escapar(config.siteUrl)}/atendimento">Painel de atendimento</a></p></div>`;
  const ok = await enviarEmail(config.email.admin, `[${config.lojaNome}] WhatsApp: ${motivo} — ${c.nome || '+' + c.numero}`, html);
  return ok ? 'email' : null;
}

/** Avisa o dono. Sem `urgente`, no máximo um alerta por conversa a cada WHATSAPP_ALERTA_INTERVALO_MIN. */
async function alertarDono(c: Conversa, trecho: string, motivo: string, urgente: boolean): Promise<string[]> {
  // Na Evolution o número da loja já está no seu celular: você vê cada mensagem. Por padrão,
  // só avisa quando precisa de uma pessoa (WHATSAPP_ALERTAS muda isso).
  const modo = !process.env.WHATSAPP_ALERTAS && semJanela24h() ? 'humano' : config.whatsapp.alertas;
  if (modo === 'nenhum' || (modo === 'humano' && !urgente)) return [];
  if (!urgente && !(await adquirirTrava(`wa:alerta:${chaveTelefone(c.numero)}`, config.whatsapp.alertaIntervaloMin * 60))) {
    return [];
  }
  const canais: string[] = [];
  for (const fn of [alertarDonoWhatsapp, alertarDonoEmail]) {
    try {
      const canal = await fn(c, trecho, motivo);
      if (canal) canais.push(canal);
    } catch (e) {
      console.error('[atendimento] falha ao alertar o dono:', (e as Error).message);
    }
  }
  return canais;
}

// ---------- Fluxo principal ----------

export type ResultadoMensagem = {
  numero: string;
  ignorada?: string;
  intencao?: string;
  respondeu?: boolean;
  humano?: boolean;
  /** Por que a IA passou para uma pessoa ou ficou calada (vai para o log do webhook). */
  motivo?: string;
  alertas?: string[];
  erro?: string;
};

/**
 * Roda a IA para uma mensagem do cliente e entrega o resultado (resposta, transferência, alerta).
 * terminou = false quando a IA falhou: quem chamou segue para o plano B (robô de regras / pessoa).
 */
async function atenderComIA(
  numero: string,
  texto: string,
  conversaInicial: Conversa,
  trecho: string,
  res: ResultadoMensagem,
  imagem?: { base64: string; mimetype: string },
  /** Mensagem que disparou esta resposta: se outra do cliente chegar enquanto a IA pensa, esta resposta sai velha. */
  idMensagem?: string
): Promise<{ conversa: Conversa; terminou: boolean }> {
  const r = config.whatsapp.respostas;
  let conversa = conversaInicial;
  try {
    const ia = await responderComIA({ numeroCliente: numero, texto, conversa, imagem });
    const nomes = ia.ferramentas.map((f) => f.nome);
    res.intencao = `ia (${nomes.join(', ') || 'sem ferramentas'}; ${ia.tokens.entrada}+${ia.tokens.saida} tokens)`;
    // O cliente escreveu de novo enquanto a IA pensava: a mensagem nova vai responder tudo junto.
    // Só descarta se nada foi feito no mundo (pedido, Pix, foto já enviada, lista de espera).
    if (idMensagem && !nomes.some((n) => FERRAMENTAS_COM_EFEITO.has(n)) && !(ia.antes || []).length) {
      const agoraConv = await obterConversa(numero);
      if (agoraConv && ultimaDoCliente(agoraConv) !== idMensagem) {
        res.ignorada = 'cliente mandou outra mensagem enquanto a IA pensava: a próxima responde tudo junto';
        return { conversa: agoraConv, terminou: true };
      }
    }
    // Código do Pix sozinho numa mensagem, antes do texto, para o cliente copiar de uma vez
    for (const extra of ia.antes || []) {
      const idExtra = await enviarAoCliente(numero, extra);
      conversa = await alterarConversa(numero, (c) => {
        c.mensagens.push({ id: idExtra, de: 'robo', texto: extra, em: Date.now() });
      });
    }
    if (ia.texto) {
      const id = await enviarAoCliente(numero, ia.texto);
      conversa = await alterarConversa(numero, (c) => {
        c.mensagens.push({ id, de: 'robo', texto: ia.texto!, em: Date.now() });
        if (ia.pedidos) c.pedidos = ia.pedidos;
        if (ia.humano) c.humanoAte = Date.now() + r.silencioHoras * 3_600_000;
        c.aguardaPessoa = ia.humano ? true : undefined;
      });
      res.respondeu = true;
    }
    await registrarIA({
      resultado: ia.humano ? 'transferiu' : 'respondeu',
      detalhe: ia.humano ? 'passou para uma pessoa' : undefined,
      tokens: ia.tokens.entrada + ia.tokens.saida,
      ferramentas: nomes,
    });
    if (ia.humano) {
      res.humano = true;
      if (ia.motivoHumano) res.motivo = String(ia.motivoHumano).slice(0, 200);
      if (!ia.texto) {
        conversa = await alterarConversa(numero, (c) => {
          c.humanoAte = Date.now() + r.silencioHoras * 3_600_000;
          // Calada de propósito: não conta como cliente esperando (o resumo mostra à parte)
          if (ia.semResposta) c.semRespostaId = ultimaDoCliente(c);
          else c.aguardaPessoa = true;
        });
        // semResposta: a IA decidiu que responder seria pior que ficar calado (robo de
        // outra empresa, propaganda, quem nao e cliente). Nem o aviso padrao sai; a
        // conversa so fica marcada para o dono olhar quando quiser.
        if (!ia.semResposta) {
          const aviso = r.humano || AVISO_HUMANO_PADRAO;
          const id = await enviarAoCliente(numero, preencher(aviso, { site: config.siteUrl }));
          conversa = await registrarSaida(numero, aviso, 'robo', id);
        }
      }
      res.alertas = await alertarDono(conversa, trecho, `Precisa de atendimento: ${ia.motivoHumano || ''}`.trim(), true);
      return { conversa, terminou: true };
    }
    if (res.respondeu && ia.aviso) {
      // Lista de espera: a IA prometeu avisar o cliente. O dono precisa saber, senão ninguém chama.
      const motivo = `Lista de espera: quer ${ia.aviso.produto}${ia.aviso.tamanho ? ` tamanho ${ia.aviso.tamanho}` : ''} (está no painel, aba Atendimento)`;
      res.alertas = await alertarDono(conversa, trecho, motivo, true);
      return { conversa, terminou: true };
    }
    if (res.respondeu) {
      res.alertas = await alertarDono(conversa, trecho, 'Respondida pela IA', false);
      return { conversa, terminou: true };
    }
  } catch (e) {
    res.erro = `IA: ${(e as Error).message}`;
    console.error('[atendimento] IA falhou, usando o plano B:', res.erro);
    await registrarIA({ resultado: 'erro', detalhe: (e as Error).message });
  }
  return { conversa, terminou: false };
}

/** Quando a IA está ligada, o cliente nunca fica sem resposta: se cair para uma pessoa, avisa. */
const AVISO_HUMANO_PADRAO = 'Recebi sua mensagem! Já já alguém da nossa equipe te responde por aqui 🙂';

/**
 * Cliente que escreve em várias mensagens seguidas ("Bom dia" e logo depois "Beija flor tem"):
 * cada uma chega num webhook separado e a IA respondia DUAS vezes, se apresentando duas vezes
 * (Everton, 17/12). Agora cada mensagem espera alguns segundos e só a ÚLTIMA responde, lendo
 * todas juntas (o histórico já junta falas seguidas do cliente numa só).
 */
const ESPERA_JUNTAR_MS = 8_000;

/** Ferramentas que já fizeram algo no mundo: depois delas a resposta não pode ser descartada. */
const FERRAMENTAS_COM_EFEITO = new Set(['gerar_pix', 'gerar_link_cartao', 'anotar_aviso', 'mandar_foto', 'transferir_para_humano', 'nao_responder']);

function ultimaDoCliente(c: Conversa | null): string | undefined {
  const lista = c?.mensagens || [];
  for (let i = lista.length - 1; i >= 0; i--) if (lista[i].de === 'cliente') return lista[i].id;
  return undefined;
}

/** Falas do cliente ainda sem resposta (desde a última mensagem da loja/robô), para o alerta. */
function falasSemResposta(c: Conversa): string {
  const falas: string[] = [];
  for (let i = c.mensagens.length - 1; i >= 0; i--) {
    const m = c.mensagens[i];
    if (m.de === 'aviso') continue;
    if (m.de !== 'cliente') break;
    falas.unshift(m.texto || '');
  }
  return falas.join(' / ');
}

function esperar(ms: number): Promise<void> {
  return new Promise((ok) => setTimeout(ok, ms));
}

/**
 * "Devolver para a IA" no painel: se a última mensagem da conversa é do cliente e ficou sem
 * resposta, a IA responde agora (em vez de esperar o cliente escrever de novo).
 */
export async function responderPendenteComIA(numero: string): Promise<string> {
  if (!(config.whatsapp.ia.ativa && iaDisponivel())) return 'A IA está desligada (WHATSAPP_IA).';
  const conversa = await obterConversa(numero);
  if (!conversa) return 'Conversa não encontrada.';
  const ultima = [...conversa.mensagens].sort((a, b) => a.em - b.em).pop();
  if (!ultima || ultima.de !== 'cliente') return 'IA liberada: ela responde a próxima mensagem do cliente.';
  if (!podeResponder(conversa)) return 'Janela de 24h fechada: a IA responde quando o cliente escrever de novo.';
  const res: ResultadoMensagem = { numero };
  const r = await atenderComIA(numero, ultima.texto, conversa, ultima.texto.slice(0, 300), res);
  if (!r.terminou) throw new Error(res.erro || 'a IA não respondeu');
  return res.humano ? 'A IA respondeu e passou a conversa para você.' : 'A IA respondeu o cliente.';
}

export async function processarMensagem(
  m: MensagemMeta,
  nomeContato?: string,
  /** Texto já extraído (Evolution manda num formato diferente do da Meta). */
  extraido?: { texto: string; ehTexto: boolean; anuncio?: boolean }
): Promise<ResultadoMensagem> {
  const numero = m.from;
  const res: ResultadoMensagem = { numero };

  // A Meta pode entregar a mesma mensagem mais de uma vez.
  if (!(await adquirirTrava(`wa:msg:${m.id}`, 3 * 86_400))) return { ...res, ignorada: 'repetida' };
  if (m.type === 'reaction' || m.type === 'system' || m.type === 'ephemeral') return { ...res, ignorada: m.type };

  // Mensagem do próprio dono: só abre a janela de 24h para os alertas por WhatsApp.
  if (ehDono(numero)) {
    await kvSet(CHAVE_JANELA_DONO, Date.now(), 2 * 86_400);
    return { ...res, ignorada: 'mensagem do dono (janela de alertas aberta por 24h)' };
  }

  const { texto, ehTexto } = extraido || textoDaMensagem(m);
  const agora = Date.now();
  let conversa = await alterarConversa(numero, (c) => {
    c.numero = numero;
    if (nomeContato) c.nome = nomeContato;
    c.mensagens.push({ id: m.id, de: 'cliente', texto, em: Number(m.timestamp) * 1000 || agora });
    c.ultimaDoClienteEm = agora;
    c.naoLidas = (c.naoLidas || 0) + 1;
  });

  const trecho = texto.slice(0, 300);
  const r = config.whatsapp.respostas;
  const comHumano = Boolean(conversa.soHumano) || Boolean(conversa.humanoAte && conversa.humanoAte > agora);

  const iaLigada = config.whatsapp.ia.ativa && iaDisponivel();

  // Aviso automático de outra empresa (modelo, botões, lista): responder só puxa conversa com um robô.
  // 28/12: o assistente de um banco mandou um modelo, a IA pediu "por escrito" e ele voltou a escrever.
  const { mensagemAutomaticaDeEmpresa } = await import('./triagem');
  if (!ehTexto && mensagemAutomaticaDeEmpresa(texto)) {
    await alterarConversa(numero, (c) => {
      c.semRespostaId = m.id;
    });
    return { ...res, ignorada: 'mensagem automática de outra empresa' };
  }

  // A loja só atende automaticamente quem ela já procurou: campanha, aviso de pedido,
  // lembrete de carrinho ou uma mensagem de uma pessoa da loja. Quem chega sozinho
  // (número desconhecido, golpe, robô de outra empresa) vai para uma pessoa.
  // Com a trava ligada, contato novo passa por uma triagem (anúncio, sinal de compra, sinal de golpe/robô).
  const lojaFalouAntes = conversa.mensagens.some((x) => x.de !== 'cliente' && x.em < agora);
  if (config.whatsapp.respostas.soQuemJaFalamos && !lojaFalouAntes) {
    const { triagemContatoNovo } = await import('./triagem');
    const tri = triagemContatoNovo(texto, Boolean(extraido?.anuncio));
    if (!tri.responder) {
      res.intencao = `contato novo sem resposta da IA: ${tri.motivo}`;
      res.humano = true;
      res.alertas = await alertarDono(conversa, trecho, `Contato novo (a IA não respondeu: ${tri.motivo})`, true);
      return res;
    }
    res.intencao = `contato novo liberado: ${tri.motivo}`;
  }

  // Loop com robô de outra empresa: passou do limite de respostas por hora, para e chama uma pessoa.
  {
    const { excedeuLimiteRobo } = await import('./triagem');
    if (excedeuLimiteRobo(conversa.mensagens, agora)) {
      res.intencao = 'muitas respostas da IA em 1 hora: parou (possível robô)';
      res.humano = true;
      conversa = await alterarConversa(numero, (c) => {
        c.humanoAte = Date.now() + r.silencioHoras * 3_600_000;
      });
      res.alertas = await alertarDono(conversa, trecho, 'IA parou: muitas mensagens em 1 hora (possível robô)', true);
      return res;
    }
  }

  if ((!r.ativas && !iaLigada) || comHumano) {
    res.alertas = await alertarDono(conversa, trecho, comHumano ? 'Cliente respondeu' : 'Nova mensagem', false);
    return res;
  }

  // "SAIR": não recebe mais lembretes automáticos (a conversa continua normal)
  if (ehTexto && texto.trim().length <= 30) {
    const { PALAVRAS_SAIR, sairDosLembretes } = await import('./lembretesWhats');
    const t = normalizar(texto).replace(/[^a-z ]/g, '').trim();
    if (PALAVRAS_SAIR.includes(t)) {
      await sairDosLembretes(numero);
      const ok = 'Pronto! Você não vai mais receber lembretes automáticos. Se precisar de algo, é só chamar aqui 🙂';
      try {
        const id = await enviarAoCliente(numero, ok);
        conversa = await registrarSaida(numero, ok, 'robo', id);
      } catch (e) {
        res.erro = (e as Error).message;
      }
      res.intencao = 'saiu dos lembretes';
      return res;
    }
  }

  // Áudio, foto ou vídeo sem legenda: a IA só lê texto. Em vez de passar para uma pessoa,
  // pede para o cliente escrever (no máximo 1 vez a cada 30 min por conversa).
  const legenda = ehTexto ? '' : (texto.match(/^\[[^\]]+\]\s+([\s\S]+)$/)?.[1] || texto.match(/^[^:]{1,25}:\s+([\s\S]+)$/)?.[1] || '').trim();
  // Foto: a IA consegue OLHAR (etiqueta de tamanho, print do pedido, comprovante). Só cai
  // no pedido de texto abaixo se não for imagem ou se o download falhar.
  if (iaLigada && !ehTexto && /image|foto/i.test(`${m.type} ${texto}`) && podeResponder(conversa)) {
    const { baixarImagemEvolution } = await import('./evolution');
    const imagem = await baixarImagemEvolution(m.id);
    if (imagem) {
      const r = await atenderComIA(numero, legenda || 'O cliente mandou esta foto.', conversa, trecho, res, imagem);
      if (r.terminou) return res;
    }
  }

  if (iaLigada && !ehTexto && !legenda && podeResponder(conversa)) {
    if (await adquirirTrava(`wa:pede-texto:${chaveTelefone(numero)}`, 30 * 60)) {
      try {
        const pedido = /udio|ptt|audio/i.test(`${m.type} ${texto}`)
          ? 'Oi! Por aqui eu ainda não consigo ouvir áudio 🙏 Pode escrever pra mim o que você precisa?'
          : 'Recebi! Por aqui eu consigo ler só mensagens escritas 🙂 Pode me contar por escrito o que você precisa?';
        const id = await enviarAoCliente(numero, pedido);
        conversa = await registrarSaida(numero, pedido, 'robo', id);
        res.respondeu = true;
        res.intencao = 'midia → pediu texto';
        await registrarIA({ resultado: 'pediu-texto' });
        return res;
      } catch (e) {
        res.erro = (e as Error).message;
      }
    } else {
      res.ignorada = 'mídia (já pediu para escrever há pouco)';
      return res;
    }
  }

  // Atendente com IA. Se a IA falhar (API fora, erro), cai no robô de regras logo abaixo.
  if (iaLigada && (ehTexto || legenda) && podeResponder(conversa)) {
    // Junta mensagens seguidas: espera um pouco; se o cliente mandou outra, quem responde é ela.
    await esperar(ESPERA_JUNTAR_MS);
    const atual = await obterConversa(numero);
    if (atual) {
      if (ultimaDoCliente(atual) !== m.id) return { ...res, ignorada: 'juntou com a mensagem seguinte do cliente' };
      conversa = atual;
      // Uma pessoa assumiu durante a espera: a IA fica quieta.
      if (atual.soHumano || (atual.humanoAte && atual.humanoAte > Date.now())) {
        res.alertas = await alertarDono(atual, trecho, 'Cliente respondeu', false);
        return res;
      }
    }
    const trechoJunto = falasSemResposta(conversa).slice(0, 300) || trecho;
    const textoIA = ehTexto ? texto : `(o cliente mandou uma foto/vídeo com a legenda) ${legenda}`;
    const r2 = await atenderComIA(numero, textoIA, conversa, trechoJunto, res, undefined, m.id);
    conversa = r2.conversa;
    if (r2.terminou) return res;
  }

  // Respostas automáticas (estamos dentro da janela de 24h: o cliente acabou de escrever).
  // (sem WHATSAPP_RESPOSTAS_AUTOMATICAS, o robô de regras não responde: vai direto para uma pessoa)
  const intencao: Intencao = ehTexto && r.ativas ? classificar(texto) : { tipo: 'outro' };
  res.intencao = res.intencao ? `${res.intencao} → ${intencao.tipo}` : intencao.tipo;
  let resposta: Awaited<ReturnType<typeof montarResposta>> = null;
  try {
    resposta = await montarResposta(intencao, numero);
  } catch (e) {
    res.erro = (e as Error).message;
  }

  if (resposta && podeResponder(conversa)) {
    try {
      const id = await enviarAoCliente(numero, resposta.texto);
      conversa = await alterarConversa(numero, (c) => {
        c.mensagens.push({ id, de: 'robo', texto: resposta!.texto, em: Date.now() });
        if (resposta!.pedidos) c.pedidos = resposta!.pedidos;
      });
      res.respondeu = true;
      res.alertas = await alertarDono(conversa, trecho, 'Respondida automaticamente', false);
      return res;
    } catch (e) {
      res.erro = (e as Error).message;
    }
  }

  // Não reconhecida (ou falhou): passa para uma pessoa e o robô fica quieto nesta conversa.
  res.humano = true;
  conversa = await alterarConversa(numero, (c) => {
    c.humanoAte = Date.now() + r.silencioHoras * 3_600_000;
    c.aguardaPessoa = true;
  });
  // Com a IA ligada, o cliente sempre recebe um aviso (mesmo sem WHATSAPP_RESPOSTA_HUMANO)
  const aviso = r.humano || (iaLigada ? AVISO_HUMANO_PADRAO : '');
  if (aviso) {
    try {
      const id = await enviarAoCliente(numero, preencher(aviso, { site: config.siteUrl }));
      conversa = await registrarSaida(numero, aviso, 'robo', id);
    } catch (e) {
      res.erro = res.erro ? `${res.erro} | ${(e as Error).message}` : (e as Error).message;
    }
  }
  res.alertas = await alertarDono(conversa, trecho, res.erro ? `Precisa de atendimento (${res.erro.slice(0, 120)})` : 'Precisa de atendimento', true);
  return res;
}

// ---------- Coexistência: mensagens que você mandou pelo app WhatsApp Business ----------

export type EcoMeta = MensagemMeta & { to: string };

/**
 * Registra no histórico uma mensagem enviada pelo app WhatsApp Business (celular ou PC).
 * Como uma pessoa assumiu a conversa, o robô fica quieto nela por WHATSAPP_HUMANO_SILENCIO_HORAS.
 */
export async function registrarEco(m: EcoMeta): Promise<ResultadoMensagem> {
  const numero = m.to;
  const res: ResultadoMensagem = { numero };
  if (!numero) return { ...res, ignorada: 'eco sem destinatário' };
  if (!(await adquirirTrava(`wa:msg:${m.id}`, 3 * 86_400))) return { ...res, ignorada: 'repetida' };
  if (m.type === 'reaction') return { ...res, ignorada: 'reação' };

  const { texto } = textoDaMensagem(m);
  await alterarConversa(numero, (c) => {
    if (c.mensagens.some((x) => x.id === m.id)) return; // já registrada (enviada pelo site)
    c.mensagens.push({ id: m.id, de: 'loja', texto: `${texto} (pelo app)`, em: Number(m.timestamp) * 1000 || Date.now() });
    c.naoLidas = 0;
    // Responder pelo celular segura a IA por algumas horas, nao para sempre. O trava
    // definitivo e so o botao "Assumir" do painel. Carlos Moreira (10/12 09:43) mandou
    // "Oiii / Bom dia" e ficou sem resposta porque uma mensagem nossa das 07:53 tinha
    // desligado a IA naquela conversa para sempre.
    c.humanoAte = Date.now() + config.whatsapp.respostas.silencioHoras * 3_600_000;
    c.aguardaPessoa = undefined;
  });
  return { ...res, humano: true };
}

/** Resposta digitada no painel por uma pessoa da loja. */
export async function responderPeloPainel(numero: string, texto: string): Promise<void> {
  const c = await obterConversa(numero);
  if (!c) throw new Error('Conversa não encontrada.');
  // Evolution (QR Code): não tem a janela de 24h da API oficial
  const pelaEvolution = semJanela24h();
  if (!pelaEvolution && !janelaAberta(c)) {
    throw new Error('Passaram 24h desde a última mensagem do cliente. Pelo WhatsApp oficial, só é possível mandar um template.');
  }
  const id = pelaEvolution ? await enviarTextoEvolution(c.numero, texto) : await enviarTexto(c.numero, texto);
  await alterarConversa(numero, (cv) => {
    // A Evolution pode avisar (webhook) do envio antes de chegarmos aqui: não duplica.
    const eco = id ? cv.mensagens.find((m) => m.id === id) : undefined;
    if (eco) eco.texto = texto;
    else cv.mensagens.push({ id, de: 'loja', texto, em: Date.now() });
    cv.naoLidas = 0;
    // Enquanto a pessoa estiver conversando, o robô não interfere: a janela se renova a
    // cada mensagem digitada aqui. Passado o silêncio, a IA volta a atender sozinha.
    // Para travar de vez, use o botão "Assumir" (esse sim liga o soHumano).
    cv.humanoAte = Date.now() + config.whatsapp.respostas.silencioHoras * 3_600_000;
    cv.aguardaPessoa = undefined;
  });
}

/** true quando o WhatsApp do painel é a Evolution (QR Code): pode responder a qualquer momento. */
export function semJanela24h(): boolean {
  return integracoes.evolution() && !integracoes.whatsapp();
}
