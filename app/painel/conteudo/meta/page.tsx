// Conexão do painel com a Meta e a chave "Publicar no horário".
// O Felipe toca em Conectar Meta, entra na própria Meta e concede as permissões listadas aqui.
// O painel guarda só o token da Página, cifrado. Nada sai sozinho com a chave desligada.
import Link from 'next/link';
import { Aviso, Cartao, Chip, dataHora } from '../../../../components/painel/ui';
import { BotaoEnviando } from '../../../../components/painel/BotaoEnviando';
import { BotaoCopiar } from '../../../../components/growth/BotaoCopiar';
import { Titulo, botaoPrincipal, botaoSecundario } from '../../../../components/growth/partes';
import { exigirLogin } from '../../../../lib/painel/auth';
import { PERMISSOES_SOCIAL } from '../../../../lib/growth/socialLogica';
import { PERMISSOES, appMeta, autoLigado, lerCandidatas, resumoConexao, urlRetorno } from '../../../../lib/growth/metaConexao';
import { listarConteudo } from '../../../../lib/growth/conteudo';
import { FORMATOS } from '../../../../lib/growth/conteudoLogica';
import { podePublicarPelaApi } from '../../../../lib/growth/metaPublicar';
import { autoPublicarAcao, desconectarMetaAcao, escolherPaginaAcao } from './actions';

export const dynamic = 'force-dynamic';

type Busca = { ok?: string; erro?: string; escolher?: string };

const agoraMs = () => Date.now();

