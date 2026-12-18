import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gargaloPrincipal, passosDoFunil, recomendacoes, simularLimiarFrete, type ContextoComando } from '../lib/growth/comandoLogica.ts';

test('taxas do funil e gargalo', () => {
  const f = { visita: 1000, produto: 600, sacola: 42, checkout: 30, pago: 4 };
  const p = passosDoFunil(f);
  assert.equal(p[1].taxa, 0.07);
  assert.equal(p[1].perdidos, 558);
  // Checkout→pago tem só 30 entradas (≥ 20) e taxa de 13%; produto→sacola 7% é menor
  assert.equal(gargaloPrincipal(f)?.de, 'produto');
});

test('gargalo ignora passos com pouco movimento', () => {
  assert.equal(gargaloPrincipal({ visita: 10, produto: 5, sacola: 0, checkout: 0, pago: 0 }), null);
});

test('simulação do frete grátis em R$ 198', () => {
  const pagos = [
    { base: 198, fretePago: 15.44 },
    { base: 198, fretePago: 0 }, // já tinha frete grátis (Retrô)
    { base: 99, fretePago: 12.56 },
    { base: 249, fretePago: 0 },
  ];
  const s = simularLimiarFrete(pagos, [198, 199.9, 150], 200, 198, 18);
  assert.equal(s.pedidosAfetados, 1);
  assert.equal(s.freteQueDeixariaDeReceber, 15.44);
  assert.equal(s.custoParaLoja, 18);
  assert.equal(s.carrinhosNaFaixa, 2);
  assert.match(s.texto, /hipótese/);
});

const base: ContextoComando = {
  funil: null,
  pedidosComErro: 0,
  aDespachar: 0,
  conversasEsperando: 0,
  pixParados: { qtd: 0, valor: 0 },
  anuncios: null,
  quaseFreteGratis: { pedidos: 0, carrinhos: 0 },
  limiarFrete: 200,
  metasAtrasadas: [],
};

test('sem problema, sem recomendação inventada', () => {
  assert.deepEqual(recomendacoes(base), []);
});

test('recomendações trazem evidência e marcam o que precisa de aprovação', () => {
  const r = recomendacoes({ ...base, aDespachar: 2, quaseFreteGratis: { pedidos: 1, carrinhos: 3 }, anuncios: { gasto: 350, noPrejuizo: true, roas: 1.2, roasEquilibrio: 2.1 } });
  assert.equal(r[0].id, 'envio');
  const frete = r.find((x) => x.id === 'frete-198')!;
  assert.ok(frete.precisaAprovacao);
  assert.match(frete.evidencia, /R\$ 198/);
  assert.ok(r.find((x) => x.id === 'anuncios')!.precisaAprovacao);
  for (const x of r) assert.ok(x.evidencia.length > 0);
});
