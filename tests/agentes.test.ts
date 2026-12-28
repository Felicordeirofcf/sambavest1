import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MARCA_RESUMO, montarEmail, problemaDoEnvio, quandoSP, resumirConteudo, resumirConversas, semDadoPessoal, slotDevido } from '../lib/growth/agentesLogica.ts';
import type { Conteudo } from '../lib/growth/conteudoLogica.ts';

const sp = (s: string) => Date.parse(`${s}:00-03:00`);
const MIN = 60_000;

test('slotDevido pega o último horário que já passou, até 3 h depois', () => {
  assert.equal(slotDevido(sp('2026-12-21T07:10')), null);
  assert.deepEqual(slotDevido(sp('2026-12-21T07:25')), { chave: '2026-12-21:07:20', slot: '07:20' });
  assert.deepEqual(slotDevido(sp('2026-12-21T08:40')), { chave: '2026-12-21:08:20', slot: '08:20' });
  assert.deepEqual(slotDevido(sp('2026-12-21T13:00')), { chave: '2026-12-21:11:20', slot: '11:20' });
  assert.equal(slotDevido(sp('2026-12-21T23:50')), null);
  assert.equal(slotDevido(sp('2026-12-21T03:00')), null);
});

test('quandoSP mostra dia/mês e hora de São Paulo', () => {
  assert.equal(quandoSP(sp('2026-12-21T08:05')), '21/12 08:05');
});

test('conversa parada: última do cliente há 30 min ou mais, até 3 dias', () => {
  const agora = sp('2026-12-21T12:00');
  const r = resumirConversas(
    [
      { mensagens: [{ de: 'cliente', em: agora - 45 * MIN }], ultimaDoClienteEm: agora - 45 * MIN, naoLidas: 1, pedidos: [1262] },
      { mensagens: [{ de: 'cliente', em: agora - 10 * MIN }], naoLidas: 1 },
      { mensagens: [{ de: 'cliente', em: agora - 90 * MIN }, { de: 'robo', em: agora - 89 * MIN }], naoLidas: 0 },
      { mensagens: [{ de: 'cliente', em: agora - 120 * MIN }, { de: 'aviso', em: agora - 5 * MIN }], soHumano: true, naoLidas: 2 },
      { mensagens: [{ de: 'cliente', em: agora - 5 * 86_400_000 }], naoLidas: 1 },
    ],
    agora
  );
  assert.equal(r.lidas, 5);
  assert.equal(r.paradas.length, 2);
  assert.equal(r.paradas[0].esperandoMin, 120);
  assert.equal(r.paradas[0].comPessoa, true);
  assert.deepEqual(r.paradas[1].pedidos, [1262]);
  assert.equal(r.paradas[1].janelaFechaEmH, 23.3);
  assert.equal(r.comPessoaTotal, 1);
  assert.equal(r.comPessoaSemResposta, 1);
});

test('conversa calada de propósito não conta como parada, até o contato escrever de novo', () => {
  const agora = sp('2026-12-28T17:30');
  const robo = { mensagens: [{ id: 'a', de: 'cliente' as const, em: agora - 124 * MIN }], semRespostaId: 'a', naoLidas: 1 };
  assert.equal(resumirConversas([robo], agora).paradas.length, 0);
  assert.equal(resumirConversas([robo], agora).quietas, 1);
  const voltou = { ...robo, mensagens: [...robo.mensagens, { id: 'b', de: 'cliente' as const, em: agora - 40 * MIN }] };
  assert.equal(resumirConversas([voltou], agora).paradas.length, 1);
  assert.equal(resumirConversas([voltou], agora).quietas, 0);
});

const peca = (p: Partial<Conteudo>): Conteudo =>
  ({ id: 'x', titulo: 'Peça', formato: 'post', plataformas: ['instagram'], pilar: 'noticia', legenda: '', hashtags: [], roteiro: [], telas: [], midias: [], fontes: [], status: 'rascunho', versao: 1, origem: 'painel', criadoEm: 0, atualizadoEm: 0, historico: [], ...p }) as Conteudo;

test('conteúdo: peças de hoje, para aprovar, falhas e atrasadas', () => {
  const agora = sp('2026-12-21T08:00');
  const r = resumirConteudo(
    [
      peca({ titulo: 'Reel hoje', status: 'aprovado', quando: sp('2026-12-21T18:30') }),
      peca({ titulo: 'Revisão amanhã', status: 'revisao', quando: sp('2026-12-22T11:00') }),
      peca({ titulo: 'Saiu só no FB', status: 'publicado', quando: sp('2026-12-20T19:00'), faltou: [{ plataforma: 'instagram', erro: 'x' }], atualizadoEm: agora - 3_600_000 }),
      peca({ titulo: 'Esquecida', status: 'aprovado', quando: sp('2026-12-21T03:00') }),
      peca({ titulo: 'Arquivada hoje', status: 'arquivado', quando: sp('2026-12-21T10:00') }),
    ],
    agora
  );
  assert.deepEqual(r.hoje.map((p) => p.titulo), ['Esquecida', 'Reel hoje']);
  assert.deepEqual(r.esperandoAprovacao.map((p) => p.titulo), ['Revisão amanhã']);
  assert.equal(r.falhas[0].nota, 'faltou em instagram');
  assert.deepEqual(r.atrasadas.map((p) => p.titulo), ['Esquecida']);
});

