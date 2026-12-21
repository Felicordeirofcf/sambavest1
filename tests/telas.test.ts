import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listaTelas, ordemStories, telasComFigurinha, interpretarTela, interpretarStory, planejarTelas, textoFonte, geraTelas } from '../lib/growth/telasLogica.ts';
import { assinarTela, conferirTela, caminhoTela } from '../lib/growth/midiaAssinatura.ts';

test('linha com dia e escolas vira título e lista', () => {
  const t = interpretarTela('Domingo 7/2: União de Maricá (Darcy Ribeiro) · Beija-Flor (Zeneida, a pajé do Marajó) · Tuiuti (Tia Ciata)');
  assert.equal(t.titulo, 'Domingo 7/2');
  assert.equal(t.itens.length, 3);
  assert.deepEqual(t.itens[1], { numero: undefined, nome: 'Beija-Flor', detalhe: 'Zeneida, a pajé do Marajó' });
});

test('itens numerados guardam o número', () => {
  const t = interpretarTela('Segunda 8/2: 5 Mocidade · 6 Unidos da Tijuca');
  assert.deepEqual(t.itens[0], { numero: '5', nome: 'Mocidade' });
});

test('chamada e título, com maiúscula no começo', () => {
  const t = interpretarTela('Carnaval 2027: os 12 enredos do Grupo Especial em 1 frase');
  assert.equal(t.chamada, 'Carnaval 2027');
  assert.equal(t.titulo, 'Os 12 enredos do Grupo Especial em 1 frase');
  assert.equal(t.itens.length, 0);
});

test('pergunta e convite viram título e apoio', () => {
  const t = interpretarTela('Qual enredo você quer ver na avenida? Salva para não esquecer');
  assert.equal(t.titulo, 'Qual enredo você quer ver na avenida?');
  assert.equal(t.apoio, 'Salva para não esquecer');
  assert.equal(t.chamada, undefined);
});

test('"Card com..." não aparece na imagem: entra o título da peça', () => {
  const t = interpretarTela('Card com as 4 datas: 23/1 (Maricá, 20h) · 24/1 (Vila Isabel, 19h)', 'Card: salve o calendário dos ensaios');
  assert.equal(t.titulo, 'Salve o calendário dos ensaios');
  assert.equal(t.itens[0].nome, '23/1');
});

test('planejarTelas cobre carrossel e post, não reel', () => {
  const base = { titulo: 'x', fontes: [{ nome: 'Brasil de Fato (enredos e dias de desfile)', data: '14/12/2026' }] };
  assert.equal(planejarTelas({ ...base, formato: 'carrossel', telas: ['a', 'b'] }).telas.length, 2);
  assert.equal(planejarTelas({ ...base, formato: 'carrossel', telas: ['a'] }).telas.length, 0);
  assert.equal(planejarTelas({ ...base, formato: 'post', telas: ['a', 'b'] }).telas.length, 1);
  assert.ok(planejarTelas({ ...base, formato: 'reel', telas: ['a', 'b'] }).motivo);
  assert.equal(planejarTelas({ ...base, formato: 'carrossel', telas: Array(12).fill('a') }).telas.length, 10);
  assert.equal(geraTelas('stories'), true);
  assert.equal(geraTelas('reel'), false);
});

test('fonte sem a observação entre parênteses', () => {
  assert.equal(textoFonte([{ nome: 'Brasil de Fato (enredos e dias de desfile)', data: '14/12/2026' }]), 'Fonte: Brasil de Fato, 14/12/2026');
  assert.equal(textoFonte([]), undefined);
});

test('assinatura amarra peça, tela e edição', () => {
  const s = assinarTela('segredo', 'abc', 1, 100);
  assert.ok(conferirTela('segredo', 'abc', 1, 100, s));
  assert.ok(!conferirTela('segredo', 'abc', 2, 100, s));
  assert.ok(!conferirTela('segredo', 'abc', 1, 101, s));
  assert.ok(!conferirTela('outro', 'abc', 1, 100, s));
  assert.ok(!conferirTela('segredo', 'abc', 1, 100, 'curta'));
  assert.match(caminhoTela('segredo', 'abc', 3, 100), /^\/api\/midia\/conteudo\/abc\/3\?t=100&s=[a-f0-9]{32}$/);
});

