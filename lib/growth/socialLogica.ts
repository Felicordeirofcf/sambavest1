// Partes puras da Central social (comentários e mensagens de Instagram e Facebook), testadas sem rede.
//
// O painel lê pela Graph API quando a tela abre (sem webhook) e só responde quando o Felipe aperta
// Enviar em uma resposta. Nada sai sozinho: não há resposta automática.

export type RedeSocial = 'instagram' | 'facebook';

/** Permissões da Central social e o que cada uma libera (além das 5 de publicar). */
export const PERMISSOES_SOCIAL: { escopo: string; libera: string; grupo: 'comentarios' | 'mensagens' }[] = [
  { escopo: 'instagram_manage_comments', libera: 'Ler e responder os comentários do Instagram da loja.', grupo: 'comentarios' },
  { escopo: 'pages_read_user_content', libera: 'Ler os comentários que as pessoas deixam na Página.', grupo: 'comentarios' },
  { escopo: 'pages_manage_engagement', libera: 'Responder, como Página, os comentários do Facebook.', grupo: 'comentarios' },
  { escopo: 'pages_manage_metadata', libera: 'Ler as conversas da Página e do Instagram (exigido pela Meta para mensagens).', grupo: 'mensagens' },
  { escopo: 'pages_messaging', libera: 'Ler e responder as mensagens do Messenger da Página.', grupo: 'mensagens' },
  { escopo: 'instagram_manage_messages', libera: 'Ler e responder as mensagens diretas do Instagram.', grupo: 'mensagens' },
];

export const ESCOPOS_COMENTARIOS = ['pages_read_engagement', 'instagram_basic', ...PERMISSOES_SOCIAL.filter((p) => p.grupo === 'comentarios').map((p) => p.escopo)];
export const ESCOPOS_MENSAGENS = ['instagram_basic', ...PERMISSOES_SOCIAL.filter((p) => p.grupo === 'mensagens').map((p) => p.escopo)];

/** Escopos que faltam no token, na ordem pedida. Sem a lista do token (consulta falhou), devolve null. */
export function faltando(concedidos: string[] | null | undefined, pedidos: string[]): string[] | null {
  if (!concedidos) return null;
  const tem = new Set(concedidos);
  return [...new Set(pedidos)].filter((e) => !tem.has(e));
}

export const LIMITE_RESPOSTA = { comentario: 2000, mensagem: 1000 } as const;

/** Texto de resposta limpo, ou o erro para mostrar na tela. */
export function validarResposta(texto: unknown, tipo: keyof typeof LIMITE_RESPOSTA): { ok: true; texto: string } | { ok: false; erro: string } {
  const t = typeof texto === 'string' ? texto.replace(/\r\n/g, '\n').trim() : '';
  if (!t) return { ok: false, erro: 'Escreva a resposta antes de enviar.' };
  if (t.length > LIMITE_RESPOSTA[tipo]) return { ok: false, erro: `A resposta passou de ${LIMITE_RESPOSTA[tipo]} caracteres.` };
  return { ok: true, texto: t };
}

/** A Meta só aceita resposta comum a mensagem até 24 horas depois da última mensagem do cliente. */
export const JANELA_MENSAGEM_MS = 24 * 3_600_000;

export function janelaDeResposta(ultimaDoCliente: number | undefined, agora: number): { aberta: boolean; restaMs: number } {
  if (!ultimaDoCliente) return { aberta: false, restaMs: 0 };
  const resta = ultimaDoCliente + JANELA_MENSAGEM_MS - agora;
  return { aberta: resta > 0, restaMs: Math.max(0, resta) };
}

// ---------- Formato que a tela usa ----------

export type Comentario = {
  id: string;
  rede: RedeSocial;
  autor: string;
  texto: string;
  em: number;
  oculto?: boolean;
  /** Já tem resposta da loja. */
  respondido: boolean;
  respostas: { autor: string; texto: string; em: number; daLoja: boolean }[];
  /** A Meta não mandou o @ ou o nome de quem comentou. */
  semAutor?: boolean;
  post: { id: string; resumo: string; link?: string; legenda?: string; imagem?: string };
};

export type MensagemSocial = { id: string; texto: string; em: number; daLoja: boolean };

