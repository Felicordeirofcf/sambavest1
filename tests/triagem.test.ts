import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conversaComPessoa, excedeuLimiteRobo, mensagemAutomaticaDeEmpresa, pareceRobo, problemaDeEntrega, triagemContatoNovo } from '../lib/automacao/triagem.ts';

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

const AGORA = 1_800_000_000_000;
/** Intercala falas do cliente e respostas da IA, uma por minuto, até agora. */
const conversa = (falas: string[]) =>
  falas.flatMap((texto, i) => {
    const em = AGORA - (falas.length - i) * 60_000;
    return [{ de: 'cliente', texto, em }, { de: 'robo', texto: 'resposta', em: em + 5_000 }];
  });

test('27/12: cliente comprando com 8 respostas da IA em poucos minutos continua sendo atendido', () => {
  const m = conversa(['Grande rio', '2027', 'Sim', 'Entrega na vila tal ?', 'Vocês são daqui do rio ?', 'Cep 00000-000', 'Entrega quando ?', 'Vou resolver aqui e confirmo']);
  assert.equal(m.filter((x) => x.de === 'robo').length, 8);
  assert.equal(excedeuLimiteRobo(m, AGORA), false);
});

test('28/12: robô de outra empresa para nas 8 respostas', () => {
  const falas = ['Oi! Eu sou o Max, seu assistente bancário inteligente!', ...Array.from({ length: 7 }, (_, i) => `Posso ajudar com o seu saldo ${i}`)];
  assert.equal(excedeuLimiteRobo(conversa(falas), AGORA), true);
  assert.equal(excedeuLimiteRobo(conversa(falas.slice(0, 7)), AGORA), false);
});

test('mesma frase longa 3 vezes é robô; "sim" e "ok" repetidos não', () => {
  assert.equal(pareceRobo(Array(3).fill('De nada! Sempre estarei aqui caso precise de algo.')), true);
  assert.equal(pareceRobo(['Sim', 'ok', 'Sim', 'ok', 'Sim', 'ok', 'Quero sim', 'tem no meu tamanho?']), false);
});

test('qualquer conversa para no teto por hora, e mensagem antiga não conta', () => {
  const m = conversa(Array.from({ length: 30 }, (_, i) => `pergunta diferente número ${i}`));
  assert.equal(excedeuLimiteRobo(m, AGORA), true);
  assert.equal(excedeuLimiteRobo(m, AGORA + 2 * 3_600_000), false);
});

test('aviso automático de empresa é reconhecido; mensagem de cliente ainda fechada não', () => {
  for (const t of ['templateMessage', 'buttonsMessage', 'listMessage', 'interactiveMessage']) assert.equal(mensagemAutomaticaDeEmpresa(`[${t}]`), true);
  assert.equal(mensagemAutomaticaDeEmpresa('[placeholderMessage]'), false);
  assert.equal(mensagemAutomaticaDeEmpresa('📷 Foto'), false);
  assert.equal(mensagemAutomaticaDeEmpresa('quero a camisa [templateMessage]'), false);
});

test('29/12: rastreio que não abre de pedido enviado é assunto para uma pessoa; pergunta de quem está comprando não', () => {
  assert.equal(problemaDeEntrega(['Bom dia', 'o código de rastreio não abre'], true), true);
  assert.equal(problemaDeEntrega(['minha camisa ainda não chegou'], true), true);
  assert.equal(problemaDeEntrega(['tem código de rastreio?'], false), false);
  assert.equal(problemaDeEntrega(['quero ver a da Viradouro'], true), false);
});

test('conversa passada pela IA segue com pessoa depois que a pausa de 2 h acaba', () => {
  assert.equal(conversaComPessoa({ humanoAte: AGORA - 1, aguardaPessoa: true }, AGORA), true);
  assert.equal(conversaComPessoa({ humanoAte: AGORA - 1 }, AGORA), false);
  assert.equal(conversaComPessoa({ soHumano: true }, AGORA), true);
});
