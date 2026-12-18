// Enviar do celular (etapa 2): fotos, vídeos e entrevistas dos bastidores viram rascunho para aprovar.
// Por enquanto só na cópia de testes. Nada é publicado por esta tela.
import Link from 'next/link';
import { Aviso, Cartao } from '../../../../components/painel/ui';
import { Titulo, botaoSecundario } from '../../../../components/growth/partes';
import { exigirLogin } from '../../../../lib/painel/auth';
import { modoTeste } from '../../../../lib/automacao/config';
import { usoDosEnvios } from '../../../../lib/growth/envios';
import { ENVIO_MAX_ARQUIVOS, ENVIO_MAX_BYTES, ENVIO_TTL_DIAS, ENVIOS_TETO_BYTES } from '../../../../lib/growth/enviosLogica';
import { listarEscolas } from '../../../../lib/growth/escolas';
import { EnvioCelular } from './EnvioCelular';

export const dynamic = 'force-dynamic';

const mb = (b: number) => `${Math.round(b / 1024 / 1024).toLocaleString('pt-BR')} MB`;

export default async function Enviar() {
  await exigirLogin();
  const voltar = (
    <Link href="/painel/conteudo" className={botaoSecundario}>
      Voltar ao calendário
    </Link>
  );
  if (!modoTeste()) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Titulo titulo="Enviar do celular" acao={voltar} />
        <Aviso>O envio pelo celular ainda está só na cópia de testes.</Aviso>
      </div>
    );
  }
  const [uso, escolas] = await Promise.all([usoDosEnvios().catch(() => ({ bytes: 0, arquivos: 0 })), listarEscolas().catch(() => [])]);
  const livre = Math.max(0, ENVIOS_TETO_BYTES - uso.bytes);
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Titulo
        titulo="Enviar do celular"
        sub="Fotos, vídeos e entrevistas dos bastidores. Cada envio vira um rascunho; nada sai sem a sua aprovação, e restrito ou embargado fica travado."
        acao={voltar}
      />
      <Cartao titulo="Armazenamento grátis dos envios">
        <p className="text-sm text-slate-700">
          Usado {mb(uso.bytes)} de {mb(ENVIOS_TETO_BYTES)} ({uso.arquivos} arquivo{uso.arquivos === 1 ? '' : 's'}); livre {mb(livre)}. Até {ENVIO_MAX_ARQUIVOS} arquivos por envio, {mb(ENVIO_MAX_BYTES)} cada. Os arquivos apagam sozinhos em {ENVIO_TTL_DIAS} dias.
        </p>
      </Cartao>
      <EnvioCelular escolas={escolas.map((e) => e.nome)} livreBytes={livre} />
    </div>
  );
}
