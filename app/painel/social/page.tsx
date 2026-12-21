// Central social: comentários e mensagens do Instagram e da Página do Facebook num lugar só.
// Lê pela Graph API quando a tela abre (sem webhook). Responder é sempre um clique do Felipe:
// não há resposta automática. A trava geral SOCIAL_PUBLICAR=true vale aqui também.
import Link from 'next/link';
import { Aviso, Cartao, Chip, dataHora } from '../../../components/painel/ui';
import { BotaoEnviando } from '../../../components/painel/BotaoEnviando';
import { Titulo, botaoPrincipal, botaoSecundario, campo } from '../../../components/growth/partes';
import { exigirLogin } from '../../../lib/painel/auth';
import { estadoSocial, lerComentarios, lerConversas, type Leitura } from '../../../lib/growth/social';
import {
  ESCOPOS_COMENTARIOS,
  ESCOPOS_MENSAGENS,
  LIMITE_RESPOSTA,
  faltando,
  janelaDeResposta,
  type Comentario,
  type Conversa,
} from '../../../lib/growth/socialLogica';
import { responderMensagemAcao } from './actions';
import { RespostaComentario } from './RespostaComentario';
import { PrepararSugestoes } from './PrepararSugestoes';
import type { ComentarioParaIA } from '../../../lib/growth/respostaLogica';
import { iaRespostaDisponivel, sugestoesSalvas, type SugestaoResposta } from '../../../lib/growth/respostaIA';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Busca = { aba?: string; ok?: string; erro?: string; todos?: string };

const agoraMs = () => Date.now();
const REDE = { instagram: 'Instagram', facebook: 'Facebook' } as const;

function Faltam({ lista, parte }: { lista: string[] | null; parte: string }) {
  if (lista === null) return <p className="text-xs text-slate-500">Não deu para conferir as permissões do token agora.</p>;
  if (!lista.length) return <Chip ok>{parte}: permissões ok</Chip>;
  return (
    <p className="text-xs text-amber-800">
      {parte}: falta {lista.map((e, i) => (
        <span key={e}>{i ? ', ' : ''}<code>{e}</code></span>
      ))}.
    </p>
  );
}

const iniciais = (autor: string) => (autor.replace(/^@/, '').match(/[a-z0-9]/i)?.[0] || '?').toUpperCase();

function haQuanto(em: number, agora: number): string {
  if (!em) return '';
  const min = Math.max(0, Math.round((agora - em) / 60_000));
  if (min < 60) return min <= 1 ? 'agora' : `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d < 8 ? `há ${d} ${d === 1 ? 'dia' : 'dias'}` : dataHora(em);
}

function linkPerfil(c: Comentario): string | undefined {
  if (c.rede !== 'instagram' || c.semAutor) return undefined;
  const u = c.autor.replace(/^@/, '');
  return /^[a-z0-9._]{1,30}$/i.test(u) ? `https://www.instagram.com/${u}/` : undefined;
}

const paraIA = (c: Comentario): ComentarioParaIA => ({ id: c.id, rede: c.rede, autor: c.autor, texto: c.texto, legenda: c.post.legenda, respostas: c.respostas.map(({ autor, texto, daLoja }) => ({ autor, texto, daLoja })) });

