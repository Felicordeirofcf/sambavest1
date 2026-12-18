// Envio direto do celular para o Vercel Blob (bastidores e entrevistas).
// Aqui só se gera a autorização de envio: precisa estar logado no painel, e por enquanto só na cópia de testes.
// O rascunho é criado depois, pela ação "registrar envio" da página, porque a cópia de testes é protegida
// e o aviso de "envio concluído" da Vercel não chegaria nela.
import { NextResponse } from 'next/server';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { logado } from '@/lib/painel/auth';
import { modoTeste } from '@/lib/automacao/config';
import { cabeMaisUm } from '@/lib/growth/envios';
import { caminhoDeEnvio, ENVIO_MAX_BYTES, ENVIO_TTL_DIAS, TIPOS_ENVIO } from '@/lib/growth/enviosLogica';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as HandleUploadBody | null;
  if (!body) return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 });
  try {
    const r = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        if (!(await logado())) throw new Error('Entre no painel para enviar.');
        if (!modoTeste()) throw new Error('O envio pelo celular ainda está só na cópia de testes.');
        const c = caminhoDeEnvio(pathname, true);
        if ('erro' in c) throw new Error(c.erro);
        const bytes = Number(JSON.parse(clientPayload || '{}').bytes) || ENVIO_MAX_BYTES;
        const teto = await cabeMaisUm(Math.min(bytes, ENVIO_MAX_BYTES));
        if ('erro' in teto) throw new Error(teto.erro);
        return {
          allowedContentTypes: Object.keys(TIPOS_ENVIO),
          maximumSizeInBytes: ENVIO_MAX_BYTES,
          addRandomSuffix: true,
          ttlDays: ENVIO_TTL_DIAS,
          validUntil: Date.now() + 60 * 60 * 1000,
        };
      },
    });
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
