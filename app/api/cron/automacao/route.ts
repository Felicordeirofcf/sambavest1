// Rotinas periódicas das automações.
//
//   GET /api/cron/automacao                 → roda tudo
//   GET /api/cron/automacao?tarefa=pedidos  → só reprocessa pedidos pagos (Bling, envio, rastreio)
//   GET /api/cron/automacao?tarefa=pix      → só lembretes de Pix não pago
//   GET /api/cron/automacao?tarefa=estoque  → só sincroniza estoque Bling → WooCommerce
//   GET /api/cron/automacao?tarefa=alertas  → só alertas ao dono (Pix parado, estoque, resumo do dia)
//   GET /api/cron/automacao?tarefa=saude    → só a checagem de saúde (loja, WooCommerce, frete, banco)
//   GET /api/cron/automacao?tarefa=abandono → só os e-mails de carrinho abandonado
//   GET /api/cron/automacao?tarefa=diagnostico → confere a configuração do Bling (só leitura)
//   GET /api/cron/automacao?tarefa=rastreio-whatsapp → manda o rastreio pelo WhatsApp a quem só recebeu por e-mail
//   GET /api/cron/automacao?tarefa=entrega   → vigia da entrega dos anúncios (avisa se parar / saldo baixo)
//   GET /api/cron/automacao?tarefa=lembretes → lembretes pelo WhatsApp (Pix, cartão recusado, carrinho)
//   GET /api/cron/automacao?tarefa=analise-anuncios → análise dos anúncios com IA (1x por dia)
//   GET /api/cron/automacao?tarefa=rotina   → Minha rotina do dono (gera a do dia 1x; fecha o dia anterior)
//   GET /api/cron/automacao?tarefa=agentes  → resumo só de leitura para os agentes (e-mail no horário; tarefa=agentes-agora manda já)
//   GET /api/cron/automacao?modo=fundo     → responde na hora e roda em segundo plano
//                                            (para o cron-job.org, que espera no máximo 30 s)
//
// Protegido por CRON_SECRET: header "Authorization: Bearer <CRON_SECRET>" (a Vercel manda sozinha).
import crypto from 'node:crypto';
import { after, NextResponse } from 'next/server';
import { config, integracoes } from '../../../../lib/automacao/config';
import { diagnosticoBling } from '../../../../lib/automacao/diagnostico';
import { sincronizarEstoque } from '../../../../lib/automacao/estoque';
import { rotinaAbandono } from '../../../../lib/automacao/abandono';
import { alertasLigados, preferenciasAlertas, rotinaAlertas } from '../../../../lib/automacao/alertas';
import { rotinaSaude } from '../../../../lib/automacao/saude';
import { registrarExecucao } from '../../../../lib/automacao/monitor';
import { rotinaPedidos, rotinaPix } from '../../../../lib/automacao/pedidos';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  const recebido = Buffer.from(request.headers.get('authorization') || '');
  const esperado = Buffer.from(`Bearer ${config.cronSecret}`);
  if (!config.cronSecret || recebido.length !== esperado.length || !crypto.timingSafeEqual(recebido, esperado)) {
    return NextResponse.json({ ok: false, error: 'não autorizado' }, { status: 401 });
  }
  if (!integracoes.woo()) {
    return NextResponse.json({ ok: false, error: 'WooCommerce não configurado' }, { status: 500 });
  }

  const params = new URL(request.url).searchParams;
  const tarefa = params.get('tarefa') || 'todas';
  const emFundo = params.get('modo') === 'fundo' && tarefa !== 'diagnostico' && tarefa !== 'auditoria' && tarefa !== 'diagnostico-me' && tarefa !== 'diagnostico-rastreio' && tarefa !== 'diagnostico-checkout' && tarefa !== 'vendas-regiao' && tarefa !== 'diagnostico-pix' && !tarefa.startsWith('precos-black');
  // Em segundo plano o relógio começa na resposta; o limite da função continua sendo 60 s.
  const prazo = Date.now() + (emFundo ? 40_000 : 45_000);
  const resultado: Record<string, unknown> = {};

  const rodar = async (nome: string, fn: () => Promise<unknown>) => {
    try {
      resultado[nome] = await fn();
    } catch (e) {
      resultado[nome] = { erro: (e as Error).message };
    }
  };

  const executar = async () => {
    // O WordPress fica "escondido" atrás do site da Vercel e quase não recebe visitas, então o WP-Cron
    // (que só roda quando alguém abre uma página dele) quase nunca dispara. Sem ele, a AppMax não confere
    // pagamentos em segundo plano e o WooCommerce não cancela pedidos vencidos. Aqui damos o "toque".
    if (tarefa === 'todas' || tarefa === 'pix' || tarefa === 'pedidos' || tarefa === 'wp-cron') {
      await rodar('wpCron', async () => {
        const inicio = Date.now();
        const res = await fetch(`${process.env.WP_BACKEND_URL || config.woo.url}/wp-cron.php?doing_wp_cron`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(15_000),
        }).catch((e) => ({ status: 0, erro: (e as Error).name }) as const);
        return { http: res.status, ms: Date.now() - inicio };
      });
    }
    if (tarefa === 'todas' || tarefa === 'pedidos') await rodar('pedidos', () => rotinaPedidos(prazo));
    if (tarefa === 'todas' || tarefa === 'pix') await rodar('pix', () => rotinaPix(prazo));
    if ((tarefa === 'todas' || tarefa === 'estoque') && integracoes.bling() && config.bling.sincronizarEstoque) {
      await rodar('estoque', () => sincronizarEstoque());
    }
    // Saúde primeiro (rápida): loja, WooCommerce, frete e banco
    if (tarefa === 'todas' || tarefa === 'saude' || tarefa === 'alertas') {
      await rodar('saude', async () => rotinaSaude(alertasLigados() && (await preferenciasAlertas()).saude));
    }
    if (tarefa === 'todas' || tarefa === 'abandono') await rodar('abandono', () => rotinaAbandono(prazo));
    if (tarefa === 'todas' || tarefa === 'alertas') await rodar('alertas', () => rotinaAlertas(prazo));
    // Lembretes pelo WhatsApp (Pix não pago, cartão recusado, carrinho): só com WHATSAPP_LEMBRETES=true
    if (tarefa === 'todas' || tarefa === 'lembretes') {
      await rodar('lembretes', async () => (await import('../../../../lib/automacao/lembretesWhats')).rotinaLembretesWhats(prazo));
    }
    // Só roda quando pedido explicitamente (não entra em "todas").
    if ((tarefa === 'todas' || tarefa === 'entrega') && integracoes.metaAds()) {
      await rodar('entregaAnuncios', async () => (await import('../../../../lib/automacao/vigiaEntrega')).rotinaVigiaEntrega());
    }
    // Growth: rotina do dia do dono e pedidos de aprovação abertos pelos dados (idempotente).
    // GROWTH_DESLIGADO=true desliga sem deploy.
    if ((tarefa === 'todas' || tarefa === 'rotina') && process.env.GROWTH_DESLIGADO !== 'true') {
      await rodar('rotina', async () => {
        const { lerEstado } = await import('../../../../lib/growth/contexto');
        const { rotinaCron, rotinaPrecisaRodar } = await import('../../../../lib/growth/rotina');
        if (tarefa === 'todas' && !(await rotinaPrecisaRodar())) return { pulada: 'rotina de hoje já existe (ou antes das 6h)' };
        const { abrirPedidosDoSistema } = await import('../../../../lib/growth/sugestoes');
        const estado = await lerEstado();
        const r = await rotinaCron(params.get('forcar') === '1', estado);
        const aprovacoesAbertas = await abrirPedidosDoSistema(estado);
        return { ...r, aprovacoesAbertas };
      });
    }
    // Social: publica no horário as peças aprovadas. Três travas: SOCIAL_PUBLICAR=true, chave
    // "Publicar no horário" no painel e Meta conectada pelo painel (sem elas a rodada só pula).
    if ((tarefa === 'todas' || tarefa === 'social') && process.env.GROWTH_DESLIGADO !== 'true') {
      await rodar('social', async () => (await import('../../../../lib/growth/autoPublicar')).publicarNaHora());
    }
    // Rastreio pelo WhatsApp para pedidos já enviados que só foram avisados por e-mail (rodar algumas vezes)
    // Resumo para os agentes fixos (e-mail só de leitura para AGENTES_EMAIL). Na rodada "todas", só se
    // sobrar tempo; o passo próprio do GitHub Actions (tarefa=agentes) é o caminho principal.
    if (tarefa === 'agentes' || tarefa === 'agentes-agora' || (tarefa === 'todas' && prazo - Date.now() > 20_000 && process.env.GROWTH_DESLIGADO !== 'true')) {
      await rodar('agentes', async () =>
        (await import('../../../../lib/growth/agentes')).rotinaResumoAgentes(tarefa === 'agentes-agora')
      );
    }
    if (tarefa === 'rastreio-whatsapp') {
      await rodar('rastreioWhatsapp', async () => (await import('../../../../lib/automacao/pedidos')).rastreioPeloWhatsapp(prazo));
    }
    if (tarefa === 'diagnostico') await rodar('diagnostico', () => diagnosticoBling());
    if (tarefa === 'diagnostico-rastreio') await rodar('rastreioBling', async () => (await import('../../../../lib/automacao/diagnosticoBlingRastreio')).diagnosticoBlingRastreio());
    if (tarefa === 'diagnostico-me') await rodar('diagnosticoME', async () => (await import('../../../../lib/automacao/diagnosticoME')).diagnosticoMelhorEnvio());
    // Análise dos anúncios com IA (1x por dia; ?forcar=1 roda na hora). Fora de "todas" porque pode levar ~40 s.
    if (tarefa === 'analise-anuncios') {
      await rodar('analiseAnuncios', async () =>
        (await import('../../../../lib/automacao/agenteAnuncios')).rotinaAnaliseAnuncios(params.get('forcar') === '1')
      );
    }
    // Preço da Black em todos os modelos (Regata, Baby look, Vestido...): simula ou aplica no WooCommerce
    if (tarefa === 'precos-black' || tarefa === 'precos-black-aplicar') {
      await rodar('precosBlack', async () => (await import('../../../../lib/automacao/precosBlack')).precosBlack(tarefa === 'precos-black-aplicar'));
    }
    // Todas as camisas a R$ 149,90 (Felipe, 22/12/2026): simula ou aplica no WooCommerce
    if (tarefa === 'precos-camisas' || tarefa === 'precos-camisas-aplicar') {
      await rodar('precosCamisas', async () => (await import('../../../../lib/automacao/precosCamisas')).precosCamisas(tarefa === 'precos-camisas-aplicar'));
    }
    if (tarefa === 'diagnostico-checkout') await rodar('checkout', async () => (await import('../../../../lib/automacao/diagnosticoCheckout')).diagnosticoCheckout());
    if (tarefa === 'vendas-regiao') await rodar('vendasRegiao', async () => (await import('../../../../lib/automacao/vendasRegiao')).vendasPorRegiao());
    if (tarefa === 'diagnostico-pix') await rodar('pix', async () => (await import('../../../../lib/automacao/diagnosticoCheckout')).sondarFormularioPix());
    if (tarefa === 'saude-whatsapp') await rodar('whatsapp', async () => (await import('../../../../lib/automacao/saudeWhatsapp')).saudeWhatsapp());
    if (tarefa === 'diagnostico-ia') await rodar('ia', async () => (await import('../../../../lib/automacao/diagnosticoIA')).diagnosticoIA());
    if (tarefa === 'conferir-estoque') await rodar('estoqueConferencia', async () => (await import('../../../../lib/automacao/conferirEstoque')).conferirEstoque());
    if (tarefa === 'conferir-envios') await rodar('envios', async () => (await import('../../../../lib/automacao/conferirEnvios')).conferirEnvios());
    if (tarefa === 'auditoria') await rodar('auditoria', async () => (await import('../../../../lib/automacao/auditoria')).auditoria());
    const falhas = Object.entries(resultado).filter(([, v]) => v && typeof v === 'object' && 'erro' in (v as object));
    await registrarExecucao('cron', falhas.length === 0, falhas.map(([k, v]) => `${k}: ${(v as { erro: string }).erro}`).join(' | ') || tarefa);
    console.log('[automacao] cron', tarefa, emFundo ? '(segundo plano)' : '', JSON.stringify(resultado));
  };

  // A resposta aparece no log PÚBLICO do GitHub Actions: pedidos e Pix viram só contagens (sem nº de
  // pedido, rastreio, link de etiqueta ou endereço). O detalhe completo fica no log privado da Vercel.
  const publico = (r: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Array.isArray(v) && (k === 'pedidos' || k === 'pix') ? resumoPedidos(v as Relatorio[]) : v]));

  if (emFundo) {
    after(executar);
    return NextResponse.json({ ok: true, tarefa, modo: 'fundo', mensagem: 'rotina iniciada em segundo plano' });
  }
  await executar();
  return NextResponse.json({ ok: true, tarefa, resultado: publico(resultado) });
}

type Relatorio = { feito: string[]; erros: string[]; ignorado?: string };
/** Quantos pedidos passaram por cada etapa (ex.: "rastreio: 3"), sem dados do pedido. */
function resumoPedidos(lista: Relatorio[]) {
  const etapa = (t: string) => t.split(':')[0].trim();
  const contar = (itens: string[]) => itens.reduce<Record<string, number>>((acc, t) => ((acc[etapa(t)] = (acc[etapa(t)] || 0) + 1), acc), {});
  return {
    pedidos: lista.length,
    comErro: lista.filter((r) => r.erros.length).length,
    ignorados: lista.filter((r) => r.ignorado).length,
    feito: contar(lista.flatMap((r) => r.feito)),
    errosPorEtapa: contar(lista.flatMap((r) => r.erros)),
  };
}
