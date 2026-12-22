import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularCombo, ehAntiga, ehCamisa, economiaCombo, PRECO_COMBO_ANTIGA, PRECO_COMBO_PAR, vagasCombo } from '../lib/combo.ts';

const nova = (q = 1) => ({ name: 'CAMISA BEIJA-FLOR ENREDO 2027- ZENEIDA', price: 149.9, quantity: q });
const antiga = (q = 1, ano = 2025) => ({ name: `CAMISA VIRADOURO ENREDO ${ano} - MALUNGUINHO`, price: 149.9, quantity: q });
const retro = (q = 1) => ({ name: 'CAMISA RETRO 80 ANOS', price: 149.9, quantity: q });
const perfume = (q = 1) => ({ name: 'PERFUME OFICIAL GRANDE RIO - DESODORANTE COLÔNIA 100ML', price: 69.9, quantity: q });

const total = (itens: { name: string; price: number; quantity: number }[]) => {
  const linhas = calcularCombo(itens);
  return Math.round(itens.reduce((s, it, i) => s + linhas[i].unidades * linhas[i].preco + (it.quantity - linhas[i].unidades) * it.price, 0) * 100) / 100;
};

test('2027 + enredo antigo saem por R$ 199,90 as duas', () => {
  assert.equal(PRECO_COMBO_ANTIGA, 50);
  assert.equal(total([nova(), antiga()]), PRECO_COMBO_PAR);
});

test('antiga vale para 2026, 2025, 2024, 2023...; Retrô e 2027 não são antigas', () => {
  for (const ano of [2026, 2025, 2024, 2023, 2019]) assert.equal(ehAntiga(antiga(1, ano)), true, String(ano));
  assert.equal(ehAntiga(retro()), false);
  assert.equal(ehAntiga(nova()), false);
  assert.equal(ehAntiga(perfume()), false);
});

test('Retrô com 2027 não vira combo', () => {
  assert.equal(total([nova(), retro()]), 299.8);
});

test('uma antiga por camisa 2027: a segunda antiga paga cheio', () => {
  assert.equal(total([nova(), antiga(2)]), 349.8);
  assert.equal(total([nova(2), antiga(2)]), 399.8);
});

test('perfume a R$ 29,90 com qualquer camisa, um por camisa', () => {
  assert.equal(total([retro(), perfume()]), 179.8);
  assert.equal(total([antiga(), perfume()]), 179.8);
  assert.equal(total([nova(), perfume(2)]), 249.7);
  assert.equal(total([perfume()]), 69.9);
});

test('combo e perfume no mesmo pedido', () => {
  assert.equal(total([nova(), antiga(), perfume(2)]), 259.7);
  assert.equal(Math.round(economiaCombo([nova(), antiga(), perfume()]) * 100) / 100, 139.9);
});

test('vagas livres por tipo', () => {
  assert.deepEqual(vagasCombo([nova()]), { antiga: 1, perfume: 1 });
  assert.deepEqual(vagasCombo([nova(), antiga()]), { antiga: 0, perfume: 2 });
  assert.deepEqual(vagasCombo([retro(), perfume()]), { antiga: 0, perfume: 0 });
  assert.equal(ehCamisa(perfume()), false);
});
