// Calendário editorial: a semana (ou o mês) de posts, reels, stories e mensagens do canal.
// O dono cria, envia para aprovação, agenda no Business Suite e marca como programado e publicado.
// Nada é publicado por esta tela.
import Link from 'next/link';
import { Aviso, Cartao, pct } from '../../../components/painel/ui';
import { BotaoEnviando } from '../../../components/painel/BotaoEnviando';
import { Titulo, botaoPrincipal, botaoSecundario, campo } from '../../../components/growth/partes';
import { LinhaPeca, SeloStatus, diaLongo } from '../../../components/growth/conteudo';
import { exigirLogin } from '../../../lib/painel/auth';
import { listarConteudo } from '../../../lib/growth/conteudo';
import { estadoPublicacao } from '../../../lib/growth/metaPublicar';
import {
  FORMATOS,
  PILARES,
  PLATAFORMAS,
  STATUS_CONTEUDO,
  atrasadas,
  contarPorStatus,
  diaSP,
  filtrar,
  inicioDaSemana,
  mixDaSemana,
  porDia,
  semHorario,
  type FiltroConteudo,
  type Formato,
  type Pilar,
  type Plataforma,
  type StatusConteudo,
} from '../../../lib/growth/conteudoLogica';
import { buscarNoticiasAcao, copiarProducaoAcao, criarDemosAcao, importarSemanaAcao, salvarMixAcao } from './actions';
import { listarRodadas, RODADAS_POR_DIA } from '../../../lib/growth/noticias';
import { FONTES_NOTICIAS, JANELA_HORAS, custoDaRodada } from '../../../lib/growth/noticiasLogica';
import { modoTeste } from '../../../lib/automacao/config';
import { lerMix } from '../../../lib/growth/distribuicao';
import { compararMix, maisAtrasada, sugerirAjuste, ORDEM_MODALIDADES, MAX_CAMISAS, MIN_POR_MODALIDADE } from '../../../lib/growth/distribuicaoLogica';
import { MODALIDADES } from '../../../lib/growth/modalidadesLogica';

export const dynamic = 'force-dynamic';
// A busca automática de notícias (só na cópia de testes) espera a IA, que pode levar uns minutos.
export const maxDuration = 300;

type Busca = { ok?: string; erro?: string; semana?: string; ver?: string; status?: string; plataforma?: string; formato?: string; pilar?: string; escola?: string };
const DIA_MS = 86_400_000;

// Fora do componente: o lint trata Date.now() dentro dele como efeito (react-hooks/purity).
const agoraMs = () => Date.now();

