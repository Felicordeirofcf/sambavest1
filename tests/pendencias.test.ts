import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  nomeSemTamanho,
  pendentesAEnviar,
  resumoPendencias,
  servicoFrete,
  situacaoEtiqueta,
  situacaoNota,
  tamanhoDoItem,
} from '../lib/painel/pendenciasLogica.ts';
import type { PedidoResumo } from '../lib/painel/dados.ts';

const pedido = (o: Partial<PedidoResumo>): PedidoResumo => ({
  id: 1,
  status: 'processing',
  total: 0,
  frete: 0,
  desconto: 0,
  criado: 0,
  pago: null,
  metodo: 'pix',
  metodoNome: 'Pix',
  freteNome: '',
  cliente: { nome: 'A', email: '', telefone: '', documento: '', cidade: '', uf: '' },
  itens: [],
  marcas: {},
  ...o,
});

test('tamanho vem do atributo da variação ou do fim do nome', () => {
  assert.equal(tamanhoDoItem('Camisa Grande Rio 2027', [{ key: 'pa_tamanho', value: 'g', display_key: 'Tamanho', display_value: 'G' }]), 'G');
  assert.equal(tamanhoDoItem('Camisa Grande Rio 2027 - GG'), 'GG');
  assert.equal(tamanhoDoItem('Camisa Beija-Flor - Enredo 2027'), '');
  assert.equal(tamanhoDoItem('Perfume Grande Rio'), '');
  assert.equal(nomeSemTamanho('Camisa Grande Rio 2027 - GG', 'GG'), 'Camisa Grande Rio 2027');
});

test('pendente é pago sem rastreio, do mais antigo para o mais novo', () => {
  const lista = [
    pedido({ id: 3, pago: 300 }),
    pedido({ id: 2, pago: 100 }),
    pedido({ id: 4, status: 'completed', pago: 50 }),
    pedido({ id: 5, pago: 10, marcas: { rastreio: 'AB123' } }),
    pedido({ id: 6, status: 'pending' }),
  ];
  assert.deepEqual(pendentesAEnviar(lista).map((p) => p.id), [2, 3]);
});

test('resumo soma frete por serviço e peças por tamanho', () => {
  const r = resumoPendencias([
    pedido({ freteNome: 'Loggi', frete: 18.5, itens: [{ nome: 'Camisa X - G', sku: '', qtd: 2, total: 0, produto: 1, variacao: 2 }] }),
    pedido({ freteNome: 'Loggi (FRETE GRÁTIS)', frete: 0, itens: [{ nome: 'Camisa X', tamanho: 'G', sku: '', qtd: 1, total: 0, produto: 1, variacao: 2 }] }),
    pedido({ freteNome: 'SEDEX', frete: 30, itens: [{ nome: 'Camisa X - M', sku: '', qtd: 1, total: 0, produto: 1, variacao: 3 }] }),
  ]);
  assert.equal(r.pedidos, 3);
  assert.equal(r.pecas, 4);
  assert.equal(r.freteCobrado, 48.5);
  assert.deepEqual(r.porServico[0], { servico: 'Loggi', pedidos: 2, gratis: 1, frete: 18.5 });
  assert.deepEqual(r.porPeca, [
    { produto: 'Camisa X', tamanho: 'M', qtd: 1 },
    { produto: 'Camisa X', tamanho: 'G', qtd: 3 },
  ]);
  assert.equal(servicoFrete(''), 'Frete não informado');
});

test('situação da nota e da etiqueta pelo que o pedido guarda', () => {
  assert.equal(situacaoNota({ nfeChave: 'x' }).ok, true);
  assert.equal(situacaoNota({ nfe: '9' }).texto, 'NF-e gerada, não transmitida');
  assert.equal(situacaoNota({}).texto, 'Não está no Bling');
  assert.equal(situacaoEtiqueta({ envio: '1' }).texto, 'No carrinho do Melhor Envio');
  assert.equal(situacaoEtiqueta({ etiqueta: 'http://x' }).ok, true);
});
