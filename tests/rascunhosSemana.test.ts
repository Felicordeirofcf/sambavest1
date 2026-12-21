import test from 'node:test';
import assert from 'node:assert/strict';
import type { Conteudo } from '../lib/growth/conteudoLogica.ts';
import { GRADE_SEMANA, MAX_POR_SEMANA, chaveDaVaga, ideiaDaVaga, quandoDaVaga, semanaAlvo, vagaOcupada, vagasVazias } from '../lib/growth/rascunhosSemanaLogica.ts';

const SP = (s: string) => Date.parse(`${s}-03:00`);
const SEG = SP('2026-12-28T00:00:00'); // segunda seguinte ao domingo 27/12

test('grade: 25 vagas, Reel e Stories todo dia', () => {
  assert.equal(GRADE_SEMANA.length, 25);
  assert.equal(GRADE_SEMANA.length, MAX_POR_SEMANA);
  assert.equal(GRADE_SEMANA.filter((v) => v.formato === 'reel').length, 7);
  assert.equal(GRADE_SEMANA.filter((v) => v.formato === 'stories').length, 7);
});

test('semanaAlvo: só domingo a partir das 8h, para a segunda seguinte', () => {
  assert.equal(semanaAlvo(SP('2026-12-27T07:59:00')), null);
  assert.equal(semanaAlvo(SP('2026-12-27T08:00:00')), SEG);
  assert.equal(semanaAlvo(SP('2026-12-27T23:30:00')), SEG);
  assert.equal(semanaAlvo(SP('2026-12-26T12:00:00')), null); // sábado
  assert.equal(semanaAlvo(SP('2026-12-28T09:00:00')), null); // segunda
});

test('quandoDaVaga e chave', () => {
  const v = { dia: 2, hora: '18:30', formato: 'reel' as const };
  assert.equal(quandoDaVaga(SEG, v), SP('2026-12-30T18:30:00'));
  assert.equal(chaveDaVaga(SEG, v), 'agente:2026-12-28:2:18:30:reel');
  assert.match(ideiaDaVaga(SEG, v), /quarta 30\/12 às 18:30/);
});

const peca = (p: Partial<Conteudo>) => ({ id: 'x', titulo: 't', status: 'rascunho', formato: 'reel', pilar: 'noticia', ...p }) as unknown as Conteudo;

test('vaga ocupada: mesmo formato perto, qualquer peça a 20 min, ou chave do agente', () => {
  const v = { dia: 0, hora: '18:30', formato: 'reel' as const };
  const q = quandoDaVaga(SEG, v);
  assert.ok(vagaOcupada(SEG, v, [peca({ quando: q + 90 * 60_000 })]));
  assert.ok(!vagaOcupada(SEG, v, [peca({ quando: q + 3 * 3_600_000 })]));
  assert.ok(vagaOcupada(SEG, v, [peca({ formato: 'canal', quando: q + 10 * 60_000 })]));
  assert.ok(!vagaOcupada(SEG, v, [peca({ quando: q, status: 'arquivado' })]));
  assert.ok(vagaOcupada(SEG, v, [peca({ chave: chaveDaVaga(SEG, v), status: 'arquivado' })]));
});

test('vagasVazias: em ordem e respeitando o teto da semana', () => {
  const todas = vagasVazias(SEG, []);
  assert.equal(todas.length, 25);
  assert.ok(quandoDaVaga(SEG, todas[0]) <= quandoDaVaga(SEG, todas[1]));
  const feitas = Array.from({ length: 24 }, (_, i) => peca({ chave: `agente:2026-12-28:x${i}`, status: 'arquivado' }));
  assert.equal(vagasVazias(SEG, feitas).length, 1);
});
