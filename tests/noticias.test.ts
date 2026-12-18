import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conferirNoticia, cobertasDe, cortarNaFrase, custoDaRodada, ignoradasConferidas, chaveDaNoticia, dataDaMateria, msDaIdade, siteAceito, montarMensagemNoticias, type NoticiaIA } from '../lib/growth/noticiasLogica.ts';
import { ESCOLAS_INICIAIS } from '../lib/growth/escolasLogica.ts';

const agora = Date.parse('2026-12-18T14:00:00-03:00');
const escolas = ESCOLAS_INICIAIS.map((e) => ({ ...e, atualizadoEm: 0 }));
const url = 'https://g1.globo.com/rj/rio-de-janeiro/carnaval/2027/noticia/2026/12/17/ensaio-tecnico.ghtml';
const base: NoticiaIA = {
  titulo: 'Calendário dos ensaios técnicos',
  url,
  veiculo: 'G1',
  publicada_em: '2026-12-17',
  escola: 'Grande Rio',
  fatos: ['A LIESA divulgou o calendário dos ensaios técnicos.'],
  legenda: 'Saiu o calendário dos ensaios técnicos!',
  hashtags: ['#Carnaval2027', 'SambaVest'],
  roteiro: ['Gancho', 'Fato 1', 'Fato 2', 'Fonte: G1'],
  telas: ['Ensaios técnicos: saiu o calendário'],
  horario: '2026-12-18T18:30',
  avisos: [],
};
const ctx = (extra = {}) => ({ agora, paginas: [{ url, idade: '1 day ago' }], jaCobertas: new Set<string>(), escolas, ...extra });

test('notícia conferida vira rascunho de reel com fonte, vídeo de texto com trilha e escola reconhecida', () => {
  const r = conferirNoticia(base, ctx());
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.peca.formato, 'reel');
  assert.equal(r.peca.pilar, 'noticia');
  assert.equal(r.peca.producao?.modalidade, 'noticia');
  assert.equal(r.peca.producao?.audio, 'texto_trilha');
  assert.equal(r.peca.fontes?.[0].url, url);
  assert.match(r.peca.legenda!, /Fonte: G1, 17\/12\/2026\./);
  assert.equal(r.peca.chave, chaveDaNoticia(url));
  assert.ok(r.peca.titulo.startsWith('[Auto]'));
  assert.match(r.peca.escola!, /Grande Rio/);
  assert.equal(r.peca.midias?.[0].direitos, 'propria');
  assert.equal(r.avisos.length, 0);
});

test('descarta link que não veio da busca, site fora da lista, matéria velha e repetida', () => {
  assert.equal(conferirNoticia(base, ctx({ paginas: [] })).ok, false);
  const fora = conferirNoticia({ ...base, url: 'https://blogqualquer.com/x' }, ctx({ paginas: [{ url: 'https://blogqualquer.com/x' }] }));
  assert.ok(!fora.ok && /fora da lista/.test(fora.motivo));
  const velha = conferirNoticia({ ...base, publicada_em: '2026-12-10' }, ctx());
  assert.ok(!velha.ok && /mais de 48 horas/.test(velha.motivo));
  const semData = conferirNoticia({ ...base, publicada_em: 'ontem' }, ctx());
  assert.ok(!semData.ok);
  const repetida = conferirNoticia(base, ctx({ jaCobertas: new Set([chaveDaNoticia(url)]) }));
  assert.ok(!repetida.ok && /já virou/.test(repetida.motivo));
  const antiga = conferirNoticia(base, ctx({ paginas: [{ url, idade: '2 weeks ago' }] }));
  assert.ok(!antiga.ok);
});

test('sem idade do buscador a peça passa, mas avisa para conferir a data', () => {
  const r = conferirNoticia(base, ctx({ paginas: [{ url }] }));
  assert.ok(r.ok && r.avisos.some((a) => /confira na página/.test(a)));
});

test('apoio: site aceito, datas e notícias já cobertas', () => {
  assert.ok(siteAceito('https://www.diariodorio.com/carnaval/x'));
  assert.ok(!siteAceito('http://g1.globo.com/x'));
  assert.ok(!siteAceito('https://g1.globo.com.falso.net/x'));
  assert.equal(dataDaMateria('2026-12-17'), Date.parse('2026-12-17T12:00:00-03:00'));
  assert.equal(msDaIdade('3 hours ago', agora), agora - 3 * 3_600_000);
  assert.ok(msDaIdade('December 17, 2026', agora));
  const cob = cobertasDe([{ chave: 'noticia:abc', fontes: [{ nome: 'G1', url: url + '/' }] } as never]);
  assert.ok(cob.has('noticia:abc'));
  assert.ok(conferirNoticia(base, ctx({ jaCobertas: cob })).ok === false);
  assert.match(montarMensagemNoticias(agora, []), /sites_aceitos/);
});

test('motivo longo é cortado no fim de uma frase, nunca no meio da palavra', () => {
  const t = 'Nas buscas não apareceu matéria nova. A única matéria recente fala dos ensaios técnicos da Série Ouro e da ordem dos desfiles.';
  assert.equal(cortarNaFrase(t, 60), 'Nas buscas não apareceu matéria nova.');
  const semPonto = 'palavra '.repeat(20);
  const r = cortarNaFrase(semPonto, 30);
  assert.ok(r.endsWith('…'));
  assert.ok(!/palav…$/.test(r));
  assert.equal(cortarNaFrase('curto.', 600), 'curto.');
});

test('custo da busca de 18/12: 30.530 tokens lidos, 649 escritos e 4 buscas no Opus 5.5 dá cerca de US$ 0,18', () => {
  const c = custoDaRodada({ modelo: 'claude-opus-5-5', tokens: { entrada: 30530, saida: 649 }, buscas: 4 });
  assert.ok(c !== undefined && Math.abs(c - 0.1751) < 0.001);
  assert.equal(custoDaRodada({ modelo: 'outro', tokens: { entrada: 1, saida: 1 }, buscas: 0 }), undefined);
});

test('matéria deixada de fora pela IA só ganha link se veio da busca e de site aceito', () => {
  const r = ignoradasConferidas(
    [
      { titulo: 'Ensaios técnicos', url, veiculo: 'G1', motivo: 'sem data' },
      { titulo: 'Outra', url: 'https://exemplo.com/x', veiculo: 'X', motivo: 'fora' },
    ],
    [{ url }]
  );
  assert.equal(r[0].url, url);
  assert.equal(r[1].url, undefined);
});