function ItemComentario({ c, podeResponder, iaLigada, sugestao, agora }: { c: Comentario; podeResponder: boolean; iaLigada: boolean; sugestao?: SugestaoResposta; agora: number }) {
  const perfil = linkPerfil(c);
  return (
    <li className="py-3">
      <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <header className="flex items-start gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${c.rede === 'instagram' ? 'bg-rose-100 text-rose-700' : 'bg-sky-100 text-sky-900'}`}>
            {c.semAutor ? '?' : iniciais(c.autor)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">
              {perfil ? <a href={perfil} target="_blank" rel="noreferrer" className="hover:underline">{c.autor}</a> : c.autor}
            </p>
            <p className="text-xs text-slate-500">
              {REDE[c.rede]} · {haQuanto(c.em, agora)}
              {c.oculto && <span className="ml-1 text-amber-700">· oculto</span>}
            </p>
          </div>
          {c.respondido ? <Chip ok>respondido</Chip> : <Chip ok={false}>sem resposta</Chip>}
        </header>

        <p className="whitespace-pre-wrap rounded-xl bg-slate-50 px-3 py-2 text-[15px] leading-relaxed text-slate-900">{c.texto || '(sem texto)'}</p>

        <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-2">
          {c.post.imagem ? (
            // Miniatura vinda da própria Meta.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.post.imagem} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" loading="lazy" referrerPolicy="no-referrer" />
          ) : (
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-500">post</span>
          )}
          <p className="min-w-0 text-xs text-slate-600">
            <span className="block text-slate-500">No post</span>
            {c.post.link ? <a href={c.post.link} target="_blank" rel="noreferrer" className="line-clamp-2 underline">{c.post.resumo}</a> : <span className="line-clamp-2">{c.post.resumo}</span>}
          </p>
        </div>

        {c.respostas.length > 0 && (
          <ul className="ml-3 space-y-1 border-l border-slate-200 pl-3 text-xs text-slate-600">
            {c.respostas.map((r, i) => (
              <li key={i}>
                <span className={r.daLoja ? 'font-semibold text-emerald-700' : 'font-semibold'}>{r.daLoja ? 'Samba Vest' : r.autor}</span>: {r.texto}
              </li>
            ))}
          </ul>
        )}

        {!c.respondido || sugestao ? (
          <RespostaComentario
            key={sugestao?.em ?? 0}
            comentario={paraIA(c)}
            inicial={sugestao ? { resposta: sugestao.resposta, avisos: sugestao.avisos } : undefined}
            podeResponder={podeResponder}
            iaLigada={iaLigada}
          />
        ) : (
          <details className="text-sm text-slate-600">
            <summary className="cursor-pointer">Responder de novo</summary>
            <div className="mt-2">
              <RespostaComentario
                comentario={paraIA(c)}
                podeResponder={podeResponder}
                iaLigada={iaLigada}
              />
            </div>
          </details>
        )}
      </article>
    </li>
  );
}

function ItemConversa({ c, podeResponder, agora }: { c: Conversa; podeResponder: boolean; agora: number }) {
  const janela = janelaDeResposta(c.ultimaDoCliente, agora);
  const horas = Math.floor(janela.restaMs / 3_600_000);
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          <span className="font-semibold text-slate-800">{c.contato}</span> · {REDE[c.rede]} · {c.atualizada ? dataHora(c.atualizada) : ''}
        </span>
        {c.aguardando ? <Chip ok={false}>esperando resposta</Chip> : <Chip ok>respondida</Chip>}
      </div>
      <ul className="space-y-1 text-sm">
        {c.mensagens.slice(-6).map((m) => (
          <li key={m.id} className={m.daLoja ? 'text-right text-emerald-800' : 'text-slate-800'}>
            <span className="inline-block max-w-[85%] whitespace-pre-wrap rounded-lg bg-slate-50 px-2 py-1 text-left">{m.texto}</span>
          </li>
        ))}
      </ul>
      {podeResponder && c.contatoId && (janela.aberta ? (
        <form action={responderMensagemAcao} className="space-y-2">
          <input type="hidden" name="rede" value={c.rede} />
          <input type="hidden" name="contato" value={c.contatoId} />
          <input type="hidden" name="nome" value={c.contato} />
          <textarea name="texto" rows={2} maxLength={LIMITE_RESPOSTA.mensagem} required className={campo} placeholder="Escreva a mensagem. Ela sai quando você apertar Enviar." />
          <div className="flex flex-wrap items-center gap-2">
            <BotaoEnviando texto="Enviar mensagem" enviando="Enviando…" className={botaoPrincipal} />
            <span className="text-xs text-slate-500">Dá para responder por mais {horas < 1 ? 'menos de 1 hora' : `${horas} h`}.</span>
          </div>
        </form>
      ) : (
        <p className="text-xs text-slate-500">Passou de 24 horas da última mensagem do cliente: a Meta só deixa responder pelo Instagram ou pelo Business Suite.</p>
      ))}
    </li>
  );
}

function Lista<T extends { id: string }>({ titulo, leitura, vazio, item }: { titulo: string; leitura: Leitura<T>; vazio: string; item: (x: T) => React.ReactNode }) {
  return (
    <Cartao titulo={`${titulo} (${leitura.itens.length})`}>
      {leitura.erro ? (
        <p className="text-sm text-amber-800">{leitura.erro}</p>
      ) : leitura.itens.length ? (
        <ul className="divide-y divide-slate-100">{leitura.itens.map(item)}</ul>
      ) : (
        <p className="text-sm text-slate-500">{vazio}</p>
      )}
    </Cartao>
  );
}

