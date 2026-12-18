import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarConteudo, pendenciasParaRevisao, type Conteudo, type NovoConteudo } from '../lib/growth/conteudoLogica.ts';
import { lerPronto, pedidoDoMotor, pedirVideo, respostaDoMotor } from '../lib/growth/modalidadesLogica.ts';
import { escolherCortes, lerCortes, marcarCorteComPeca, pecasDosCortes, pedidoDeCortes, pedirCortes, respostaDeCortes } from '../lib/growth/cortesLogica.ts';
import { checarQualidade, precosNoTexto } from '../lib/growth/qualidadeLogica.ts';
import { compararMix, escolherModalidade, MIX_INICIAL, maisAtrasada, normalizarMix, sugerirAjuste } from '../lib/growth/distribuicaoLogica.ts';
import { paraCanal, paraShorts, pecaDoCanal } from '../lib/growth/formatosLogica.ts';
import { cabeNoTeto, caminhoDeEnvio, horaDeBrasilia, nomeDoArquivo, pecaDoEnvio, urlDeEnvio, urlDeTranscricao, ENVIOS_TETO_BYTES } from '../lib/growth/enviosLogica.ts';
import { urlDoBlob } from '../lib/growth/motorVideoLogica.ts';

const AGORA = Date.UTC(2026, 11, 18, 17);
const DIA = 86_400_000;
const FONTE = 'https://abc.public.blob.vercel-storage.com/teste/envios/entrevista-mestre-Ab1.mp4';
const BLOB = 'https://abc.public.blob.vercel-storage.com/motor/teste-x-v1-Xy9.mp4';

const ok = (r: Conteudo | { erro: string }): Conteudo => {
  if ('erro' in r) throw new Error(r.erro);
  return r;
};

function peca(n: Partial<NovoConteudo>, id = 'p1', extra: Partial<Conteudo> = {}): Conteudo {
  return {
    ...criarConteudo({ titulo: 'Peça', formato: 'reel', pilar: 'noticia', plataformas: ['instagram'], legenda: 'Texto.', roteiro: ['a', 'b', 'c'], quando: AGORA + DIA, ...n }, id, AGORA),
    ...extra,
  };
}

const entrevista = () =>
  peca({
    titulo: 'Entrevista com o mestre de bateria',
    midias: [{ descricao: 'Entrevista', url: FONTE, direitos: 'propria' }],
    producao: { modalidade: 'entrevista', autorizacao: 'Gravação própria com credencial LIESA', sigilo: 'liberado' },
  });

// ---------- Cortes ----------

