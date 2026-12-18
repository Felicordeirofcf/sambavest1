// Formulário "Sugerir com IA" (Nova peça) e "Completar com IA" (rascunho que já existe). Funciona sem JavaScript.
// A IA só preenche o formulário: o dono revisa e cria o rascunho ou salva.
import { FORMATOS, PILARES, type Conteudo } from '../../lib/growth/conteudoLogica';
import { LIMITES_PEDIDO } from '../../lib/growth/sugerirLogica';
import { BotaoEnviando } from '../painel/BotaoEnviando';
import { botaoPrincipal, campo } from './partes';

const rotulo = 'block text-xs font-semibold text-slate-600';

export function SugerirIA({ acao, disponivel, aberto, peca }: { acao: (f: FormData) => Promise<void>; disponivel: boolean; aberto: boolean; peca?: Conteudo }) {
  return (
    <details open={aberto} className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">{peca ? '✨ Completar com IA' : '✨ Sugerir com IA'}</summary>
      <p className="mt-1 text-xs text-slate-600">
        {peca
          ? 'A IA escreve o que falta nesta peça (legenda, hashtags, roteiro ou telas) e procura uma fonte real na web quando for notícia ou história. '
          : 'Escolha o formato e, se quiser, a escola, uma ideia ou um fato com a fonte. A IA escreve a legenda, as hashtags, o roteiro ou as telas e sugere um horário. '}
        Foco em carnaval: cultura, história, notícias e comunidade de todas as escolas. Nada é salvo nem publicado: você revisa e {peca ? 'salva' : 'cria o rascunho'}.
      </p>
      {!disponivel ? (
        <p className="mt-3 text-sm text-amber-900">Aguardando integração: falta a chave da IA (ANTHROPIC_API_KEY) na Vercel.</p>
      ) : (
        <form action={acao} className="mt-3 space-y-3">
          {peca && <input type="hidden" name="ia_peca" value={peca.id} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={rotulo}>
              Formato
              <select name="ia_formato" defaultValue={peca?.formato || 'carrossel'} className={`${campo} mt-1`}>
                {Object.entries(FORMATOS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label className={rotulo}>
              Pilar
              <select name="ia_pilar" defaultValue={peca?.pilar || 'auto'} className={`${campo} mt-1`}>
                <option value="auto">A IA escolhe (equilibra o mix)</option>
                {Object.entries(PILARES).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label className={rotulo}>
              Escola (opcional)
              <input name="ia_escola" defaultValue={peca?.escola} maxLength={LIMITES_PEDIDO.escola} placeholder="Qualquer escola: Mangueira, Império Serrano, Unidos de Bangu…" className={`${campo} mt-1`} />
            </label>
            <label className={rotulo}>
              Produto (opcional, só se for peça de venda)
              <input name="ia_produto" defaultValue={peca?.produto} maxLength={LIMITES_PEDIDO.produto} placeholder="Camisa Grande Rio 2027" className={`${campo} mt-1`} />
            </label>
          </div>
          <label className={rotulo}>
            Ideia ou tema (opcional)
            <textarea name="ia_ideia" rows={2} maxLength={LIMITES_PEDIDO.ideia} placeholder="Ex.: ensaio técnico no domingo; pergunta sobre o melhor samba de 2027; história da ala das baianas" className={`${campo} mt-1`} />
          </label>
          <label className={rotulo}>
            Fato com a fonte (opcional: cole o trecho e o link da matéria, se já tiver)
            <textarea name="ia_fato" rows={3} maxLength={LIMITES_PEDIDO.fato} placeholder="Cole aqui o trecho da notícia e o link https da fonte" className={`${campo} mt-1`} />
          </label>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="ia_buscar" value="sim" defaultChecked className="mt-1" />
            <span>
              Buscar fatos e fontes na web (G1, O Globo, Extra, O Dia, Carnavalesco, SRZD, sites da LIESA e das escolas). Só entra fonte que a busca achou de verdade.
            </span>
          </label>
          <BotaoEnviando texto={peca ? 'Completar com IA' : 'Sugerir com IA'} enviando="A IA está pesquisando e escrevendo… (até 2 minutos)" className={botaoPrincipal} />
        </form>
      )}
    </details>
  );
}

