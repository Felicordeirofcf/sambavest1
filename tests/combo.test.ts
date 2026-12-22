import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularCombo, ehAntiga, ehAtual, ehCamisa, economiaCombo, precoEscada, proximoDegrau, valorCombo, escadaAtiva, PRECO_COMBO_ANTIGA, PRECO_COMBO_PAR, vagasCombo } from '../lib/combo.ts';

const nova = (q = 1) => ({ name: 'CAMISA BEIJA-FLOR ENREDO 2027- ZENEIDA', price: 149.9, quantity: q });
const antiga = (q = 1, ano = 2025) => ({ name: `CAMISA VIRADOURO ENREDO ${ano} - MALUNGUINHO`, price: 149.9, quantity: q });
const retro = (q = 1) => ({ name: 'CAMISA RETRO 80 ANOS', price: 149.9, quantity: q });
const perfume = (q = 1) => ({ name: 'PERFUME OFICIAL GRANDE RIO - DESODORANTE COLÔNIA 100ML', price: 69.9, quantity: q });

type It = { name: string; price: number; quantity: number };
// Os testes antigos rodam sem a escada (como antes de 26/12); os da escada ligam explicitamente.
const total = (itens: It[], escada = false) => {
  const linhas = calcularCombo(itens, { escada });
  return Math.round(itens.reduce((s, it, i) => s + valorCombo(linhas[i]) + (it.quantity - linhas[i].unidades) * it.price, 0) * 100) / 100;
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

test('perfume a R$ 44,90 com qualquer camisa, um por camisa', () => {
  assert.equal(total([retro(), perfume()]), 194.8);
  assert.equal(total([antiga(), perfume()]), 194.8);
  assert.equal(total([nova(), perfume(2)]), 264.7);
  assert.equal(total([perfume()]), 69.9);
});

test('combo e perfume no mesmo pedido', () => {
  assert.equal(total([nova(), antiga(), perfume(2)]), 289.7);
  assert.equal(Math.round(economiaCombo([nova(), antiga(), perfume()], { escada: false }) * 100) / 100, 124.9);
});

test('vagas livres por tipo', () => {
  assert.deepEqual(vagasCombo([nova()], { escada: false }), { antiga: 1, perfume: 1 });
  assert.deepEqual(vagasCombo([nova(), antiga()], { escada: false }), { antiga: 0, perfume: 2 });
  assert.deepEqual(vagasCombo([retro(), perfume()], { escada: false }), { antiga: 0, perfume: 0 });
  assert.equal(ehCamisa(perfume()), false);
});

// ---- Escada das atuais (Felipe, 22/12/2026): 1 por 149,90, 2 por 249,90, 3 por 329,90 ----

test('preço da escada por quantidade', () => {
  assert.equal(precoEscada(1), 149.9);
  assert.equal(precoEscada(2), 249.9);
  assert.equal(precoEscada(3), 329.9);
  assert.equal(precoEscada(4), 479.8);
  assert.equal(precoEscada(5), 579.8);
  assert.equal(precoEscada(6), 659.8);
});

test('atuais = 2027 e Retrô; Clássica e perfume não', () => {
  assert.equal(ehAtual(nova()), true);
  assert.equal(ehAtual(retro()), true);
  assert.equal(ehAtual(antiga()), false);
  assert.equal(ehAtual(perfume()), false);
});

test('escada: 2 por 249,90 e 3 por 329,90, misturando 2027 e Retrô', () => {
  assert.equal(total([nova(2)], true), 249.9);
  assert.equal(total([nova(), retro()], true), 249.9);
  assert.equal(total([nova(2), retro()], true), 329.9);
  assert.equal(total([nova(), retro(), { ...nova(), name: 'CAMISA GRANDE RIO ENREDO 2027 - SANKOFA TABON' }], true), 329.9);
  assert.equal(total([nova(4)], true), 479.8);
});

test('escada: centavos fecham exatos em várias linhas', () => {
  const itens = [nova(), retro(), { ...nova(), name: 'CAMISA VIRADOURO ENREDO 2027 - GRIÔ' }];
  const linhas = calcularCombo(itens, { escada: true });
  const soma = Math.round(linhas.reduce((s, l) => s + valorCombo(l), 0) * 100) / 100;
  assert.equal(soma, 329.9);
  assert.ok(linhas.every((l) => l.tipo === 'escada' && l.unidades === 1));
});

test('escada não empilha com o combo Clássica: a 2027 que abre a Clássica paga cheio', () => {
  // 2027 + Clássica = 199,90; a outra 2027 sozinha 149,90.
  assert.equal(total([nova(2), antiga()], true), 349.8);
  // 3 de 2027 + 1 Clássica: 199,90 + escada de 2 (249,90).
  assert.equal(total([nova(3), antiga()], true), 449.8);
  assert.equal(total([nova(), antiga()], true), PRECO_COMBO_PAR);
});

test('escada com perfume', () => {
  assert.equal(total([nova(2), perfume()], true), 294.8);
});

test('escada não vale se sair mais cara que as camisas no preço delas', () => {
  const gr99 = { name: 'CAMISA GRANDE RIO ENREDO 2027 - SANKOFA TABON', price: 99, quantity: 3 };
  assert.equal(total([gr99], true), 297);
});

test('escada desligada antes de 26/12/2026, ligada a partir dele', () => {
  assert.equal(escadaAtiva(Date.parse('2026-12-25T23:59:00-03:00')), false);
  assert.equal(escadaAtiva(Date.parse('2026-12-26T00:00:00-03:00')), true);
  assert.equal(total([nova(2)], false), 299.8);
});

test('próximo degrau para o empurrão do checkout', () => {
  assert.deepEqual(proximoDegrau([nova()], { escada: true }), { naEscada: 1, proxima: 100 });
  assert.deepEqual(proximoDegrau([nova(2)], { escada: true }), { naEscada: 2, proxima: 80 });
  assert.equal(proximoDegrau([nova()], { escada: false }), null);
});
