import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agruparFalhas, emLotes, horaDeAvisarBancoParado, lerEmLotes, LIMITE_DO_MES, motivoDoErro } from '../lib/automacao/kvLogica.ts';

const CRU = 'ERR max requests limit exceeded. Limit: 500000, Usage: 500000. See https://upstash.com/docs/redis/troubleshooting/max_requests_limit for details';

test('emLotes divide na ordem e não perde itens', () => {
  assert.deepEqual(emLotes([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(emLotes([], 50), []);
  assert.deepEqual(emLotes([1, 2], 0), [[1], [2]]);
});

test('lerEmLotes: 1 comando por lote, valores na ordem das chaves e null no que não existe', async () => {
  const banco: Record<string, number> = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`k${i}`, i]));
  delete banco.k7;
  const chaves = Array.from({ length: 200 }, (_, i) => `k${i}`);
  let comandos = 0;
  const r = await lerEmLotes<number>(chaves, 50, async (lote) => (comandos++, lote.map((c) => banco[c] ?? null)));
  assert.equal(comandos, 4);
  assert.equal(r.length, 200);
  assert.equal(r[7], null);
  assert.equal(r[0], 0);
  assert.equal(r[199], 199);
  assert.deepEqual(await lerEmLotes([], 50, async () => { throw new Error('não deveria ler'); }), []);
});

test('lerEmLotes: falha derruba a leitura, a não ser que seja tolerante', async () => {
  const ler = async (lote: string[]) => {
    if (lote.includes('c')) throw new Error('caiu');
    return lote.map((x) => x.toUpperCase());
  };
  await assert.rejects(lerEmLotes(['a', 'b', 'c', 'd'], 2, ler), /caiu/);
  assert.deepEqual(await lerEmLotes(['a', 'b', 'c', 'd'], 2, ler, true), ['A', 'B', null, null]);
});

test('motivoDoErro encurta só o limite do mês', () => {
  assert.equal(motivoDoErro(CRU), LIMITE_DO_MES);
  assert.equal(motivoDoErro('WRONGPASS invalid password'), 'WRONGPASS invalid password');
});

test('agruparFalhas não repete o mesmo motivo', () => {
  assert.equal(agruparFalhas(['Metas: KV: x', 'WhatsApp: KV: x', 'Pedidos: fora do ar', 'cliques do canal']), 'Metas, WhatsApp (KV: x); Pedidos (fora do ar); cliques do canal');
});

test('aviso de banco parado sai só no começo de 3 horas do dia', () => {
  const sp = (h: string) => Date.parse(`2026-12-26T${h}:00-03:00`);
  assert.equal(horaDeAvisarBancoParado(sp('09:00')), true);
  assert.equal(horaDeAvisarBancoParado(sp('09:15')), false);
  assert.equal(horaDeAvisarBancoParado(sp('21:14')), true);
  assert.equal(horaDeAvisarBancoParado(sp('00:05')), false);
});
