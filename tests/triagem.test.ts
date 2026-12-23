import { test } from 'node:test';
import assert from 'node:assert/strict';
import { triagemContatoNovo } from '../lib/automacao/triagem.ts';

test('contato novo sem palavra de compra agora é respondido pela IA', () => {
  assert.equal(triagemContatoNovo('Gostaria de mais informações, por favor', false).responder, true);
  assert.equal(triagemContatoNovo('Vocês entregam em Salvador?', false).responder, true);
});

test('golpe, propaganda e robô continuam sem resposta', () => {
  assert.equal(triagemContatoNovo('Temos uma proposta comercial de marketing digital para sua empresa', false).responder, false);
  assert.equal(triagemContatoNovo('Digite 1 para vendas, 2 para suporte', false).responder, false);
  assert.equal(triagemContatoNovo('Crédito pré-aprovado para você', false).responder, false);
});

test('compra, saudação e anúncio seguem respondidos', () => {
  assert.equal(triagemContatoNovo('Quanto custa a camisa da Grande Rio?', false).responder, true);
  assert.equal(triagemContatoNovo('Bom dia', false).responder, true);
  assert.equal(triagemContatoNovo('qualquer coisa', true).responder, true);
});
