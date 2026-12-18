import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { cifrarCom, decifrarCom, escolherPagina, precisaTrocarToken } from '../lib/growth/metaLogica.ts';
import { pecasNaHora, JANELA_MS, MAX_POR_RODADA } from '../lib/growth/autoPublicarLogica.ts';
import { criarConteudo } from '../lib/growth/conteudoLogica.ts';
import type { Conteudo } from '../lib/growth/conteudoLogica.ts';

const k = crypto.createHash('sha256').update('teste').digest();

test('token cifrado volta igual e não aparece no texto guardado', () => {
  const g = cifrarCom('EAAB-token-secreto', k);
  assert.ok(!g.includes('token-secreto'));
  assert.equal(decifrarCom(g, k), 'EAAB-token-secreto');
});

test('token não abre com outra chave', () => {
  const g = cifrarCom('abc', k);
  const outra = crypto.createHash('sha256').update('outra').digest();
  assert.throws(() => decifrarCom(g, outra));
});

test('escolhe a Página sozinho só quando não há dúvida', () => {
  const p = (nome: string) => ({ id: nome, nome, token: 't' });
  assert.equal(escolherPagina([p('Qualquer')])?.id, 'Qualquer');
  assert.equal(escolherPagina([p('Felipe Personal'), p('Samba Vest')])?.id, 'Samba Vest');
  assert.equal(escolherPagina([p('Samba Vest'), p('Samba Vest Club')]), null);
  assert.equal(escolherPagina([p('A'), p('B')]), null);
});

const agora = Date.parse('2026-12-19T15:00:00-03:00');
function peca(over: Partial<Conteudo>): Conteudo {
  const base = criarConteudo(
    { titulo: 'x', formato: 'carrossel', pilar: 'noticia', plataformas: ['instagram'] } as Parameters<typeof criarConteudo>[0],
    Math.random().toString(36).slice(2),
    agora - 86_400_000,
  );
  return { ...base, status: 'aprovado', quando: agora - 60_000, ...over } as Conteudo;
}

test('só sai peça aprovada, com horário que já chegou e dentro da janela', () => {
  const ok = peca({ titulo: 'ok' });
  const lista = [
    ok,
    peca({ titulo: 'rascunho', status: 'rascunho' }),
    peca({ titulo: 'programada', status: 'programado' }),
    peca({ titulo: 'futuro', quando: agora + 60_000 }),
    peca({ titulo: 'velha', quando: agora - JANELA_MS - 1 }),
    peca({ titulo: 'sem hora', quando: undefined }),
    peca({ titulo: 'stories', formato: 'stories' }),
    peca({ titulo: 'canal', formato: 'canal', plataformas: ['canal'] as Conteudo['plataformas'] }),
  ];
  assert.deepEqual(pecasNaHora(lista, agora).map((c) => c.titulo), ['ok', 'stories']);
});

test('no máximo algumas por rodada, a mais antiga primeiro', () => {
  const lista = [5, 1, 4, 2, 3].map((n) => peca({ titulo: `p${n}`, quando: agora - n * 60_000 }));
  const r = pecasNaHora(lista, agora);
  assert.equal(r.length, MAX_POR_RODADA);
  assert.deepEqual(r.map((c) => c.titulo), ['p5', 'p4', 'p3']);
});

test('token de usuário do sistema não é trocado; token de usuário comum é', () => {
  assert.equal(precisaTrocarToken({ type: 'SYSTEM_USER', expires_at: 0 }), false);
  assert.equal(precisaTrocarToken({ type: 'system_user' }), false);
  assert.equal(precisaTrocarToken({ type: 'USER', expires_at: 0 }), false);
  assert.equal(precisaTrocarToken({ type: 'USER', expires_at: 1797000000 }), true);
  assert.equal(precisaTrocarToken(null), true);
  assert.equal(precisaTrocarToken(undefined), true);
});