test('envio com problema só nos status de atenção', () => {
  assert.ok(problemaDoEnvio('undelivered'));
  assert.equal(problemaDoEnvio('posted'), null);
  assert.equal(problemaDoEnvio('delivered'), null);
});

test('e-mail leva a marca, a hora e tira telefone e e-mail por garantia', () => {
  const e = montarEmail(
    [
      { titulo: 'Pedidos', ok: true, linhas: ['Pagos sem rastreio: #1262 (1 dia(s))', 'contato 21 99695-9903 ou x@y.com'] },
      { titulo: 'Anúncios', ok: false, linhas: [], erro: 'Meta respondeu 400' },
    ],
    sp('2026-12-21T08:20')
  );
  assert.ok(e.texto.startsWith(MARCA_RESUMO));
  assert.ok(e.texto.includes('Gerado em: 21/12 08:20'));
  assert.ok(e.texto.includes('== PEDIDOS (LIDO) =='));
  assert.ok(e.texto.includes('== ANÚNCIOS (NÃO LIDO: Meta respondeu 400) =='));
  assert.ok(e.texto.includes('#1262'));
  assert.ok(!e.texto.includes('99695'));
  assert.ok(!e.texto.includes('x@y.com'));
  assert.equal(e.assunto, 'Resumo para os agentes · 21/12 08:20');
  assert.equal(semDadoPessoal('R$ 1.234,56'), 'R$ 1.234,56');
  assert.equal(semDadoPessoal('Publicação 2025-07-29 10:30'), 'Publicação 2025-07-29 10:30');
  assert.equal(semDadoPessoal('liga (21) 99695-9903'), 'liga [número]');
});

test('PDF: tira emoji, gera arquivo e o e-mail bonito tem os cartões', async () => {
  const { gerarPdfResumo, textoPdf } = await import('../lib/growth/agentesPdf.ts');
  const { htmlBonito } = await import('../lib/growth/agentesLogica.ts');
  assert.equal(textoPdf('Marquês 🔴⚪️ Sapucaí'), 'Marquês Sapucaí');
  const secoes = [{ titulo: 'Pedidos', ok: true, linhas: ['Pagos sem rastreio: 0'], destaques: [{ rotulo: 'Pagos a enviar', valor: '0', tom: 'ok' as const }] }];
  const pdf = await gerarPdfResumo(secoes, sp('2026-12-21T08:20'));
  assert.equal(Buffer.from(pdf.slice(0, 5)).toString(), '%PDF-');
  const html = htmlBonito(secoes, sp('2026-12-21T08:20'));
  assert.ok(html.includes('Pagos a enviar'));
  assert.ok(html.includes('Resumo da loja'));
});

test('redes: comentários sem resposta por post, DMs na janela e post em destaque', async () => {
  const { resumirRedes } = await import('../lib/growth/agentesLogica.ts');
  const agora = sp('2026-12-21T12:00');
  const H = 3_600_000;
  const post = { id: 'p1', resumo: 'Ordem dos desfiles 2027' };
  const r = resumirRedes(
    [
      { rede: 'instagram', em: agora - 5 * H, respondido: false, post },
      { rede: 'instagram', em: agora - 2 * H, respondido: false, post },
      { rede: 'instagram', em: agora - 1 * H, respondido: true, post },
      { rede: 'facebook', em: agora - 4 * 86_400_000, respondido: false, post: { id: 'p2', resumo: 'velho' } },
      { rede: 'facebook', em: agora - H, respondido: false, oculto: true, post: { id: 'p3', resumo: 'oculto' } },
    ],
    [
      { rede: 'instagram', aguardando: true, ultimaDoCliente: agora - 3 * H },
      { rede: 'instagram', aguardando: true, ultimaDoCliente: agora - 30 * H },
      { rede: 'facebook', aguardando: false, ultimaDoCliente: agora - H },
    ],
    [
      { id: 'a', resumo: 'bombou', em: agora - 10 * H, curtidas: 120, comentarios: 9 },
      { id: 'b', resumo: 'normal', em: agora - 30 * H, curtidas: 30, comentarios: 1 },
      { id: 'c', resumo: 'antigo', em: agora - 5 * 86_400_000, curtidas: 25, comentarios: 0 },
    ],
    agora
  );
  assert.equal(r.totalSemResposta, 2);
  assert.deepEqual(r.semResposta[0], { rede: 'Instagram', post: 'Ordem dos desfiles 2027', qtd: 2, maisAntigoH: 5 });
  assert.equal(r.dmsEsperando, 1);
  assert.equal(r.dmMaisAntigaH, 3);
  assert.equal(r.medianaCurtidas, 30);
  assert.deepEqual(r.posts48h.map((p) => [p.id, p.destaque]), [['a', true], ['b', false]]);
});
