// Resumo para os agentes fixos (rotinas do Claude que leem o e-mail do Felipe).
// Regras puras: horários de envio, leitura das conversas, do calendário e dos envios, e o texto do e-mail.
// O e-mail NÃO leva dado pessoal de cliente (nome, telefone, endereço, e-mail, CPF): só nº de pedido,
// contagens, tempos e títulos de peças. Os agentes repassam o resumo no chat do Felipe.
import { conversaComPessoa } from '../automacao/triagem.ts';
import type { Conteudo } from './conteudoLogica.ts';

const FUSO = 'America/Sao_Paulo';
const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

/** Marca no topo do e-mail: os agentes procuram por ela (e pela versão). */
export const MARCA_RESUMO = 'RESUMO-AGENTES v1';
export const ASSUNTO_BASE = 'Resumo para os agentes';

/**
 * Horários (São Paulo) em que sai um resumo, ~40 min antes de cada agente:
 * Conteúdo 8h, Anúncios 9h, Pedidos 10h, Atendimento 9h/12h/15h/18h/21h.
 */
export const SLOTS_AGENTES = ['07:20', '08:20', '09:20', '11:20', '14:20', '17:20', '20:20'] as const;

function partesSP(ms: number) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const g = (t: string) => p.find((x) => x.type === t)?.value || '00';
  return { dia: `${g('year')}-${g('month')}-${g('day')}`, hora: Number(g('hour')), minuto: Number(g('minute')) };
}

export const diaSPAgentes = (ms: number) => partesSP(ms).dia;

