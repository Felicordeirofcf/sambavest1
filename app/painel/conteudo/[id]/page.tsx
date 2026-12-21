// Uma peça do calendário: prévia, texto pronto para colar, aprovação, status e métricas.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Aviso, Cartao, dataHora } from '../../../../components/painel/ui';
import { BotaoEnviando } from '../../../../components/painel/BotaoEnviando';
import { BotaoCopiar } from '../../../../components/growth/BotaoCopiar';
import { EditorPeca, SeloStatus } from '../../../../components/growth/conteudo';
import { SugerirIA } from '../../../../components/growth/SugerirIA';
import { iaSugestaoDisponivel, lerSugestao } from '../../../../lib/growth/sugerirIA';
import { Titulo, botaoPrincipal, botaoSecundario, campo } from '../../../../components/growth/partes';
import { exigirLogin } from '../../../../lib/painel/auth';
import { modoTeste } from '../../../../lib/automacao/config';
import { listarEscolas } from '../../../../lib/growth/escolas';
import { acharEscola } from '../../../../lib/growth/escolasLogica';
import { QuadroCortes, QuadroFormatos, QuadroModalidade, QuadroQualidade } from './Etapa23';
import { lerConteudo } from '../../../../lib/growth/conteudo';
import { telasDaPeca } from '../../../../lib/growth/telas';
import { geraTelas, reelComImagem } from '../../../../lib/growth/telasLogica';
import { AUDIOS, MODALIDADES, PUBLICAR_COMO, SIGILOS, STATUS_GERACAO, bloqueioDeSigilo, comoPublicar, videoDaPeca } from '../../../../lib/growth/modalidadesLogica';
import { avisoStoriesManuais, estadoPublicacao, podePublicarPelaApi } from '../../../../lib/growth/metaPublicar';
import { autoLigado } from '../../../../lib/growth/metaConexao';
import { entraNoAutomatico } from '../../../../lib/growth/autoPublicarLogica';
import { DIREITOS, FORMATOS, PILARES, PLATAFORMAS, QUADROS, avisos, pendenciasParaRevisao, sugerirHashtags, textoParaCopiar } from '../../../../lib/growth/conteudoLogica';
import {
  aprovarPecaAcao,
  decidirPecaAcao,
  duplicarPecaAcao,
  outraVersaoAcao,
  gerarAmbosAcao,
  gerarImagemAcao,
  gerarVideoAcao,
  metricasPecaAcao,
  publicarAgoraAcao,
  publicarComoAcao,
  salvarPecaAcao,
  statusPecaAcao,
  sugerirPecaAcao,
} from '../actions';

export const dynamic = 'force-dynamic';
// "Completar com IA" roda nesta página e pode pesquisar na web.
export const maxDuration = 120;

const quandoLongo = (ms: number) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));

const ROTULO_HISTORICO: Record<string, string> = {
  criado: 'Criada',
  nota: 'Nota',
  editado: 'Editada',
  enviar: 'Enviada para aprovação',
  aprovado: 'Aprovada',
  recusado: 'Recusada',
  nova_versao: 'Pediu ajuste',
  sem_pedido: 'Pedido de aprovação sumiu',
  programar: 'Programada',
  publicado: 'Publicada',
  completou: 'Publicada onde faltava',
  pendente: 'Marcou rede como não publicada',
  falhou: 'Falhou',
  arquivar: 'Arquivada',
  restaurar: 'Restaurada',
  voltar_rascunho: 'Voltou para rascunho',
  metricas: 'Métricas atualizadas',
  video_pedido: 'Pediu vídeo ao motor',
  video_gerando: 'Motor começou o vídeo',
  video_pronto: 'Vídeo pronto',
  video_falhou: 'Vídeo falhou',
  imagem_pedida: 'Gerou imagens',
  publicar_como: 'Escolheu como sai',
  cortes_pedidos: 'Pediu cortes ao motor',
  cortes_gerando: 'Motor começou a transcrever',
  cortes_prontos: 'Cortes sugeridos',
  cortes_falhou: 'Cortes falharam',
};

