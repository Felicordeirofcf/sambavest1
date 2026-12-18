// Quadros das etapas 2 e 3 na página da peça: checagem de qualidade, cortes de entrevista,
// formatos de Shorts e do canal e modalidade sugerida. Por enquanto só aparecem na cópia de testes.
import { Cartao } from '../../../../components/painel/ui';
import { BotaoEnviando } from '../../../../components/painel/BotaoEnviando';
import { BotaoCopiar } from '../../../../components/growth/BotaoCopiar';
import { botaoPrincipal, botaoSecundario } from '../../../../components/growth/partes';
import type { Conteudo } from '../../../../lib/growth/conteudoLogica';
import { MODALIDADES } from '../../../../lib/growth/modalidadesLogica';
import { checarQualidade, resumoQc, type EstadoQc } from '../../../../lib/growth/qualidadeLogica';
import { STATUS_CORTES, TIPOS_CORTE, fonteDaEntrevista, mmss } from '../../../../lib/growth/cortesLogica';
import { paraCanal, paraShorts } from '../../../../lib/growth/formatosLogica';
import { escolherModalidade, pautaDaPeca } from '../../../../lib/growth/distribuicaoLogica';
import { criarPecaDoCanalAcao, escolherCortesAcao, pedirCortesAcao, usarModalidadeAcao } from '../actions';

const SELO: Record<EstadoQc, { t: string; cor: string }> = {
  ok: { t: 'OK', cor: 'bg-emerald-50 text-emerald-800' },
  aviso: { t: 'Conferir', cor: 'bg-amber-50 text-amber-900' },
  falha: { t: 'Falhou', cor: 'bg-rose-50 text-rose-800' },
  motor: { t: 'Depois do vídeo', cor: 'bg-slate-100 text-slate-600' },
  nao_se_aplica: { t: 'Não se aplica', cor: 'bg-slate-50 text-slate-400' },
};

function Botao({ id, acao, texto, enviando, principal }: { id: string; acao: (f: FormData) => Promise<void>; texto: string; enviando: string; principal?: boolean }) {
  return (
    <form action={acao}>
      <input type="hidden" name="id" value={id} />
      <BotaoEnviando texto={texto} enviando={enviando} className={principal ? botaoPrincipal : botaoSecundario} />
    </form>
  );
}

