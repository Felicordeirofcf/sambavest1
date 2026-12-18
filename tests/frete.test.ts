import { test } from 'node:test';
import assert from 'node:assert/strict';
import { faltaParaFreteGratis, ganhaFreteGratis, subtotalFreteGratis } from '../lib/shipping.ts';

test('duas Grande Rio de R$ 99 (R$ 198) ganham frete grátis', () => {
  assert.equal(ganhaFreteGratis(198, 2), true);
  assert.equal(faltaParaFreteGratis(198), 0);
});

test('abaixo de R$ 198 não ganha, e o perfume não conta para o mínimo', () => {
  assert.equal(ganhaFreteGratis(197.9, 2), false);
  const base = subtotalFreteGratis([
    { name: 'Camisa Grande Rio', price: 99, quantity: 1 },
    { name: 'Perfume Grande Rio', price: 99, quantity: 1 },
  ]);
  assert.equal(ganhaFreteGratis(base, 2), false);
});

test('camisa Retrô continua com frete grátis sozinha', () => {
  assert.equal(ganhaFreteGratis(150, 1, ['Camisa Retro 80 anos']), true);
});