test('story: texto entre aspas vai para a tela e a fala vira apoio', () => {
  const t = interpretarStory("Tela 1: arte verde e branca com o escudo da Mocidade e o texto 'Papo de Samba: Mocidade 2027'. Fala: 'Hoje o papo é com a estrela-guia de Padre Miguel!'");
  assert.equal(t.chamada, 'Papo de Samba');
  assert.equal(t.titulo, 'Mocidade 2027');
  assert.equal(t.apoio, 'Hoje o papo é com a estrela-guia de Padre Miguel!');
  assert.equal(t.adesivo, undefined);
  assert.match(t.original ?? '', /^Tela 1:/);
});

test('story: sem aspas na descrição, a fala vira título e o parêntese vira apoio', () => {
  const t = interpretarStory("Tela 4: arte com os autores do samba (PC Feital e Fabio Bueno). Fala: 'Salve a parceria que assina o samba!'");
  assert.equal(t.titulo, 'Salve a parceria que assina o samba!');
  assert.equal(t.apoio, 'PC Feital e Fabio Bueno');
});

test('story: enquete e caixinha viram adesivo marcado', () => {
  const e = interpretarStory("Tela 6: enquete 'Já ouviu o samba da Mocidade 2027?' com as opções 'Já sei de cor' e 'Vou ouvir agora'.");
  assert.deepEqual(e.adesivo, { tipo: 'enquete', texto: 'Já ouviu o samba da Mocidade 2027?', opcoes: ['Já sei de cor', 'Vou ouvir agora'] });
  const p = interpretarStory("Tela 7: caixinha de perguntas 'Mocidade em 2027: o que você espera ver na Avenida?' Fala: 'Manda aqui!'");
  assert.equal(p.adesivo?.tipo, 'pergunta');
  assert.equal(p.adesivo?.texto, 'Mocidade em 2027: o que você espera ver na Avenida?');
  assert.equal(p.titulo, 'Manda aqui!');
});

test('planejarTelas de stories usa a sequência dos stories, até 10', () => {
  const base = { titulo: 'x', fontes: [], telas: [] };
  assert.ok(planejarTelas({ ...base, formato: 'stories', roteiro: [] }).motivo);
  assert.equal(planejarTelas({ ...base, formato: 'stories', roteiro: ['Tela 1: oi', 'Tela 2: tchau'] }).telas.length, 2);
  assert.equal(planejarTelas({ ...base, formato: 'stories', roteiro: Array(14).fill('a') }).telas.length, 10);
});

test('ordemStories: figurinha no fim fica manual, o resto sai pela API', () => {
  const e = { adesivo: { tipo: 'enquete' as const, opcoes: [] } };
  const r = ordemStories([{}, {}, {}, e, { adesivo: { tipo: 'pergunta' as const, opcoes: [] } }]);
  assert.deepEqual(r.automaticas, [1, 2, 3]);
  assert.deepEqual(r.manuais, [4, 5]);
  assert.equal(r.erro, undefined);
  assert.equal(listaTelas(r.manuais), '4 e 5');
  assert.equal(listaTelas([5, 6, 7]), '5, 6 e 7');
});

test('ordemStories: figurinha no meio ou só figurinha bloqueia', () => {
  const e = { adesivo: { tipo: 'enquete' as const, opcoes: [] } };
  assert.match(ordemStories([{}, e, {}]).erro!, /tela 2 tem enquete/);
  assert.match(ordemStories([e]).erro!, /Todas as telas/);
  assert.match(ordemStories([]).erro!, /sequência/);
});

test('telasComFigurinha aponta os passos com figurinha do Instagram', () => {
  assert.deepEqual(telasComFigurinha(['Abertura com o escudo', 'Responde no direct: qual escola você defende?', 'Enquete: Portela ou Mangueira?', 'Caixinha de perguntas sobre o desfile']), [3, 4]);
  assert.deepEqual(telasComFigurinha(['Abertura', 'Comenta no post de hoje']), []);
});

test('interpretarStory: formato do padrão de vídeo usa o texto na tela', () => {
  const t = interpretarStory('0-6s | gravação própria: bateria da Mangueira passando na rua | MANGUEIRA NA RUA | som ambiente da bateria');
  assert.equal(t.titulo, 'MANGUEIRA NA RUA');
  assert.equal(t.adesivo, undefined);
  const q = interpretarStory("24-30s | Arte da loja com texto entrando | 'Responde no direct: qual escola você defende?' | música livre baixinha");
  assert.equal(q.chamada, 'Responde no direct');
  assert.equal(q.titulo, 'Qual escola você defende?');
  assert.ok(!t.titulo.includes('|'));
});