export default async function MetaConexao({ searchParams }: { searchParams: Promise<Busca> }) {
  await exigirLogin();
  const sp = await searchParams;
  const app = appMeta();
  const [conexao, auto, candidatas, pecas] = await Promise.all([
    resumoConexao().catch(() => null),
    autoLigado().catch(() => false),
    sp.escolher ? lerCandidatas().catch(() => []) : Promise.resolve([]),
    listarConteudo().catch(() => []),
  ]);
  const chaveVercel = process.env.SOCIAL_PUBLICAR === 'true';
  const agora = agoraMs();
  const fila = pecas
    .filter((c) => c.status === 'aprovado' && typeof c.quando === 'number' && c.quando > agora && c.plataformas.some((p) => p === 'instagram' || p === 'facebook'))
    .sort((a, b) => (a.quando ?? 0) - (b.quando ?? 0))
    .slice(0, 8);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href="/painel/conteudo" className="text-sm text-slate-500 hover:text-slate-800">← Calendário</Link>
      <Titulo titulo="Conectar Meta" sub="Liga o painel à Página e ao Instagram da Samba Vest para publicar no horário os posts que você aprovou." />
      {sp.ok && <Aviso tipo="ok">{sp.ok}</Aviso>}
      {sp.erro && <Aviso tipo="erro">{sp.erro}</Aviso>}

      {candidatas.length > 0 && (
        <Cartao titulo="Qual Página é a da loja?">
          <form action={escolherPaginaAcao} className="space-y-2">
            {candidatas.map((p, i) => (
              <label key={p.id} className="flex items-center gap-2 text-sm text-slate-700">
                <input type="radio" name="pagina" value={p.id} defaultChecked={i === 0} />
                {p.nome} {p.igUsuario ? <span className="text-slate-500">(Instagram @{p.igUsuario})</span> : <span className="text-slate-400">(sem Instagram ligado)</span>}
              </label>
            ))}
            <BotaoEnviando texto="Usar esta Página" enviando="Salvando…" className={botaoPrincipal} />
          </form>
        </Cartao>
      )}

      <Cartao titulo="Conexão">
        {conexao ? (
          <div className="space-y-3 text-sm text-slate-700">
            <p>
              Conectado à Página <span className="font-semibold">{conexao.paginaNome}</span>
              {conexao.igUsuario ? <> e ao Instagram <span className="font-semibold">@{conexao.igUsuario}</span></> : ' (a Página não tem Instagram profissional ligado)'} desde {dataHora(conexao.conectadoEm)}.
            </p>
            <div className="flex flex-wrap gap-2">
              <a href="/api/meta/conectar" className={botaoSecundario}>Conectar de novo</a>
              <form action={desconectarMetaAcao}>
                <BotaoEnviando texto="Desconectar do painel" enviando="Desconectando…" className={botaoSecundario} />
              </form>
            </div>
          </div>
        ) : app ? (
          <div className="space-y-3 text-sm text-slate-700">
            <p>Ao tocar no botão, você entra na Meta com a sua conta e escolhe a Página e o Instagram da Samba Vest. O painel não vê nem guarda a sua senha.</p>
            <a href="/api/meta/conectar" className={botaoPrincipal}>Conectar Meta</a>
          </div>
        ) : (
          <div className="space-y-2 text-sm text-slate-700">
            <p className="font-semibold">Falta o app da Meta.</p>
            <p>O botão Conectar Meta aparece depois que o app da Samba Vest for criado em developers.facebook.com e os campos META_APP_ID e META_APP_SECRET forem salvos na Vercel.</p>
            <p className="flex flex-wrap items-center gap-2">Endereço de retorno para colocar no app: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{urlRetorno()}</code> <BotaoCopiar texto={urlRetorno()} /></p>
          </div>
        )}
      </Cartao>

      <Cartao titulo="O que a conexão libera">
        <ul className="space-y-1.5 text-sm text-slate-700">
          {PERMISSOES.map((p) => (
            <li key={p.escopo}><code className="text-xs text-slate-500">{p.escopo}</code>: {p.libera}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm font-semibold text-slate-700">Para a <Link href="/painel/social" className="underline">Central social</Link></p>
        <ul className="mt-1 space-y-1.5 text-sm text-slate-700">
          {PERMISSOES_SOCIAL.map((p) => (
            <li key={p.escopo}><code className="text-xs text-slate-500">{p.escopo}</code>: {p.libera}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">Com a configuração do login para empresas, quem decide as permissões é a configuração do app na Meta. Não pede acesso a anúncios, pagamentos nem ao Gerenciador de Negócios. As campanhas ficam como estão.</p>
      </Cartao>

      <Cartao titulo="Publicar no horário">
        <div className="space-y-3 text-sm text-slate-700">
          <p>Com as três travas abaixo ligadas, o painel publica sozinho, na hora marcada, cada post aprovado para Instagram ou Facebook. Ele olha a cada 30 minutos e não publica post com horário de mais de 3 horas atrás. Posts marcados como programados ficam de fora, para não sair em dobro.</p>
          <div className="flex flex-wrap gap-2">
            <Chip ok={!!conexao}>Meta conectada</Chip>
            <Chip ok={auto}>Chave do painel</Chip>
            <Chip ok={chaveVercel}>SOCIAL_PUBLICAR na Vercel</Chip>
          </div>
          <form action={autoPublicarAcao}>
            <input type="hidden" name="ligar" value={auto ? '0' : '1'} />
            <BotaoEnviando
              texto={auto ? 'Desligar publicação no horário' : 'Ligar publicação no horário'}
              enviando="Salvando…"
              className={auto ? botaoSecundario : botaoPrincipal}
            />
          </form>
          {!chaveVercel && <p className="text-xs text-slate-500">A chave da Vercel é a trava geral: sem SOCIAL_PUBLICAR=true nada sai, nem pelo botão Publicar agora.</p>}
        </div>
      </Cartao>

      <Cartao titulo={`Próximos aprovados (${fila.length})`}>
        {fila.length ? (
          <ul className="divide-y divide-slate-100 text-sm">
            {fila.map((c) => {
              const bloqueio = podePublicarPelaApi(c);
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={`/painel/conteudo/${c.id}`} className="font-medium text-slate-800 hover:underline">{c.titulo}</Link>
                  <span className="text-xs text-slate-500">
                    {dataHora(c.quando!)} · {FORMATOS[c.formato]} · {bloqueio ? <span className="text-amber-700">{bloqueio}</span> : 'pronto para sair'}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Nenhum post aprovado com horário pela frente.</p>
        )}
      </Cartao>
    </div>
  );
}
