// Nova peça do calendário editorial. Entra como rascunho.
// "Sugerir com IA" preenche o formulário (?sugestao=<id>); o dono revisa e cria o rascunho.
import Link from 'next/link';
import { Aviso, Cartao } from '../../../../components/painel/ui';
import { EditorPeca } from '../../../../components/growth/conteudo';
import { SugerirIA } from '../../../../components/growth/SugerirIA';
import { Titulo } from '../../../../components/growth/partes';
import { exigirLogin } from '../../../../lib/painel/auth';
import { iaSugestaoDisponivel, lerSugestao } from '../../../../lib/growth/sugerirIA';
import { novaPecaAcao, sugerirPecaAcao } from '../actions';

export const dynamic = 'force-dynamic';
// A sugestão da IA leva alguns segundos (mais com a busca na web); a ação roda nesta página.
export const maxDuration = 120;

export default async function NovaPeca({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string; sugestao?: string }> }) {
  await exigirLogin();
  const sp = await searchParams;
  const sugestao = sp.sugestao ? await lerSugestao(sp.sugestao) : null;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href="/painel/conteudo" className="text-sm text-slate-500 hover:text-slate-800">← Calendário</Link>
      <Titulo titulo="Nova peça" sub="Entra como rascunho. Notícia, história e bastidor precisam de fonte; mídia de terceiros precisa de autorização." />
      {sp.erro && <Aviso tipo="erro">{sp.erro}</Aviso>}
      {sp.ok && sugestao && <Aviso tipo="ok">{sp.ok}</Aviso>}
      {sp.sugestao && !sugestao && <Aviso tipo="erro">Essa sugestão expirou (vale 1 dia). Peça outra.</Aviso>}
      <SugerirIA acao={sugerirPecaAcao} disponivel={iaSugestaoDisponivel()} aberto={!sugestao} />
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
      <Cartao>
        <EditorPeca key={sp.sugestao || 'vazio'} inicial={sugestao?.valores} acao={novaPecaAcao} textoBotao="Criar rascunho" />
      </Cartao>
    </div>
  );
}
