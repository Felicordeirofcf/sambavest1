import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  comentariosDoFacebook,
  comentariosDoInstagram,
  conversasDe,
  explicarErroMeta,
  faltando,
  janelaDeResposta,
  validarResposta,
  ESCOPOS_COMENTARIOS,
} from '../lib/growth/socialLogica.ts';

test('faltando lista só o que o token não tem e null sem consulta', () => {
  assert.deepEqual(faltando(['a', 'b'], ['a', 'c', 'c']), ['c']);
  assert.equal(faltando(null, ['a']), null);
  assert.ok(ESCOPOS_COMENTARIOS.includes('instagram_manage_comments'));
});

test('resposta vazia ou longa demais não sai', () => {
  assert.equal(validarResposta('   ', 'comentario').ok, false);
  assert.equal(validarResposta(undefined, 'mensagem').ok, false);
  assert.equal(validarResposta('x'.repeat(1001), 'mensagem').ok, false);
  const ok = validarResposta('  Valeu!\r\nAbraço ', 'comentario');
  assert.deepEqual(ok, { ok: true, texto: 'Valeu!\nAbraço' });
});

test('janela de 24 horas da mensagem', () => {
  const agora = Date.parse('2026-12-18T12:00:00Z');
  assert.equal(janelaDeResposta(undefined, agora).aberta, false);
  assert.equal(janelaDeResposta(agora - 23 * 3_600_000, agora).aberta, true);
  assert.equal(janelaDeResposta(agora - 25 * 3_600_000, agora).aberta, false);
});

test('comentários do Instagram: ignora os da loja e marca respondido', () => {
  const l = comentariosDoInstagram(
    [
      {
        id: 'm1',
        caption: 'Os 12 enredos de 2027',
        permalink: 'https://www.instagram.com/p/x/',
        comments: {
          data: [
            { id: '1', text: 'Amei', username: 'ana', timestamp: '2026-12-18T10:00:00+0000', replies: { data: [{ id: '2', text: 'Obrigado!', username: 'SambaVest', timestamp: '2026-12-18T10:05:00+0000' }] } },
            { id: '3', text: 'Tem G3?', username: 'bia', timestamp: '2026-12-18T11:00:00+0000' },
            { id: '4', text: 'Post da loja', username: 'sambavest', timestamp: '2026-12-18T09:00:00+0000' },
          ],
        },
      },
    ],
    'sambavest',
  );
  assert.deepEqual(l.map((c) => c.id), ['3', '1']);
  assert.equal(l[1].respondido, true);
  assert.equal(l[0].respondido, false);
  assert.equal(l[0].autor, '@bia');
});

test('comentários do Facebook: resposta da Página conta como respondido', () => {
  const l = comentariosDoFacebook(
    [{ id: 'p1', message: 'Post', comments: { data: [{ id: 'c1', message: 'Quanto custa?', from: { id: '9', name: 'Carlos' }, created_time: '2026-12-18T10:00:00+0000', comments: { data: [{ id: 'c2', message: 'R$ 119,90', from: { id: 'PG' } }] } }] } }],
    'PG',
  );
  assert.equal(l.length, 1);
  assert.equal(l[0].respondido, true);
  assert.equal(l[0].respostas[0].daLoja, true);
});

test('conversas: acha o cliente, a última do cliente e se espera resposta', () => {
  const [c] = conversasDe(
    [
      {
        id: 't1',
        updated_time: '2026-12-18T11:00:00+0000',
        participants: { data: [{ id: 'IG1', username: 'sambavest' }, { id: '555', username: 'joao' }] },
        messages: {
          data: [
            { id: 'a', message: 'Oi, tem a da Beija-Flor?', created_time: '2026-12-18T10:00:00+0000', from: { id: '555' } },
            { id: 'b', message: 'Tem sim', created_time: '2026-12-18T10:10:00+0000', from: { id: 'IG1' } },
            { id: 'c', message: 'Qual o frete?', created_time: '2026-12-18T11:00:00+0000', from: { id: '555' } },
          ],
        },
      },
    ],
    'instagram',
    ['PG', 'IG1'],
  );
  assert.equal(c.contatoId, '555');
  assert.equal(c.contato, '@joao');
  assert.equal(c.aguardando, true);
  assert.equal(c.ultimaDoCliente, Date.parse('2026-12-18T11:00:00+0000'));
  assert.deepEqual(c.mensagens.map((m) => m.daLoja), [false, true, false]);
});

test('erro da Meta vira frase para a tela', () => {
  assert.match(explicarErroMeta('x', 190), /venceu/);
  assert.match(explicarErroMeta('(#10) Application does not have permission', 10, 'mensagens'), /Acesso avançado/);
  assert.match(explicarErroMeta('(#200) Permissions error', 200), /permissão/);
  assert.match(explicarErroMeta('algo estranho', 1), /A Meta respondeu: algo estranho/);
});
