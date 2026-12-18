import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretarTela, planejarTelas, textoFonte, geraTelas } from '../lib/growth/telasLogica.ts';
import { assinarTela, conferirTela, caminhoTela } from '../lib/growth/midiaAssinatura.ts';

test('linha com dia e escolas vira título e lista', () => {
  const t = interpretarTela('Domingo 7/2: União de Maricá (Darcy Ribeiro) · Beija-Flor (Zeneida, a pajé do Marajó) · Tuiuti (Tia Ciata)');
  assert.equal(t.titulo, 'Domingo 7/2');
  assert.equal(t.itens.length, 3);
  assert.deepEqual(t.itens[1], { numero: undefined, nome: 'Beija-Flor', detalhe: 'Zeneida, a pajé do Marajó' });
});

test('itens numerados guardam o número', () => {
  const t = interpretarTela('Segunda 8/2: 5 Mocidade · 6 Unidos da Tijuca');
  assert.deepEqual(t.itens[0], { numero: '5', nome: 'Mocidade' });
});

test('chamada e título, com maiúscula no começo', () => {
  const t = interpretarTela('Carnaval 2027: os 12 enredos do Grupo Especial em 1 frase');
  assert.equal(t.chamada, 'Carnaval 2027');
  assert.equal(t.titulo, 'Os 12 enredos do Grupo Especial em 1 frase');
  assert.equal(t.itens.length, 0);
});

test('pergunta e convite viram título e apoio', () => {
  const t = interpretarTela('Qual enredo você quer ver na avenida? Salva para não esquecer');
  assert.equal(t.titulo, 'Qual enredo você quer ver na avenida?');
  assert.equal(t.apoio, 'Salva para não esquecer');
  assert.equal(t.chamada, undefined);
});

test('"Card com..." não aparece na imagem: entra o título da peça', () => {
  const t = interpretarTela('Card com as 4 datas: 23/1 (Maricá, 20h) · 24/1 (Vila Isabel, 19h)', 'Card: salve o calendário dos ensaios');
  assert.equal(t.titulo, 'Salve o calendário dos ensaios');
  assert.equal(t.itens[0].nome, '23/1');
});

test('planejarTelas cobre carrossel e post, não reel', () => {
  const base = { titulo: 'x', fontes: [{ nome: 'Brasil de Fato (enredos e dias de desfile)', data: '14/12/2026' }] };
  assert.equal(planejarTelas({ ...base, formato: 'carrossel', telas: ['a', 'b'] }).telas.length, 2);
  assert.equal(planejarTelas({ ...base, formato: 'carrossel', telas: ['a'] }).telas.length, 0);
  assert.equal(planejarTelas({ ...base, formato: 'post', telas: ['a', 'b'] }).telas.length, 1);
  assert.ok(planejarTelas({ ...base, formato: 'reel', telas: ['a', 'b'] }).motivo);
  assert.equal(planejarTelas({ ...base, formato: 'carrossel', telas: Array(12).fill('a') }).telas.length, 10);
  assert.equal(geraTelas('stories'), false);
});

test('fonte sem a observação entre parênteses', () => {
  assert.equal(textoFonte([{ nome: 'Brasil de Fato (enredos e dias de desfile)', data: '14/12/2026' }]), 'Fonte: Brasil de Fato, 14/12/2026');
  assert.equal(textoFonte([]), undefined);
});

test('assinatura amarra peça, tela e edição', () => {
  const s = assinarTela('segredo', 'abc', 1, 100);
  assert.ok(conferirTela('segredo', 'abc', 1, 100, s));
  assert.ok(!conferirTela('segredo', 'abc', 2, 100, s));
  assert.ok(!conferirTela('segredo', 'abc', 1, 101, s));
  assert.ok(!conferirTela('outro', 'abc', 1, 100, s));
  assert.ok(!conferirTela('segredo', 'abc', 1, 100, 'curta'));
  assert.match(caminhoTela('segredo', 'abc', 3, 100), /^\/api\/midia\/conteudo\/abc\/3\?t=100&s=[a-f0-9]{32}$/);
});
