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
import { responderComentarioAcao, responderMensagemAcao } from './actions';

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

function ItemComentario({ c, podeResponder }: { c: Comentario; podeResponder: boolean }) {
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          <span className="font-semibold text-slate-800">{c.autor}</span> · {REDE[c.rede]} · {c.em ? dataHora(c.em) : ''}
          {c.oculto && <span className="ml-1 text-amber-700">(oculto)</span>}
        </span>
        {c.respondido ? <Chip ok>respondido</Chip> : <Chip ok={false}>sem resposta da loja</Chip>}
      </div>
      <p className="whitespace-pre-wrap text-sm text-slate-800">{c.texto || '(sem texto)'}</p>
      <p className="text-xs text-slate-500">
        No post: {c.post.link ? <a href={c.post.link} target="_blank" rel="noreferrer" className="underline">{c.post.resumo}</a> : c.post.resumo}
      </p>
      {c.respostas.length > 0 && (
        <ul className="ml-3 space-y-1 border-l border-slate-200 pl-3 text-xs text-slate-600">
          {c.respostas.map((r, i) => (
            <li key={i}>
              <span className={r.daLoja ? 'font-semibold text-emerald-700' : 'font-semibold'}>{r.daLoja ? 'Samba Vest' : r.autor}</span>: {r.texto}
            </li>
          ))}
        </ul>
      )}
      {podeResponder && (
        <details className="rounded-lg border border-slate-200 p-2">
          <summary className="cursor-pointer text-sm text-slate-700">Responder</summary>
          <form action={responderComentarioAcao} className="mt-2 space-y-2">
            <input type="hidden" name="rede" value={c.rede} />
            <input type="hidden" name="id" value={c.id} />
            <input type="hidden" name="autor" value={c.autor} />
            <textarea name="texto" rows={3} maxLength={LIMITE_RESPOSTA.comentario} required className={campo} placeholder="Escreva a resposta. Ela sai pública, como a Samba Vest, quando você apertar Enviar." />
            <BotaoEnviando texto="Enviar resposta" enviando="Enviando…" className={botaoPrincipal} />
          </form>
        </details>
      )}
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
              <Faltam lista={faltando(estado.escopos, ESCOPOS_COMENTARIOS)} parte="Comentários" />
              <Faltam lista={faltando(estado.escopos, ESCOPOS_MENSAGENS)} parte="Mensagens" />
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
          <Lista titulo="Instagram" leitura={filtrar(comentarios.instagram)} vazio={todos ? 'Nenhum comentário nos posts recentes.' : 'Nenhum comentário esperando resposta.'} item={(c) => <ItemComentario key={c.id} c={c} podeResponder={podeResponder} />} />
          <Lista titulo="Facebook" leitura={filtrar(comentarios.facebook)} vazio={todos ? 'Nenhum comentário nos posts recentes.' : 'Nenhum comentário esperando resposta.'} item={(c) => <ItemComentario key={c.id} c={c} podeResponder={podeResponder} />} />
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