export type Conversa = {
  id: string;
  rede: RedeSocial;
  /** Id da pessoa para responder (IGSID ou PSID). */
  contatoId?: string;
  contato: string;
  atualizada: number;
  mensagens: MensagemSocial[];
  ultimaDoCliente?: number;
  aguardando: boolean;
};

const ms = (s?: string) => {
  const n = s ? Date.parse(s) : NaN;
  return Number.isFinite(n) ? n : 0;
};

const resumir = (t?: string, n = 80) => {
  const s = (t || '').replace(/\s+/g, ' ').trim();
  if (!s) return '(sem legenda)';
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

/** Quando a Meta não manda quem comentou (falta de permissão ou falha dela). */
export const SEM_AUTOR = 'Perfil não informado pela Meta';

/** Legenda do post para a IA ler (corta para não pesar a página). */
const legendaParaIA = (t?: string) => (t || '').trim().slice(0, 1200) || undefined;

/** Só endereço https de imagem entra na tela. */
const imagemSegura = (u?: string) => (u && /^https:\/\//.test(u) ? u : undefined);

type IgPerfil = { id?: string; username?: string };
type IgResposta = { id: string; text?: string; username?: string; from?: IgPerfil; timestamp?: string };
type IgComentario = IgResposta & { hidden?: boolean; replies?: { data?: IgResposta[] } };
export type IgMidia = {
  id: string;
  caption?: string;
  permalink?: string;
  timestamp?: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  comments_count?: number;
  comments?: { data?: IgComentario[] };
};

/** @ de quem comentou no Instagram: o campo username, ou o from{username} quando só ele vem. */
export function usuarioIg(c: { username?: string; from?: IgPerfil }): string | undefined {
  const u = (c.username || c.from?.username || '').trim().replace(/^@/, '');
  return u || undefined;
}

/** Comentários do Instagram (do mais novo para o mais velho). `loja` é o @ da conta, para marcar as respostas dela. */
export function comentariosDoInstagram(midias: IgMidia[], loja?: string): Comentario[] {
  const daLoja = (u?: string) => !!loja && !!u && u.toLowerCase() === loja.toLowerCase();
  const out: Comentario[] = [];
  for (const m of midias) {
    const imagem = imagemSegura(m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url || m.thumbnail_url);
    for (const c of m.comments?.data ?? []) {
      const quem = usuarioIg(c);
      if (daLoja(quem)) continue;
      const respostas = (c.replies?.data ?? [])
        .map((r) => {
          const u = usuarioIg(r);
          return { autor: u ? `@${u}` : SEM_AUTOR, texto: r.text || '', em: ms(r.timestamp), daLoja: daLoja(u) };
        })
        .sort((a, b) => a.em - b.em);
      out.push({
        id: c.id,
        rede: 'instagram',
        autor: quem ? `@${quem}` : SEM_AUTOR,
        semAutor: quem ? undefined : true,
        texto: c.text || '',
        em: ms(c.timestamp),
        oculto: c.hidden || undefined,
        respondido: respostas.some((r) => r.daLoja),
        respostas,
        post: { id: m.id, resumo: resumir(m.caption), link: m.permalink, legenda: legendaParaIA(m.caption), imagem },
      });
    }
  }
  return out.sort((a, b) => b.em - a.em);
}

type FbAutor = { id?: string; name?: string };
type FbResposta = { id: string; message?: string; from?: FbAutor; created_time?: string };
type FbComentario = FbResposta & { comments?: { data?: FbResposta[] } };
export type FbPost = { id: string; message?: string; permalink_url?: string; created_time?: string; full_picture?: string; comments?: { data?: FbComentario[] } };

/** Comentários da Página. `paginaId` marca as respostas da própria Página. */
export function comentariosDoFacebook(posts: FbPost[], paginaId?: string): Comentario[] {
  const daLoja = (a?: FbAutor) => !!paginaId && a?.id === paginaId;
  // Sem pages_read_user_content (ou em modo de desenvolvimento) a Meta pode esconder o autor.
  const nome = (a?: FbAutor) => a?.name || SEM_AUTOR;
  const out: Comentario[] = [];
  for (const p of posts) {
    for (const c of p.comments?.data ?? []) {
      if (daLoja(c.from)) continue;
      const respostas = (c.comments?.data ?? [])
        .map((r) => ({ autor: nome(r.from), texto: r.message || '', em: ms(r.created_time), daLoja: daLoja(r.from) }))
        .sort((a, b) => a.em - b.em);
      out.push({
        id: c.id,
        rede: 'facebook',
        autor: nome(c.from),
        semAutor: c.from?.name ? undefined : true,
        texto: c.message || '',
        em: ms(c.created_time),
        respondido: respostas.some((r) => r.daLoja),
        respostas,
        post: { id: p.id, resumo: resumir(p.message), link: p.permalink_url, legenda: legendaParaIA(p.message), imagem: imagemSegura(p.full_picture) },
      });
    }
  }
  return out.sort((a, b) => b.em - a.em);
}

type Participante = { id: string; name?: string; username?: string };
type MsgBruta = { id: string; message?: string; created_time?: string; from?: Participante };
export type ConversaBruta = { id: string; updated_time?: string; participants?: { data?: Participante[] }; messages?: { data?: MsgBruta[] } };

/**
 * Conversas do Messenger ou do Instagram. `meusIds` são os ids da Página e do Instagram da loja,
 * para saber quem é o cliente e qual mensagem é da loja.
 */
export function conversasDe(lista: ConversaBruta[], rede: RedeSocial, meusIds: string[]): Conversa[] {
  const meus = new Set(meusIds.filter(Boolean));
  return lista
    .map((c) => {
      const outro = (c.participants?.data ?? []).find((p) => !meus.has(p.id));
      const mensagens = (c.messages?.data ?? [])
        .map((m) => ({ id: m.id, texto: m.message || '(anexo ou figurinha)', em: ms(m.created_time), daLoja: !!m.from && meus.has(m.from.id) }))
        .sort((a, b) => a.em - b.em);
      const doCliente = mensagens.filter((m) => !m.daLoja);
      const ultima = mensagens[mensagens.length - 1];
      return {
        id: c.id,
        rede,
        contatoId: outro?.id,
        contato: outro?.username ? `@${outro.username}` : outro?.name || 'Cliente',
        atualizada: ms(c.updated_time) || ultima?.em || 0,
        mensagens,
        ultimaDoCliente: doCliente.length ? doCliente[doCliente.length - 1].em : undefined,
        aguardando: !!ultima && !ultima.daLoja,
      };
    })
    .sort((a, b) => b.atualizada - a.atualizada);
}

/**
 * Traduz o erro da Meta para a tela. Códigos 10, 200 e afins são falta de permissão ou de acesso
 * avançado; 190 é token vencido.
 */
/** "API access blocked": a Meta travou o app (ou a conta) inteiro, não é uma permissão que falta. */
export const BLOQUEIO_META =
  'A Meta bloqueou o acesso deste app à API ("API access blocked"). Não é permissão faltando: até leituras simples voltam recusadas. Veja o aviso no painel do app em developers.facebook.com e a Qualidade da conta no Meta Business Suite.';

export const bloqueadoPelaMeta = (mensagem: string) => /api access blocked/i.test(mensagem);

export function explicarErroMeta(mensagem: string, codigo?: number, parte: 'comentarios' | 'mensagens' = 'comentarios'): string {
  if (codigo === 190) return 'A conexão com a Meta venceu. Toque em Conectar de novo, em Conectar Meta.';
  if (bloqueadoPelaMeta(mensagem)) return BLOQUEIO_META;
  const semAcesso = codigo === 10 || codigo === 200 || (codigo !== undefined && codigo >= 200 && codigo < 300) || codigo === 3 || /permission|capability|advanced access/i.test(mensagem);
  if (semAcesso) {
    return parte === 'mensagens'
      ? 'A Meta não liberou as mensagens para este app. Ler conversas de clientes exige Acesso avançado, que vem com a revisão do app (App Review) e a verificação da empresa.'
      : 'A Meta recusou por falta de permissão. Confira se a configuração do login do app tem as permissões de comentários e conecte a Meta de novo.';
  }
  return `A Meta respondeu: ${mensagem}`;
}
