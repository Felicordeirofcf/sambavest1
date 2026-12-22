import { test } from 'node:test';
import assert from 'node:assert/strict';
import { perfumeNoFim } from '../lib/ordemVitrine.ts';

test('perfume vai para o fim e as camisas mantêm a ordem', () => {
  const lista = [
    { name: 'PERFUME OFICIAL GRANDE RIO - DESODORANTE COLÔNIA 100ML', slug: 'perfume-grande-rio' },
    { name: 'CAMISA GRANDE RIO ENREDO 2027 - SANKOFA TABON', slug: 'gr' },
    { name: 'CAMISA BEIJA-FLOR ENREDO 2027- ZENEIDA', slug: 'bf' },
    { name: 'CAMISA VIRADOURO ENREDO 2027 - GRIÔ', slug: 'vi' },
    { name: 'CAMISA RETRO 80 ANOS', slug: 'retro' },
  ];
  assert.deepEqual(perfumeNoFim(lista).map((p) => p.slug), ['gr', 'bf', 'vi', 'retro', 'perfume-grande-rio']);
});

test('sem perfume a lista fica igual', () => {
  const lista = [{ name: 'A', slug: 'a' }, { name: 'B', slug: 'b' }];
  assert.deepEqual(perfumeNoFim(lista), lista);
});
