import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplicarDecisao, criarAprovacao, jaExisteAberta, nivelPermitido, ordenarFila, reativarAdiadas, validarNova, type Aprovacao } from '../lib/growth/aprovacoesLogica.ts';

const T0 = Date.UTC(2026, 11, 18, 12);
const nova = () => criarAprovacao({ titulo: 'Frete grátis a partir de R$ 198', modulo: 'precos', descricao: 'Baixar o mínimo', motivo: '2 camisas somam R$ 198', chave: 'frete-198', origem: 'sistema' }, 'a1', T0);

test('cria pendente com histórico', () => {
  const a = nova();
  assert.equal(a.status, 'pendente');
  assert.equal(a.historico.length, 1);
  assert.equal(a.origem, 'sistema');
});

test('valida campos obrigatórios e custo', () => {
  assert.match(validarNova({ titulo: '', modulo: 'precos', descricao: 'x', motivo: '' }) || '', /título/);
  assert.match(validarNova({ titulo: 'x', modulo: 'nada' as never, descricao: 'x', motivo: '' }) || '', /área/);
  assert.match(validarNova({ titulo: 'x', modulo: 'custos', descricao: 'x', motivo: '', custo: -1 }) || '', /reais/);
  assert.equal(validarNova({ titulo: 'x', modulo: 'custos', descricao: 'x', motivo: '', custo: 10 }), null);
});

test('limpa < e > do texto', () => {
  const a = criarAprovacao({ titulo: '<b>oi</b>', modulo: 'outro', descricao: 'x', motivo: '' }, 'a', T0);
  assert.equal(a.titulo, 'boi/b');
});

test('aprovar e depois não pode recusar sem reabrir', () => {
  const a = aplicarDecisao(nova(), 'aprovar', {}, T0 + 1) as Aprovacao;
  assert.equal(a.status, 'aprovada');
  const r = aplicarDecisao(a, 'recusar', {}, T0 + 2);
  assert.ok('erro' in r);
  const reaberta = aplicarDecisao(a, 'reabrir', {}, T0 + 3) as Aprovacao;
  assert.equal(reaberta.status, 'pendente');
  assert.equal(reaberta.historico.length, 3);
});

test('não altera o objeto original', () => {
  const a = nova();
  aplicarDecisao(a, 'aprovar', {}, T0 + 1);
  assert.equal(a.status, 'pendente');
  assert.equal(a.historico.length, 1);
});

test('adiar exige data futura e volta sozinho', () => {
  assert.ok('erro' in aplicarDecisao(nova(), 'adiar', { adiarAte: T0 - 1 }, T0));
  const a = aplicarDecisao(nova(), 'adiar', { adiarAte: T0 + 1000 }, T0) as Aprovacao;
  assert.equal(a.status, 'adiada');
  assert.equal(reativarAdiadas([a], T0 + 500).mudou, false);
  const { lista, mudou } = reativarAdiadas([a], T0 + 1000);
  assert.ok(mudou);
  assert.equal(lista[0].status, 'pendente');
});

test('nova versão exige nota; editar volta para pendente', () => {
  assert.ok('erro' in aplicarDecisao(nova(), 'nova_versao', {}, T0));
  const nv = aplicarDecisao(nova(), 'nova_versao', { nota: 'Simular R$ 190 também' }, T0) as Aprovacao;
  assert.equal(nv.status, 'nova_versao');
  const ed = aplicarDecisao(nv, 'editar', { edicao: { titulo: 'Frete grátis a partir de R$ 190' } }, T0 + 1) as Aprovacao;
  assert.equal(ed.status, 'pendente');
  assert.equal(ed.titulo, 'Frete grátis a partir de R$ 190');
});

test('não duplica pedido aberto com a mesma chave', () => {
  const a = nova();
  assert.ok(jaExisteAberta([a], 'frete-198'));
  const feita = aplicarDecisao(a, 'recusar', {}, T0 + 1) as Aprovacao;
  assert.equal(jaExisteAberta([feita], 'frete-198'), false);
  assert.equal(jaExisteAberta([a], undefined), false);
});

test('fila: pendentes mais antigos primeiro', () => {
  const a = criarAprovacao({ titulo: 'A', modulo: 'outro', descricao: 'x', motivo: '' }, 'a', T0 + 10);
  const b = criarAprovacao({ titulo: 'B', modulo: 'outro', descricao: 'x', motivo: '' }, 'b', T0);
  const c = aplicarDecisao(criarAprovacao({ titulo: 'C', modulo: 'outro', descricao: 'x', motivo: '' }, 'c', T0 - 10), 'aprovar', {}, T0 + 20) as Aprovacao;
  assert.deepEqual(ordenarFila([c, a, b]).map((x) => x.id), ['b', 'a', 'c']);
});

test('áreas sensíveis não passam de "prepara e pede aprovação"', () => {
  assert.equal(nivelPermitido('precos', 3), 2);
  assert.equal(nivelPermitido('anuncios', 3), 2);
  assert.equal(nivelPermitido('producao', 3), 2);
  assert.equal(nivelPermitido('rotina', 3), 3);
  assert.equal(nivelPermitido('rotina', -4), 0);
});