export function QuadroQualidade({ c, agora, escolaNaBiblioteca }: { c: Conteudo; agora: number; escolaNaBiblioteca?: boolean }) {
  const itens = checarQualidade(c, { agora, escolaNaBiblioteca });
  const r = resumoQc(itens);
  return (
    <div id="qualidade" className="scroll-mt-20">
      <Cartao titulo="Checagem de qualidade">
        <p className="mb-3 text-sm text-slate-700">
          {r.falhas ? `${r.falhas} ${r.falhas === 1 ? 'item falhou' : 'itens falharam'}` : 'Nada falhou'}
          {r.avisos ? `, ${r.avisos} para conferir` : ''}
          {r.motor ? `, ${r.motor} ${r.motor === 1 ? 'depende' : 'dependem'} do vídeo pronto` : ''}.
        </p>
        <ul className="divide-y divide-slate-100">
          {itens.map((i) => (
            <li key={i.item} className="flex items-start gap-3 py-2 text-sm">
              <span className={`mt-0.5 shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${SELO[i.estado].cor}`}>{SELO[i.estado].t}</span>
              <span>
                <span className="font-medium text-slate-800">{i.rotulo}</span>
                {i.nota ? <span className="text-slate-600">: {i.nota}</span> : null}
                {i.grave ? <span className="ml-1 text-xs font-semibold text-rose-700">(trava o envio)</span> : null}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">Enquadramento, sincronia, sobreposição e continuidade vêm da conferência do motor quando o vídeo fica pronto. Mesmo com tudo OK, assista antes de aprovar.</p>
      </Cartao>
    </div>
  );
}

export function QuadroModalidade({ c, agora }: { c: Conteudo; agora: number }) {
  if (c.status === 'publicado' || c.status === 'arquivado' || c.producao?.corte) return null;
  const e = escolherModalidade(pautaDaPeca(c), agora);
  if (c.producao?.modalidade === e.modalidade) return null;
  return (
    <Cartao>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-700">
          Pela pauta, esta peça parece <strong>{MODALIDADES[e.modalidade].rotulo}</strong>
          {c.producao?.modalidade ? ` (hoje está como ${MODALIDADES[c.producao.modalidade].rotulo})` : ''}. {e.motivo}
          {e.confianca === 'baixa' ? ' É um palpite fraco.' : ''}
        </p>
        <Botao id={c.id} acao={usarModalidadeAcao} texto="Usar esta" enviando="Trocando…" />
      </div>
      {c.status !== 'rascunho' && <p className="mt-2 text-xs text-amber-800">Trocar faz a peça voltar para rascunho e precisar de nova aprovação.</p>}
    </Cartao>
  );
}

export function QuadroCortes({ c }: { c: Conteudo }) {
  const m = c.producao?.modalidade;
  if ((m !== 'entrevista' && m !== 'bastidores') || c.producao?.corte || c.status === 'arquivado') return null;
  const g = c.geracao?.cortes;
  const fonte = fonteDaEntrevista(c);
  const naFila = g?.status === 'na_fila' || g?.status === 'gerando';
  return (
    <div id="cortes" className="scroll-mt-20">
      <Cartao titulo="Cortes da entrevista" acao={g ? <span className="text-xs text-slate-500">{STATUS_CORTES[g.status]} · versão {g.versao}</span> : undefined}>
        {!fonte && <p className="text-sm text-slate-600">Falta o vídeo da entrevista. Envie pela página Enviar do celular ou cole o link em Mídias, com o direito de uso marcado.</p>}
        {fonte && !g && <p className="text-sm text-slate-600">O motor transcreve a entrevista e sugere de 15 a 90 segundos por corte, com o áudio original, sem narração, e explica por que cada trecho vale.</p>}
        {naFila && <p className="text-sm text-slate-600">Na fila do motor. Quando o PC estiver ligado, ele transcreve e os cortes aparecem aqui.</p>}
        {g?.status === 'falhou' && <p className="text-sm text-rose-700">O motor não conseguiu: {g.erro || 'sem detalhe'}.</p>}
        {g?.resumo && <p className="mb-3 text-sm text-slate-700">{g.resumo}</p>}
        {g?.transcricaoUrl && (
          <p className="mb-3 text-xs">
            <a href={g.transcricaoUrl} target="_blank" rel="noreferrer" className="underline">Abrir a transcrição completa</a>
          </p>
        )}
        {g?.status === 'pronto' && g.cortes.length > 0 && (
          <form action={escolherCortesAcao} className="space-y-3">
            <input type="hidden" name="id" value={c.id} />
            {g.cortes.map((x) => (
              <label key={x.id} className="flex gap-3 rounded-lg border border-slate-200 p-3 text-sm">
                <input type="checkbox" name="corte" value={x.id} defaultChecked={!!x.escolhido || !!x.pecaId} disabled={!!x.pecaId} className="mt-1 h-5 w-5" />
                <span className="space-y-1">
                  <span className="block font-medium text-slate-800">
                    {mmss(x.inicioSeg)} a {mmss(x.fimSeg)} · {Math.round(x.fimSeg - x.inicioSeg)} s · {TIPOS_CORTE[x.tipo]}
                    {x.falante ? ` · ${x.falante}` : ''}
                  </span>
                  <span className="block text-slate-700">“{x.citacao}”</span>
                  <span className="block text-xs text-slate-500">Por que: {x.justificativa}</span>
                  {x.pecaId && (
                    <a href={`/painel/conteudo/${x.pecaId}`} className="block text-xs font-semibold text-emerald-700 underline">Já virou peça</a>
                  )}
                </span>
              </label>
            ))}
            <div className="flex flex-wrap gap-2">
              <BotaoEnviando texto="Salvar escolha" enviando="Salvando…" className={botaoSecundario} />
              <button name="criar" value="1" className={botaoPrincipal}>Criar peças dos escolhidos</button>
            </div>
          </form>
        )}
        {fonte && !naFila && c.status !== 'publicado' && (
          <div className="mt-3">
            <Botao id={c.id} acao={pedirCortesAcao} texto={g ? 'Pedir cortes de novo' : 'Sugerir cortes'} enviando="Pedindo…" principal={!g} />
          </div>
        )}
      </Cartao>
    </div>
  );
}

export function QuadroFormatos({ c }: { c: Conteudo }) {
  if (c.formato === 'canal' || c.status === 'arquivado') return null;
  const shorts = c.formato === 'reel' ? paraShorts(c) : null;
  const canal = paraCanal(c);
  const textoShorts = shorts ? `${shorts.titulo}\n\n${shorts.descricao}\n\n${shorts.hashtags.join(' ')}` : '';
  return (
    <div id="formatos" className="scroll-mt-20">
      <Cartao titulo="Outros formatos">
        {shorts && (
          <div className="mb-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-800">YouTube Shorts</p>
              <BotaoCopiar texto={textoShorts} className={botaoSecundario} />
            </div>
            <p className="text-sm text-slate-800">{shorts.titulo}</p>
            <p className="mt-1 whitespace-pre-line text-xs text-slate-600">{shorts.descricao}</p>
            <p className="mt-1 text-xs text-slate-500">{shorts.hashtags.join(' ')}</p>
            {shorts.avisos.map((a) => (
              <p key={a} className="mt-1 text-xs text-amber-800">• {a}</p>
            ))}
          </div>
        )}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-800">Canal do WhatsApp</p>
            <BotaoCopiar texto={canal.texto} className={botaoSecundario} />
          </div>
          <p className="whitespace-pre-line text-sm text-slate-800">{canal.texto}</p>
          {canal.avisos.map((a) => (
            <p key={a} className="mt-1 text-xs text-amber-800">• {a}</p>
          ))}
          <div className="mt-3">
            <Botao id={c.id} acao={criarPecaDoCanalAcao} texto="Criar mensagem do canal" enviando="Criando…" />
          </div>
          <p className="mt-2 text-xs text-slate-500">Vira um rascunho do canal, que espera sua aprovação como qualquer peça. O painel não envia nada sozinho.</p>
        </div>
      </Cartao>
    </div>
  );
}