test('Cortes: pede, motor transcreve, sugere com justificativa e vira peça por corte', () => {
  assert.ok('erro' in pedirCortes(peca({ producao: { modalidade: 'noticia' } }), AGORA));
  assert.ok('erro' in pedirCortes(peca({ midias: [{ descricao: 'x', url: FONTE, direitos: 'propria' }], producao: { modalidade: 'entrevista' } }), AGORA), 'sem autorização');
  let c = ok(pedirCortes(entrevista(), AGORA));
  assert.equal(c.geracao?.cortes?.status, 'na_fila');
  const ped = pedidoDeCortes(c)!;
  assert.equal(ped.tipo, 'cortes');
  assert.equal(ped.fonteUrl, FONTE);
  assert.equal(ped.regras.audio, 'original');
  c = ok(respostaDeCortes(c, 'pegar', { versao: 1 }, AGORA + 1));
  const body = {
    versao: 1,
    duracaoFonteSeg: 1200,
    resumo: 'Fala sobre a preparação da bateria.',
    cortes: [
      { inicioSeg: 62, fimSeg: 101.5, citacao: 'A bateria vem com uma bossa nova este ano.', justificativa: 'Novidade exclusiva, gancho forte.', falante: 'Mestre Fulano', foco: { x: 0.42, y: 0.35 } },
      { inicioSeg: 300, fimSeg: 330, citacao: 'Ensaio todo domingo.', justificativa: 'Serviço para o público.', tipo: 'stories' },
    ],
  };
  assert.ok('erro' in lerCortes({ ...body, transcricaoUrl: 'https://outro.com/t.txt' }, urlDeTranscricao));
  const r = lerCortes({ ...body, transcricaoUrl: 'https://abc.public.blob.vercel-storage.com/motor/transcricao-p1-v1.txt' }, urlDeTranscricao);
  assert.ok(!('erro' in r));
  c = ok(respostaDeCortes(c, 'pronto', { versao: 1, pronto: r as never }, AGORA + 2));
  assert.equal(c.geracao?.cortes?.cortes.length, 2);
  c = ok(escolherCortes(c, ['c1'], AGORA + 3));
  const novas = pecasDosCortes(c);
  assert.equal(novas.length, 1);
  const n = novas[0].nova;
  assert.equal(n.producao?.corte?.inicioSeg, 62);
  assert.equal(n.producao?.audio, 'original');
  assert.match(n.legenda!, /bossa nova/);
  assert.match(n.roteiro!.join('\n'), /Por que este corte: Novidade exclusiva/);
  // A peça do corte gera vídeo; o pedido leva o trecho e o reenquadramento.
  const filha = peca(n, 'p2');
  assert.deepEqual(filha.producao?.corte?.foco, { x: 0.42, y: 0.35 });
  const fv = ok(pedirVideo(filha, AGORA));
  const pm = pedidoDoMotor(fv)!;
  assert.equal(pm.tipo, 'video');
  assert.equal(pm.corte?.fimSeg, 101.5);
  assert.deepEqual(pm.reenquadrar, { formato: '9:16', foco: { x: 0.42, y: 0.35 } });
  // Marcado: não cria de novo.
  c = ok(marcarCorteComPeca(c, 'c1', 'p2', AGORA + 4));
  assert.equal(pecasDosCortes(c).length, 0);
  // Pedido novo guarda o corte que já virou peça.
  c = ok(pedirCortes(c, AGORA + 5));
  assert.equal(c.geracao?.cortes?.cortes.length, 1);
  assert.equal(c.geracao?.cortes?.cortes[0].pecaId, 'p2');
});

test('Cortes: recusa sem justificativa, curto demais, fora da entrevista e versão velha', () => {
  const base = { versao: 1, duracaoFonteSeg: 600 };
  assert.ok('erro' in lerCortes({ ...base, cortes: [{ inicioSeg: 0, fimSeg: 30, citacao: 'x' }] }, urlDoBlob));
  assert.ok('erro' in lerCortes({ ...base, cortes: [{ inicioSeg: 0, fimSeg: 10, citacao: 'x', justificativa: 'y' }] }, urlDoBlob));
  assert.ok('erro' in lerCortes({ ...base, cortes: [{ inicioSeg: 590, fimSeg: 640, citacao: 'x', justificativa: 'y' }] }, urlDoBlob));
  assert.ok('erro' in lerCortes({ ...base, publicar: true, cortes: [{ inicioSeg: 0, fimSeg: 30, citacao: 'x', justificativa: 'y' }] }, urlDoBlob));
  const c = ok(pedirCortes(entrevista(), AGORA));
  assert.ok('erro' in respostaDeCortes(c, 'pegar', { versao: 2 }, AGORA));
});

test('Entrevista inteira não gera vídeo nem vai para aprovação; corte sim', () => {
  assert.ok('erro' in pedirVideo(entrevista(), AGORA));
  assert.ok(pendenciasParaRevisao(entrevista(), AGORA).some((p) => /Sugerir cortes/.test(p)));
});

// ---------- Bastidores e envio pelo celular ----------

const arquivo = { url: 'https://abc.public.blob.vercel-storage.com/teste/envios/ensaio-Ab1.mp4', pathname: 'teste/envios/ensaio.mp4', tipo: 'video/mp4', bytes: 50_000_000, nome: 'IMG_1234.MOV' };
const noBlob = (u: string) => urlDeEnvio(u, true);

