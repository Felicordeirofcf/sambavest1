// Envios do celular (bastidores e entrevistas): o arquivo vai direto do celular para o Vercel Blob
// (plano grátis, pasta própria, apaga sozinho em 30 dias) e o painel só registra a peça como rascunho.
import { list } from '@vercel/blob';
import { modoTeste } from '../automacao/config';
import { criarPecaUnica } from './conteudo';
import { cabeNoTeto, pastaDeEnvios, pecaDoEnvio, urlDeEnvio, type FormEnvio } from './enviosLogica';

/** Quanto as pastas de envios (produção e cópia de testes, que dividem o mesmo Blob grátis) ocupam hoje. */
export async function usoDosEnvios(): Promise<{ bytes: number; arquivos: number }> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return { bytes: 0, arquivos: 0 };
  let bytes = 0;
  let arquivos = 0;
  for (const pasta of [pastaDeEnvios(false), pastaDeEnvios(true)]) {
    let cursor: string | undefined;
    do {
      const r = await list({ prefix: `${pasta}/`, cursor, limit: 1000 });
      for (const b of r.blobs) {
        bytes += b.size;
        arquivos++;
      }
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
  }
  return { bytes, arquivos };
}

export async function cabeMaisUm(novoBytes: number) {
  const { bytes } = await usoDosEnvios();
  return cabeNoTeto(bytes, novoBytes);
}

/** Depois que os arquivos subiram: cria o rascunho (não repete se registrar de novo). */
export async function registrarEnvio(f: FormEnvio) {
  const teste = modoTeste();
  const nova = pecaDoEnvio(f, Date.now(), (u) => urlDeEnvio(u, teste));
  if ('erro' in nova) return { ok: false as const, erro: nova.erro };
  return criarPecaUnica(nova);
}
