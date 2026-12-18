// Desenho das telas do feed (1080x1350) na identidade da Samba Vest, com next/og (sem custo).
// Recebe uma Tela já interpretada (telasLogica.ts) e devolve o PNG.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { TAMANHO_FEED, type Tela } from './telasLogica';

const COR = {
  fundo: '#0B1B34',
  fundo2: '#12284A',
  ouro: '#C9A227',
  ouroClaro: '#F0DFA8',
  creme: '#FAF7EF',
};

type Recursos = { fontes: { name: string; data: ArrayBuffer; weight: 600 | 700 | 900; style: 'normal' }[]; logo: string };
let recursos: Promise<Recursos> | null = null;

function carregar(): Promise<Recursos> {
  if (!recursos) {
    const base = join(process.cwd(), 'assets');
    const ler = async (arq: string) => {
      const b = await readFile(join(base, arq));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    };
    recursos = Promise.all([
      ler('fonts/InterDisplay-Black.otf'),
      ler('fonts/Inter-Bold.otf'),
      ler('fonts/Inter-SemiBold.otf'),
      readFile(join(base, 'logo-telas.png')),
    ]).then(([black, bold, semi, logo]) => ({
      fontes: [
        { name: 'Display', data: black, weight: 900, style: 'normal' },
        { name: 'Texto', data: bold, weight: 700, style: 'normal' },
        { name: 'Texto', data: semi, weight: 600, style: 'normal' },
      ],
      logo: `data:image/png;base64,${logo.toString('base64')}`,
    }));
    recursos.catch(() => {
      recursos = null;
    });
  }
  return recursos;
}

function tamanhoTitulo(texto: string, capa: boolean): number {
  const n = texto.length;
  if (capa) return n <= 28 ? 116 : n <= 56 ? 96 : 80;
  return n <= 28 ? 100 : n <= 56 ? 84 : 70;
}

function Marcador({ numero }: { numero?: string }) {
  if (numero) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 84,
          height: 84,
          borderRadius: 42,
          background: COR.ouro,
          color: COR.fundo,
          fontFamily: 'Display',
          fontSize: 40,
          flexShrink: 0,
        }}
      >
        {numero}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', width: 84, height: 84, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <div style={{ display: 'flex', width: 30, height: 30, background: COR.ouro, transform: 'rotate(45deg)' }} />
    </div>
  );
}

function Corpo({ tela, capa }: { tela: Tela; capa: boolean }) {
  if (tela.itens.length) {
    const muitos = tela.itens.length > 5;
    return (
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {tela.titulo ? (
          <div style={{ display: 'flex', fontFamily: 'Display', fontSize: tela.titulo.length > 24 ? 84 : 108, color: COR.ouro, lineHeight: 1.05, marginBottom: 64 }}>
            {tela.titulo}
          </div>
        ) : null}
        <div style={{ display: 'flex', flexDirection: 'column', gap: muitos ? 28 : 52 }}>
          {tela.itens.map((it, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
              <Marcador numero={it.numero} />
              <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                <div style={{ display: 'flex', fontFamily: 'Texto', fontWeight: 700, fontSize: muitos ? 48 : 64, color: COR.creme, lineHeight: 1.1 }}>
                  {it.nome}
                </div>
                {it.detalhe ? (
                  <div style={{ display: 'flex', fontFamily: 'Texto', fontWeight: 600, fontSize: muitos ? 36 : 44, color: COR.ouroClaro, lineHeight: 1.2, marginTop: 8 }}>
                    {it.detalhe}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {tela.chamada ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginBottom: 40 }}>
          <div style={{ display: 'flex', width: 72, height: 8, background: COR.ouro }} />
          <div style={{ display: 'flex', fontFamily: 'Texto', fontWeight: 700, fontSize: 44, color: COR.ouro, letterSpacing: 3, textTransform: 'uppercase' }}>
            {tela.chamada}
          </div>
        </div>
      ) : null}
      <div style={{ display: 'flex', fontFamily: 'Display', fontSize: tamanhoTitulo(tela.titulo, capa), color: COR.creme, lineHeight: 1.04 }}>
        {tela.titulo}
      </div>
      {tela.apoio ? (
        <div style={{ display: 'flex', fontFamily: 'Texto', fontWeight: 600, fontSize: 54, color: COR.ouroClaro, lineHeight: 1.2, marginTop: 48 }}>
          {tela.apoio}
        </div>
      ) : null}
    </div>
  );
}

export type OpcoesDesenho = { n: number; total: number; fonte?: string };

export async function desenharTela(tela: Tela, op: OpcoesDesenho): Promise<ImageResponse> {
  const { fontes, logo } = await carregar();
  const capa = op.n === 1 && op.total > 1;
  const ultima = op.total > 1 && op.n === op.total;
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: `linear-gradient(160deg, ${COR.fundo2} 0%, ${COR.fundo} 55%)`,
          position: 'relative',
        }}
      >
        {/* Anéis decorativos no canto, como o selo da loja */}
        <div
          style={{
            position: 'absolute',
            right: -260,
            bottom: -260,
            width: 760,
            height: 760,
            borderRadius: 380,
            border: `14px solid ${COR.ouro}`,
            opacity: 0.13,
            display: 'flex',
          }}
        />
        <div
          style={{
            position: 'absolute',
            right: -170,
            bottom: -170,
            width: 580,
            height: 580,
            borderRadius: 290,
            border: `6px solid ${COR.ouro}`,
            opacity: 0.13,
            display: 'flex',
          }}
        />
        <div style={{ display: 'flex', width: '100%', height: 16, background: COR.ouro }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '56px 88px 0' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} width={300} height={141} alt="" />
          {op.total > 1 ? (
            <div style={{ display: 'flex', fontFamily: 'Texto', fontWeight: 700, fontSize: 34, color: COR.ouroClaro, opacity: 0.85 }}>
              {`${op.n}/${op.total}`}
            </div>
          ) : null}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1, padding: '0 88px' }}>
          <Corpo tela={tela} capa={capa} />
          {capa ? (
            <div style={{ display: 'flex', fontFamily: 'Texto', fontWeight: 700, fontSize: 40, color: COR.ouro, marginTop: 64 }}>
              Arrasta para o lado →
            </div>
          ) : null}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', padding: '0 88px 64px', gap: 40 }}>
          <div style={{ display: 'flex', fontFamily: 'Texto', fontWeight: 600, fontSize: 28, color: COR.ouroClaro, opacity: 0.8, maxWidth: 640 }}>
            {op.fonte ?? ''}
          </div>
          <div style={{ display: 'flex', fontFamily: 'Texto', fontWeight: 700, fontSize: 30, color: COR.ouro }}>
            {ultima ? 'Segue a @sambavest' : 'sambavest.com'}
          </div>
        </div>
      </div>
    ),
    {
      width: TAMANHO_FEED.largura,
      height: TAMANHO_FEED.altura,
      fonts: fontes,
      headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=604800, immutable' },
    },
  );
}