test('Envio do celular vira rascunho de bastidores com autorização e sigilo', () => {
  const r = pecaDoEnvio({ arquivos: [arquivo], titulo: 'Ensaio técnico da Grande Rio', descricao: 'Bateria no ensaio', autorizacao: 'Credencial LIESA', sigilo: 'exclusivo', escola: 'Acadêmicos do Grande Rio' }, AGORA, noBlob);
  assert.ok(!('erro' in r));
  const c = peca(r, 'e1');
  assert.equal(c.producao?.modalidade, 'bastidores');
  assert.equal(c.producao?.sigilo, 'exclusivo');
  assert.equal(c.publicarComo, 'video');
  assert.ok(c.producao?.envio);
  assert.ok(!('erro' in pedirVideo(c, AGORA)));
});

test('Envio: sem autorização, sem sigilo, embargo sem data ou vencido, arquivo de fora: recusa', () => {
  const f = { arquivos: [arquivo], titulo: 'x', descricao: '', autorizacao: 'LIESA', sigilo: 'liberado' };
  assert.ok('erro' in pecaDoEnvio({ ...f, autorizacao: '' }, AGORA, noBlob));
  assert.ok('erro' in pecaDoEnvio({ ...f, sigilo: 'qualquer' }, AGORA, noBlob));
  assert.ok('erro' in pecaDoEnvio({ ...f, sigilo: 'embargado' }, AGORA, noBlob));
  assert.ok('erro' in pecaDoEnvio({ ...f, sigilo: 'embargado', embargoAte: '2026-12-01T10:00' }, AGORA, noBlob));
  assert.ok('erro' in pecaDoEnvio({ ...f, arquivos: [{ ...arquivo, url: 'https://outro.com/a.mp4' }] }, AGORA, noBlob));
  const emb = pecaDoEnvio({ ...f, sigilo: 'embargado', embargoAte: '2027-02-10T20:00' }, AGORA, noBlob);
  assert.ok(!('erro' in emb));
  const c = peca(emb, 'e2');
  assert.equal(c.producao?.embargoAte, horaDeBrasilia('2027-02-10T20:00'));
  assert.ok(pendenciasParaRevisao(c, AGORA).some((p) => /embargado/i.test(p)));
});

test('Envio: entrevista longa enviada vira entrevista; caminhos e teto', () => {
  const r = pecaDoEnvio({ arquivos: [arquivo], titulo: 'Entrevista com a porta-bandeira', descricao: '', ehEntrevista: true, duracaoSeg: 900, autorizacao: 'Termo assinado', sigilo: 'liberado' }, AGORA, noBlob);
  assert.ok(!('erro' in r) && r.producao?.modalidade === 'entrevista');
  assert.ok('ok' in caminhoDeEnvio('teste/envios/ensaio-1.mp4', true));
  assert.ok('erro' in caminhoDeEnvio('motor/x.mp4', true));
  assert.ok('erro' in caminhoDeEnvio('teste/envios/../x.mp4', true));
  assert.equal(nomeDoArquivo('Ensaio Técnico 01.MOV', 'video/quicktime'), 'ensaio-tecnico-01.mov');
  assert.equal(nomeDoArquivo('x.exe', 'application/x-msdownload'), null);
  assert.ok(!urlDeEnvio('https://abc.public.blob.vercel-storage.com/envios/a.mp4', true), 'produção fora da pasta de teste');
  assert.ok(!urlDeEnvio('https://abc.public.blob.vercel-storage.com/teste/envios/a.exe', true));
  assert.ok('ok' in cabeNoTeto(0, 100));
  assert.ok('erro' in cabeNoTeto(ENVIOS_TETO_BYTES - 10, 100));
});

// ---------- Distribuição ----------

