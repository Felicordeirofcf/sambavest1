import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarConteudo, pendenciasParaRevisao, type Conteudo } from '../lib/growth/conteudoLogica.ts';
import {
  bloqueioDeSigilo,
  comoPublicar,
  escolherPublicarComo,
  lerPronto,
  pedidoDoMotor,
  pedirImagem,
  pedirVideo,
  respostaDoMotor,
  telasDoReel,
  videoDaPeca,
} from '../lib/growth/modalidadesLogica.ts';
import { planejarTelas, reelComImagem } from '../lib/growth/telasLogica.ts';
import { urlDoBlob } from '../lib/growth/motorVideoLogica.ts';
import { acharEscola, corDestaque, ESCOLAS_INICIAIS, identidadeDe, lerCores, lerElementos, aplicarDados, type Escola } from '../lib/growth/escolasLogica.ts';

const AGORA = Date.UTC(2026, 11, 18, 17);
const BLOB = 'https://abc.public.blob.vercel-storage.com/motor/teste-peca1-v1-Xy9.mp4';

function reel(extra: Partial<Conteudo> = {}): Conteudo {
  const c = criarConteudo(
    {
      titulo: 'Notícia teste',
      formato: 'reel',
      pilar: 'noticia',
      plataformas: ['instagram'],
      legenda: 'Legenda.',
      roteiro: ['Gancho: manchete', 'Fato 1', 'Fato 2'],
      quando: AGORA + 86_400_000,
      fontes: [{ nome: 'Fonte real', url: 'https://exemplo.com' }],
      producao: { modalidade: 'noticia', duracaoSeg: 30 },
    },
    'peca1',
    AGORA
  );
  return { ...c, ...extra };
}

const ok = (r: Conteudo | { erro: string }): Conteudo => {
  if ('erro' in r) throw new Error(r.erro);
  return r;
};

const prontoBody = (extra: Record<string, unknown> = {}) => ({ versao: 1, qc: 'pass', videoUrl: BLOB, duracaoSeg: 30, largura: 1080, altura: 1920, pendencias: [], creditos: [], ...extra });

test('Gerar vídeo põe na fila com versão 1 e não deixa pedir duas vezes', () => {
  const c = ok(pedirVideo(reel(), AGORA));
  assert.equal(c.geracao?.video?.status, 'na_fila');
  assert.equal(c.geracao?.video?.versao, 1);
  assert.ok('erro' in pedirVideo(c, AGORA));
});

test('Sem modalidade, etapa 2, voz premium ou restrito: não gera vídeo', () => {
  assert.ok('erro' in pedirVideo(reel({ producao: undefined }), AGORA));
  assert.ok('erro' in pedirVideo(reel({ producao: { modalidade: 'bastidores' } }), AGORA));
  assert.ok('erro' in pedirVideo(reel({ producao: { modalidade: 'noticia', audio: 'voz_premium' } }), AGORA));
  assert.ok('erro' in pedirVideo(reel({ producao: { modalidade: 'noticia', sigilo: 'restrito' } }), AGORA));
});

test('Fila: pegar, pronto e a versão velha é recusada', () => {
  let c = ok(pedirVideo(reel(), AGORA));
  c = ok(respostaDoMotor(c, 'pegar', { versao: 1 }, AGORA + 1));
  assert.equal(c.geracao?.video?.status, 'gerando');
  const pronto = lerPronto(prontoBody({ creditos: ['Foto: Fulano (CC BY)'] }), urlDoBlob);
  assert.ok(!('erro' in pronto));
  c = ok(respostaDoMotor(c, 'pronto', { versao: 1, pronto: pronto as never }, AGORA + 2));
  assert.equal(c.geracao?.video?.status, 'pronto');
  assert.equal(videoDaPeca(c), BLOB);
  assert.equal(c.publicarComo, 'video');
  assert.match(c.legenda, /Foto: Fulano/);
  // Nova versão: v2. Um "pronto" atrasado da v1 não entra.
  c = ok(pedirVideo(c, AGORA + 3));
  assert.equal(c.geracao?.video?.versao, 2);
  assert.ok('erro' in respostaDoMotor(c, 'pronto', { versao: 1, pronto: pronto as never }, AGORA + 4));
});

test('Vídeo novo numa peça aprovada devolve para rascunho', () => {
  let c = ok(pedirVideo(reel({ status: 'aprovado' }), AGORA));
  c = ok(respostaDoMotor(c, 'pronto', { versao: 1, pronto: lerPronto(prontoBody(), urlDoBlob) as never }, AGORA + 1));
  assert.equal(c.status, 'rascunho');
});

test('Pronto do motor: sem QC, com publicar, fora do Blob ou horizontal é recusado', () => {
  assert.ok('erro' in lerPronto(prontoBody({ qc: 'fail' }), urlDoBlob));
  assert.ok('erro' in lerPronto(prontoBody({ publicar: true }), urlDoBlob));
  assert.ok('erro' in lerPronto(prontoBody({ videoUrl: 'https://outro.com/v.mp4' }), urlDoBlob));
  assert.ok('erro' in lerPronto(prontoBody({ largura: 1920, altura: 1080 }), urlDoBlob));
});

test('Pedido ao motor não leva mídia "a verificar" e só leva produto em Camisas', () => {
  const c = ok(
    pedirVideo(
      reel({
        midias: [
          { descricao: 'foto de terceiros', url: 'https://x.com/a.jpg', direitos: 'verificar' },
          { descricao: 'gravação própria', url: 'https://x.com/b.mp4', direitos: 'propria' },
        ],
        producao: { modalidade: 'noticia', produtoLoja: { nome: 'Camisa', disponivel: true, fotos: [], lidoEm: AGORA } },
      }),
      AGORA
    )
  );
  const p = pedidoDoMotor(c, { nome: 'Grande Rio', cores: ['#C8102E'] });
  assert.equal(p?.midias.length, 1);
  assert.equal(p?.produto, undefined);
  assert.equal(p?.identidade?.nome, 'Grande Rio');
});

