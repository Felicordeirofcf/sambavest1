import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicarAcao,
  avisos,
  campoDoMs,
  criarConteudo,
  editarConteudo,
  inicioDaSemana,
  linkComOrigem,
  linkDoCanal,
  mixDaSemana,
  msDoCampo,
  normalizarHashtags,
  paraCsv,
  pedidoDeAprovacao,
  pendenciasParaRevisao,
  porDia,
  resumoDoDia,
  salvarMetricas,
  sincronizarComAprovacao,
  textoParaCopiar,
  validarNovo,
  vendasPorOrigem,
  type Conteudo,
} from '../lib/growth/conteudoLogica.ts';
import { SEMANA_19_A_25 } from '../lib/growth/conteudoSemente.ts';

// Sexta-feira, 18/12/2026 às 10:00 de São Paulo (13:00 UTC)
const AGORA = Date.UTC(2026, 11, 18, 13);
const SAB_1830 = Date.UTC(2026, 11, 19, 21, 30); // sábado 19/12 18h30 SP

function reel(extra: Partial<Conteudo> = {}): Conteudo {
  const c = criarConteudo(
    {
      titulo: 'Você sabe o que é Sankofa?',
      formato: 'reel',
      plataformas: ['instagram', 'facebook'],
      pilar: 'noticia',
      quadro: 'historia',
      escola: 'Grande Rio',
      legenda: 'Sankofa 🐦 O pássaro que olha para trás. #GrandeRio',
      hashtags: ['#Carnaval2027', 'GrandeRio'],
      roteiro: ['0-3 s: gancho', '3-10 s: explicação'],
      fontes: [{ nome: 'Brasil de Fato, 14/12' }],
      quando: SAB_1830,
    },
    'c1',
    AGORA
  );
  return { ...c, ...extra };
}

const ok = <T,>(r: T | { erro: string }): T => {
  if (r && typeof r === 'object' && 'erro' in (r as object)) assert.fail((r as { erro: string }).erro);
  return r as T;
};

test('hashtags: com ou sem #, sem repetir, sem pontuação', () => {
  assert.deepEqual(normalizarHashtags('#GrandeRio carnaval2027, #granderio  #Sapucaí!'), ['#GrandeRio', '#carnaval2027', '#Sapucaí']);
  assert.deepEqual(normalizarHashtags(['', '##']), []);
});

test('texto para colar não repete hashtag que já está na legenda', () => {
  assert.equal(textoParaCopiar(reel()), 'Sankofa 🐦 O pássaro que olha para trás. #GrandeRio\n\n#Carnaval2027');
  // mensagem do canal vai sem hashtags
  assert.equal(textoParaCopiar({ legenda: 'Bom dia, folia!', hashtags: ['#x'], formato: 'canal' }), 'Bom dia, folia!');
});

test('validação: canal só com mensagem do canal', () => {
  assert.equal(validarNovo({ titulo: 'x', formato: 'canal', pilar: 'canal', plataformas: ['instagram'] }), 'Mensagem do canal vai só para o canal do WhatsApp.');
  assert.equal(validarNovo({ titulo: 'x', formato: 'reel', pilar: 'noticia', plataformas: ['canal'] }), 'O canal do WhatsApp recebe só peças do formato "Mensagem do canal".');
  assert.equal(validarNovo({ titulo: '', formato: 'reel', pilar: 'noticia', plataformas: ['instagram'] }), 'Dê um título à peça.');
  assert.equal(validarNovo({ titulo: 'ok', formato: 'reel', pilar: 'noticia', plataformas: ['instagram'] }), null);
});

