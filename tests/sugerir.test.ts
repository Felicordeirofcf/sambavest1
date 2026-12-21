import { test } from 'node:test';
import assert from 'node:assert/strict';
import { msDoCampo, type Conteudo } from '../lib/growth/conteudoLogica.ts';
import { SISTEMA, direitoDaIdeia, ehAdesivoInstagram, figurinhaNaSemana, filtrarFontes, horarioValido, lerPedido, montarMensagem, paraValores, type PedidoSugestao, type SugestaoIA } from '../lib/growth/sugerirLogica.ts';

const AGORA = msDoCampo('2026-12-18T11:00')!;

const pedido = (p: Partial<PedidoSugestao> = {}): PedidoSugestao => ({ formato: 'carrossel', pilar: 'auto', escola: '', produto: '', ideia: '', fato: '', buscar: false, ...p });

const resposta = (s: Partial<SugestaoIA> = {}): SugestaoIA => ({
  titulo: 'Baianas da Mangueira',
  pilar: 'noticia',
  quadro: 'historia',
  legenda: 'A ala das baianas é o coração da escola.',
  hashtags: ['#Mangueira', 'Carnaval2027', '#mangueira'],
  roteiro: ['passo 1'],
  telas: ['Carnaval 2027: as baianas', 'Quem é a sua baiana favorita? Comenta aqui', ''],
  midias: ['Gravação da ala no ensaio'],
  fontes: [],
  horario: '2026-12-19T18:30',
  avisos: [],
  ...s,
});

test('lerPedido valida o formato e cai no pilar automático', () => {
  assert.equal(lerPedido({ formato: 'x' }), 'Escolha o formato.');
  const p = lerPedido({ formato: 'reel', pilar: 'qualquer', escola: '  Portela  ', fato: 'a'.repeat(5000) });
  assert.ok(typeof p !== 'string');
  assert.equal(p.pilar, 'auto');
  assert.equal(p.escola, 'Portela');
  assert.equal(p.fato.length, 4000);
});

test('prompt fixo carrega a diretriz de marca de carnaval e as regras de verdade', () => {
  assert.match(SISTEMA, /não só uma loja de camisas/);
  assert.match(SISTEMA, /rotina diária do carnaval/);
  assert.match(SISTEMA, /Série Ouro/);
  assert.match(SISTEMA, /Intendente Magalhães/);
  assert.match(SISTEMA, /Nunca invente notícia/);
  assert.match(SISTEMA, /preço, frete, desconto, cupom/);
  assert.match(SISTEMA, /letra de samba-enredo/);
});

test('fonte só fica se veio no fato colado', () => {
  const fato = 'A escola anunciou o enredo. Fonte: O Globo https://oglobo.globo.com/rio/carnaval/noticia/1';
  const r = filtrarFontes(
    [
      { nome: 'O Globo', url: 'https://oglobo.globo.com/rio/carnaval/noticia/1', data: '18/12' },
      { nome: 'Site inventado', url: 'https://inventado.com/x', data: null },
      { nome: 'O Globo', url: null, data: null },
      { nome: 'Extra', url: null, data: null },
    ],
    fato,
  );
  assert.equal(r.fontes.length, 2);
  assert.equal(r.descartadas, 2);
  assert.equal(r.fontes[0].url, 'https://oglobo.globo.com/rio/carnaval/noticia/1');
});

test('horário sugerido: só no futuro e dentro de 8 dias', () => {
  assert.equal(horarioValido('2026-12-19T18:30', AGORA), msDoCampo('2026-12-19T18:30'));
  assert.equal(horarioValido('2026-12-18T10:00', AGORA), undefined);
  assert.equal(horarioValido('2027-01-10T12:00', AGORA), undefined);
  assert.equal(horarioValido('amanhã', AGORA), undefined);
});

test('paraValores limpa a resposta, tira mídia que precisaria de autorização e avisa notícia sem fonte', () => {
  const { valores, avisos } = paraValores(resposta(), pedido({ escola: 'Mangueira' }), AGORA);
  assert.equal(valores.formato, 'carrossel');
  assert.deepEqual(valores.plataformas, ['instagram', 'facebook']);
  assert.equal(valores.pilar, 'noticia');
  assert.deepEqual(valores.telas, ['Carnaval 2027: as baianas', 'Quem é a sua baiana favorita? Comenta aqui']);
  assert.deepEqual(valores.roteiro, []);
  assert.deepEqual(valores.hashtags, ['#Mangueira', '#Carnaval2027']);
  assert.deepEqual(valores.midias, []);
  assert.ok(avisos.some((a) => a.startsWith('Tirei a ideia de mídia "Gravação da ala no ensaio"')));
  assert.equal(valores.quando, msDoCampo('2026-12-19T18:30'));
  assert.equal(valores.escola, 'Mangueira');
  assert.ok(avisos.some((a) => a.includes('Sem fonte conferida')));
});

