import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoVendidas, nomeCurto, avaliacoesDoWoo, notaMedia } from '../lib/provaSocial.ts';

test('textoVendidas só aparece com 10 ou mais e arredonda para baixo', () => {
  assert.equal(textoVendidas(0), null);
  assert.equal(textoVendidas('9'), null);
  assert.equal(textoVendidas(undefined), null);
  assert.equal(textoVendidas('abc'), null);
  assert.equal(textoVendidas(10), 'Mais de 10 vendidas');
  assert.equal(textoVendidas('29'), 'Mais de 20 vendidas');
  assert.equal(textoVendidas(99), 'Mais de 90 vendidas');
  assert.equal(textoVendidas(150), 'Mais de 100 vendidas');
  assert.equal(textoVendidas(1234), 'Mais de 1.200 vendidas');
});

test('nomeCurto mostra só primeiro nome e inicial', () => {
  assert.equal(nomeCurto('maria da silva'), 'Maria S.');
  assert.equal(nomeCurto('João'), 'João');
  assert.equal(nomeCurto(''), 'Cliente');
});

test('avaliacoesDoWoo filtra não aprovadas, sem texto e sem nota', () => {
  const r = avaliacoesDoWoo([
    { id: 1, reviewer: 'Ana Paula Souza', rating: 5, review: '<p>Linda &amp; veste bem</p>', status: 'approved', verified: true, date_created: '2026-12-10T10:00:00' },
    { id: 2, reviewer: 'X', rating: 5, review: 'spam', status: 'hold' },
    { id: 3, reviewer: 'Y', rating: 4, review: '   ', status: 'approved' },
    { id: 4, reviewer: 'Z', rating: 0, review: 'sem nota', status: 'approved' },
  ]);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0], { id: 1, nome: 'Ana S.', nota: 5, texto: 'Linda & veste bem', data: '2026-12-10T10:00:00', compraConfirmada: true });
  assert.deepEqual(avaliacoesDoWoo(null), []);
});

test('notaMedia', () => {
  assert.equal(notaMedia('4.83', 6), '4,8');
  assert.equal(notaMedia('0', 0), null);
  assert.equal(notaMedia('5', 0), null);
});