test('mídia a verificar não vai para aprovação; notícia sem fonte vira aviso', () => {
  assert.deepEqual(pendenciasParaRevisao(reel(), AGORA), []);
  assert.deepEqual(pendenciasParaRevisao(reel({ fontes: [] }), AGORA), []);
  assert.ok(avisos(reel({ fontes: [] })).some((a) => a.includes('sem fonte')));
  assert.ok(pendenciasParaRevisao(reel({ midias: [{ descricao: 'trecho de TV', direitos: 'verificar' }] }), AGORA).some((p) => p.includes('a verificar')));
  assert.ok(pendenciasParaRevisao(reel({ quando: undefined }), AGORA).some((p) => p.includes('horário')));
  assert.ok(pendenciasParaRevisao(reel({ quando: AGORA - 5 * 3_600_000 }), AGORA).some((p) => p.includes('já passou')));
  assert.ok(pendenciasParaRevisao(reel({ roteiro: [] }), AGORA).some((p) => p.includes('roteiro')));
});

test('limites do Instagram: legenda e hashtags', () => {
  const longa = reel({ legenda: 'a'.repeat(2300) });
  assert.ok(pendenciasParaRevisao(longa, AGORA).some((p) => p.includes('2200')));
  const muitas = reel({ hashtags: Array.from({ length: 31 }, (_, i) => `#tag${i}`) });
  assert.ok(pendenciasParaRevisao(muitas, AGORA).some((p) => p.includes('30')));
});

test('fluxo: rascunho → revisão → aprovado → programado → publicado', () => {
  let c = reel();
  assert.equal(c.status, 'rascunho');
  assert.ok('erro' in aplicarAcao(c, 'enviar', {}, AGORA), 'sem pedido de aprovação não envia');
  c = ok(aplicarAcao(c, 'enviar', { aprovacaoId: 'a1' }, AGORA));
  assert.equal(c.status, 'revisao');
  assert.equal(c.versao, 1);
  assert.ok('erro' in aplicarAcao(c, 'programar', {}, AGORA), 'em revisão não programa');
  c = sincronizarComAprovacao(c, { id: 'a1', status: 'aprovada', historico: [] }, AGORA);
  assert.equal(c.status, 'aprovado');
  c = ok(aplicarAcao(c, 'programar', {}, AGORA));
  assert.equal(c.status, 'programado');
  assert.ok('erro' in aplicarAcao(c, 'publicado', { link: 'http://inseguro' }, AGORA));
  c = ok(aplicarAcao(c, 'publicado', { link: 'https://www.instagram.com/reel/abc' }, AGORA));
  assert.equal(c.status, 'publicado');
  assert.ok('erro' in editarConteudo(c, { titulo: 'novo' }, AGORA), 'publicada não muda');
  assert.ok('erro' in aplicarAcao(c, 'arquivar', {}, AGORA), 'publicada fica no histórico');
});

test('recusa ou nova versão voltam para rascunho com a nota', () => {
  const c = ok(aplicarAcao(reel(), 'enviar', { aprovacaoId: 'a1' }, AGORA));
  const r = sincronizarComAprovacao(c, { id: 'a1', status: 'nova_versao', historico: [{ nota: 'trocar a foto' }] }, AGORA);
  assert.equal(r.status, 'rascunho');
  assert.equal(r.aprovacaoId, undefined);
  assert.equal(r.notaRevisao, 'trocar a foto');
  // pedido de outra versão não mexe
  assert.equal(sincronizarComAprovacao(c, { id: 'outro', status: 'aprovada', historico: [] }, AGORA).status, 'revisao');
  // pedido pendente não mexe
  assert.equal(sincronizarComAprovacao(c, { id: 'a1', status: 'pendente', historico: [] }, AGORA).status, 'revisao');
  // pedido sumiu: volta para rascunho
  assert.equal(sincronizarComAprovacao(c, undefined, AGORA).status, 'rascunho');
});

test('editar peça aprovada tira da aprovação; a próxima versão abre outro pedido', () => {
  let c = ok(aplicarAcao(reel(), 'enviar', { aprovacaoId: 'a1' }, AGORA));
  c = sincronizarComAprovacao(c, { id: 'a1', status: 'aprovada', historico: [] }, AGORA);
  const editada = ok(editarConteudo(c, { legenda: 'Outra legenda #GrandeRio' }, AGORA));
  assert.equal(editada.status, 'rascunho');
  assert.equal(editada.aprovacaoId, undefined);
  assert.equal(pedidoDeAprovacao(editada, 'sex 19/12 18h30').chave, 'conteudo:c1:v2');
});