test('Escolha automática segue a regra dele', () => {
  assert.equal(escolherModalidade({ texto: 'Grande Rio apresenta novo carnavalesco', dataFato: AGORA - DIA }, AGORA).modalidade, 'noticia');
  assert.equal(escolherModalidade({ texto: 'Desfile da Beija-Flor', videoSeg: 40, anoDoMaterial: 1998 }, AGORA).modalidade, 'memoria');
  assert.equal(escolherModalidade({ texto: 'Entrevista com o presidente', videoSeg: 1200 }, AGORA).modalidade, 'entrevista');
  assert.equal(escolherModalidade({ texto: 'Ensaio', enviadoPeloCelular: true }, AGORA).modalidade, 'bastidores');
  assert.equal(escolherModalidade({ texto: 'Lançamento da nova camisa', produto: true }, AGORA).modalidade, 'camisas');
  assert.equal(escolherModalidade({ texto: 'Você sabia a origem do nome da Portela?' }, AGORA).modalidade, 'curiosidade');
  assert.equal(escolherModalidade({ texto: 'qualquer coisa' }, AGORA).confianca, 'baixa');
});

test('Divisão: valida soma, teto de camisas e compara com o calendário', () => {
  assert.deepEqual(normalizarMix(MIX_INICIAL), MIX_INICIAL);
  assert.ok('erro' in normalizarMix({ ...MIX_INICIAL, noticia: 30 }));
  assert.ok('erro' in normalizarMix({ ...MIX_INICIAL, camisas: 25, noticia: 15 }));
  const pecas = [
    peca({ producao: { modalidade: 'noticia' } }, 'a'),
    peca({ producao: { modalidade: 'noticia' } }, 'b'),
    peca({ producao: { modalidade: 'camisas' } }, 'c'),
    peca({}, 'd'),
  ];
  const r = compararMix(pecas, MIX_INICIAL, AGORA, AGORA + 7 * DIA);
  assert.equal(r.total, 3);
  assert.equal(r.semModalidade, 1);
  assert.equal(r.linhas.find((l) => l.modalidade === 'noticia')!.real, 67);
  assert.equal(maisAtrasada(r.linhas), 'memoria');
});

test('Ajuste pelos resultados só com métricas reais e respeita o teto de camisas', () => {
  assert.ok('semAjuste' in sugerirAjuste([], MIX_INICIAL));
  const pub = (id: string, m: 'noticia' | 'memoria', vis: number, int: number) =>
    peca({ producao: { modalidade: m } }, id, { status: 'publicado', metricas: { visualizacoes: vis, interacoes: int, atualizadoEm: AGORA } });
  const pecas = [pub('1', 'noticia', 1000, 20), pub('2', 'noticia', 1000, 20), pub('3', 'noticia', 1000, 20), pub('4', 'memoria', 1000, 90), pub('5', 'memoria', 1000, 90), pub('6', 'memoria', 1000, 90)];
  const a = sugerirAjuste(pecas, MIX_INICIAL);
  assert.ok('novo' in a);
  assert.equal(a.de, 'noticia');
  assert.equal(a.para, 'memoria');
  assert.equal(a.novo.memoria, 25);
  assert.equal(a.novo.noticia, 20);
});

// ---------- Formatos ----------

