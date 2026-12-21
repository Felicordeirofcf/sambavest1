import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarConteudo, pendenciasParaRevisao, validarNovo } from '../lib/growth/conteudoLogica.ts';
import { entraNoAutomatico } from '../lib/growth/autoPublicarLogica.ts';
import { pecaDoMotor, validarEnvio, type EnvioMotor } from '../lib/growth/motorVideoLogica.ts';

const AGORA = Date.UTC(2026, 11, 21, 15);
const BLOB = 'https://abc123.public.blob.vercel-storage.com/motor/yt-dezembro-2027-Xy9.mp4';
const foto = (n: number) => ({
  titulo: `Desfile ${n}`,
  autor: `Autor ${n}`,
  licenca: n % 2 ? 'CC BY-SA 4.0' : 'CC BY 2.0',
  licencaUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  paginaUrl: `https://commons.wikimedia.org/wiki/File:Desfile_${n}.jpg`,
});
const envio = (extra: Record<string, unknown> = {}) => ({
  tipo: 'youtube',
  jobId: 'yt-dezembro-2027',
  qc: 'pass',
  modelo: 'fotos',
  titulo: 'Rio Carnaval 2027: o que rolou em dezembro',
  legenda: 'Álbum, dinheiro para os desfiles, jurados e datas.\n\n0:00 Abertura\n0:10 O álbum de 2027',
  hashtags: ['#carnaval'],
  roteiro: ['0:00 Abertura', '0:10 O álbum de 2027', '0:31 Dinheiro para os desfiles'],
  videoUrl: BLOB,
  duracaoSeg: 120,
  largura: 1920,
  altura: 1080,
  fontes: [foto(1), foto(2), foto(3)],
  pendencias: [],
  ...extra,
});

test('YouTube: aceita vídeo deitado de 2 min com várias fontes', () => {
  const e = validarEnvio(envio());
  assert.ok(!('erro' in e), 'erro' in e ? e.erro : '');
  const ok = e as EnvioMotor;
  assert.equal(ok.tipo, 'youtube');
  assert.equal(ok.fontes.length, 3);
});

test('YouTube: recusa vídeo em pé, curto demais, longo demais e fonte NC', () => {
  assert.match((validarEnvio(envio({ largura: 1080, altura: 1920 })) as { erro: string }).erro, /16:9/);
  assert.match((validarEnvio(envio({ duracaoSeg: 45 })) as { erro: string }).erro, /minutos/);
  assert.match((validarEnvio(envio({ duracaoSeg: 3700 })) as { erro: string }).erro, /minutos/);
  assert.match((validarEnvio(envio({ fontes: [foto(1), { ...foto(2), licenca: 'CC BY-NC 4.0' }] })) as { erro: string }).erro, /Licença não aceita/);
});

test('Reel continua igual: sem tipo, 2 min deitado é recusado', () => {
  const r = validarEnvio({ ...envio(), tipo: undefined, fonte: foto(1), fontes: undefined });
  assert.ok('erro' in r);
});

test('YouTube: vira peça só do YouTube, com créditos, que nunca publica sozinha', () => {
  const e = validarEnvio(envio()) as EnvioMotor;
  const n = pecaDoMotor(e, AGORA + 86_400_000);
  assert.equal(n.formato, 'youtube');
  assert.deepEqual(n.plataformas, ['youtube']);
  assert.match(n.legenda!, /Créditos das imagens:\n- Autor 1/);
  assert.ok(n.legenda!.length <= 5000);
  assert.ok(n.revisao!.some((x) => /YouTube Studio/.test(x)));
  const c = criarConteudo(n, 'yt1', AGORA);
  assert.equal(entraNoAutomatico(c), false);
  assert.deepEqual(pendenciasParaRevisao(c, AGORA), []);
});

test('formato e plataforma do YouTube só andam juntos', () => {
  const base = { titulo: 'Vídeo', pilar: 'noticia' as const };
  assert.match(validarNovo({ ...base, formato: 'youtube', plataformas: ['instagram'] }) || '', /só para o YouTube/);
  assert.match(validarNovo({ ...base, formato: 'reel', plataformas: ['youtube'] }) || '', /só peças do formato/);
  assert.equal(validarNovo({ ...base, formato: 'youtube', plataformas: ['youtube'] }), null);
});

test('YouTube sem vídeo não vai para aprovação', () => {
  const c = criarConteudo({ titulo: 'Vídeo', formato: 'youtube', plataformas: ['youtube'], pilar: 'noticia', legenda: 'Descrição', quando: AGORA + 86_400_000 }, 'yt2', AGORA);
  assert.ok(pendenciasParaRevisao(c, AGORA).some((p) => /Falta o vídeo/.test(p)));
});
