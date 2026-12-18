import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avisos, criarConteudo, pendenciasParaRevisao } from '../lib/growth/conteudoLogica.ts';
import {
  caminhoDoVideo,
  creditoDaFonte,
  licencaLivre,
  pecaDoMotor,
  proximoHorarioReel,
  urlDoBlob,
  validarEnvio,
  VIDEO_MAX_BYTES,
  type EnvioMotor,
} from '../lib/growth/motorVideoLogica.ts';

const AGORA = Date.UTC(2026, 11, 18, 13);
const BLOB = 'https://abc123.public.blob.vercel-storage.com/motor/job-20261218-a1-Xy9.mp4';

const envio = (extra: Record<string, unknown> = {}) => ({
  jobId: 'job-20261218-a1',
  qc: 'pass',
  modelo: 'V3',
  titulo: 'Ensaio técnico na Sapucaí',
  legenda: 'Clima de ensaio técnico na Marquês de Sapucaí.',
  hashtags: ['#carnaval'],
  roteiro: ['Abertura com a bateria', 'Comissão de frente'],
  videoUrl: BLOB,
  duracaoSeg: 32,
  largura: 1080,
  altura: 1920,
  fonte: {
    titulo: 'Ensaio técnico 2025',
    autor: 'Fulano de Tal',
    licenca: 'CC BY-SA 4.0',
    licencaUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    paginaUrl: 'https://commons.wikimedia.org/wiki/File:Ensaio.webm',
  },
  pendencias: ['Logo oficial da escola na abertura', 'Áudio com bateria ao vivo'],
  ...extra,
});

test('licenças: aceita domínio público, CC0, CC BY e CC BY-SA; recusa NC e ND', () => {
  for (const l of ['CC0', 'Public domain', 'PD-self', 'CC BY 4.0', 'CC BY-SA 3.0', 'CC-BY-SA-4.0', 'cc by 2.0 br']) assert.ok(licencaLivre(l), l);
  for (const l of ['CC BY-NC 4.0', 'CC BY-ND 4.0', 'CC BY-NC-SA 4.0', 'All rights reserved', 'GFDL', '']) assert.ok(!licencaLivre(l), l);
});

test('só aceita mp4 na pasta motor/ do Blob público', () => {
  assert.ok(urlDoBlob(BLOB));
  assert.ok(!urlDoBlob('https://exemplo.com/motor/a.mp4'));
  assert.ok(!urlDoBlob('https://abc.public.blob.vercel-storage.com/outra/a.mp4'));
  assert.ok(!urlDoBlob('http://abc.public.blob.vercel-storage.com/motor/a.mp4'));
  assert.ok(!urlDoBlob('https://abc.public.blob.vercel-storage.com.mal.com/motor/a.mp4'));
});

test('token de envio: confere jobId e tamanho', () => {
  assert.deepEqual(caminhoDoVideo({ jobId: 'job-1', bytes: 14_000_000 }), { pathname: 'motor/job-1.mp4' });
  assert.ok('erro' in caminhoDoVideo({ jobId: '../x', bytes: 10 }));
  assert.ok('erro' in caminhoDoVideo({ jobId: 'job-1', bytes: VIDEO_MAX_BYTES + 1 }));
  assert.ok('erro' in caminhoDoVideo({ jobId: 'job-1' }));
});

test('envio válido passa; QC reprovado, pedido de publicação, licença NC, vídeo fora do Blob e formato errado são recusados', () => {
  assert.ok(!('erro' in validarEnvio(envio())));
  assert.ok('erro' in validarEnvio(envio({ qc: 'fail' })));
  assert.ok('erro' in validarEnvio(envio({ publicar: true })));
  assert.ok('erro' in validarEnvio(envio({ fonte: { ...envio().fonte, licenca: 'CC BY-NC 4.0' } })));
  assert.ok('erro' in validarEnvio(envio({ fonte: { ...envio().fonte, autor: '' } })));
  assert.ok('erro' in validarEnvio(envio({ videoUrl: 'https://exemplo.com/motor/a.mp4' })));
  assert.ok('erro' in validarEnvio(envio({ largura: 1920, altura: 1080 })));
  assert.ok('erro' in validarEnvio(envio({ duracaoSeg: 200 })));
  assert.ok('erro' in validarEnvio(envio({ roteiro: [] })));
});

test('crédito da licença vai na legenda; BY-SA avisa que a versão editada segue a mesma licença', () => {
  const e = validarEnvio(envio()) as EnvioMotor;
  const cred = creditoDaFonte(e.fonte);
  assert.match(cred, /Fulano de Tal/);
  assert.match(cred, /creativecommons\.org\/licenses\/by-sa\/4\.0/);
  assert.match(cred, /também é CC BY-SA 4\.0/);
  assert.doesNotMatch(creditoDaFonte({ ...e.fonte, licenca: 'CC0' }), /também é/);
});

test('próximo horário: a partir de amanhã, 18:30 em São Paulo, pulando dias que já têm reel', () => {
  const amanha = Date.parse('2026-12-19T18:30:00-03:00');
  assert.equal(proximoHorarioReel([], AGORA), amanha);
  assert.equal(proximoHorarioReel([amanha], AGORA), Date.parse('2026-12-20T18:30:00-03:00'));
});

test('peça do motor: Reel licenciado, com fonte, crédito e pontos para conferir; pode ir para aprovação', () => {
  const e = validarEnvio(envio()) as EnvioMotor;
  const quando = proximoHorarioReel([], AGORA);
  const c = criarConteudo(pecaDoMotor(e, quando), 'x1', AGORA);
  assert.equal(c.chave, 'motor:job-20261218-a1');
  assert.equal(c.formato, 'reel');
  assert.equal(c.midias[0].direitos, 'licenciada');
  assert.equal(c.midias[0].url, BLOB);
  assert.equal(c.fontes[0].url, 'https://commons.wikimedia.org/wiki/File:Ensaio.webm');
  assert.match(c.legenda, /Fulano de Tal/);
  assert.deepEqual(pendenciasParaRevisao(c, AGORA), []);
  const a = avisos(c);
  assert.ok(a.includes('Conferir: Logo oficial da escola na abertura'));
  assert.ok(a.some((x) => x.startsWith('Conferir: Assista com som')));
});
