import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desdobrarMetaMensal, inicioDoDiaSP, intervaloMeta, progressoDaMeta, validarMeta, type Meta } from '../lib/growth/metasLogica.ts';

// Quinta-feira, 17/12/2026 às 15:00 de São Paulo (18:00 UTC)
const AGORA = Date.UTC(2026, 11, 17, 18);
const meta = (m: Partial<Meta>): Meta => ({ id: 'm', nome: 'x', periodo: 'dia', metrica: 'faturamento', alvo: 300, criadaEm: 0, ativa: true, ...m });
const valores = { faturamento: 150, lucro: 40, pedidos: 1, pecas: 2, ticket: 150 };

test('meia-noite de São Paulo', () => {
  assert.equal(inicioDoDiaSP(AGORA), Date.UTC(2026, 11, 17, 3));
  // 01:00 UTC do dia 18 ainda é dia 17 em São Paulo
  assert.equal(inicioDoDiaSP(Date.UTC(2026, 11, 18, 1)), Date.UTC(2026, 11, 17, 3));
});

test('semana começa na segunda e mês vira o ano', () => {
  const s = intervaloMeta('semana', AGORA);
  assert.equal(s.inicio, Date.UTC(2026, 11, 14, 3));
  assert.equal(s.fim - s.inicio, 7 * 86_400_000);
  const m = intervaloMeta('mes', AGORA);
  assert.equal(m.inicio, Date.UTC(2026, 11, 1, 3));
  assert.equal(m.fim, Date.UTC(2027, 0, 1, 3));
});

test('progresso e ritmo do dia', () => {
  const p = progressoDaMeta(meta({}), valores, AGORA);
  assert.equal(p.atual, 150);
  assert.equal(p.pct, 0.5);
  assert.equal(p.falta, 150);
  // 15h = 62,5% do dia passado; 50% < 0,9 × 62,5% → atrás
  assert.equal(p.situacao, 'atras');
  assert.equal(progressoDaMeta(meta({ alvo: 100 }), valores, AGORA).situacao, 'batida');
});

test('lucro e faturamento são métricas separadas', () => {
  assert.equal(progressoDaMeta(meta({ metrica: 'lucro', alvo: 80 }), valores, AGORA).atual, 40);
});

test('meta manual usa o número digitado; sem número fica sem dado', () => {
  assert.equal(progressoDaMeta(meta({ metrica: 'manual', alvo: 12000 }), valores, AGORA).situacao, 'sem_dado');
  assert.equal(progressoDaMeta(meta({ metrica: 'manual', alvo: 12000, valorManual: 11600 }), valores, AGORA).atual, 11600);
});

test('ticket compara direto com o alvo', () => {
  assert.equal(progressoDaMeta(meta({ metrica: 'ticket', alvo: 155 }), valores, AGORA).situacao, 'no_ritmo');
  assert.equal(progressoDaMeta(meta({ metrica: 'ticket', alvo: 200 }), valores, AGORA).situacao, 'atras');
});

test('validação', () => {
  assert.match(validarMeta({ nome: '', periodo: 'dia', metrica: 'faturamento', alvo: 1 }) || '', /nome/);
  assert.match(validarMeta({ nome: 'x', periodo: 'dia', metrica: 'faturamento', alvo: 0 }) || '', /alvo/);
  assert.equal(validarMeta({ nome: 'x', periodo: 'mes', metrica: 'pedidos', alvo: 20 }), null);
});

test('desdobra a meta mensal', () => {
  const d = desdobrarMetaMensal(3100, 155, AGORA);
  assert.equal(d.dia, 100);
  assert.equal(d.semana, 700);
  assert.equal(d.pedidosMes, 20);
});
