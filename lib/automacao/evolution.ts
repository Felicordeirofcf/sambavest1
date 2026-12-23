// Evolution API: WhatsApp conectado pelo QR Code (protocolo do WhatsApp Web).
//
// ⚠️ Não é a API oficial da Meta: o número pode ser bloqueado pelo WhatsApp se for usado para
// mandar mensagens em massa. Aqui ela serve só para o atendimento 1 a 1 pelo painel:
// - mensagens recebidas e as que você manda pelo celular entram no CRM (/api/webhooks/evolution);
// - você responde pelo painel (sem a janela de 24h da API oficial).
// Nada é enviado automaticamente.
import { config } from './config';

type Init = { method?: string; body?: unknown; /** Tempo máximo de espera (ms). Sem isso, a Evolution travada derrubava a página do painel em 30 s. */ timeoutMs?: number };

export async function evo<T = unknown>(caminho: string, init: Init = {}): Promise<T> {
  const { url, apiKey } = config.evolution;
  if (!url || !apiKey) throw new Error('Evolution não configurada (EVOLUTION_URL / EVOLUTION_API_KEY).');
  const res = await fetch(`${url}${caminho}`, {
    method: init.method || 'GET',
    headers: { apikey: apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
    signal: AbortSignal.timeout(init.timeoutMs ?? 15_000),
  }).catch((e: Error) => {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') {
      throw new Error(`a Evolution não respondeu em ${Math.round((init.timeoutMs ?? 15_000) / 1000)} s (${caminho.split('/').slice(0, 3).join('/')})`);
    }
    throw e;
  });
  const texto = await res.text();
  let json: unknown = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    // resposta não-JSON
  }
  if (res.ok && json === null) {
    // Respondeu, mas não é a API da Evolution (ex.: tela do gerenciador, site, outro sistema)
    const tipo = res.headers.get('content-type') || 'sem tipo';
    const titulo = texto.match(/<title[^>]*>([^<]{0,80})/i)?.[1]?.trim();
    const inicio = titulo ? `página "${titulo}"` : texto ? `"${texto.slice(0, 60).replace(/\s+/g, ' ')}"` : 'resposta vazia';
    throw new Error(
      `O endereço em EVOLUTION_URL respondeu, mas não como a API da Evolution (${tipo}; ${inicio}). ` +
        'Confira se é o endereço da API (o mesmo que o gerenciador pede em "Server URL"), sem /manager no final.'
    );
  }
  if (!res.ok) {
    const j = json as { response?: { message?: unknown }; message?: unknown; error?: unknown } | null;
    const msg = j?.response?.message ?? j?.message ?? j?.error ?? texto.slice(0, 200);
    throw new Error(`Evolution ${res.status} em ${caminho}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
  }
  return json as T;
}

const inst = () => encodeURIComponent(config.evolution.instancia);

export type EstadoEvolution = 'open' | 'connecting' | 'close' | 'inexistente' | 'erro';

/** Situação da conexão: open = conectado; close/connecting = precisa ler o QR Code. */
export async function estadoConexao(): Promise<{ estado: EstadoEvolution; detalhe?: string }> {
  try {
    const r = await evo<{ instance?: { state?: string }; state?: string } | null>(`/instance/connectionState/${inst()}`, { timeoutMs: 8_000 });
    const estado = (r?.instance?.state || r?.state || 'close') as EstadoEvolution;
    return { estado };
  } catch (e) {
    const msg = (e as Error).message;
    if (/ 404 /.test(msg) || /does not exist|not found|não existe/i.test(msg)) return { estado: 'inexistente' };
    return { estado: 'erro', detalhe: msg };
  }
}

/** Cria a instância (se ainda não existir). */
export async function criarInstancia(): Promise<void> {
  await evo('/instance/create', {
    method: 'POST',
    body: { instanceName: config.evolution.instancia, integration: 'WHATSAPP-BAILEYS', qrcode: true },
  });
}

/** QR Code para conectar o número (imagem em base64, data URL). */
export async function qrCode(): Promise<{ imagem?: string; codigoPareamento?: string }> {
  // 22/12: com a sessão caída, o /instance/connect ficou pendurado e a página do QR dava erro
  // de tempo (30 s) sem mostrar nada. Agora desiste em 12 s e a página oferece gerar de novo.
  const r = await evo<{ base64?: string; pairingCode?: string; qrcode?: { base64?: string } } | null>(`/instance/connect/${inst()}`, { timeoutMs: 12_000 });
  const b64 = r?.base64 || r?.qrcode?.base64;
  const imagem = b64 && !b64.startsWith('data:') ? `data:image/png;base64,${b64}` : b64;
  return { imagem, codigoPareamento: r?.pairingCode || undefined };
}

/** Aponta o webhook da instância para o site, só com o evento de mensagens. */
export async function configurarWebhook(): Promise<string> {
  const url = `${config.siteUrl.replace(/\/$/, '')}/api/webhooks/evolution?token=${encodeURIComponent(config.evolution.webhookToken || '')}`;
  const webhook = { enabled: true, url, byEvents: false, base64: false, events: ['MESSAGES_UPSERT'] };
  try {
    // Evolution v2.1+
    await evo(`/webhook/set/${inst()}`, { method: 'POST', body: { webhook } });
  } catch {
    // Evolution v2.0 (formato antigo)
    await evo(`/webhook/set/${inst()}`, {
      method: 'POST',
      body: { enabled: true, url, webhookByEvents: false, webhookBase64: false, events: ['MESSAGES_UPSERT'] },
    });
  }
  return url.replace(/token=[^&]+/, 'token=…');
}

/** Como o webhook está cadastrado na Evolution (para o diagnóstico do painel; o token não sai daqui). */
export async function situacaoWebhook(): Promise<{
  cadastrado: boolean;
  ligado: boolean;
  apontaParaOSite: boolean;
  senhaConfere: boolean;
  eventos: string[];
  endereco?: string;
}> {
  type W = { enabled?: boolean; url?: string; events?: string[]; webhook?: { enabled?: boolean; url?: string; events?: string[] } } | null;
  const r = await evo<W>(`/webhook/find/${inst()}`);
  const w = r?.webhook || r;
  const url = w?.url || '';
  const esperado = `${config.siteUrl.replace(/\/$/, '')}/api/webhooks/evolution`;
  let token = '';
  try {
    token = new URL(url).searchParams.get('token') || '';
  } catch {
    // url vazia ou inválida
  }
  return {
    cadastrado: Boolean(url),
    ligado: Boolean(w?.enabled),
    apontaParaOSite: url.split('?')[0].replace(/\/$/, '') === esperado,
    senhaConfere: Boolean(token) && token === config.evolution.webhookToken,
    eventos: w?.events || [],
    endereco: url ? url.replace(/token=[^&]+/, 'token=…') : undefined,
  };
}

// ---------- Diagnóstico do recebimento (sem telefone nem texto das mensagens) ----------

const CHAVE_DIAG = 'evo:diag';
export type RegistroDiag = { em: number; resultado: string };

export async function registrarDiag(resultado: string): Promise<void> {
  try {
    const { kvGet, kvSet } = await import('./kv');
    const lista = (await kvGet<RegistroDiag[]>(CHAVE_DIAG)) || [];
    lista.unshift({ em: Date.now(), resultado: resultado.slice(0, 120) });
    await kvSet(CHAVE_DIAG, lista.slice(0, 15), 7 * 86_400);
  } catch {
    // diagnóstico nunca derruba o webhook
  }
}

export async function ultimosDiag(): Promise<RegistroDiag[]> {
  const { kvGet } = await import('./kv');
  return (await kvGet<RegistroDiag[]>(CHAVE_DIAG)) || [];
}

/** Desconecta o número (o celular continua com o WhatsApp normal). */
export async function desconectar(): Promise<void> {
  await evo(`/instance/logout/${inst()}`, { method: 'DELETE' });
}

/**
 * Sessão travada (o QR não sai): encerra a sessão velha na Evolution e reinicia a instância,
 * para o próximo /instance/connect gerar um QR novo. Não apaga a instância nem o webhook.
 */
export async function reiniciarSessao(): Promise<void> {
  await evo(`/instance/logout/${inst()}`, { method: 'DELETE', timeoutMs: 10_000 }).catch(() => undefined);
  // Evolution v2: POST; v1: PUT. Tenta os dois; se nenhum existir, o logout já basta.
  await evo(`/instance/restart/${inst()}`, { method: 'POST', timeoutMs: 10_000 })
    .catch(() => evo(`/instance/restart/${inst()}`, { method: 'PUT', timeoutMs: 10_000 }))
    .catch(() => undefined);
}

/** O número tem WhatsApp? true/false; null se a Evolution não souber responder. */
export async function temWhatsapp(numero: string): Promise<boolean | null> {
  const n = numero.replace(/\D/g, '');
  const r = await evo<{ exists?: boolean; number?: string }[] | null>(`/chat/whatsappNumbers/${inst()}`, {
    method: 'POST',
    body: { numbers: [n] },
  });
  const item = Array.isArray(r) ? r[0] : null;
  return typeof item?.exists === 'boolean' ? item.exists : null;
}

/** Envia texto. Devolve o ID da mensagem no WhatsApp. */
export async function enviarTextoEvolution(numero: string, texto: string): Promise<string | undefined> {
  const n = numero.replace(/\D/g, '');
  let r: { key?: { id?: string } };
  try {
    r = await evo(`/message/sendText/${inst()}`, { method: 'POST', body: { number: n, text: texto } });
  } catch (e) {
    // Evolution v1 usava { textMessage: { text } }
    if (!/ 400 /.test((e as Error).message)) throw e;
    try {
      r = await evo(`/message/sendText/${inst()}`, { method: 'POST', body: { number: n, textMessage: { text: texto } } });
    } catch {
      // A v2 recusa o formato da v1 com "requires property text", o que escondia o motivo real
      // do primeiro 400 (ex.: número sem WhatsApp). Devolve o erro da primeira tentativa.
      throw e;
    }
  }
  return r?.key?.id;
}

/**
 * Manda uma imagem (por URL publica) com legenda. A Evolution v2 usa /message/sendMedia;
 * a v1 esperava o corpo aninhado em mediaMessage, entao tratamos o 400 igual ao sendText.
 */
export async function enviarImagemEvolution(numero: string, url: string, legenda = ''): Promise<string | undefined> {
  const n = numero.replace(/\D/g, '');
  const corpo = { number: n, mediatype: 'image', media: url, caption: legenda };
  let r: { key?: { id?: string } };
  try {
    r = await evo(`/message/sendMedia/${inst()}`, { method: 'POST', body: corpo });
  } catch (e) {
    if (!/ 400 /.test((e as Error).message)) throw e;
    try {
      r = await evo(`/message/sendMedia/${inst()}`, {
        method: 'POST',
        body: { number: n, mediaMessage: { mediatype: 'image', media: url, caption: legenda } },
      });
    } catch {
      throw e; // mesmo motivo do sendText: o erro útil é o da primeira tentativa
    }
  }
  return r?.key?.id;
}

const IMAGENS_ACEITAS = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

/**
 * Baixa a imagem de uma mensagem recebida, em base64, para a IA poder olhar.
 * O webhook chega sem o arquivo (base64: false), so com a referencia da mensagem.
 */
export async function baixarImagemEvolution(idMensagem: string): Promise<{ base64: string; mimetype: string } | null> {
  try {
    const r = await evo<{ base64?: string; mimetype?: string } | null>(`/chat/getBase64FromMediaMessage/${inst()}`, {
      method: 'POST',
      body: { message: { key: { id: idMensagem } }, convertToMp4: false },
    });
    const base64 = r?.base64;
    const mimetype = (r?.mimetype || 'image/jpeg').split(';')[0].trim();
    if (!base64 || !IMAGENS_ACEITAS.includes(mimetype)) return null;
    // Limite de seguranca: ~4 MB de base64. Acima disso nao vale o custo nem o tempo.
    if (base64.length > 5_600_000) return null;
    return { base64, mimetype };
  } catch {
    return null;
  }
}

// ---------- Mensagens recebidas pelo webhook ----------

export type MensagemEvolution = {
  key?: { remoteJid?: string; remoteJidAlt?: string; senderPn?: string; fromMe?: boolean; id?: string; participant?: string };
  pushName?: string;
  message?: Record<string, unknown> | null;
  messageType?: string;
  messageTimestamp?: number | string;
};

/** Por que a mensagem não tem telefone (para o diagnóstico). */
export function motivoSemTelefone(m: MensagemEvolution): string {
  const jid = m.key?.remoteJid || '';
  if (!jid) return 'sem remetente';
  if (jid.endsWith('@g.us')) return 'grupo (ignorado)';
  if (jid.startsWith('status@') || jid.endsWith('@broadcast')) return 'status/transmissão (ignorado)';
  if (jid.endsWith('@newsletter')) return 'canal (ignorado)';
  if (jid.endsWith('@lid')) return 'contato com LID sem telefone: a Evolution não mandou o número (atualize a Evolution para a v2.3 ou mais nova)';
  return 'telefone inválido';
}

/** Telefone (só dígitos) da conversa; null para grupos, status, canais etc. */
export function telefoneDaMensagem(m: MensagemEvolution): string | null {
  const jid = m.key?.remoteJid || '';
  if (!jid || jid.endsWith('@g.us') || jid.startsWith('status@') || jid.endsWith('@newsletter') || jid.endsWith('@broadcast')) return null;
  // Contatos com "LID" (identificador sem telefone): a Evolution manda o número em senderPn/remoteJidAlt
  const comTelefone = jid.endsWith('@lid') ? m.key?.senderPn || m.key?.remoteJidAlt || '' : jid;
  if (!comTelefone) return null; // LID sem telefone (Evolution antiga): ver motivoSemTelefone
  const d = comTelefone.split('@')[0].split(':')[0].replace(/\D/g, '');
  return d.length >= 10 ? d : null;
}

const TIPOS_MIDIA: Record<string, string> = {
  imageMessage: '📷 Foto',
  videoMessage: '🎬 Vídeo',
  audioMessage: '🎤 Áudio',
  pttMessage: '🎤 Áudio',
  documentMessage: '📄 Documento',
  stickerMessage: 'Figurinha',
  locationMessage: '📍 Localização',
  contactMessage: '👤 Contato',
};

/** Texto legível da mensagem (legenda de mídia quando houver). */
export function textoEvolution(m: MensagemEvolution): string | null {
  const msg = (m.message || {}) as Record<string, { text?: string; caption?: string; fileName?: string } | string | undefined>;
  if (typeof msg.conversation === 'string' && msg.conversation) return msg.conversation;
  const ext = msg.extendedTextMessage as { text?: string } | undefined;
  if (ext?.text) return ext.text;
  if (msg.reactionMessage || msg.protocolMessage || msg.senderKeyDistributionMessage) return null; // reações, apagadas, sistema
  for (const [tipo, rotulo] of Object.entries(TIPOS_MIDIA)) {
    const x = msg[tipo] as { caption?: string; fileName?: string } | undefined;
    if (x) return x.caption ? `${rotulo}: ${x.caption}` : x.fileName ? `${rotulo}: ${x.fileName}` : rotulo;
  }
  const tipo = m.messageType || Object.keys(msg)[0];
  return tipo ? `[${tipo}]` : null;
}