test('pilar escolhido pelo dono vence o da IA; canal fica sem hashtags e telas', () => {
  const { valores } = paraValores(resposta({ pilar: 'produto' }), pedido({ formato: 'canal', pilar: 'interacao' }), AGORA);
  assert.equal(valores.pilar, 'interacao');
  assert.deepEqual(valores.plataformas, ['canal']);
  assert.deepEqual(valores.hashtags, []);
  assert.deepEqual(valores.telas, []);
});

test('reel usa roteiro e horário inválido vira aviso', () => {
  const { valores, avisos } = paraValores(resposta({ pilar: 'interacao', horario: 'x' }), pedido({ formato: 'reel' }), AGORA);
  assert.deepEqual(valores.roteiro, ['passo 1']);
  assert.deepEqual(valores.telas, []);
  assert.equal(valores.quando, undefined);
  assert.ok(avisos.some((a) => a.includes('horário')));
});

test('montarMensagem leva o pedido e o calendário próximo, sem peças arquivadas', () => {
  const peca = (titulo: string, quando: number, status = 'aprovado') => ({ titulo, quando, status, pilar: 'noticia', escola: 'Portela' }) as unknown as Conteudo;
  const msg = montarMensagem(pedido({ ideia: 'baianas' }), AGORA, [
    peca('Perto', AGORA + 86_400_000),
    peca('Longe', AGORA + 40 * 86_400_000),
    peca('Arquivada', AGORA + 3_600_000, 'arquivado'),
  ]);
  assert.match(msg, /baianas/);
  assert.match(msg, /Perto/);
  assert.doesNotMatch(msg, /Longe|Arquivada/);
  assert.match(msg, /"pode_buscar_na_web": "não"/);
});

test('fonte achada na busca na web vale; inventada sai', () => {
  const fontes = [
    { nome: 'O Globo', url: 'https://oglobo.globo.com/rio/carnaval/noticia/2026/12/mocidade.ghtml', data: '17/12/2026' },
    { nome: 'Inventado', url: 'https://exemplo.com/nao-existe', data: null },
  ];
  const r = filtrarFontes(fontes, '', ['https://oglobo.globo.com/rio/carnaval/noticia/2026/12/mocidade.ghtml/']);
  assert.equal(r.fontes.length, 1);
  assert.equal(r.fontes[0].nome, 'O Globo');
  assert.equal(r.descartadas, 1);
  assert.match(SISTEMA, /pode_buscar_na_web/);
});

test('completar rascunho mantém título, quadro, plataformas, horário e fonte do dono', () => {
  const quando = msDoCampo('2026-12-18T18:30')!;
  const p = pedido({
    formato: 'stories',
    pilar: 'noticia',
    escola: 'Mocidade de padre miguel',
    rascunho: {
      id: 'abc',
      titulo: 'mocidade independente de padre miguel',
      quadro: 'papo',
      plataformas: ['instagram'],
      quando,
      legenda: '',
      roteiro: [],
      telas: [],
      fontes: [{ nome: 'Site da Mocidade', url: 'https://mocidade.com/noticia' }],
    },
  });
  const r = paraValores(resposta({ titulo: 'Outro título', quadro: 'historia', roteiro: ['Story 1', 'Story 2'], horario: 'ruim' }), p, AGORA);
  assert.equal(r.valores.titulo, 'mocidade independente de padre miguel');
  assert.equal(r.valores.quadro, 'papo');
  assert.deepEqual(r.valores.plataformas, ['instagram']);
  assert.equal(r.valores.quando, quando);
  assert.deepEqual(r.valores.roteiro, ['Story 1', 'Story 2']);
  assert.equal(r.valores.fontes?.[0].nome, 'Site da Mocidade');
  assert.ok(!r.avisos.some((a) => a.includes('horário')));
  assert.ok(!r.avisos.some((a) => a.includes('precisam de fonte')));
  const proprio = { id: 'abc', titulo: 'Proprio rascunho', quando, status: 'rascunho', pilar: 'noticia' } as unknown as Conteudo;
  const msg = montarMensagem(p, AGORA, [proprio]);
  assert.match(msg, /rascunho_atual/);
  assert.match(msg, /Papo de Samba/);
  assert.doesNotMatch(msg, /Proprio rascunho/);
});

test('ideias de mídia: escudo licenciado, gravação própria, adesivo fora, terceiros a verificar', () => {
  assert.equal(direitoDaIdeia('Arte verde e branca com o escudo da Mocidade (licenciado) e os textos de cada tela'), 'licenciada');
  assert.equal(direitoDaIdeia('Gravação própria de quem apresenta falando para a câmera nas telas 1 e 5'), 'propria');
  assert.equal(direitoDaIdeia('Foto do ensaio tirada por fotógrafo do jornal'), 'verificar');
  assert.equal(direitoDaIdeia('Vídeo do desfile de 2026'), 'verificar');
  assert.ok(ehAdesivoInstagram('Figurinhas nativas de enquete e caixinha de perguntas do Instagram nas telas 6 e 7'));
  assert.ok(!ehAdesivoInstagram('Gravação própria do ensaio'));
});

