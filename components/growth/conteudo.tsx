// Peças visuais do calendário editorial (Sprint 2).
import Link from 'next/link';
import {
  DIREITOS,
  FORMATOS,
  PILARES,
  PLATAFORMAS,
  QUADROS,
  STATUS_CONTEUDO,
  campoDoMs,
  type Conteudo,
  type StatusConteudo,
} from '../../lib/growth/conteudoLogica';
import type { ValoresPeca } from '../../lib/growth/sugerirLogica';
import { AUDIOS, ESTILOS_LEGENDA, MODALIDADES, PUBLICAR_COMO, SIGILOS, TEMPLATE_PADRAO } from '../../lib/growth/modalidadesLogica';
import { BotaoEnviando } from '../painel/BotaoEnviando';
import { botaoPrincipal, campo } from './partes';

const COR_STATUS: Record<StatusConteudo, string> = {
  rascunho: 'bg-slate-100 text-slate-700',
  revisao: 'bg-amber-50 text-amber-800',
  aprovado: 'bg-sky-50 text-sky-800',
  programado: 'bg-indigo-50 text-indigo-800',
  publicado: 'bg-emerald-50 text-emerald-800',
  falha: 'bg-rose-50 text-rose-700',
  arquivado: 'bg-slate-50 text-slate-400',
};

