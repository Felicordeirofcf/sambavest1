import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analisarDia, gerarRotina, marcarTarefa, nomeCurto, regrasDoDia, remarcadasPara, revisaoSemanal, validarPerfil, type Contexto, type Perfil, type Rotina } from '../lib/growth/rotinaLogica.ts';

const AGORA = Date.UTC(2026, 11, 18, 12);
const ctx = (c: Partial<Contexto> = {}): Contexto => ({
  dia: '2026-12-18',
  diaSemana: 5,
  pedidosComErro: 0,
  aDespachar: 2,
  conversasEsperando: 3,
  pixParados: { qtd: 1, valor: 111.66 },
  carrinhosAbandonados: { qtd: 0, valor: 0 },
  listaEspera: 0,
  aprovacoesPendentes: 1,
  estoqueAcabando: [],
  campea: { nome: 'CAMISA GRANDE RIO ENREDO 2027 - SANKOFA TABOM - M', link: '/produto/grande-rio' },
  vendasOntem: { pedidos: 1, faturamento: 111.66 },
  automacoes: [{ nome: 'Atendimento automático no WhatsApp', ligada: true, detalhe: 'Responde clientes 24 h' }],
  ...c,
});
const perfil: Perfil = { horaInicio: '10:00', horaFim: '18:00', minutosPorDia: 60, diasDeFolga: [0], compromissos: '', respondidoEm: 1 };

test('nome curto da camisa', () => {
  assert.equal(nomeCurto('CAMISA GRANDE RIO ENREDO 2027 - SANKOFA TABOM - M'), 'Camisa Grande Rio 2027');
});

test('cada fato da loja vira uma tarefa com motivo e benefício', () => {
  const t = regrasDoDia(ctx());
  const ids = t.map((x) => x.id);
  for (const id of ['postar-pedidos', 'responder-whatsapp', 'recuperar-pix', 'aprovacoes', 'stories']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('pedidos-erro'));
  for (const x of t) {
    assert.ok(x.motivo.length > 0, `${x.id} sem motivo`);
    assert.ok(x.beneficio.length > 0, `${x.id} sem benefício`);
  }
});

test('roteiro de stories cita a camisa e a chamada para ação', () => {
  const s = regrasDoDia(ctx()).find((x) => x.id === 'stories')!;
  assert.match(s.titulo, /Camisa Grande Rio 2027/);
  assert.ok(s.instrucoes.some((i) => /Camisa Grande Rio 2027/.test(i)));
  assert.ok(s.instrucoes.some((i) => /link|WhatsApp/.test(i)));
});

test('encaixa no horário do dono e manda o excesso para "não agora"', () => {
  const r = gerarRotina(ctx({ aDespachar: 4, conversasEsperando: 6 }), perfil, AGORA);
  const primeiras = r.tarefas.filter((x) => x.horario !== '—' && x.horario !== 'auto');
  assert.equal(primeiras[0].horario, '10:00');
  assert.equal(primeiras[0].prioridade, 'alta');
  const naoCoube = r.tarefas.filter((x) => x.categoria === 'nao_agora' && /Não coube/.test(x.motivo));
  assert.ok(naoCoube.length > 0);
  // Prioridade alta nunca vai para "não agora"
  assert.ok(!naoCoube.some((x) => x.prioridade === 'alta'));
  assert.ok(r.tarefas.some((x) => x.categoria === 'ia' && x.horario === 'auto'));
});

test('dia de folga corta para 30 minutos', () => {
  const r = gerarRotina(ctx({ diaSemana: 0, aDespachar: 0, conversasEsperando: 0 }), perfil, AGORA);
  assert.match(r.resumo, /folga/);
  const usados = r.tarefas.filter((x) => ['eu', 'aprovacao', 'delegavel'].includes(x.categoria)).reduce((s, x) => s + x.duracaoMin, 0);
  assert.ok(usados <= 30, String(usados));
});