function BotaoPeca({ id, acao, texto, enviando, principal, extra }: { id: string; acao: (f: FormData) => Promise<void>; texto: string; enviando: string; principal?: boolean; extra?: Record<string, string> }) {
  return (
    <form action={acao}>
      <input type="hidden" name="id" value={id} />
      {Object.entries(extra || {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <BotaoEnviando texto={texto} enviando={enviando} className={principal ? botaoPrincipal : botaoSecundario} />
    </form>
  );
}

function BotaoStatus({ id, acao, texto, principal }: { id: string; acao: string; texto: string; principal?: boolean }) {
  return (
    <form action={statusPecaAcao}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="acao" value={acao} />
      <BotaoEnviando texto={texto} enviando="Salvando…" className={principal ? botaoPrincipal : botaoSecundario} />
    </form>
  );
}

// Fora do componente: o lint trata Date.now() dentro dele como efeito (react-hooks/purity).
const agoraMs = () => Date.now();

export default async function Peca({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string; editar?: string; sugestao?: string }> }) {
  await exigirLogin();
  const { id } = await params;
  const sp = await searchParams;
  const c = await lerConteudo(id);
  if (!c) notFound();
  const agora = agoraMs();
  const texto = textoParaCopiar(c);
  const falta = c.status === 'rascunho' ? pendenciasParaRevisao(c, agora) : [];
  const alertas = avisos(c);
  const videoReel = c.formato === 'reel' || c.formato === 'youtube' ? videoDaPeca(c) : undefined;
  const ehYoutube = c.formato === 'youtube';
  const mostraImagens = geraTelas(c.formato) || reelComImagem(c);
  const mod = c.producao?.modalidade;
  const gv = c.geracao?.video;
  const naFilaMotor = gv?.status === 'na_fila' || gv?.status === 'gerando';
  const sigiloBloqueia = bloqueioDeSigilo(c, agora);
  const mostraProducao = (c.formato === 'reel' || !!mod) && c.status !== 'publicado' && c.status !== 'arquivado';
  const geradas = telasDaPeca(c);
  const editando = sp.editar === '1' && c.status !== 'publicado' && c.status !== 'arquivado';
  const lida = editando && sp.sugestao ? await lerSugestao(sp.sugestao) : null;
  // Só vale a sugestão feita para esta peça, e só enquanto ela for rascunho.
  const sugestao = lida && lida.peca === c.id && c.status === 'rascunho' ? lida : null;
  const iaPronta = iaSugestaoDisponivel();
  const publicacao = await estadoPublicacao();
  const bloqueioApi = podePublicarPelaApi(c);
  const saiuEm = c.faltou?.length ? c.plataformas.filter((p) => !c.faltou!.some((x) => x.plataforma === p)).map((p) => PLATAFORMAS[p]) : [];
  const repetiria = !!c.faltou?.some((x) => /^saíram \d/.test(x.erro));
  const avisoStories = avisoStoriesManuais(c);
  // Stories com figurinha não sai inteiro sozinho: fica marcado antes de enviar e de aprovar.
  const alertasPeca = c.formato === 'stories' && avisoStories ? [...alertas, `Precisa de você: ${avisoStories}`] : alertas;
  // As três travas ligadas e formato que a API publica: depois de aprovada, a peça sai sozinha no horário.
  const sozinho = publicacao.ligada && entraNoAutomatico(c) && (await autoLigado().catch(() => false));
  // Aprovada e na fila da publicação automática: nada de Planner nem botão que tire a peça da fila.
  const naFila = sozinho && c.status === 'aprovado';
  // Etapas 2 e 3: por enquanto só na cópia de testes.
  const teste = modoTeste();
  const escolaNaBiblioteca = teste && c.escola ? !!acharEscola(await listarEscolas().catch(() => []), c.escola) : undefined;
  const sugestoes = sugerirHashtags(c).filter((h) => !texto.toLowerCase().includes(h.toLowerCase()));

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href="/painel/conteudo" className="text-sm text-slate-500 hover:text-slate-800">← Calendário</Link>
      <Titulo
        titulo={c.titulo}
        sub={
          <span className="flex flex-wrap items-center gap-2">
            <SeloStatus s={c.status} />
            <span>{FORMATOS[c.formato]} · {c.plataformas.map((p) => PLATAFORMAS[p]).join(' + ')}</span>
            <span>· {c.quando ? quandoLongo(c.quando) : 'sem horário'}</span>
          </span>
        }
        acao={
          !editando && c.status !== 'publicado' && c.status !== 'arquivado' ? (
            <Link href={`/painel/conteudo/${c.id}?editar=1`} className={botaoSecundario}>Editar</Link>
          ) : undefined
        }
      />
      {sp.ok && (!sp.sugestao || sugestao) && <Aviso tipo="ok">{sp.ok}</Aviso>}
      {sp.sugestao && editando && !sugestao && <Aviso tipo="erro">Essa sugestão expirou (vale 1 dia). Peça outra.</Aviso>}
      {sugestao && sugestao.avisos.length > 0 && (
        <Aviso>
          <p className="font-semibold">Confira antes de aprovar</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {sugestao.avisos.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </Aviso>
      )}
      {sp.erro && <Aviso tipo="erro">{sp.erro}</Aviso>}
      {c.notaRevisao && c.status === 'rascunho' && <Aviso tipo="erro">Na revisão: {c.notaRevisao}</Aviso>}

      {editando ? (
        <Cartao titulo="Editar">
          {(c.status === 'revisao' || c.status === 'aprovado' || c.status === 'programado') && (
            <p className="mb-3 text-sm text-amber-800">Esta peça já foi enviada. Salvar uma mudança faz ela voltar para rascunho e precisar de nova aprovação.</p>
          )}
          {c.status === 'rascunho' && (
            <div className="mb-4">
              <SugerirIA acao={sugerirPecaAcao} disponivel={iaPronta} aberto={false} peca={c} />
            </div>
          )}
          <EditorPeca key={sp.sugestao || 'salva'} c={c} inicial={sugestao?.valores} acao={salvarPecaAcao} textoBotao="Salvar" />
        </Cartao>
      ) : (
        <>
          <Cartao titulo="O que fazer agora">
            {c.status === 'rascunho' && (
              <div className="space-y-3">
                {c.formato === 'reel' && naFilaMotor ? (
                  <p className="text-sm text-slate-700">O motor está fazendo o vídeo. Quando ficar pronto, ele aparece aqui para você aprovar ou pedir outra versão.</p>
                ) : falta.length > 0 ? (
                  <>
                    <p className="text-sm text-slate-700">Falta para aprovar:</p>
                    <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                      {falta.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  alertasPeca.length > 0 && (
                    <ul className="space-y-1 text-sm text-amber-800">
                      {alertasPeca.map((a) => (
                        <li key={a}>• {a}</li>
                      ))}
                    </ul>
                  )
                )}
                <div className="flex flex-wrap items-end gap-2">
                  {falta.length === 0 && (
                    <form action={aprovarPecaAcao}>
                      <input type="hidden" name="id" value={c.id} />
                      <BotaoEnviando texto="Aprovar" enviando="Aprovando…" className={botaoPrincipal} />
                    </form>
                  )}
                  {!(c.formato === 'reel' && naFilaMotor) && (
                    <form action={outraVersaoAcao} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={c.id} />
                      <input name="nota" placeholder="O que mudar (opcional)" aria-label="O que mudar" className={`${campo} w-64`} />
                      <BotaoEnviando texto={falta.length ? 'Completar com IA' : 'Pedir outra versão'} enviando="A IA está escrevendo…" className={falta.length ? botaoPrincipal : botaoSecundario} />
                    </form>
                  )}
                </div>
                <details className="text-sm">
                  <summary className="cursor-pointer text-slate-500">Mais opções</summary>
                  <div className="mt-3 space-y-3">
                    <Link href={`/painel/conteudo/${c.id}?editar=1`} className={botaoSecundario}>Editar eu mesmo</Link>
                    <SugerirIA acao={sugerirPecaAcao} disponivel={iaPronta} aberto={false} peca={c} />
                  </div>
                </details>
              </div>
            )}
            {c.status === 'revisao' && (
              <div className="space-y-3">
                <p className="text-sm text-slate-700">
                  {sozinho && c.quando
                    ? `Esperando a sua aprovação. Ao aprovar, o painel publica sozinho em ${quandoLongo(c.quando)}.`
                    : 'Esperando a sua aprovação. Aprovar libera a peça para você agendar; nada é publicado sozinho.'}
                </p>
                {alertasPeca.length > 0 && (
                  <ul className="space-y-1 text-sm text-amber-800">
                    {alertasPeca.map((a) => (
                      <li key={a}>• {a}</li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-wrap items-end gap-2">
                  <form action={decidirPecaAcao}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="acao" value="aprovar" />
                    <BotaoEnviando texto="Aprovar" enviando="Aprovando…" className={botaoPrincipal} />
                  </form>
                  <form action={outraVersaoAcao} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={c.id} />
                    <input name="nota" placeholder="O que mudar (opcional)" aria-label="O que mudar" className={`${campo} w-64`} />
                    <BotaoEnviando texto="Pedir outra versão" enviando="A IA está escrevendo…" className={botaoSecundario} />
                  </form>
                </div>
              </div>
            )}
            {(c.status === 'aprovado' || c.status === 'falha') && (
              <div className="space-y-3">
                <p className="text-sm text-slate-700">
                  {c.formato === 'canal'
                    ? 'Aprovada. O canal do WhatsApp não tem agendamento: copie a mensagem e envie pelo celular no horário, depois marque como publicada.'
                    : naFila
                      ? `Aprovada. O painel publica sozinho ${c.quando ? `em ${quandoLongo(c.quando)}` : 'no horário marcado'}.`
                      : 'Aprovada. Copie o texto abaixo, agende no Planner do Business Suite e marque como programada.'}
                </p>
                {c.formato === 'stories' && avisoStories && <p className="text-sm text-amber-800">{avisoStories}</p>}
                {!naFila && c.formato !== 'canal' && (
                  <div className="flex flex-wrap gap-2">
                    <BotaoStatus id={c.id} acao="programar" texto="Já agendei no Business Suite" principal />
                    <a href="https://business.facebook.com/latest/content_calendar" target="_blank" rel="noreferrer" className={botaoSecundario}>Abrir o Planner</a>
                  </div>
                )}
              </div>
            )}
            {c.status === 'programado' && <p className="text-sm text-slate-700">Agendada no Business Suite. Depois que sair, marque como publicada e cole o link do post.</p>}
            {c.status === 'publicado' && c.faltou?.length ? (
              <div className="text-sm">
                <p className="font-medium text-rose-700">
                  {saiuEm.length ? `Saiu só em ${saiuEm.join(' e ')}. ` : ''}
                  {c.faltou.map((x) => `Não saiu em ${PLATAFORMAS[x.plataforma]}: ${x.erro}`).join('. ')}.
                </p>
                {repetiria ? (
                  <p className="mt-2 text-slate-600">Parte já saiu nessa plataforma: poste o resto por lá, para não repetir.</p>
                ) : publicacao.ligada && !bloqueioApi ? (
                  <form action={publicarAgoraAcao} className="mt-3">
                    <input type="hidden" name="id" value={c.id} />
                    <BotaoEnviando texto={`Publicar agora em ${c.faltou.map((x) => PLATAFORMAS[x.plataforma]).join(' e ')}`} enviando="Publicando…" className={botaoPrincipal} />
                  </form>
                ) : (
                  <p className="mt-2 text-slate-500">Publicar direto daqui: {publicacao.ligada ? bloqueioApi : `falta ${publicacao.faltando.join(' e ')}.`}</p>
                )}
              </div>
            ) : null}
            {c.status === 'publicado' && !c.faltou?.length && (
              <p className="text-sm text-slate-700">
                Publicada{c.link ? (
                  <>
                    {': '}
                    <a href={c.link} target="_blank" rel="noreferrer" className="underline">abrir o post</a>
                  </>
                ) : ''}
                . Atualize as métricas quando o Instagram mostrar os números.
                {avisoStories ? ` ${avisoStories}` : ''}
              </p>
            )}
            {c.status === 'publicado' && c.plataformas.length > 1 && c.plataformas.some((p) => !c.faltou?.some((x) => x.plataforma === p)) && (
              <form action={statusPecaAcao} className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="acao" value="pendente" />
                <span>Não saiu em alguma rede?</span>
                <select name="plataforma" aria-label="Rede que não saiu" className={campo}>
                  {c.plataformas.filter((p) => !c.faltou?.some((x) => x.plataforma === p)).map((p) => (
                    <option key={p} value={p}>{PLATAFORMAS[p]}</option>
                  ))}
                </select>
                <BotaoEnviando texto="Marcar como não publicada" enviando="Salvando…" className={botaoSecundario} />
              </form>
            )}
            {c.status === 'arquivado' && <BotaoStatus id={c.id} acao="restaurar" texto="Restaurar como rascunho" />}

            {!naFila && (c.status === 'aprovado' || c.status === 'programado' || c.status === 'falha') && (
              <form action={statusPecaAcao} className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="acao" value="publicado" />
                <input name="link" placeholder="Link do post (opcional)" aria-label="Link do post" className={`${campo} w-72`} />
                <BotaoEnviando texto="Marcar como publicada" enviando="Salvando…" className={botaoSecundario} />
              </form>
            )}
            {(c.status === 'aprovado' || c.status === 'programado' || c.status === 'falha') && c.formato !== 'canal' && (
              <div className="mt-4 border-t border-slate-100 pt-4 text-sm">
                {publicacao.ligada && !bloqueioApi ? (
                  <form action={publicarAgoraAcao}>
                    <input type="hidden" name="id" value={c.id} />
                    <BotaoEnviando texto="Publicar agora pela Meta" enviando="Publicando…" className={botaoPrincipal} />
                  </form>
                ) : (
                  <p className="text-slate-500">
                    Publicar direto daqui: {publicacao.ligada ? bloqueioApi : `falta ${publicacao.faltando.join(' e ')} (veja Conectar Meta no calendário).`}
                  </p>
                )}
              </div>
            )}
          </Cartao>

          {mostraProducao && (
            <Cartao titulo="Produção">
              <div className="space-y-4 text-sm">
                <p className="text-slate-700">
                  {mod ? `${MODALIDADES[mod].rotulo} · ${MODALIDADES[mod].duracao[0]} a ${MODALIDADES[mod].duracao[1]} s` : 'O painel escolhe a modalidade e pede o vídeo sozinho.'}
                  {c.producao?.audio ? ` · ${AUDIOS[c.producao.audio]}` : ''}
                  {c.producao?.sigilo ? ` · ${SIGILOS[c.producao.sigilo]}` : ''}
                </p>
                {sigiloBloqueia && <p className="text-rose-700">{sigiloBloqueia}</p>}
                {gv && (
                  <p className={gv.status === 'falhou' ? 'text-rose-700' : 'text-slate-700'}>
                    Vídeo versão {gv.versao}: {STATUS_GERACAO[gv.status]}
                    {gv.status === 'na_fila' ? ` desde ${dataHora(gv.pedidoEm)}. O motor pega quando o PC estiver ligado.` : ''}
                    {gv.status === 'gerando' && gv.pegoEm ? ` desde ${dataHora(gv.pegoEm)}.` : ''}
                    {gv.status === 'pronto' && gv.prontoEm ? ` em ${dataHora(gv.prontoEm)}${gv.duracaoSeg ? `, ${Math.round(gv.duracaoSeg)} s` : ''}.` : ''}
                    {gv.status === 'falhou' && gv.erro ? `: ${gv.erro}` : ''}
                  </p>
                )}
                {gv?.pendencias && gv.pendencias.length > 0 && gv.status === 'pronto' && (
                  <ul className="list-disc space-y-0.5 pl-5 text-amber-800">
                    {gv.pendencias.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                )}
                {c.producao?.produtoLoja && mod === 'camisas' && (
                  <p className="text-slate-500">
                    Produto lido na loja: {c.producao.produtoLoja.nome}
                    {c.producao.produtoLoja.preco ? ` · ${c.producao.produtoLoja.preco}` : ''} · {c.producao.produtoLoja.disponivel ? 'em estoque' : 'esgotado'} ({dataHora(c.producao.produtoLoja.lidoEm)})
                  </p>
                )}
                {videoReel && <a href="#video" className={botaoPrincipal}>Ver o vídeo</a>}
                <details>
                  <summary className="cursor-pointer text-slate-500">Mais opções</summary>
                  <div className="mt-3 space-y-4">
                <div className="flex flex-wrap gap-2">
                  <BotaoPeca id={c.id} acao={gerarImagemAcao} texto="Gerar imagem" enviando="Gerando…" />
                  {!naFilaMotor && (
                    <>
                      <BotaoPeca id={c.id} acao={gerarVideoAcao} texto={gv ? 'Nova versão do vídeo' : 'Gerar vídeo'} enviando="Pondo na fila…" principal />
                      {!gv && <BotaoPeca id={c.id} acao={gerarAmbosAcao} texto="Gerar ambos" enviando="Pondo na fila…" />}
                    </>
                  )}
                  {mostraImagens && <a href="#imagens" className={botaoSecundario}>Pré-visualizar imagens</a>}
                  {videoReel && <a href="#video" className={botaoSecundario}>Pré-visualizar vídeo</a>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/painel/conteudo/${c.id}?editar=1#roteiro`} className={botaoSecundario}>Editar roteiro</Link>
                  <Link href={`/painel/conteudo/${c.id}?editar=1#legenda`} className={botaoSecundario}>Editar legenda</Link>
                  <Link href={`/painel/conteudo/${c.id}?editar=1#midias`} className={botaoSecundario}>Editar vídeo</Link>
                  <Link href={`/painel/conteudo/${c.id}?editar=1#producao`} className={botaoSecundario}>Editar produção</Link>
                </div>
                {c.formato === 'reel' && (
                  <div className="border-t border-slate-100 pt-3">
                    <p className="text-xs font-semibold text-slate-600">Na hora de publicar, sai como:</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(Object.keys(PUBLICAR_COMO) as (keyof typeof PUBLICAR_COMO)[]).map((k) =>
                        comoPublicar(c) === k ? (
                          <span key={k} className={`${botaoPrincipal} pointer-events-none`}>{PUBLICAR_COMO[k]}</span>
                        ) : (
                          <BotaoPeca key={k} id={c.id} acao={publicarComoAcao} texto={PUBLICAR_COMO[k]} enviando="Salvando…" extra={{ como: k }} />
                        )
                      )}
                    </div>
                    {c.status !== 'rascunho' && <p className="mt-2 text-xs text-amber-800">Trocar agora faz a peça voltar para rascunho e precisar de nova aprovação.</p>}
                  </div>
                )}
                  </div>
                </details>
              </div>
            </Cartao>
          )}

          {teste && <QuadroModalidade c={c} agora={agora} />}
          {teste && <QuadroQualidade c={c} agora={agora} escolaNaBiblioteca={escolaNaBiblioteca} />}
          {teste && <QuadroCortes c={c} />}

          <Cartao titulo={c.formato === 'canal' ? 'Mensagem do canal' : 'Texto para colar'} acao={texto ? <BotaoCopiar texto={texto} className={botaoSecundario} /> : undefined}>
            {texto ? <p className="whitespace-pre-line text-sm text-slate-800">{texto}</p> : <p className="text-sm text-slate-500">Sem texto ainda.</p>}
            {alertas.length > 0 && c.status !== 'rascunho' && c.status !== 'revisao' && (
              <ul className="mt-3 space-y-1 text-xs text-amber-800">
                {alertas.map((a) => (
                  <li key={a}>• {a}</li>
                ))}
              </ul>
            )}
            {c.formato !== 'canal' && sugestoes.length > 0 && c.status === 'rascunho' && <p className="mt-3 text-xs text-slate-500">Hashtags que podem entrar: {sugestoes.join(' ')}</p>}
            {c.formato !== 'canal' && <p className="mt-3 text-xs text-slate-400">{texto.length} de 2.200 caracteres do Instagram</p>}
          </Cartao>

          {geraTelas(c.formato) && c.formato === 'stories' && (
            <Cartao titulo="Prévia dos stories">
              {geradas.caminhos.length ? (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {geradas.caminhos.map((src, i) => (
                      <div key={src}>
                        <a href={src} download={`${c.id}-story-${i + 1}.png`} className="group block">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={src} alt={`Story ${i + 1}`} loading="lazy" width={1080} height={1920} className="h-auto w-full rounded-lg border border-slate-200 bg-slate-900" />
                          <span className="mt-1 block text-xs text-slate-500 group-hover:underline">Baixar story {i + 1}</span>
                        </a>
                        {geradas.telas[i]?.original ? <p className="mt-1 text-xs text-slate-400">{geradas.telas[i].original}</p> : null}
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-slate-500">
                    Rascunho visual feito a partir da Sequência dos stories, em 1080x1920, só com texto e a logo da loja. Escudo, foto e vídeo que o roteiro pede entram na hora de montar. Enquete, caixinha e link são figurinhas do Instagram: aparecem marcadas e se põem na hora de postar. Depois de aprovada, o painel publica sozinho no horário as telas sem figurinha, na ordem; as telas com figurinha (que precisam ficar no fim da sequência) você posta pelo Instagram, logo depois.
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-500">{geradas.motivo ?? 'Defina PAINEL_SENHA na Vercel para gerar as imagens.'}</p>
              )}
            </Cartao>
          )}

          {mostraImagens && c.formato !== 'stories' && (
            <div id="imagens" className="scroll-mt-20">
            <Cartao titulo="Imagens geradas pelo painel">
              {geradas.caminhos.length ? (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {geradas.caminhos.map((src, i) => (
                      <a key={src} href={src} download={`${c.id}-tela-${i + 1}.png`} className="group block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt={`Tela ${i + 1}`} loading="lazy" width={1080} height={1350} className="h-auto w-full rounded-lg border border-slate-200 bg-slate-900" />
                        <span className="mt-1 block text-xs text-slate-500 group-hover:underline">Baixar tela {i + 1}</span>
                      </a>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-slate-500">
                    Feitas a partir {c.formato === 'reel' ? 'do roteiro' : 'das Telas'}, em 1080x1350, com as cores da escola. O escudo só aparece quando estiver cadastrado e marcado como autorizado em Escolas. Mudou o texto, as imagens mudam junto.
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-500">{geradas.motivo ?? 'Defina PAINEL_SENHA na Vercel para gerar as imagens.'}</p>
              )}
            </Cartao>
            </div>
          )}

          {(c.roteiro.length > 0 || c.telas.length > 0) && (
            <Cartao titulo={c.formato === 'carrossel' ? 'Telas' : c.formato === 'stories' ? 'Sequência dos stories' : 'Roteiro'}>
              <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-800">
                {(c.formato === 'carrossel' ? c.telas : c.roteiro.length ? c.roteiro : c.telas).map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ol>
            </Cartao>
          )}

          {videoReel && (
            <div id="video" className="scroll-mt-20">
            <Cartao titulo={ehYoutube ? 'Vídeo do YouTube' : 'Vídeo do Reel'}>
              <video src={videoReel} controls playsInline preload="metadata" className={`mx-auto max-h-[70vh] w-full rounded-lg bg-black ${ehYoutube ? 'max-w-3xl' : 'max-w-xs'}`} />
              <p className="mt-2 text-xs text-slate-500">Assista inteiro antes de aprovar. Os itens em “Conferir” aparecem nos avisos da peça.</p>
              {ehYoutube && (
                <p className="mt-2 text-sm text-slate-700">
                  O painel não publica no YouTube. Depois de aprovar, <a href={videoReel} download className="font-semibold text-blue-700 underline">baixe o vídeo</a> e suba pelo YouTube Studio, colando a legenda desta peça na descrição (já tem os créditos das imagens).
                </p>
              )}
            </Cartao>
            </div>
          )}

          {teste && <QuadroFormatos c={c} />}

          <Cartao titulo="Detalhes">
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-slate-500">Pilar</dt><dd className="text-slate-800">{PILARES[c.pilar]}</dd></div>
              <div><dt className="text-xs text-slate-500">Quadro</dt><dd className="text-slate-800">{c.quadro ? QUADROS[c.quadro] : '—'}</dd></div>
              <div><dt className="text-xs text-slate-500">Escola</dt><dd className="text-slate-800">{c.escola || '—'}</dd></div>
              <div><dt className="text-xs text-slate-500">Produto relacionado</dt><dd className="text-slate-800">{c.produto || '—'}</dd></div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">Mídias</dt>
                <dd className="text-slate-800">
                  {c.midias.length
                    ? c.midias.map((m, i) => (
                        <p key={i}>
                          {m.url ? <a href={m.url} target="_blank" rel="noreferrer" className="underline">{m.descricao || m.url}</a> : m.descricao}{' '}
                          <span className={m.direitos === 'verificar' ? 'text-rose-700' : 'text-slate-500'}>({DIREITOS[m.direitos]})</span>
                        </p>
                      ))
                    : '—'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">Fontes</dt>
                <dd className="text-slate-800">
                  {c.fontes.length
                    ? c.fontes.map((f, i) => (
                        <p key={i}>
                          {f.url ? <a href={f.url} target="_blank" rel="noreferrer" className="underline">{f.nome}</a> : f.nome}
                          {f.data ? ` · ${f.data}` : ''}
                        </p>
                      ))
                    : '—'}
                </dd>
              </div>
            </dl>
          </Cartao>

          {c.status === 'publicado' && (
            <Cartao titulo="Métricas (você digita o que o Instagram mostra)">
              <form action={metricasPecaAcao} className="grid gap-2 sm:grid-cols-5">
                <input type="hidden" name="id" value={c.id} />
                <input name="visualizacoes" inputMode="numeric" defaultValue={c.metricas?.visualizacoes ?? ''} placeholder="Visualizações" aria-label="Visualizações" className={campo} />
                <input name="interacoes" inputMode="numeric" defaultValue={c.metricas?.interacoes ?? ''} placeholder="Interações" aria-label="Interações" className={campo} />
                <input name="seguidores" inputMode="numeric" defaultValue={c.metricas?.seguidores ?? ''} placeholder="Seguidores ganhos" aria-label="Seguidores ganhos" className={campo} />
                <input name="cliques" inputMode="numeric" defaultValue={c.metricas?.cliques ?? ''} placeholder="Cliques no link" aria-label="Cliques no link" className={campo} />
                <BotaoEnviando texto="Salvar" enviando="Salvando…" className={botaoSecundario} />
              </form>
              {c.metricas && <p className="mt-2 text-xs text-slate-500">Atualizado em {dataHora(c.metricas.atualizadoEm)}.</p>}
            </Cartao>
          )}

          <Cartao titulo="Histórico">
            <ul className="space-y-1 text-sm text-slate-700">
              {[...c.historico].reverse().map((h, i) => (
                <li key={i}>
                  <span className="tabular-nums text-slate-500">{dataHora(h.em)}</span> · {ROTULO_HISTORICO[h.acao] || h.acao}
                  {h.nota ? <span className="text-slate-500">: {h.nota}</span> : null}
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              <form action={duplicarPecaAcao}>
                <input type="hidden" name="id" value={c.id} />
                <button className={botaoSecundario}>Duplicar</button>
              </form>
              {(c.status === 'revisao' || c.status === 'aprovado' || c.status === 'programado' || c.status === 'falha') && <BotaoStatus id={c.id} acao="voltar_rascunho" texto="Voltar para rascunho" />}
              {c.status !== 'publicado' && c.status !== 'arquivado' && <BotaoStatus id={c.id} acao="arquivar" texto="Arquivar" />}
            </div>
          </Cartao>
        </>
      )}
    </div>
  );
}
