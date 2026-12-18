import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplicarDecisao, criarAprovacao, validarNova, type Aprovacao } from '../lib/growth/aprovacoesLogica.ts';
import {
  pedidoMudarFrete,
  podeAplicar,
  podeDesfazer,
  registrarAplicacao,
  registrarDesfeita,
  situacaoExecucao,
  validarExecucao,
} from '../lib/growth/execucaoLogica.ts';
import { faltaParaFreteGratis, ganhaFreteGratis, limiteFreteValido, textoFreteGratis } from '../lib/shipping.ts';

const T0 = Date.UTC(2026, 11, 18, 12);
const pedido = (para = 190, atual = 198) => criarAprovacao({ ...pedidoMudarFrete(para, atual), origem: 'painel' }, 'x1', T0);
const aprovar = (a: Aprovacao) => aplicarDecisao(a, 'aprovar', {}, T0 + 1) as Aprovacao;

test('valida o valor pedido: faixa de R$ 100 a R$ 400, aceita vírgula', () => {
  assert.deepEqual(validarExecucao('frete_gratis_limite', '190'), { tipo: 'frete_gratis_limite', para: 190 });
  assert.deepEqual(validarExecucao('frete_gratis_limite', '189,90'), { tipo: 'frete_gratis_limite', para: 189.9 });
  assert.ok('erro' in validarExecucao('frete_gratis_limite', '50'));
  assert.ok('erro' in validarExecucao('frete_gratis_limite', 'abc'));
  assert.ok('erro' in validarExecucao('preco', '100'), 'preço não é tipo liberado');
});

test('pedido guarda a mudança e só aplica depois de aprovado', () => {
  const a = pedido();
  assert.deepEqual(a.execucao, { tipo: 'frete_gratis_limite', para: 190 });
  assert.equal(situacaoExecucao(a), 'espera_aprovacao');
  assert.match(podeAplicar(a)!, /Aprove/);
  const ap = aprovar(a);
  assert.equal(situacaoExecucao(ap), 'nao_aplicada');
  assert.equal(podeAplicar(ap), null);
});

test('execução inválida salva no pedido é recusada', () => {
  const n = { ...pedidoMudarFrete(190, 198), execucao: { tipo: 'frete_gratis_limite' as const, para: 5 } };
  assert.match(validarNova(n)!, /não é válida/);
});

test('aplicar guarda o valor anterior; desfazer volta a ele e fica no histórico', () => {
  const ap = registrarAplicacao(aprovar(pedido()), { ok: true, de: 198, para: 190 }, T0 + 2);
  assert.equal(situacaoExecucao(ap), 'aplicada');
  assert.match(podeAplicar(ap)!, /já está valendo/);
  assert.equal(podeDesfazer(ap, 190), null);
  const d = registrarDesfeita(ap, T0 + 3);
  assert.equal(situacaoExecucao(d), 'desfeita');
  assert.deepEqual(d.historico.map((h) => h.acao), ['criada', 'aprovar', 'aplicada', 'desfeita']);
  assert.match(d.historico.at(-1)!.nota!, /R\$ 198/);
});

test('não desfaz por cima de uma mudança mais nova', () => {
  const ap = registrarAplicacao(aprovar(pedido()), { ok: true, de: 198, para: 190 }, T0 + 2);
  assert.match(podeDesfazer(ap, 185)!, /mudou depois/);
});

test('falha ao aplicar: nada muda e pode tentar de novo', () => {
  const f = registrarAplicacao(aprovar(pedido()), { ok: false, detalhe: 'KV fora do ar' }, T0 + 2);
  assert.equal(situacaoExecucao(f), 'falhou');
  assert.equal(podeAplicar(f), null);
  assert.equal(f.historico.at(-1)!.acao, 'falhou');
});

test('reabrir: bloqueado enquanto a mudança vale; depois de desfeita, limpa para aplicar de novo', () => {
  const ap = registrarAplicacao(aprovar(pedido()), { ok: true, de: 198, para: 190 }, T0 + 2);
  assert.ok('erro' in aplicarDecisao(ap, 'reabrir', {}, T0 + 3));
  const r = aplicarDecisao(registrarDesfeita(ap, T0 + 3), 'reabrir', {}, T0 + 4) as Aprovacao;
  assert.equal(r.status, 'pendente');
  assert.equal(r.aplicacao, undefined);
  assert.equal(situacaoExecucao(r), 'espera_aprovacao');
});

test('regra do frete aceita o limite em vigor', () => {
  assert.equal(ganhaFreteGratis(190, 2, [], 190), true);
  assert.equal(ganhaFreteGratis(189.99, 2, [], 190), false);
  assert.equal(ganhaFreteGratis(150, 1, ['Camisa Viradouro Retrô'], 300), true);
  assert.equal(faltaParaFreteGratis(150, [], 190), 40);
  assert.equal(textoFreteGratis(189.9), 'Frete grátis a partir de R$ 189,90');
  assert.equal(limiteFreteValido(99), false);
  assert.equal(limiteFreteValido('198'), false);
});