/** "21/12 08:20" no horário de São Paulo. */
export function quandoSP(ms: number): string {
  const { dia, hora, minuto } = partesSP(ms);
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)} ${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`;
}

/**
 * Último horário de envio que já passou hoje (até 3 h atrás), ou null. A chave `dia:slot` evita mandar
 * duas vezes: quem chama grava a chave e só manda se ela ainda não existia.
 */
export function slotDevido(agora: number): { chave: string; slot: string } | null {
  const { dia, hora, minuto } = partesSP(agora);
  const atual = hora * 60 + minuto;
  let escolhido: string | null = null;
  for (const s of SLOTS_AGENTES) {
    const [h, m] = s.split(':').map(Number);
    const inicio = h * 60 + m;
    if (atual >= inicio && atual - inicio <= 180) escolhido = s;
  }
  return escolhido ? { chave: `${dia}:${escolhido}`, slot: escolhido } : null;
}

// ---------------- Atendimento (WhatsApp) ----------------

export type ConversaResumo = {
  mensagens: { id?: string; de: 'cliente' | 'robo' | 'loja' | 'aviso'; em: number }[];
  ultimaDoClienteEm?: number;
  humanoAte?: number;
  soHumano?: boolean;
  aguardaPessoa?: boolean;
  /** Mensagem que a IA deixou sem resposta de propósito (robô ou propaganda). */
  semRespostaId?: string;
  naoLidas: number;
  pedidos?: number[];
};

export type ItemConversa = {
  ref: string;
  esperandoMin: number;
  comPessoa: boolean;
  janelaFechaEmH: number | null;
  pedidos: number[];
};

export type ResumoAtendimento = {
  lidas: number;
  paradas: ItemConversa[];
  comPessoaSemResposta: number;
  comPessoaTotal: number;
  /** Sem resposta de propósito nos últimos 3 dias: robô ou propaganda de outra empresa. */
  quietas: number;
};

/** Parada = a última mensagem é do cliente e ninguém respondeu há `minParada` minutos (até 3 dias). */
export function resumirConversas(lista: ConversaResumo[], agora: number, minParada = 30): ResumoAtendimento {
  const paradas: ItemConversa[] = [];
  let comPessoaTotal = 0;
  let comPessoaSemResposta = 0;
  let quietas = 0;
  lista.forEach((c, i) => {
    const comPessoa = conversaComPessoa(c, agora);
    if (comPessoa) comPessoaTotal++;
    const ultima = c.mensagens.filter((m) => m.de !== 'aviso').at(-1);
    if (!ultima || ultima.de !== 'cliente') return;
    const esperando = agora - ultima.em;
    if (esperando < minParada * MIN || esperando > 3 * DIA) return;
    if (ultima.id && ultima.id === c.semRespostaId) {
      quietas++;
      return;
    }
    if (comPessoa) comPessoaSemResposta++;
    const fecha = c.ultimaDoClienteEm ? c.ultimaDoClienteEm + DIA - agora : null;
    paradas.push({
      ref: `conversa ${i + 1}`,
      esperandoMin: Math.round(esperando / MIN),
      comPessoa,
      janelaFechaEmH: fecha === null ? null : Math.max(0, Math.round((fecha / HORA) * 10) / 10),
      pedidos: (c.pedidos || []).slice(0, 3),
    });
  });
  paradas.sort((a, b) => b.esperandoMin - a.esperandoMin);
  return { lidas: lista.length, paradas: paradas.slice(0, 12), comPessoaSemResposta, comPessoaTotal, quietas };
}

// ---------------- Conteúdo ----------------

export type ItemPeca = { titulo: string; formato: string; horario: string | null; status: string; nota?: string };
export type ResumoConteudo = {
  hoje: ItemPeca[];
  esperandoAprovacao: ItemPeca[];
  falhas: ItemPeca[];
  atrasadas: ItemPeca[];
};

const STATUS_NOME: Record<string, string> = {
  rascunho: 'rascunho',
  revisao: 'em revisão (espera aprovação)',
  aprovado: 'aprovado',
  programado: 'programado',
  publicado: 'publicado',
  falha: 'falhou',
  arquivado: 'arquivado',
};

function item(c: Conteudo, nota?: string): ItemPeca {
  return {
    titulo: c.titulo.slice(0, 90),
    formato: c.formato,
    horario: c.quando ? quandoSP(c.quando) : null,
    status: STATUS_NOME[c.status] || c.status,
    ...(nota ? { nota } : {}),
  };
}

export function resumirConteudo(lista: Conteudo[], agora: number): ResumoConteudo {
  const hoje = diaSPAgentes(agora);
  const doDia = lista.filter((c) => c.quando && diaSPAgentes(c.quando) === hoje && c.status !== 'arquivado').sort((a, b) => (a.quando || 0) - (b.quando || 0));
  const proximas = (c: Conteudo) => !c.quando || c.quando > agora - DIA;
  return {
    hoje: doDia.map((c) => item(c, c.faltou?.length ? `faltou em ${c.faltou.map((f) => f.plataforma).join(', ')}` : undefined)).slice(0, 15),
    esperandoAprovacao: lista.filter((c) => c.status === 'revisao' && proximas(c)).map((c) => item(c)).slice(0, 15),
    falhas: lista
      .filter((c) => (c.status === 'falha' || (c.status === 'publicado' && c.faltou?.length)) && c.atualizadoEm > agora - 2 * DIA)
      .map((c) => item(c, c.faltou?.length ? `faltou em ${c.faltou.map((f) => f.plataforma).join(', ')}` : 'falhou'))
      .slice(0, 10),
    atrasadas: lista
      .filter((c) => c.quando && c.quando < agora - 2 * HORA && c.quando > agora - 2 * DIA && (c.status === 'aprovado' || c.status === 'programado'))
      .map((c) => item(c))
      .slice(0, 10),
  };
}

// ---------------- Pedidos (envio) ----------------

/** Status do Melhor Envio que pedem atenção depois de postado. */
export const STATUS_ENVIO_PROBLEMA: Record<string, string> = {
  undelivered: 'não entregue (voltou ou endereço com problema)',
  paused: 'envio pausado',
  suspended: 'envio suspenso',
  canceled: 'envio cancelado',
  expired: 'etiqueta vencida',
};

export function problemaDoEnvio(status: string): string | null {
  return STATUS_ENVIO_PROBLEMA[status] || null;
}

// ---------------- Redes sociais ----------------

export type ComentarioResumo = { rede: 'instagram' | 'facebook'; em: number; respondido: boolean; oculto?: boolean; post: { id: string; resumo: string } };
export type ConversaSocialResumo = { rede: 'instagram' | 'facebook'; aguardando: boolean; ultimaDoCliente?: number };
export type PostResumoRede = { id: string; resumo: string; em: number; curtidas: number | null; comentarios: number | null };

export type ResumoRedes = {
  semResposta: { rede: string; post: string; qtd: number; maisAntigoH: number }[];
  totalSemResposta: number;
  dmsEsperando: number;
  dmMaisAntigaH: number | null;
  posts48h: (PostResumoRede & { destaque: boolean })[];
  medianaCurtidas: number | null;
};

const mediana = (v: number[]) => {
  if (!v.length) return null;
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

/** Comentários sem resposta da loja (até 3 dias), DMs esperando dentro da janela de 24 h e posts das últimas 48 h. */
export function resumirRedes(comentarios: ComentarioResumo[], conversas: ConversaSocialResumo[], posts: PostResumoRede[], agora: number): ResumoRedes {
  const grupos = new Map<string, { rede: string; post: string; qtd: number; maisAntigo: number }>();
  for (const c of comentarios) {
    if (c.respondido || c.oculto || c.em < agora - 3 * DIA) continue;
    const k = `${c.rede}:${c.post.id}`;
    const g = grupos.get(k) || { rede: c.rede === 'instagram' ? 'Instagram' : 'Facebook', post: c.post.resumo.slice(0, 60), qtd: 0, maisAntigo: c.em };
    g.qtd++;
    g.maisAntigo = Math.min(g.maisAntigo, c.em);
    grupos.set(k, g);
  }
  const semResposta = [...grupos.values()]
    .sort((a, b) => a.maisAntigo - b.maisAntigo)
    .map((g) => ({ rede: g.rede, post: g.post, qtd: g.qtd, maisAntigoH: Math.round((agora - g.maisAntigo) / HORA) }));
  const dms = conversas.filter((c) => c.aguardando && c.ultimaDoCliente && c.ultimaDoCliente > agora - DIA);
  const maisAntiga = dms.length ? Math.min(...dms.map((c) => c.ultimaDoCliente!)) : null;
  const curtidas = posts.map((p) => p.curtidas).filter((n): n is number => typeof n === 'number');
  const med = mediana(curtidas);
  return {
    semResposta: semResposta.slice(0, 10),
    totalSemResposta: semResposta.reduce((s, g) => s + g.qtd, 0),
    dmsEsperando: dms.length,
    dmMaisAntigaH: maisAntiga === null ? null : Math.round((agora - maisAntiga) / HORA),
    posts48h: posts
      .filter((p) => p.em > agora - 2 * DIA)
      .map((p) => ({ ...p, destaque: med !== null && typeof p.curtidas === 'number' && p.curtidas >= 20 && p.curtidas >= 2 * med })),
    medianaCurtidas: med,
  };
}

// ---------------- Texto do e-mail ----------------

export type Tom = 'ok' | 'atencao' | 'ruim' | 'neutro';
export type Destaque = { rotulo: string; valor: string; tom?: Tom };
export type Secao = { titulo: string; ok: boolean; linhas: string[]; erro?: string; destaques?: Destaque[] };

const COR: Record<Tom, { fundo: string; texto: string }> = {
  ok: { fundo: '#E8F5E9', texto: '#1B5E20' },
  atencao: { fundo: '#FFF4E0', texto: '#8A5300' },
  ruim: { fundo: '#FDECEA', texto: '#B3261E' },
  neutro: { fundo: '#F3F3F3', texto: '#222222' },
};

/** E-mail bonito para o Felipe ler no celular (tabelas e estilos em linha, que o Gmail respeita). */
export function htmlBonito(secoes: Secao[], agora: number): string {
  const quando = quandoSP(agora);
  const cartao = (d: Destaque) => {
    const c = COR[d.tom || 'neutro'];
    return `<td width="50%" style="padding:4px"><div style="background:${c.fundo};border-radius:10px;padding:10px 12px"><div style="font-size:12px;color:#555">${esc(d.rotulo)}</div><div style="font-size:20px;font-weight:700;color:${c.texto};margin-top:2px">${esc(d.valor)}</div></div></td>`;
  };
  const blocos = secoes
    .map((s) => {
      const d = s.destaques || [];
      const linhas: string[] = [];
      for (let i = 0; i < d.length; i += 2) linhas.push(`<tr>${cartao(d[i])}${d[i + 1] ? cartao(d[i + 1]) : '<td width="50%"></td>'}</tr>`);
      const grade = linhas.length ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:6px 0 4px">${linhas.join('')}</table>` : '';
      const erro = s.ok ? '' : `<div style="background:${COR.ruim.fundo};color:${COR.ruim.texto};border-radius:8px;padding:8px 10px;font-size:14px">Não consegui ler agora: ${esc(semDadoPessoal(s.erro || 'erro desconhecido'))}</div>`;
      const lista = s.linhas.length
        ? `<ul style="margin:8px 0 0;padding-left:18px;font-size:14px;line-height:1.45;color:#333">${s.linhas.map((l) => `<li style="margin-bottom:4px">${esc(semDadoPessoal(l))}</li>`).join('')}</ul>`
        : '';
      return `<div style="background:#ffffff;border:1px solid #e6e6e6;border-radius:12px;padding:14px;margin:0 0 12px"><div style="font-size:17px;font-weight:700;color:#111">${esc(s.titulo)}</div>${erro}${grade}${lista}</div>`;
    })
    .join('');
  return `<div style="background:#f6f6f6;padding:12px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif"><div style="max-width:620px;margin:0 auto"><div style="background:#111;color:#fff;border-radius:12px;padding:16px;margin:0 0 12px"><div style="font-size:12px;letter-spacing:1px;color:#E0A100">SAMBA VEST</div><div style="font-size:20px;font-weight:700;margin-top:4px">Resumo da loja</div><div style="font-size:13px;color:#ccc;margin-top:2px">${esc(quando)} · só leitura · sem dados de clientes</div></div>${blocos}<div style="font-size:11px;color:#888;text-align:center;margin-top:6px">${MARCA_RESUMO} · o PDF anexo tem o mesmo conteúdo</div></div></div>`;
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Tira dígitos longos (telefone, CPF) e e-mails de um texto livre, por garantia. */
export function semDadoPessoal(t: string): string {
  return t
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[e-mail]')
    .replace(/\+?\(?\d[\d\s()-]{8,}\d/g, (m) => (m.replace(/\D/g, '').length >= 10 && !/\d{4}-\d{2}-\d{2}/.test(m) ? '[número]' : m));
}

export function montarEmail(secoes: Secao[], agora: number): { assunto: string; html: string; texto: string } {
  const quando = quandoSP(agora);
  const cab = [MARCA_RESUMO, `Gerado em: ${quando} (horário de São Paulo)`, 'Só leitura. Sem dados pessoais de clientes.'];
  const blocos = secoes.map((s) => {
    const status = s.ok ? 'LIDO' : `NÃO LIDO: ${semDadoPessoal(s.erro || 'erro desconhecido')}`;
    return [`== ${s.titulo.toUpperCase()} (${status}) ==`, ...s.linhas.map((l) => `- ${semDadoPessoal(l)}`)];
  });
  const texto = [...cab, '', ...blocos.flatMap((b) => [...b, ''])].join('\n');
  return { assunto: `${ASSUNTO_BASE} · ${quando}`, html: htmlBonito(secoes, agora), texto };
}
