// Biblioteca de identidade visual das escolas: cores, escudo autorizado e elementos.
// As imagens geradas usam o que estiver aqui. Escudo só entra na arte com "tenho autorização".
import Link from 'next/link';
import { Aviso, Cartao, dataHora } from '../../../../components/painel/ui';
import { BotaoEnviando } from '../../../../components/painel/BotaoEnviando';
import { Titulo, botaoPrincipal, botaoSecundario, campo } from '../../../../components/growth/partes';
import { exigirLogin } from '../../../../lib/painel/auth';
import { listarEscolas } from '../../../../lib/growth/escolas';
import { GRUPOS, type Escola } from '../../../../lib/growth/escolasLogica';
import { enviarEscudoAcao, salvarEscolaAcao } from '../actions';

export const dynamic = 'force-dynamic';

const rotulo = 'block text-xs font-semibold text-slate-600';

function Cores({ e }: { e: Escola }) {
  if (!e.cores.length) return <span className="text-xs text-slate-400">sem cores</span>;
  return (
    <span className="flex items-center gap-1">
      {e.cores.map((c) => (
        <span key={c.hex + c.nome} title={`${c.nome} ${c.hex}`} className="inline-block h-4 w-4 rounded-full border border-slate-300" style={{ background: c.hex }} />
      ))}
    </span>
  );
}

function Editor({ e }: { e?: Escola }) {
  return (
    <form action={salvarEscolaAcao} className="space-y-3">
      <input type="hidden" name="slug" value={e?.slug || ''} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={rotulo}>
          Nome
          <input name="nome" required maxLength={80} defaultValue={e?.nome} className={`${campo} mt-1`} />
        </label>
        <label className={rotulo}>
          Grupo
          <select name="grupo" defaultValue={e?.grupo || 'especial'} className={`${campo} mt-1`}>
            {Object.entries(GRUPOS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <label className={rotulo}>
        Outros nomes (separe por vírgula; ajudam a achar a escola pelo texto da peça)
        <input name="apelidos" defaultValue={e?.apelidos.join(', ')} placeholder="Ex.: Tricolor de Caxias" className={`${campo} mt-1`} />
      </label>
      <label className={rotulo}>
        Cores (uma por linha: nome e código, ex.: vermelho #C8102E)
        <textarea name="cores" rows={3} defaultValue={e?.cores.map((c) => `${c.nome} ${c.hex}`).join('\n')} className={`${campo} mt-1 font-mono`} />
      </label>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" name="cores_confirmadas" defaultChecked={e?.coresConfirmadas} />
        Conferi as cores
      </label>
      {e?.escudoUrl && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="escudo_autorizado" defaultChecked={e.escudoAutorizado} />
          Tenho autorização para usar este escudo nas artes
        </label>
      )}
      <label className={rotulo}>
        Outros elementos autorizados (um por linha: descrição | link | sim, se autorizado)
        <textarea name="elementos" rows={3} defaultValue={e?.elementos.map((x) => [x.descricao, x.url || '', x.autorizado ? 'sim' : ''].join(' | ')).join('\n')} className={`${campo} mt-1`} />
      </label>
      <label className={rotulo}>
        Notas
        <textarea name="notas" rows={2} maxLength={500} defaultValue={e?.notas} className={`${campo} mt-1`} />
      </label>
      <BotaoEnviando texto={e ? 'Salvar escola' : 'Cadastrar escola'} enviando="Salvando…" className={botaoPrincipal} />
    </form>
  );
}

export default async function Escolas({ searchParams }: { searchParams: Promise<{ escola?: string; nova?: string; ok?: string; erro?: string }> }) {
  await exigirLogin();
  const sp = await searchParams;
  const escolas = await listarEscolas();
  const atual = sp.escola ? escolas.find((e) => e.slug === sp.escola) : undefined;
  const porGrupo = Object.keys(GRUPOS).map((g) => ({ g: g as keyof typeof GRUPOS, lista: escolas.filter((e) => e.grupo === g) })).filter((x) => x.lista.length);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href="/painel/conteudo" className="text-sm text-slate-500 hover:text-slate-800">← Calendário</Link>
      <Titulo
        titulo="Escolas"
        sub="Identidade visual usada nas imagens e vídeos. Enquanto não houver escudo oficial cadastrado, a arte usa só o nome e as cores da escola."
        acao={<Link href="/painel/conteudo/escolas?nova=1" className={botaoSecundario}>Cadastrar escola</Link>}
      />
      {sp.ok && <Aviso tipo="ok">{sp.ok}</Aviso>}
      {sp.erro && <Aviso tipo="erro">{sp.erro}</Aviso>}

      {(atual || sp.nova) && (
        <Cartao titulo={atual ? atual.nome : 'Nova escola'}>
          <Editor key={atual?.slug || 'nova'} e={atual} />
          {atual && (
            <div className="mt-6 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-slate-600">Escudo</p>
              {atual.escudoUrl ? (
                <div className="mt-2 flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={atual.escudoUrl} alt={`Escudo ${atual.nome}`} className="h-16 w-16 rounded border border-slate-200 bg-slate-900 object-contain p-1" />
                  <span className="text-sm text-slate-600">{atual.escudoAutorizado ? 'Autorizado: aparece nas artes.' : 'Não marcado como autorizado: não aparece nas artes.'}</span>
                </div>
              ) : (
                <p className="mt-1 text-sm text-slate-500">Nenhum escudo cadastrado.</p>
              )}
              <form action={enviarEscudoAcao} className="mt-3 space-y-2">
                <input type="hidden" name="slug" value={atual.slug} />
                <input type="file" name="escudo" accept="image/png,image/webp,image/jpeg" className="block w-full text-sm" />
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" name="autorizado" />
                  Este é o arquivo oficial e tenho autorização para usar
                </label>
                <p className="text-xs text-slate-500">PNG, WEBP ou JPG até 900 KB. O painel usa o arquivo como você mandou: não recorta, não recolore e não redesenha.</p>
                <BotaoEnviando texto={atual.escudoUrl ? 'Trocar escudo' : 'Enviar escudo'} enviando="Enviando…" className={botaoSecundario} />
              </form>
              {atual.atualizadoEm > 0 && <p className="mt-3 text-xs text-slate-400">Atualizada em {dataHora(atual.atualizadoEm)}.</p>}
            </div>
          )}
        </Cartao>
      )}

      {porGrupo.map(({ g, lista }) => (
        <Cartao key={g} titulo={GRUPOS[g]}>
          <ul className="divide-y divide-slate-100">
            {lista.map((e) => (
              <li key={e.slug}>
                <Link href={`/painel/conteudo/escolas?escola=${e.slug}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm hover:bg-slate-50">
                  <span className="font-medium text-slate-800">{e.nome}</span>
                  <span className="flex items-center gap-3">
                    <Cores e={e} />
                    <span className={e.coresConfirmadas ? 'text-xs text-emerald-700' : 'text-xs text-amber-700'}>{e.coresConfirmadas ? 'cores conferidas' : 'cores a confirmar'}</span>
                    <span className="text-xs text-slate-500">{e.escudoUrl ? (e.escudoAutorizado ? 'escudo ok' : 'escudo sem autorização') : 'sem escudo'}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Cartao>
      ))}
    </div>
  );
}