test('Camisas: sem produto ou esgotado não vai para aprovação', () => {
  const semProduto = reel({ producao: { modalidade: 'camisas', duracaoSeg: 20 } });
  assert.ok(pendenciasParaRevisao(semProduto, AGORA).some((x) => /produto/i.test(x)));
  const esgotado = reel({ producao: { modalidade: 'camisas', duracaoSeg: 20, produtoLoja: { nome: 'X', disponivel: false, fotos: [], lidoEm: AGORA } } });
  assert.ok(pendenciasParaRevisao(esgotado, AGORA).some((x) => /esgotad|indispon/i.test(x)));
});

test('Notícia sem fonte e duração acima de 90 s ficam pendentes', () => {
  const c = reel({ fontes: [], producao: { modalidade: 'noticia', duracaoSeg: 120 } });
  const p = pendenciasParaRevisao(c, AGORA);
  assert.ok(p.some((x) => /fonte/i.test(x)));
  assert.ok(p.some((x) => /20 a 90/.test(x)));
});

test('Sigilo: restrito sempre bloqueia, embargado até a data', () => {
  assert.ok(bloqueioDeSigilo({ producao: { sigilo: 'restrito' } }, AGORA));
  assert.ok(bloqueioDeSigilo({ producao: { sigilo: 'embargado' } }, AGORA));
  assert.ok(bloqueioDeSigilo({ producao: { sigilo: 'embargado', embargoAte: AGORA + 1000 } }, AGORA));
  assert.equal(bloqueioDeSigilo({ producao: { sigilo: 'embargado', embargoAte: AGORA - 1000 } }, AGORA), null);
  assert.equal(bloqueioDeSigilo({ producao: { sigilo: 'liberado' } }, AGORA), null);
});

test('Imagem ou vídeo: Reel sai em vídeo por padrão; imagem gera telas do roteiro', () => {
  const c = reel();
  assert.equal(comoPublicar(c), 'video');
  assert.equal(reelComImagem(c), false);
  assert.ok(planejarTelas(c).motivo);
  const comImagem = ok(pedirImagem(c, AGORA));
  assert.ok(reelComImagem(comImagem));
  assert.ok(planejarTelas(comImagem).telas.length >= 2);
  const imagem = ok(escolherPublicarComo(c, 'imagem', AGORA));
  assert.equal(comoPublicar(imagem), 'imagem');
  assert.match(telasDoReel(c)[0], /Notícia teste/);
});

test('Trocar imagem/vídeo numa peça enviada volta para rascunho', () => {
  const c = ok(escolherPublicarComo(reel({ status: 'aprovado' }), 'imagem', AGORA));
  assert.equal(c.status, 'rascunho');
});

test('Escolas: 12 do Especial, sem escudo; acha por nome e apelido', () => {
  const lista: Escola[] = ESCOLAS_INICIAIS.map((e) => ({ ...e, atualizadoEm: 0 }));
  assert.equal(lista.filter((e) => e.grupo === 'especial').length, 12);
  assert.ok(lista.every((e) => !e.escudoUrl && !e.coresConfirmadas));
  assert.equal(acharEscola(lista, 'Acadêmicos do Grande Rio')?.slug, acharEscola(lista, 'grande rio')?.slug);
});

test('Escudo só entra na identidade se autorizado', () => {
  const e: Escola = { slug: 'x', nome: 'X', apelidos: [], grupo: 'outro', cores: lerCores('vermelho #C8102E\nbranco #FFFFFF'), coresConfirmadas: true, escudoUrl: 'https://a.public.blob.vercel-storage.com/escudos/x.png', escudoAutorizado: false, elementos: [], atualizadoEm: 0 };
  assert.equal(identidadeDe(e)?.escudoUrl, undefined);
  assert.equal(identidadeDe({ ...e, escudoAutorizado: true })?.escudoUrl, e.escudoUrl);
  assert.equal(corDestaque(['#FFFFFF', '#C8102E']), '#C8102E');
});

test('Cadastro manual: cores e elementos lidos do texto; escudo autorizado só com arquivo', () => {
  assert.deepEqual(lerCores('azul #1D4F9C\nlixo\nverde #00843d'), [
    { nome: 'azul', hex: '#1D4F9C' },
    { nome: 'verde', hex: '#00843D' },
  ]);
  assert.equal(lerElementos('Bandeira | https://x.com/b.png | sim')[0]?.autorizado, true);
  const e = aplicarDados(undefined, 'nova', { nome: 'Nova Escola', apelidos: '', grupo: 'intendente', cores: '', coresConfirmadas: false, elementos: '', notas: '', escudoAutorizado: true }, AGORA);
  assert.ok(!('erro' in e));
  assert.equal((e as Escola).escudoAutorizado, false);
});

test('As 4 demos da etapa 1 passam na revisão (com fonte, duração na faixa)', async () => {
  const { DEMOS_ETAPA_1 } = await import('../lib/growth/demoSemente.ts');
  assert.equal(DEMOS_ETAPA_1.length, 4);
  for (const n of DEMOS_ETAPA_1) {
    const c = criarConteudo(n, n.chave!, AGORA);
    const falta = pendenciasParaRevisao(c, AGORA).filter((x) => !/produto|Gere o vídeo/i.test(x));
    assert.deepEqual(falta, [], `${c.titulo}: ${falta.join('; ')}`);
    assert.ok(!('erro' in pedirVideo(c, AGORA)), c.titulo);
  }
});