export default async function Conteudo({ searchParams }: { searchParams: Promise<Busca> }) {
  await exigirLogin();
  const sp = await searchParams;
  const agora = agoraMs();
  let lista: Awaited<ReturnType<typeof listarConteudo>> = [];
  let falhou = false;
  try {
    lista = await listarConteudo();
  } catch {
    falhou = true;
  }

  const mes = sp.ver === 'mes';
  const base = /^\d{4}-\d{2}-\d{2}$/.test(sp.semana || '') ? Date.parse(`${sp.semana}T12:00:00-03:00`) : agora;
  const inicio = mes ? Date.parse(`${diaSP(base).slice(0, 8)}01T00:00:00-03:00`) : inicioDaSemana(base);
  const dias = mes ? new Date(Date.UTC(Number(diaSP(base).slice(0, 4)), Number(diaSP(base).slice(5, 7)), 0)).getUTCDate() : 7;
  const anterior = mes ? diaSP(inicio - 2 * DIA_MS) : diaSP(inicio - 7 * DIA_MS);
  const proximo = mes ? diaSP(inicio + (dias + 1) * DIA_MS) : diaSP(inicio + 7 * DIA_MS);

  const filtro: FiltroConteudo = {
    status: sp.status && sp.status in STATUS_CONTEUDO ? (sp.status as StatusConteudo) : undefined,
    plataforma: sp.plataforma && sp.plataforma in PLATAFORMAS ? (sp.plataforma as Plataforma) : undefined,
    formato: sp.formato && sp.formato in FORMATOS ? (sp.formato as Formato) : undefined,
    pilar: sp.pilar && sp.pilar in PILARES ? (sp.pilar as Pilar) : undefined,
    escola: sp.escola?.trim() || undefined,
  };
  const filtrada = filtrar(lista, filtro);
  const grade = porDia(filtrada, inicio, dias);
  const doPeriodo = grade.flatMap((d) => d.itens);
  const mix = mixDaSemana(doPeriodo);
  const contagem = contarPorStatus(lista);
  const ideias = semHorario(filtrada);
  const atrasos = atrasadas(lista, agora);
  const escolas = [...new Set(lista.map((c) => c.escola).filter(Boolean))].sort() as string[];
  const temSemente = lista.some((c) => c.chave?.startsWith('semana-19-25:'));
  const publicacao = await estadoPublicacao();
  const rodadas = await listarRodadas().catch(() => []);
  const ultima = rodadas[0];
  const automaticas = lista.filter((c) => c.chave?.startsWith('noticia:') && c.status !== 'arquivado').slice(0, 8);
  const hoje = diaSP(agora);
  const teste = modoTeste();
  const divisao = teste ? await lerMix() : null;
  const comparacao = divisao ? compararMix(lista, divisao, inicio, inicio + dias * DIA_MS) : null;
  const ajuste = divisao ? sugerirAjuste(lista, divisao) : null;
  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ok: '', erro: '', ...extra })) if (v) p.set(k, String(v));
    return `/painel/conteudo?${p}`;
  };
  const periodo = mes
    ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', month: 'long', year: 'numeric' }).format(new Date(inicio + DIA_MS))
    : `${diaLongo(grade[0].dia)} a ${diaLongo(grade[6].dia)}`;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Titulo
        titulo="Conteúdo"
        sub="Calendário editorial do Instagram, do Facebook e do canal Carnaval na Veia. Nada é publicado sozinho sem a Meta conectada e a publicação no horário ligada."
        acao={
          <div className="flex flex-wrap gap-2">
            {teste && <Link href="/painel/conteudo/enviar" className={botaoSecundario}>Enviar do celular</Link>}
            <Link href="/painel/conteudo/escolas" className={botaoSecundario}>Escolas</Link>
            <Link href="/painel/conteudo/links" className={botaoSecundario}>Links e origem</Link>
            <Link href="/painel/conteudo/meta" className={botaoSecundario}>Conectar Meta</Link>
            <Link href="/painel/conteudo/novo" className={botaoPrincipal}>Nova peça</Link>
          </div>
        }
      />
      {sp.ok && <Aviso tipo="ok">{sp.ok}</Aviso>}
      {sp.erro && <Aviso tipo="erro">{sp.erro}</Aviso>}
      {teste && (
        <form action={copiarProducaoAcao} className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <span>Cópia de testes: traga as peças reais para testar aqui. A produção não muda.</span>
          <BotaoEnviando texto="Copiar peças reais para o teste" enviando="Copiando…" className={botaoSecundario} />
          <button formAction={criarDemosAcao} className={botaoSecundario}>Criar as 4 peças de demonstração</button>
        </form>
      )}
      <Cartao titulo="Notícias automáticas">
        <form action={buscarNoticiasAcao} className="space-y-3 text-sm text-slate-700">
          <p>
            A IA busca notícias de carnaval das últimas {JANELA_HORAS} horas só nestes sites: {FONTES_NOTICIAS.join(', ')}. Cada notícia
            conferida (link da busca, site da lista, data recente, sem repetir) vira um rascunho com a fonte na legenda e o vídeo na fila do
            motor. Nada é enviado, aprovado nem publicado sozinho. Até {RODADAS_POR_DIA} buscas por dia.
          </p>
          <p className="text-xs font-semibold text-amber-800">
            Cada busca usa a IA (Claude, com pesquisa na web) e tem custo na conta da Anthropic. A busca só roda quando você aperta o botão; não há busca automática agendada.
          </p>
          <BotaoEnviando texto="Buscar notícias agora" enviando="Buscando, pode levar uns minutos…" className={botaoPrincipal} />
        </form>
        {ultima && (
          <div className="mt-3 space-y-1 text-xs text-slate-600">
            <p>
              Última busca: {new Date(ultima.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })} ·{' '}
              {ultima.buscas} {ultima.buscas === 1 ? 'busca' : 'buscas'} na web · {ultima.tokens.entrada.toLocaleString('pt-BR')} tokens lidos e{' '}
              {ultima.tokens.saida.toLocaleString('pt-BR')} escritos ({ultima.modelo})
              {custoDaRodada(ultima) !== undefined && <> · custo estimado US$ {custoDaRodada(ultima)!.toFixed(2).replace('.', ',')} pelo preço público</>}
            </p>
            {ultima.semNoticia && <p>{ultima.semNoticia}</p>}
            {ultima.erro && <p className="text-red-700">{ultima.erro}</p>}
            {ultima.descartadas.map((d, i) => (
              <p key={i}>Ficou de fora: {d.titulo} ({d.motivo})</p>
            ))}
            {(ultima.ignoradas || []).map((d, i) => (
              <p key={`i${i}`}>
                A IA deixou de fora:{' '}
                {d.url ? (
                  <a href={d.url} target="_blank" rel="noopener noreferrer" className="underline">{d.titulo}</a>
                ) : (
                  d.titulo
                )}{' '}
                ({d.veiculo}). Motivo: {d.motivo}
              </p>
            ))}
          </div>
        )}
        {automaticas.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {automaticas.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2">
                <SeloStatus s={c.status} />
                <Link href={`/painel/conteudo/${c.id}`} className="underline">{c.titulo}</Link>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
      {falhou && <Aviso tipo="erro">Não consegui ler o calendário agora. Tente de novo em instantes.</Aviso>}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(Object.keys(STATUS_CONTEUDO) as StatusConteudo[])
          .filter((s) => s !== 'arquivado')
          .map((s) => (
            <Link key={s} href={qs({ status: filtro.status === s ? '' : s })} className={`flex items-center gap-1 rounded-lg border px-2 py-1 ${filtro.status === s ? 'border-slate-500' : 'border-slate-200'}`}>
              <SeloStatus s={s} />
              <span className="tabular-nums text-slate-600">{contagem[s]}</span>
            </Link>
          ))}
      </div>

      {atrasos.length > 0 && (
        <Aviso tipo="erro">
          {atrasos.length === 1 ? 'Uma peça aprovada passou do horário' : `${atrasos.length} peças aprovadas passaram do horário`} sem ser marcada como publicada:{' '}
          {atrasos.slice(0, 3).map((c, i) => (
            <span key={c.id}>
              {i > 0 && ', '}
              <Link href={`/painel/conteudo/${c.id}`} className="underline">{c.titulo}</Link>
            </span>
          ))}
          .
        </Aviso>
      )}

      {!temSemente && (
        <Cartao titulo="Semana de 19 a 25/12">
          <p className="text-sm text-slate-600">As 31 peças da semana que você aprovou no diagnóstico (reels, carrosséis, stories e mensagens do canal) podem entrar no calendário como rascunho, com legenda, roteiro e fonte. Daí é revisar, aprovar e agendar.</p>
          <form action={importarSemanaAcao} className="mt-3">
            <BotaoEnviando texto="Trazer a semana para o calendário" enviando="Trazendo…" className={botaoPrincipal} />
          </form>
        </Cartao>
      )}

      <Cartao
        titulo={periodo.charAt(0).toUpperCase() + periodo.slice(1)}
        acao={
          <div className="flex flex-wrap items-center gap-1.5 text-sm">
            <Link href={qs({ semana: anterior })} className={botaoSecundario} aria-label="Anterior">←</Link>
            <Link href={qs({ semana: '' })} className={botaoSecundario}>Hoje</Link>
            <Link href={qs({ semana: proximo })} className={botaoSecundario} aria-label="Próximo">→</Link>
            <Link href={qs({ ver: mes ? '' : 'mes' })} className={botaoSecundario}>{mes ? 'Ver semana' : 'Ver mês'}</Link>
            <a href={`/painel/conteudo/exportar?de=${grade[0].dia}&dias=${dias}`} className={botaoSecundario}>Planilha para agendar</a>
          </div>
        }
      >
        <form className="mb-4 grid gap-2 sm:grid-cols-5" action="/painel/conteudo">
          {sp.semana && <input type="hidden" name="semana" value={sp.semana} />}
          {mes && <input type="hidden" name="ver" value="mes" />}
          {filtro.status && <input type="hidden" name="status" value={filtro.status} />}
          <select name="plataforma" defaultValue={filtro.plataforma || ''} aria-label="Plataforma" className={campo}>
            <option value="">Todas as plataformas</option>
            {Object.entries(PLATAFORMAS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <select name="formato" defaultValue={filtro.formato || ''} aria-label="Formato" className={campo}>
            <option value="">Todos os formatos</option>
            {Object.entries(FORMATOS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <select name="pilar" defaultValue={filtro.pilar || ''} aria-label="Pilar" className={campo}>
            <option value="">Todos os pilares</option>
            {Object.entries(PILARES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <select name="escola" defaultValue={filtro.escola || ''} aria-label="Escola" className={campo}>
            <option value="">Todas as escolas</option>
            {escolas.map((e) => (
              <option key={e} value={e}>{e}</option>
            ))}
          </select>
          <button className={botaoSecundario}>Filtrar</button>
        </form>

        {mes ? (
          <div className="grid gap-2 sm:grid-cols-7">
            {grade.map((d) => (
              <div key={d.dia} className={`min-h-24 rounded-lg border p-2 ${d.dia === hoje ? 'border-slate-500' : 'border-slate-100'}`}>
                <p className="text-xs font-semibold text-slate-500">{diaLongo(d.dia)}</p>
                <ul className="mt-1 space-y-1">
                  {d.itens.slice(0, 4).map((c) => (
                    <li key={c.id}>
                      <Link href={`/painel/conteudo/${c.id}`} className="block truncate rounded bg-slate-50 px-1.5 py-0.5 text-xs text-slate-800 hover:bg-slate-100">{c.titulo}</Link>
                    </li>
                  ))}
                  {d.itens.length > 4 && <li className="text-xs text-slate-500">+{d.itens.length - 4}</li>}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-7">
            {grade.map((d) => (
              <div key={d.dia} className="min-w-0">
                <p className={`mb-1.5 text-xs font-semibold ${d.dia === hoje ? 'text-slate-900' : 'text-slate-500'}`}>{diaLongo(d.dia)}{d.dia === hoje ? ' · hoje' : ''}</p>
                <div className="space-y-1.5">
                  {d.itens.length === 0 ? <p className="text-xs text-slate-400">Nada</p> : d.itens.map((c) => <LinhaPeca key={c.id} c={c} />)}
                </div>
              </div>
            ))}
          </div>
        )}
      </Cartao>

      {divisao && comparacao && ajuste && (
        <div id="divisao">
          <Cartao titulo="Divisão por modalidade">
            <div className="space-y-4 text-sm text-slate-700">
              {comparacao.total === 0 ? (
                <p className="text-slate-500">Nenhuma peça com modalidade neste período.</p>
              ) : (
                <ul className="space-y-1.5">
                  {comparacao.linhas.map((l) => (
                    <li key={l.modalidade} className="flex items-center justify-between gap-3">
                      <span>{l.rotulo}</span>
                      <span className="tabular-nums text-slate-500">
                        {l.quantidade} · {l.real}% <span className="text-slate-400">(alvo {l.alvo}%)</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {comparacao.total > 0 && (
                <p>
                  Próxima pauta sugerida: <span className="font-semibold">{MODALIDADES[maisAtrasada(comparacao.linhas)].rotulo}</span>, a mais atrás da divisão neste período.
                  {comparacao.semModalidade > 0 && ` ${comparacao.semModalidade} peça(s) do período não têm modalidade e ficaram fora da conta.`}
                </p>
              )}
              {'semAjuste' in ajuste ? (
                <p className="text-xs text-slate-500">Ajuste pelos resultados: {ajuste.semAjuste}</p>
              ) : (
                <form action={salvarMixAcao} className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-3">
                  <p>
                    Sugestão pelos resultados: passar {ajuste.pontos} pontos de {MODALIDADES[ajuste.de].rotulo} para {MODALIDADES[ajuste.para].rotulo}. {ajuste.motivo}
                  </p>
                  {ORDEM_MODALIDADES.map((m) => (
                    <input key={m} type="hidden" name={`mix_${m}`} value={ajuste.novo[m]} />
                  ))}
                  <BotaoEnviando texto="Aplicar a sugestão" enviando="Salvando…" className={botaoSecundario} />
                </form>
              )}
              <form action={salvarMixAcao} className="space-y-3">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {ORDEM_MODALIDADES.map((m) => (
                    <label key={m} className="block space-y-1">
                      <span className="text-xs font-semibold">{MODALIDADES[m].rotulo} (%)</span>
                      <input name={`mix_${m}`} type="number" min={0} max={m === 'camisas' ? MAX_CAMISAS : 100} defaultValue={divisao[m]} className={campo} />
                    </label>
                  ))}
                </div>
                <p className="text-xs text-slate-500">A soma precisa dar 100. Camisas fica em no máximo {MAX_CAMISAS}% para a página não virar só propaganda. A sugestão pelos resultados nunca deixa uma modalidade abaixo de {MIN_POR_MODALIDADE}%.</p>
                <BotaoEnviando texto="Salvar divisão" enviando="Salvando…" className={botaoSecundario} />
              </form>
            </div>
          </Cartao>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <Cartao titulo="Mistura do período">
          {doPeriodo.length === 0 ? (
            <p className="text-sm text-slate-500">Sem peças neste período.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {mix.map((m) => (
                <li key={m.pilar} className="flex items-center justify-between gap-3">
                  <span className="text-slate-700">{PILARES[m.pilar]}</span>
                  <span className="tabular-nums text-slate-500">
                    {m.qtd} · {pct(m.pct)} <span className="text-slate-400">(alvo {pct(m.alvo)})</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-slate-500">Alvo inicial do plano: 50% notícias e bastidores, 20% interação, 20% produtos, 10% canal. Ajuste conforme os resultados.</p>
        </Cartao>
        <Cartao titulo="Publicação">
          {publicacao.ligada ? (
            <p className="text-sm text-slate-700">Integração com a Meta ligada. O botão Publicar agora aparece nas peças aprovadas, e a publicação no horário se liga em <Link href="/painel/conteudo/meta" className="underline">Conectar Meta</Link>.</p>
          ) : (
            <p className="text-sm text-slate-700">
              <span className="font-semibold">Meta ainda não conectada</span> (falta {publicacao.faltando.join(' e ')}; veja em <Link href="/painel/conteudo/meta" className="underline">Conectar Meta</Link>). Por enquanto: aprove a peça aqui, copie o texto e agende no{' '}
              <a href="https://business.facebook.com/latest/content_calendar" target="_blank" rel="noreferrer" className="underline">Planner do Business Suite</a>, depois marque como programada. Mensagens do canal são enviadas pelo celular.
            </p>
          )}
        </Cartao>
      </div>

      {ideias.length > 0 && (
        <Cartao titulo={`Sem horário (${ideias.length})`}>
          <div className="grid gap-2 sm:grid-cols-3">
            {ideias.map((c) => (
              <LinhaPeca key={c.id} c={c} />
            ))}
          </div>
        </Cartao>
      )}
    </div>
  );
}
