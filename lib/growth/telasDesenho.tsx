// Desenho das telas do feed (1080x1350) na identidade da Samba Vest, com next/og (sem custo).
// Recebe uma Tela já interpretada (telasLogica.ts) e devolve o PNG.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { TAMANHO_FEED, TAMANHO_STORY, type Adesivo, type Tela } from './telasLogica';
import { corDestaque, type Identidade } from './escolasLogica';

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

/** identidade: nome e cores da escola (biblioteca); o escudo só aparece se ele subiu e marcou autorização. */
export type OpcoesDesenho = { n: number; total: number; fonte?: string; identidade?: Identidade };

export async function desenharTela(tela: Tela, op: OpcoesDesenho): Promise<ImageResponse> {
  const { fontes, logo } = await carregar();
  const capa = op.n === 1 && op.total > 1;
  const ultima = op.total > 1 && op.n === op.total;
  const id = op.identidade;
  const destaque = (id && corDestaque(id.cores)) || COR.ouro;
  const faixa = id && id.cores.length > 1 ? `linear-gradient(90deg, ${id.cores.map((h, i) => `${h} ${Math.round((i / id.cores.length) * 100)}%, ${h} ${Math.round(((i + 1) / id.cores.length) * 100)}%`).join(', ')})` : destaque;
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
            border: `14px solid ${destaque}`,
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
            border: `6px solid ${destaque}`,
            opacity: 0.13,
            display: 'flex',
          }}
        />
        <div style={{ display: 'flex', width: '100%', height: 16, background: faixa }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '56px 88px 0' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} width={300} height={141} alt="" />
          {id ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              {id.escudoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={id.escudoUrl} height={120} alt="" style={{ objectFit: 'contain' }} />
              ) : null}
              <div style={{ display: 'flex', borderRadius: 999, padding: '10px 26px', background: destaque, fontFamily: 'Texto', fontWeight: 700, fontSize: 30, color: '#FFFFFF' }}>
                {id.nome}
              </div>
            </div>
          ) : op.total > 1 ? (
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

// ---------- Stories (1080x1920): só prévia no painel, não vão para a Meta ----------
//
// O Instagram cobre o topo (~250px) e a base (~340px) com a barra e a caixa de resposta, então o
// conteúdo fica entre essas faixas. Enquete, caixinha e link são adesivos do próprio Instagram:
// a prévia desenha onde eles entram, com um aviso de que se põem na hora de postar.

const NOME_ADESIVO: Record<Adesivo['tipo'], string> = {
  enquete: 'Enquete',
  pergunta: 'Caixinha',
  quiz: 'Quiz',
  link: 'Link',
  contagem: 'Contagem regressiva',
  slider: 'Barra de emoji',
};

function tamanhoTituloStory(texto: string): number {
  const n = texto.length;
  return n <= 24 ? 128 : n <= 48 ? 104 : n <= 80 ? 86 : 72;
}

function AdesivoStory({ adesivo }: { adesivo: Adesivo }) {
  const branco = '#FFFFFF';
  const cinza = '#6B7280';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 72 }}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: 760,
          background: branco,
          borderRadius: 40,
          padding: '40px 44px',
          boxShadow: '0 20px 60px rgba(0,0,0,0.35)',
        }}
      >
        {adesivo.texto ? (
          <div style={{ display: 'flex', justifyContent: 'center', textAlign: 'center', fontFamily: 'Texto', fontWeight: 700, fontSize: 46, color: '#111827', lineHeight: 1.2 }}>
            {adesivo.texto}
          </div>
        ) : null}
        {adesivo.opcoes.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginTop: adesivo.texto ? 32 : 0 }}>
            {adesivo.opcoes.map((o, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  border: '3px solid #E5E7EB',
                  borderRadius: 24,
                  padding: '22px 24px',
                  fontFamily: 'Texto',
                  fontWeight: 700,
                  fontSize: 40,
                  color: '#2563EB',
                }}
              >
                {o}
              </div>
            ))}
          </div>
        ) : adesivo.tipo === 'pergunta' ? (
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 28, background: '#F3F4F6', borderRadius: 24, padding: '26px 24px', fontFamily: 'Texto', fontWeight: 600, fontSize: 36, color: cinza }}>
            Escreva aqui…
          </div>
        ) : null}
      </div>
      <div
        style={{
          display: 'flex',
          marginTop: 28,
          border: `3px dashed ${COR.ouroClaro}`,
          borderRadius: 20,
          padding: '14px 26px',
          fontFamily: 'Texto',
          fontWeight: 600,
          fontSize: 30,
          color: COR.ouroClaro,
        }}
      >
        {`${NOME_ADESIVO[adesivo.tipo]} do Instagram: pôr na hora de postar`}
      </div>
    </div>
  );
}

export async function desenharStory(tela: Tela, op: { fonte?: string; ultima: boolean }): Promise<ImageResponse> {
  const { fontes, logo } = await carregar();
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: `linear-gradient(170deg, ${COR.fundo2} 0%, ${COR.fundo} 60%)`,
          position: 'relative',
        }}
      >
        <div style={{ position: 'absolute', right: -300, bottom: 120, width: 820, height: 820, borderRadius: 410, border: `14px solid ${COR.ouro}`, opacity: 0.12, display: 'flex' }} />
        <div style={{ position: 'absolute', right: -200, bottom: 220, width: 620, height: 620, borderRadius: 310, border: `6px solid ${COR.ouro}`, opacity: 0.12, display: 'flex' }} />

        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 250 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} width={280} height={132} alt="" />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1, padding: '0 96px' }}>
          {tela.chamada ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginBottom: 40 }}>
              <div style={{ display: 'flex', width: 72, height: 8, background: COR.ouro }} />
              <div style={{ display: 'flex', fontFamily: 'Texto', fontWeight: 700, fontSize: 46, color: COR.ouro, letterSpacing: 3, textTransform: 'uppercase' }}>
                {tela.chamada}
              </div>
            </div>
          ) : null}
          {tela.titulo ? (
            <div style={{ display: 'flex', fontFamily: 'Display', fontSize: tamanhoTituloStory(tela.titulo), color: COR.creme, lineHeight: 1.05 }}>
              {tela.titulo}
            </div>
          ) : null}
          {tela.apoio ? (
            <div style={{ display: 'flex', fontFamily: 'Texto', fontWeight: 600, fontSize: tela.apoio.length > 90 ? 44 : 54, color: COR.ouroClaro, lineHeight: 1.25, marginTop: 48 }}>
              {tela.apoio}
            </div>
          ) : null}
          {tela.adesivo ? <AdesivoStory adesivo={tela.adesivo} /> : null}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', padding: '0 96px 360px', gap: 40 }}>
          <div style={{ display: 'flex', fontFamily: 'Texto', fontWeight: 600, fontSize: 28, color: COR.ouroClaro, opacity: 0.8, maxWidth: 600 }}>
            {op.fonte ?? ''}
          </div>
          <div style={{ display: 'flex', fontFamily: 'Texto', fontWeight: 700, fontSize: 32, color: COR.ouro }}>
            {op.ultima ? 'Segue a @sambavest' : 'sambavest.com'}
          </div>
        </div>
      </div>
    ),
    {
      width: TAMANHO_STORY.largura,
      height: TAMANHO_STORY.altura,
      fonts: fontes,
      headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=604800, immutable' },
    },
  );
}