test('pedido de aprovação diz que nada é publicado sozinho', () => {
  const p = pedidoDeAprovacao(reel(), 'sexta, 19/12 às 18h30');
  assert.equal(p.modulo, 'conteudo');
  assert.equal(p.chave, 'conteudo:c1:v1');
  assert.match(p.descricao, /Reel para Instagram, Facebook, sexta, 19\/12 às 18h30/);
  assert.match(p.impacto, /Nada é publicado sozinho/);
  assert.match(p.motivo, /Fonte: Brasil de Fato/);
});

test('métricas só depois de publicada, sem número negativo', () => {
  assert.ok('erro' in salvarMetricas(reel(), { visualizacoes: 10 }, AGORA));
  const pub = reel({ status: 'publicado' });
  assert.ok('erro' in salvarMetricas(pub, { visualizacoes: -1 }, AGORA));
  assert.equal(ok(salvarMetricas(pub, { visualizacoes: 1200, cliques: 8 }, AGORA)).metricas?.visualizacoes, 1200);
});

test('avisos: preço na legenda e [link] para trocar', () => {
  const a = avisos(reel({ legenda: 'Camisa por R$ 99 [link do carrossel]' }));
  assert.equal(a.length, 2);
});

test('horário do campo é de São Paulo, ida e volta', () => {
  assert.equal(msDoCampo('2026-12-19T18:30'), SAB_1830);
  assert.equal(campoDoMs(SAB_1830), '2026-12-19T18:30');
  assert.equal(msDoCampo('19/12/2026'), undefined);
});

test('semana começa na segunda e agrupa por dia', () => {
  const seg = inicioDaSemana(AGORA);
  assert.equal(seg, Date.UTC(2026, 11, 14, 3));
  // domingo à noite ainda é a mesma semana
  assert.equal(inicioDaSemana(Date.UTC(2026, 11, 21, 2)), seg);
  const dias = porDia([reel(), reel({ id: 'c2', quando: undefined }), reel({ id: 'c3', status: 'arquivado' })], inicioDaSemana(SAB_1830), 7);
  assert.equal(dias[5].dia, "2026-12-19");
  assert.equal(dias[5].itens.length, 1);
  assert.equal(dias.reduce((s, d) => s + d.itens.length, 0), 1);
});

test('mix da semana contra 50/20/20/10', () => {
  const m = mixDaSemana([reel(), reel({ pilar: 'produto' }), reel({ pilar: 'noticia', status: 'arquivado' })]);
  const noticia = m.find((x) => x.pilar === 'noticia')!;
  assert.equal(noticia.qtd, 1);
  assert.equal(noticia.pct, 0.5);
  assert.equal(noticia.alvo, 0.5);
});

