// Configurações: o que é técnico ou de uso raro sai do menu principal e fica aqui,
// junto com o monitoramento do sistema (antes na tela inicial).
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LinhaServico } from '../../../components/painel/analytics';
import { Aviso, Cartao } from '../../../components/painel/ui';
import { config, integracoes } from '../../../lib/automacao/config';
import { exigirLogin } from '../../../lib/painel/auth';
import { pedidosRecentes } from '../../../lib/painel/dados';
import { pendencias } from '../../../lib/painel/metricas';
import { montarMonitoramento } from '../../../lib/painel/monitoramento';
import { ultimasAcoes } from '../../../lib/painel/registroAcoes';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Hora da consulta (página dinâmica, renderizada a cada acesso). */
const agoraMs = () => Date.now();

const ATALHOS: { href: string; titulo: string; texto: string; icone: ReactNode; externo?: boolean }[] = [
  { href: '/painel/alertas', titulo: 'Alertas no celular', texto: 'Telegram e WhatsApp: venda, Pix parado, estoque, anúncios, resumo do dia.', icone: '🔔' },
  { href: '/painel/whatsapp', titulo: 'Conexão WhatsApp', texto: 'Número da loja conectado pela Evolution (QR Code, recebimento de mensagens).', icone: '📱' },
  { href: '/painel/integracoes', titulo: 'Integrações', texto: 'Bling, Melhor Envio, AppMax, Meta e e-mail: o que está ligado.', icone: '🔌' },
  { href: '/painel/fotos-black', titulo: 'Fotos da Black', texto: 'Escolher a foto vestida que aparece nos cards da página da Black.', icone: '🖼️' },
  { href: '/atendimento', titulo: 'Atendimento', texto: 'Caixa de entrada do WhatsApp para responder clientes.', icone: '🎧' },
  { href: 'https://api.sambavest.com/wp-admin/', titulo: 'WooCommerce', texto: 'Painel do WordPress: produtos, preços, cupons e plugins.', icone: '🛒', externo: true },
];

const NOME_ACAO: Record<string, string> = {
  'login-ok': 'Entrou no painel',
  'login-falhou': 'Senha errada',
  'login-bloqueado': 'Login bloqueado por tentativas',
  saiu: 'Saiu do painel',
  reprocessar: 'Reprocessou um pedido',
  informarRastreio: 'Informou rastreio',
  mudarStatus: 'Mudou o status de um pedido',
  anotar: 'Anotou num pedido',
  responderWhatsapp: 'Respondeu no WhatsApp',
  atualizarDados: 'Atualizou os dados',
  atualizarFinanceiro: 'Atualizou o financeiro',
  conectarBling: 'Conectou o Bling',
  salvarCrm: 'Editou um contato do CRM',
  notaCrm: 'Anotou no CRM',
  lidaCrm: 'Marcou conversa como lida',
  moverEtapaCrm: 'Moveu etapa no CRM',
  criarConexaoWhatsapp: 'Criou conexão de WhatsApp',
  configurarRecebimentoWhatsapp: 'Configurou recebimento do WhatsApp',
  desconectarWhatsapp: 'Desconectou o WhatsApp',
  gerarLinkTelegram: 'Gerou link do Telegram',
  confirmarTelegram: 'Confirmou o Telegram',
  salvarAlertas: 'Salvou os alertas',
  testarAlerta: 'Testou um alerta',
  escolherFotoVestida: 'Trocou foto de produto',
  marcarChamadoRecuperar: 'Marcou cliente como chamado',
  acaoAtendimento: 'Ação no atendimento',
  responderAtendimento: 'Respondeu um atendimento',
  gerarAnaliseAnuncios: 'Gerou análise de anúncios',
  decidirSugestaoAnuncio: 'Decidiu sugestão de anúncio',
  growthPerfil: 'Salvou o perfil da rotina',
  growthGerarRotina: 'Gerou a rotina de novo',
  growthTarefa: 'Marcou uma tarefa da rotina',
  growthMeta: 'Salvou uma meta',
  growthMetaValor: 'Atualizou o número de uma meta',
  growthMetaRemover: 'Removeu uma meta',
  growthAprovacaoNova: 'Criou um pedido de aprovação',
  growthAprovacao: 'Decidiu um pedido de aprovação',
  growthAplicar: 'Aplicou na loja um pedido aprovado',
  growthAplicarFalhou: 'Falhou ao aplicar um pedido aprovado',
  growthDesfazer: 'Desfez uma mudança aprovada',
  growthAutonomia: 'Mudou o nível de autonomia',
  growthConteudo: 'Mexeu numa peça do calendário',
  growthConteudoEnviar: 'Enviou uma peça para aprovação',
  growthConteudoDecidir: 'Decidiu uma peça do calendário',
  growthConteudoImportar: 'Importou peças para o calendário',
  growthConteudoPublicar: 'Publicou uma peça pela Meta',
  growthConteudoAuto: 'Publicou uma peça sozinho no horário',
  growthConteudoAutoFalha: 'Falhou ao publicar uma peça no horário',
  growthConteudoIA: 'Pediu uma sugestão de peça à IA',
  growthMotorVideo: 'O motor de vídeo entregou um Reel para aprovar',
  growthMotorVideoRecusado: 'O painel recusou um vídeo do motor',
  growthMetaConectar: 'Conectou o painel à Meta',
  growthMetaDesconectar: 'Desconectou o painel da Meta',
  growthSocialAuto: 'Ligou ou desligou a publicação no horário',
  growthSocialResponder: 'Respondeu um comentário ou mensagem pela Central social',
  growthCanalMembros: 'Atualizou os membros do canal',
};