test('direitoDaIdeia: vídeo ou foto livre do Commons entra como licenciada; NC/ND e TV não', () => {
  assert.equal(direitoDaIdeia('Vídeo livre do Wikimedia Commons (CC BY, CC BY-SA ou domínio público): Sapucaí, bateria'), 'licenciada');
  assert.equal(direitoDaIdeia('foto livre (Commons): passistas'), 'licenciada');
  assert.equal(direitoDaIdeia('Vídeo do Commons CC BY-NC da bateria'), 'verificar');
  assert.equal(direitoDaIdeia('Vídeo livre de trecho da TV'), 'verificar');
});

test('direitoDaIdeia: áudio ou letra de samba-enredo segue a verificar', () => {
  assert.equal(direitoDaIdeia('Áudio do samba-enredo 2027 de fundo'), 'verificar');
  assert.equal(direitoDaIdeia('Gravação própria cantando a letra do samba'), 'verificar');
  assert.equal(direitoDaIdeia('Gravação própria da quadra'), 'propria');
  // Dizer o que NÃO entra não bloqueia a gravação própria.
  assert.equal(direitoDaIdeia('Gravação própria: torcida cantando na quadra e bateria tocando (som ambiente, sem samba-enredo)'), 'propria');
  assert.equal(direitoDaIdeia('Gravação própria do ensaio, sem letra de samba'), 'propria');
  assert.equal(direitoDaIdeia('Gravação própria com samba-enredo de fundo, sem cortes'), 'verificar');
});

test('direitoDaIdeia: arte, card ou fundo feitos pela loja são arte própria', () => {
  assert.equal(direitoDaIdeia('Arte de fundo simples nas cores da escola para a enquete e a caixinha'), 'propria');
  assert.equal(direitoDaIdeia('Card com o nome do carnavalesco'), 'propria');
  assert.equal(direitoDaIdeia('Foto de fundo da quadra'), 'verificar');
  assert.equal(direitoDaIdeia('Arte com print da reportagem'), 'verificar');
});

test('stories saem sem figurinha por padrão no prompt', () => {
  assert.match(SISTEMA, /100% automáticos/);
  assert.match(SISTEMA, /Responde no direct/);
  assert.match(SISTEMA, /no máximo uma vez por semana/);
});

test('figurinhaNaSemana olha só stories com figurinha a até 7 dias', () => {
  const st = (id: string, quando: number, roteiro: string[], status = 'aprovado', formato = 'stories') => ({ id, quando, roteiro, status, formato }) as unknown as Conteudo;
  const DIA = 86_400_000;
  assert.equal(figurinhaNaSemana([st('a', AGORA + 2 * DIA, ['Abertura', 'Enquete: qual escola?'])], AGORA), true);
  assert.equal(figurinhaNaSemana([st('a', AGORA + 2 * DIA, ['Abertura', 'Comenta no post de hoje'])], AGORA), false);
  assert.equal(figurinhaNaSemana([st('a', AGORA + 9 * DIA, ['Enquete: qual escola?'])], AGORA), false);
  assert.equal(figurinhaNaSemana([st('a', AGORA, ['Enquete: qual escola?'], 'arquivado')], AGORA), false);
  assert.equal(figurinhaNaSemana([st('a', AGORA, ['Enquete: qual escola?'])], AGORA, 'a'), false);
  assert.equal(figurinhaNaSemana([st('a', AGORA, ['Enquete: qual escola?'], 'aprovado', 'reel')], AGORA), false);
});

test('stories com figurinha: tira se a semana já tem uma, senão marca "Precisa de você"', () => {
  const s = resposta({ roteiro: ['Abertura com o escudo', 'Responde no direct: qual escola você defende?', 'Enquete: Portela ou Mangueira?'], telas: [] });
  const tirou = paraValores(s, pedido({ formato: 'stories' }), AGORA, [], true);
  assert.deepEqual(tirou.valores.roteiro, ['Abertura com o escudo', 'Responde no direct: qual escola você defende?']);
  assert.ok(tirou.avisos.some((a) => /Tirei a tela com figurinha/.test(a)));
  assert.ok(!tirou.avisos.some((a) => /Precisa de você/.test(a)));

  const ficou = paraValores(s, pedido({ formato: 'stories' }), AGORA, [], false);
  assert.equal(ficou.valores.roteiro?.length, 3);
  assert.ok(ficou.avisos.some((a) => /Precisa de você: a tela 3 tem figurinha/.test(a)));

  const pediu = paraValores(s, pedido({ formato: 'stories', ideia: 'stories com enquete do desfile' }), AGORA, [], true);
  assert.equal(pediu.valores.roteiro?.length, 3);
  assert.ok(pediu.avisos.some((a) => /Precisa de você/.test(a)));

  const limpo = paraValores(resposta({ roteiro: ['Abertura', 'Comenta no post de hoje'], telas: [] }), pedido({ formato: 'stories' }), AGORA, [], true);
  assert.ok(!limpo.avisos.some((a) => /figurinha/.test(a)));
});