test('planilha para o Business Suite: separador ; e aspas quando precisa', () => {
  const csv = paraCsv([reel()]);
  assert.ok(csv.startsWith('\uFEFFDia;Hora;'));
  assert.match(csv, /19\/12\/2026;18:30;Instagram \+ Facebook;Reel;Rascunho;Você sabe o que é Sankofa\?;"Sankofa/);
});

test('links com origem: UTM para a loja e link curto do canal', () => {
  const u = new URL(linkComOrigem('https://www.sambavest.com/produto/grande-rio', 'bio', 'Natal Grande Rio', 'reel Sankofa'));
  assert.equal(u.searchParams.get('utm_source'), 'instagram');
  assert.equal(u.searchParams.get('utm_medium'), 'bio');
  assert.equal(u.searchParams.get('utm_campaign'), 'natal-grande-rio');
  assert.equal(u.searchParams.get('utm_content'), 'reel-sankofa');
  assert.equal(linkDoCanal('https://www.sambavest.com/', 'story'), 'https://www.sambavest.com/ir/canal?o=story');
});

test('vendas por origem contam só pedidos pagos', () => {
  const r = vendasPorOrigem([
    { total: 117, pago: 1, origem: { source: 'instagram', medium: 'bio' } },
    { total: 99, pago: 1, origem: { source: 'instagram', medium: 'bio' } },
    { total: 300, pago: null, origem: { source: 'whatsapp' } },
    { total: 150, pago: 2 },
  ]);
  assert.deepEqual(r, [
    { origem: 'instagram · bio', pedidos: 2, faturamento: 216 },
    { origem: 'Sem origem', pedidos: 1, faturamento: 150 },
  ]);
});

test('semana de 19 a 25/12: peças válidas, com chave única e notícia com fonte', () => {
  const chaves = new Set<string>();
  for (const n of SEMANA_19_A_25) {
    assert.equal(validarNovo(n), null, n.titulo);
    assert.ok(n.chave && !chaves.has(n.chave), `chave repetida: ${n.chave}`);
    chaves.add(n.chave!);
    const c = criarConteudo(n, 'x', AGORA);
    const falta = pendenciasParaRevisao(c, AGORA);
    assert.deepEqual(falta, [], `${n.titulo}: ${falta.join(' ')}`);
  }
  assert.ok(SEMANA_19_A_25.length >= 25);
});

test('resumo do dia conta canal, revisão, agendar e atrasadas', () => {
  const sab = Date.UTC(2026, 11, 19, 13); // sábado 10h SP
  const canal = { ...reel(), id: 'c1', formato: 'canal' as const, plataformas: ['canal' as const], status: 'aprovado' as const, quando: Date.UTC(2026, 11, 19, 22) };
  const paraAprovar = { ...reel(), id: 'r1', status: 'rascunho' as const, quando: SAB_1830 };
  const paraAgendar = { ...reel(), id: 'a1', status: 'aprovado' as const, quando: SAB_1830 };
  const ontemAtrasada = { ...reel(), id: 'o1', status: 'aprovado' as const, quando: Date.UTC(2026, 11, 18, 21) };
  const publicada = { ...reel(), id: 'p1', status: 'publicado' as const, quando: SAB_1830 };
  assert.deepEqual(resumoDoDia([canal, paraAprovar, paraAgendar, ontemAtrasada, publicada], sab), { canal: 1, aprovar: 1, agendar: 1, atrasadas: 1 });
});

test('publicada em parte guarda onde falhou e completa depois', () => {
  let c = reel({ status: 'programado' });
  assert.ok('erro' in aplicarAcao(c, 'completou', {}, AGORA), 'sem plataforma pendente não completa');
  c = ok(aplicarAcao(c, 'publicado', { faltou: [{ plataforma: 'instagram', erro: 'Meta: The requested resource does not exist' }] }, AGORA));
  assert.equal(c.status, 'publicado');
  assert.deepEqual(c.faltou?.map((x) => x.plataforma), ['instagram']);
  c = ok(aplicarAcao(c, 'completou', { faltou: [] }, AGORA));
  assert.equal(c.status, 'publicado');
  assert.equal(c.faltou, undefined);
  assert.equal(c.historico.at(-1)?.acao, 'completou');
  assert.ok('erro' in aplicarAcao(c, 'completou', {}, AGORA), 'depois de completar não há mais pendente');
});

test('marcar rede como não publicada deixa a peça pronta para publicar só nela', () => {
  let c = reel({ status: 'programado' });
  c = ok(aplicarAcao(c, 'publicado', {}, AGORA));
  assert.ok('erro' in aplicarAcao(c, 'pendente', {}, AGORA), 'sem rede não marca');
  c = ok(aplicarAcao(c, 'pendente', { plataforma: 'instagram' }, AGORA));
  assert.deepEqual(c.faltou?.map((x) => x.plataforma), ['instagram']);
  assert.ok('erro' in aplicarAcao(c, 'pendente', { plataforma: 'instagram' }, AGORA), 'já pendente');
  assert.ok('erro' in aplicarAcao(reel(), 'pendente', { plataforma: 'instagram' }, AGORA), 'rascunho não marca');
});