export default async function Social({ searchParams }: { searchParams: Promise<Busca> }) {
  await exigirLogin();
  const sp = await searchParams;
  const aba = sp.aba === 'mensagens' ? 'mensagens' : 'comentarios';
  const todos = sp.todos === '1';
  const estado = await estadoSocial();
  const agora = agoraMs();
  const podeResponder = estado.conectada && estado.responderLigado;

  const comentarios = estado.conectada && aba === 'comentarios' ? await lerComentarios() : null;
  const conversas = estado.conectada && aba === 'mensagens' ? await lerConversas() : null;
  const filtrar = (l: Leitura<Comentario>): Leitura<Comentario> => (todos ? l : { ...l, itens: l.itens.filter((c) => !c.respondido) });
  const iaLigada = iaRespostaDisponivel();
  const sugestoes = comentarios ? await sugestoesSalvas([...comentarios.instagram.itens, ...comentarios.facebook.itens].map((c) => c.id)) : {};
  const pendentes = comentarios && iaLigada
    ? [...comentarios.instagram.itens, ...comentarios.facebook.itens].filter((c) => !c.respondido && c.texto.trim() && !sugestoes[c.id]).map(paraIA)
    : [];
  const semAutor = comentarios ? [...comentarios.instagram.itens, ...comentarios.facebook.itens].filter((c) => c.semAutor).length : 0;
  const itemComentario = (c: Comentario) => <ItemComentario key={c.id} c={c} podeResponder={podeResponder} iaLigada={iaLigada} sugestao={sugestoes[c.id]} agora={agora} />;

  const abaLink = (a: string, rotulo: string) => (
    <Link href={`/painel/social?aba=${a}`} className={a === aba ? botaoPrincipal : botaoSecundario}>{rotulo}</Link>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Titulo titulo="Central social" sub="Comentários e mensagens do Instagram e da Página. Cada resposta só sai quando você aperta Enviar." />
      {sp.ok && <Aviso tipo="ok">{sp.ok}</Aviso>}
      {sp.erro && <Aviso tipo="erro">{sp.erro}</Aviso>}

      <Cartao titulo="Conexão">
        {estado.conectada ? (
          <div className="space-y-2 text-sm text-slate-700">
            <p>
              Lendo a Página <span className="font-semibold">{estado.paginaNome || 'conectada'}</span>
              {estado.igUsuario && <> e o Instagram <span className="font-semibold">@{estado.igUsuario}</span></>}.
            </p>
            <div className="flex flex-wrap gap-2">
              {estado.escopos === null ? (
                <p className="text-xs text-amber-800">Não deu para conferir as permissões do token. {estado.erroEscopos}</p>
              ) : (
                <>
                  <Faltam lista={faltando(estado.escopos, ESCOPOS_COMENTARIOS)} parte="Comentários" />
                  <Faltam lista={faltando(estado.escopos, ESCOPOS_MENSAGENS)} parte="Mensagens" />
                </>
              )}
              <Chip ok={estado.responderLigado}>SOCIAL_PUBLICAR na Vercel</Chip>
            </div>
            {!estado.responderLigado && <p className="text-xs text-slate-500">Sem SOCIAL_PUBLICAR=true você só lê: o botão de responder não aparece.</p>}
            <p className="text-xs text-slate-500">
              Faltou permissão? Ela é adicionada na configuração do login do app da Meta e vale depois de tocar em Conectar de novo, em <Link href="/painel/conteudo/meta" className="underline">Conectar Meta</Link>.
            </p>
          </div>
        ) : (
          <p className="text-sm text-slate-700">
            Conecte a Meta em <Link href="/painel/conteudo/meta" className="underline">Conectar Meta</Link> para ler comentários e mensagens aqui.
          </p>
        )}
      </Cartao>

      <div className="flex flex-wrap gap-2">
        {abaLink('comentarios', 'Comentários')}
        {abaLink('mensagens', 'Mensagens')}
      </div>

      {comentarios && (
        <>
          <p className="text-xs text-slate-500">
            Comentários dos 12 posts mais novos de cada rede.{' '}
            <Link href={`/painel/social?aba=comentarios${todos ? '' : '&todos=1'}`} className="underline">{todos ? 'Mostrar só os sem resposta' : 'Mostrar também os já respondidos'}</Link>
          </p>
          <PrepararSugestoes pendentes={pendentes} />
          {semAutor > 0 && (
            <p className="text-xs text-amber-800">
              Em {semAutor} {semAutor === 1 ? 'comentário' : 'comentários'} a Meta não mandou quem comentou. No Instagram isso acontece quando o login do app não tem a permissão <code>instagram_manage_comments</code>; no Facebook, sem <code>pages_read_user_content</code>. Depois de adicionar, toque em Conectar de novo em Conectar Meta.
            </p>
          )}
          <Lista titulo="Instagram" leitura={filtrar(comentarios.instagram)} vazio={todos ? 'Nenhum comentário nos posts recentes.' : 'Nenhum comentário esperando resposta.'} item={itemComentario} />
          <Lista titulo="Facebook" leitura={filtrar(comentarios.facebook)} vazio={todos ? 'Nenhum comentário nos posts recentes.' : 'Nenhum comentário esperando resposta.'} item={itemComentario} />
        </>
      )}

      {conversas && (
        <>
          <p className="text-xs text-slate-500">
            As 15 conversas mais recentes de cada rede. Ler conversas de clientes depende do Acesso avançado da Meta (revisão do app). Até lá, use a{' '}
            <a href="https://business.facebook.com/latest/inbox" target="_blank" rel="noreferrer" className="underline">caixa de entrada do Business Suite</a>.
          </p>
          <Lista titulo="Instagram Direct" leitura={conversas.instagram} vazio="Nenhuma conversa." item={(c) => <ItemConversa key={c.id} c={c} podeResponder={podeResponder} agora={agora} />} />
          <Lista titulo="Messenger" leitura={conversas.facebook} vazio="Nenhuma conversa." item={(c) => <ItemConversa key={c.id} c={c} podeResponder={podeResponder} agora={agora} />} />
        </>
      )}
    </div>
  );
}
