// Nova peça do calendário editorial. Entra como rascunho.
import Link from 'next/link';
import { Aviso, Cartao } from '../../../../components/painel/ui';
import { EditorPeca } from '../../../../components/growth/conteudo';
import { Titulo } from '../../../../components/growth/partes';
import { exigirLogin } from '../../../../lib/painel/auth';
import { novaPecaAcao } from '../actions';

export const dynamic = 'force-dynamic';

export default async function NovaPeca({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  await exigirLogin();
  const sp = await searchParams;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href="/painel/conteudo" className="text-sm text-slate-500 hover:text-slate-800">← Calendário</Link>
      <Titulo titulo="Nova peça" sub="Entra como rascunho. Notícia, história e bastidor precisam de fonte; mídia de terceiros precisa de autorização." />
      {sp.erro && <Aviso tipo="erro">{sp.erro}</Aviso>}
      <Cartao>
        <EditorPeca acao={novaPecaAcao} textoBotao="Criar rascunho" />
      </Cartao>
    </div>
  );
}