const quandoTexto = (ms: number, agora: number) => {
  const min = Math.round((agora - ms) / 60_000);
  if (min < 1) return 'agora há pouco';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `há ${h} h`;
  return new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

export default async function Configuracoes() {
  await exigirLogin();
  const agora = agoraMs();
  const acoes = await ultimasAcoes(30);
  let erro = '';
  let pedidos: Awaited<ReturnType<typeof pedidosRecentes>> = [];
  try {
    pedidos = await pedidosRecentes(60, { rapido: true });
  } catch (e) {
    erro = (e as Error).message;
  }
  const pend = pendencias(pedidos, {
    bling: integracoes.bling() && config.bling.enviarPedidos,
    envios: integracoes.melhorEnvio() && config.melhorEnvio.criarEnvios,
  });
  const servicos = await montarMonitoramento({ pedidos, erro, pend, agora });
  const problemas = servicos.filter((s) => s.estado === 'erro' || s.estado === 'atencao').length;

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-3xl md:text-4xl">Configurações</h1>
        <p className="mt-1 text-sm text-slate-500">Conexões, alertas e o monitoramento do sistema. O que é do dia a dia fica no menu à esquerda.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ATALHOS.map((a) => {
          const corpo = (
            <div className="flex h-full gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition hover:shadow-md">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-lg" aria-hidden>
                {a.icone}
              </span>
              <span>
                <span className="block font-semibold text-slate-900">
                  {a.titulo}
                  {a.externo ? ' ↗' : ''}
                </span>
                <span className="mt-0.5 block text-sm text-slate-500">{a.texto}</span>
              </span>
            </div>
          );
          return a.externo ? (
            <a key={a.href} href={a.href} target="_blank" rel="noreferrer">
              {corpo}
            </a>
          ) : (
            <Link key={a.href} href={a.href}>
              {corpo}
            </Link>
          );
        })}
      </div>

      {problemas > 0 && <Aviso>{problemas} item(ns) do monitoramento pedem atenção.</Aviso>}
      <Cartao titulo="Monitoramento do sistema" acao={<Link href="/painel/alertas" className="text-xs underline text-sky-800">alertas no celular</Link>}>
        <ul className="divide-y divide-slate-100">
          {servicos.map((s) => (
            <LinhaServico key={s.nome} nome={s.nome} estado={s.estado} detalhe={s.detalhe} />
          ))}
        </ul>
      </Cartao>

      <Cartao titulo="O que foi feito no painel">
        {acoes.length === 0 ? (
          <p className="text-sm text-slate-500">Nada registrado ainda. A partir de agora toda ação do painel fica anotada aqui por 90 dias.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {acoes.map((a, i) => (
              <li key={`${a.em}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                <span className="text-sm text-slate-800">
                  {NOME_ACAO[a.acao] || a.acao}
                  {a.detalhe ? <span className="text-slate-500"> · {a.detalhe}</span> : null}
                </span>
                <span className="text-xs text-slate-500">
                  {quandoTexto(a.em, agora)}
                  {a.ip && a.ip !== 'desconhecido' ? ` · ${a.ip}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