test('sem perfil usa o padrão e avisa', () => {
  const r = gerarRotina(ctx(), null, AGORA);
  assert.equal(r.comPerfil, false);
  assert.ok(r.tarefas.length > 0);
});

test('gerar de novo mantém o que já foi feito', () => {
  const r1 = gerarRotina(ctx(), perfil, AGORA);
  const feita = marcarTarefa(r1, 'responder-whatsapp', 'feita', { resultado: '2 vendas' }, AGORA + 1) as Rotina;
  // Depois de responder, não há mais conversas esperando: a regra não gera a tarefa, mas ela fica
  const r2 = gerarRotina(ctx({ conversasEsperando: 0 }), perfil, AGORA + 2, feita);
  const t = r2.tarefas.find((x) => x.id === 'responder-whatsapp')!;
  assert.equal(t.status, 'feita');
  assert.equal(t.resultado, '2 vendas');
});

test('remarcar exige dia futuro e a tarefa aparece no dia escolhido', () => {
  const r1 = gerarRotina(ctx(), perfil, AGORA);
  assert.ok('erro' in marcarTarefa(r1, 'stories', 'remarcar', { para: '2026-12-18' }, AGORA));
  const r2 = marcarTarefa(r1, 'stories', 'remarcar', { para: '2026-12-19' }, AGORA) as Rotina;
  const vindas = remarcadasPara([r2], '2026-12-19');
  assert.equal(vindas.length, 1);
  assert.equal(vindas[0].id, 'stories@2026-12-18');
  assert.equal(vindas[0].deDia, '2026-12-18');
  const r3 = gerarRotina(ctx({ dia: '2026-12-19', diaSemana: 6 }), perfil, AGORA + 86_400_000, null, vindas);
  assert.ok(r3.tarefas.some((x) => x.id === 'stories@2026-12-18'));
});

test('análise do fim do dia separa faturamento de lucro', () => {
  const r = marcarTarefa(gerarRotina(ctx(), perfil, AGORA), 'recuperar-pix', 'feita', {}, AGORA) as Rotina;
  const a = analisarDia(r, { pedidos: 2, faturamento: 223.32, lucro: 90 });
  assert.equal(a.feitas, 1);
  assert.match(a.texto, /faturamento/);
  assert.match(a.texto, /lucro estimado/);
  assert.ok(a.altasPendentes.length > 0);
});

test('revisão semanal aponta o que ficou para trás', () => {
  const r1 = gerarRotina(ctx(), perfil, AGORA);
  const r2 = gerarRotina(ctx({ dia: '2026-12-19' }), perfil, AGORA);
  const rev = revisaoSemanal([r1, r2], [{ dia: '2026-12-18', pedidos: 1, faturamento: 111.66 }, { dia: '2026-12-19', pedidos: 0, faturamento: 0 }]);
  assert.equal(rev.pedidos, 1);
  assert.equal(rev.melhorDia?.dia, '2026-12-18');
  assert.ok(rev.maisPuladas.length > 0);
});

test('validação do perfil', () => {
  assert.equal(validarPerfil(perfil), null);
  assert.match(validarPerfil({ ...perfil, horaFim: '09:00' }) || '', /depois/);
  assert.match(validarPerfil({ ...perfil, minutosPorDia: 5 }) || '', /15 min/);
});

test('conteúdo do dia vira tarefa só quando há peça', () => {
  assert.ok(!regrasDoDia(ctx()).some((x) => x.id === 'conteudo-hoje'));
  assert.ok(!regrasDoDia(ctx({ conteudoHoje: { canal: 0, aprovar: 0, agendar: 0, atrasadas: 0 } })).some((x) => x.id === 'conteudo-hoje'));
  const t = regrasDoDia(ctx({ conteudoHoje: { canal: 2, aprovar: 1, agendar: 0, atrasadas: 0 } })).find((x) => x.id === 'conteudo-hoje')!;
  assert.ok(t.descricao.includes('2 mensagens do canal'));
  assert.equal(t.prioridade, 'alta');
  assert.equal(t.link, '/painel/conteudo');
});