test('Shorts e canal: texto pronto, sem link inventado', () => {
  const c = peca({
    titulo: '[Auto] Grande Rio confirma enredo de 2027',
    legenda: 'A Grande Rio confirmou o enredo.\n\nFonte: G1, 17/12/2026. #carnaval #granderio',
    hashtags: ['carnaval', 'granderio', 'samba'],
    fontes: [{ nome: 'G1', url: 'https://g1.globo.com/x', data: '2026-12-17' }],
    producao: { modalidade: 'noticia', duracaoSeg: 30 },
  });
  const s = paraShorts(c);
  assert.equal(s.titulo, 'Grande Rio confirma enredo de 2027');
  assert.deepEqual(s.hashtags, ['#Shorts', '#carnaval', '#granderio']);
  assert.ok(!/#carnaval/.test(s.descricao));
  assert.ok(s.avisos.some((x) => /não foi gerado/.test(x)));
  const w = paraCanal(c);
  assert.match(w.texto, /^\*Grande Rio confirma enredo de 2027\*/);
  assert.ok(w.avisos.some((x) => /link do post/.test(x)));
  assert.ok(!/https?:\/\//.test(w.texto));
  const comLink = paraCanal({ ...c, link: 'https://www.instagram.com/p/abc' });
  assert.match(comLink.texto, /instagram\.com\/p\/abc/);
  const n = pecaDoCanal(c, AGORA + DIA);
  assert.equal(n.formato, 'canal');
  assert.deepEqual(n.plataformas, ['canal']);
});

// ---------- Checagem de qualidade ----------

test('QC: preço diferente da loja e item reprovado pelo motor travam o envio', () => {
  const camisa = peca({
    titulo: 'Camisa Grande Rio',
    pilar: 'produto',
    produto: 'Camisa Grande Rio',
    legenda: 'Camisa oficial por R$ 99,90.',
    producao: { modalidade: 'camisas', duracaoSeg: 20, produtoLoja: { nome: 'Camisa Grande Rio', preco: 'R$ 119,90', disponivel: true, fotos: [], lidoEm: AGORA } },
    publicarComo: 'imagem',
  });
  assert.deepEqual(precosNoTexto('De R$ 1.119,90 por R$ 99'), ['1119,90', '99']);
  const itens = checarQualidade(camisa, { agora: AGORA });
  assert.equal(itens.length, 11);
  assert.equal(itens.find((i) => i.item === 'comercial')!.estado, 'falha');
  assert.ok(pendenciasParaRevisao(camisa, AGORA).some((p) => /119,90/.test(p)));
  const certa = { ...camisa, legenda: 'Camisa oficial por R$ 119,90.' };
  assert.equal(checarQualidade(certa, { agora: AGORA }).find((i) => i.item === 'comercial')!.estado, 'ok');

  // Motor reprova o enquadramento: o vídeo nem entra.
  const n = ok(pedirVideo(peca({ fontes: [{ nome: 'G1', url: 'https://g1.globo.com' }], producao: { modalidade: 'noticia', duracaoSeg: 30 } }), AGORA));
  const ruim = lerPronto({ versao: 1, qc: 'pass', videoUrl: BLOB, duracaoSeg: 30, largura: 1080, altura: 1920, qcItens: { enquadramento: 'falha' } }, urlDoBlob);
  assert.ok('erro' in ruim);
  const bom = lerPronto({ versao: 1, qc: 'pass', videoUrl: BLOB, duracaoSeg: 30, largura: 1080, altura: 1920, qcItens: { enquadramento: 'ok', sincronizacao: { estado: 'aviso', nota: 'Legenda 0,3 s atrasada no fim.' } } }, urlDoBlob);
  assert.ok(!('erro' in bom));
  const pronto = ok(respostaDoMotor(ok(respostaDoMotor(n, 'pegar', { versao: 1 }, AGORA)), 'pronto', { versao: 1, pronto: bom as never }, AGORA));
  const q = checarQualidade(pronto, { agora: AGORA });
  assert.equal(q.find((i) => i.item === 'enquadramento')!.estado, 'ok');
  assert.equal(q.find((i) => i.item === 'sincronizacao')!.estado, 'aviso');
  assert.equal(q.find((i) => i.item === 'continuidade')!.estado, 'aviso', 'item que o motor não mandou fica para assistir');
});

test('QC: notícia sem fonte e memória sem ano', () => {
  const semFonte = checarQualidade(peca({ producao: { modalidade: 'noticia' } }), { agora: AGORA });
  assert.equal(semFonte.find((i) => i.item === 'fontes')!.estado, 'falha');
  const mem = checarQualidade(peca({ fontes: [{ nome: 'Acervo' }], producao: { modalidade: 'memoria' } }), { agora: AGORA });
  assert.equal(mem.find((i) => i.item === 'datas')!.estado, 'aviso');
  const velha = checarQualidade(peca({ fontes: [{ nome: 'G1', url: 'https://g1.globo.com', data: '2026-11-01' }], legenda: 'x Fonte: G1', producao: { modalidade: 'noticia' } }), { agora: AGORA });
  assert.match(velha.find((i) => i.item === 'datas')!.nota, /7 dias/);
});