export function SeloStatus({ s }: { s: StatusConteudo }) {
  return <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${COR_STATUS[s]}`}>{STATUS_CONTEUDO[s]}</span>;
}

const ICONE_FORMATO = { reel: '▶', carrossel: '▦', post: '■', stories: '◔', canal: '✉' } as const;

export const hora = (ms: number) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
export const diaLongo = (dia: string) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: '2-digit' }).format(new Date(`${dia}T12:00:00Z`));

/** Linha compacta de uma peça no calendário. */
export function LinhaPeca({ c }: { c: Conteudo }) {
  return (
    <Link href={`/painel/conteudo/${c.id}`} className="block rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left hover:border-slate-300 hover:bg-slate-50">
      <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
        <span aria-hidden>{ICONE_FORMATO[c.formato]}</span>
        <span className="tabular-nums">{c.quando ? hora(c.quando) : 'sem horário'}</span>
        <span>· {FORMATOS[c.formato]}</span>
      </p>
      <p className="mt-0.5 line-clamp-2 text-sm font-medium text-slate-900">{c.titulo}</p>
      <p className="mt-1 flex flex-wrap items-center gap-1">
        <SeloStatus s={c.status} />
        <span className="text-[11px] text-slate-500">{c.plataformas.map((p) => PLATAFORMAS[p]).join(' + ')}</span>
      </p>
    </Link>
  );
}

const rotuloCampo = 'block text-xs font-semibold text-slate-600';

/** Formulário de criar ou editar uma peça. Funciona sem JavaScript. */
export function EditorPeca({ c, inicial, acao, textoBotao }: { c?: Conteudo; inicial?: ValoresPeca; acao: (f: FormData) => Promise<void>; textoBotao: string }) {
  // Valores iniciais: a peça salva (editar), com a sugestão da IA por cima quando houver.
  const v: ValoresPeca | undefined = inicial ? { ...c, ...inicial } : c;
  const midias = [0, 1, 2].map((i) => v?.midias?.[i]);
  const fontes = [0, 1, 2].map((i) => v?.fontes?.[i]);
  return (
    <form action={acao} className="space-y-4">
      {c && <input type="hidden" name="id" value={c.id} />}
      <label className={rotuloCampo}>
        Título (só para você)
        <input name="titulo" required maxLength={140} defaultValue={v?.titulo} className={`${campo} mt-1`} />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={rotuloCampo}>
          Formato
          <select name="formato" defaultValue={v?.formato || 'reel'} className={`${campo} mt-1`}>
            {Object.entries(FORMATOS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label className={rotuloCampo}>
          Pilar
          <select name="pilar" defaultValue={v?.pilar || 'noticia'} className={`${campo} mt-1`}>
            {Object.entries(PILARES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label className={rotuloCampo}>
          Quadro
          <select name="quadro" defaultValue={v?.quadro || ''} className={`${campo} mt-1`}>
            <option value="">Nenhum</option>
            {Object.entries(QUADROS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <fieldset>
        <legend className={rotuloCampo}>Onde vai (mensagem do canal vai só para o canal)</legend>
        <div className="mt-1 flex flex-wrap gap-4 text-sm text-slate-700">
          {(['instagram', 'facebook'] as const).map((p) => (
            <label key={p} className="flex items-center gap-1.5">
              <input type="checkbox" name="plataformas" value={p} defaultChecked={v?.plataformas ? v.plataformas.includes(p) : p === 'instagram'} />
              {PLATAFORMAS[p]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={rotuloCampo}>
          Dia e horário (Brasília)
          <input type="datetime-local" name="quando" defaultValue={v?.quando ? campoDoMs(v.quando) : ''} className={`${campo} mt-1`} />
        </label>
        <label className={rotuloCampo}>
          Escola
          <input name="escola" maxLength={60} defaultValue={v?.escola} placeholder="Grande Rio" className={`${campo} mt-1`} />
        </label>
        <label className={rotuloCampo}>
          Produto relacionado
          <input name="produto" maxLength={300} defaultValue={v?.produto} placeholder="Camisa Grande Rio 2027" className={`${campo} mt-1`} />
        </label>
      </div>
      <label id="legenda" className={`${rotuloCampo} scroll-mt-20`}>
        Legenda ou mensagem do canal
        <textarea name="legenda" rows={7} defaultValue={v?.legenda} className={`${campo} mt-1 font-normal`} />
      </label>
      <label className={rotuloCampo}>
        Hashtags extras (separe por espaço; as que já estão na legenda não repetem)
        <input name="hashtags" defaultValue={v?.hashtags?.join(' ')} placeholder="#Carnaval2027 #SambaVest" className={`${campo} mt-1`} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label id="roteiro" className={`${rotuloCampo} scroll-mt-20`}>
          Roteiro do reel ou dos stories (um passo por linha)
          <textarea name="roteiro" rows={6} defaultValue={v?.roteiro?.join('\n')} className={`${campo} mt-1`} />
        </label>
        <label className={rotuloCampo}>
          Telas do carrossel (uma por linha)
          <textarea name="telas" rows={6} defaultValue={v?.telas?.join('\n')} className={`${campo} mt-1`} />
        </label>
      </div>
      <fieldset id="midias" className="space-y-2 scroll-mt-20">
        <legend className={rotuloCampo}>Mídias e direitos de uso (vídeo: cole o link .mp4 aqui)</legend>
        {midias.map((m, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[2fr_2fr_1.5fr]">
            <input name={`midia_desc_${i}`} defaultValue={m?.descricao} placeholder="Ex.: gravação com a camisa Grande Rio" aria-label={`Mídia ${i + 1}`} className={campo} />
            <input name={`midia_url_${i}`} defaultValue={m?.url} placeholder="Link público https (opcional)" aria-label={`Link da mídia ${i + 1}`} className={campo} />
            <select name={`midia_dir_${i}`} defaultValue={m?.direitos || 'propria'} aria-label={`Direitos da mídia ${i + 1}`} className={campo}>
              {Object.entries(DIREITOS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
        ))}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className={rotuloCampo}>Fontes (obrigatório em notícia, história e bastidor)</legend>
        {fontes.map((f, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[2fr_2fr_1fr]">
            <input name={`fonte_nome_${i}`} defaultValue={f?.nome} placeholder="Ex.: Diário do Rio" aria-label={`Fonte ${i + 1}`} className={campo} />
            <input name={`fonte_url_${i}`} defaultValue={f?.url} placeholder="Link https (opcional)" aria-label={`Link da fonte ${i + 1}`} className={campo} />
            <input name={`fonte_data_${i}`} defaultValue={f?.data} placeholder="Data" aria-label={`Data da fonte ${i + 1}`} className={campo} />
          </div>
        ))}
      </fieldset>
      <CamposProducao c={c} />
      <BotaoEnviando texto={textoBotao} enviando="Salvando…" className={botaoPrincipal} />
    </form>
  );
}

/** Quadro "Produção": modalidade, áudio, legenda do vídeo, sigilo de bastidores e imagem ou vídeo. */
function CamposProducao({ c }: { c?: Conteudo }) {
  const p = c?.producao;
  const embargo = p?.embargoAte ? campoDoMs(p.embargoAte) : '';
  return (
    <fieldset id="producao" className="scroll-mt-20 space-y-3 rounded-lg border border-slate-200 p-3">
      <legend className={`${rotuloCampo} px-1`}>Produção (vídeo e imagem)</legend>
      <input type="hidden" name="prod_presente" value="1" />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={rotuloCampo}>
          Modalidade
          <select name="prod_modalidade" defaultValue={p?.modalidade || ''} className={`${campo} mt-1`}>
            <option value="">Nenhuma</option>
            {Object.entries(MODALIDADES).map(([k, m]) => (
              <option key={k} value={k}>
                {m.rotulo} ({m.duracao[0]} a {m.duracao[1]} s){m.etapa > 1 ? ' · vídeo na etapa 2' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className={rotuloCampo}>
          Duração (segundos)
          <input name="prod_duracao" inputMode="numeric" defaultValue={p?.duracaoSeg ?? ''} placeholder="30" className={`${campo} mt-1`} />
        </label>
        <label className={rotuloCampo}>
          Sai como
          <select name="prod_publicar_como" defaultValue={c?.publicarComo || ''} className={`${campo} mt-1`}>
            <option value="">Automático (Reel sai em vídeo)</option>
            {Object.entries(PUBLICAR_COMO).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={rotuloCampo}>
          Assunto
          <input name="prod_assunto" maxLength={200} defaultValue={p?.assunto} className={`${campo} mt-1`} />
        </label>
        <label className={rotuloCampo}>
          Objetivo
          <input name="prod_objetivo" maxLength={200} defaultValue={p?.objetivo} placeholder="Informar, engajar, vender..." className={`${campo} mt-1`} />
        </label>
        <label className={rotuloCampo}>
          Público
          <input name="prod_publico" maxLength={120} defaultValue={p?.publico} placeholder="Torcedores da escola, sambistas..." className={`${campo} mt-1`} />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={rotuloCampo}>
          Áudio
          <select name="prod_audio" defaultValue={p?.audio || ''} className={`${campo} mt-1`}>
            <option value="">Padrão (original se tiver vídeo)</option>
            {Object.entries(AUDIOS).map(([k, v]) => (
              <option key={k} value={k} disabled={k === 'voz_premium'}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className={rotuloCampo}>
          Estilo da legenda no vídeo
          <select name="prod_legenda" defaultValue={p?.estiloLegenda || 'dinamica'} className={`${campo} mt-1`}>
            {Object.entries(ESTILOS_LEGENDA).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label className={rotuloCampo}>
          Modelo visual
          <input name="prod_template" maxLength={20} defaultValue={p?.template || TEMPLATE_PADRAO} className={`${campo} mt-1`} />
        </label>
      </div>
      <label className={rotuloCampo}>
        Autorização de reutilização (licença, termo, gravação própria)
        <input name="prod_autorizacao" maxLength={300} defaultValue={p?.autorizacao} placeholder="Ex.: gravação própria; licença LIESA" className={`${campo} mt-1`} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={rotuloCampo}>
          Sigilo (bastidores)
          <select name="prod_sigilo" defaultValue={p?.sigilo || ''} className={`${campo} mt-1`}>
            <option value="">Não se aplica</option>
            {Object.entries(SIGILOS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label className={rotuloCampo}>
          Embargado até (Brasília)
          <input type="datetime-local" name="prod_embargo" defaultValue={embargo} className={`${campo} mt-1`} />
        </label>
      </div>
    </fieldset>
  );
}
