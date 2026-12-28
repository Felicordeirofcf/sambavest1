// Resumo para os agentes fixos (rotinas do Claude). O cron monta um resumo só de leitura, sem dados
// pessoais de clientes, e manda para AGENTES_EMAIL (o Gmail do Felipe) pelo Resend. Os agentes leem esse
// e-mail pelo conector do Gmail: não precisam da senha do painel nem de chave nenhuma, e não conseguem
// mudar nada na loja. Regras puras em agentesLogica.ts.
import { config, integracoes } from '../automacao/config';
import { adquirirTrava, kvGet, kvSet } from '../automacao/kv';
import { enviarEmail } from '../automacao/notificacoes';
import { diaSPAgentes, MARCA_RESUMO, montarEmail, problemaDoEnvio, resumirConteudo, resumirConversas, resumirRedes, slotDevido, type Destaque, type Secao } from './agentesLogica';

const DIA = 86_400_000;
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const horaSP = (ms: number) => Number(new Date(ms).toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false })) % 24;
const CHAVE_ULTIMO = 'growth:agentes:ultimo';

type Coleta = { linhas: string[]; destaques: Destaque[] };

async function secao(titulo: string, fn: () => Promise<Coleta>): Promise<Secao> {
  try {
    const r = await fn();
    return { titulo, ok: true, linhas: r.linhas, destaques: r.destaques };
  } catch (e) {
    return { titulo, ok: false, linhas: [], erro: (e as Error).message.slice(0, 200) };
  }
}

async function anuncios(agora: number): Promise<Coleta> {
  if (!integracoes.metaAds()) throw new Error('Meta Ads não configurada (META_ADS_TOKEN)');
  const m = await import('../automacao/metaAds');
  const { diaLocal, pago } = await import('../painel/metricas');
  const { pedidosRecentes } = await import('../painel/dados');
  const hoje = diaLocal(agora);
  const ontem = diaLocal(agora - DIA);
  const seteDias = diaLocal(agora - 6 * DIA);
  const [e, tHoje, tOntem, lista, conta, pedidos] = await Promise.all([
    m.entregaAnuncios(hoje, horaSP(agora), ontem),
    m.totais({ desde: hoje, ate: hoje }),
    m.totais({ desde: ontem, ate: ontem }),
    m.anuncios({ desde: seteDias, ate: hoje }),
    m.contaAnuncios(),
    pedidosRecentes(3).catch(() => null),
  ]);
  const l: string[] = [];
  l.push(`Situação da entrega: ${e.situacao}${e.motivos.length ? ` (${e.motivos.join('; ')})` : ''}`);
  l.push(`Conta: ${m.STATUS_CONTA[conta.status] || `status ${conta.status}`}${conta.prePaga ? ', pré-paga' : ''}`);
  if (e.horasSemEntrega > 0) l.push(`Horas seguidas sem exibição: ${e.horasSemEntrega}`);
  l.push(`Hoje até agora: gasto ${brl(tHoje.gasto)}, ${tHoje.impressoes} exibições, ${tHoje.cliquesLink} cliques no link, ${tHoje.compras} compras pelo pixel`);
  l.push(`Ontem: gasto ${brl(tOntem.gasto)}, ${tOntem.impressoes} exibições, ${tOntem.cliquesLink} cliques no link, ${tOntem.compras} compras pelo pixel`);
  if (e.saldo !== null) l.push(`Saldo pré-pago: ${brl(e.saldo)}${e.gastoDia ? ` (~${Math.floor(e.saldo / e.gastoDia)} dia(s) no ritmo atual)` : ''}`);
  // Conta pré-paga: a Meta mostra o saldo como "limite de gastos" (spend_cap − gasto). É o mesmo número:
  // recarregar por Pix aumenta os dois. Só a conta no cartão tem um limite separado.
  if (conta.prePaga) l.push('Limite de gastos: na conta pré-paga é o próprio saldo acima (sobe com cada recarga por Pix)');
  else if (conta.limite !== null) {
    const falta = Math.max(0, conta.limite - conta.gastoTotal);
    l.push(`Limite de gastos da conta: faltam ${brl(falta)} de ${brl(conta.limite)}${e.gastoDia ? ` (~${Math.floor(falta / e.gastoDia)} dia(s) no ritmo de ${brl(e.gastoDia)}/dia)` : ''}`);
  } else l.push('Limite de gastos da conta: sem limite');
  if (e.orcamentoDia) l.push(`Orçamento diário somado: ${brl(e.orcamentoDia)}`);
  const ligados = lista.filter((a) => a.status === 'ACTIVE');
  l.push(`Anúncios ligados (7 dias de dados): ${ligados.length ? ligados.map((a) => `${a.nome} [${a.status}] gasto 7d ${brl(a.gasto)}`).join('; ') : 'nenhum'}`);
  // Anúncio velho que não gasta nada com problema não interessa (os de jul/2025 ficam "ligados" sem entregar):
  // só os que gastaram nos 7 dias ou foram criados nos últimos 30 dias.
  const problema = lista.filter(
    (a) => ['DISAPPROVED', 'WITH_ISSUES', 'PENDING_REVIEW', 'IN_PROCESS'].includes(a.status) && (a.gasto > 0 || a.criadoEm > agora - 30 * DIA)
  );
  if (problema.length) l.push(`Anúncios reprovados, com problema ou em análise: ${problema.map((a) => `${a.nome} [${a.status}]${a.motivoReprovacao ? ` motivo: ${a.motivoReprovacao}` : ''}`).join('; ')}`);
  for (const c of e.conjuntos.filter((c) => c.problemas?.length)) l.push(`Conjunto ${c.nome}: ${c.problemas!.join('; ')}`);
  if (pedidos) {
    const pagos = (dia: string) => pedidos.filter((p) => pago(p) && p.pago && diaLocal(p.pago) === dia);
    const meta = (lista: typeof pedidos) => lista.filter((p) => /facebook|instagram|^fb$|^ig$|meta/i.test(p.origem?.source || '')).length;
    const ph = pagos(hoje);
    const po = pagos(ontem);
    l.push(`Vendas pagas no site hoje: ${ph.length} (${brl(ph.reduce((s, p) => s + p.total, 0))}), ${meta(ph)} com origem Meta`);
    l.push(`Vendas pagas no site ontem: ${po.length} (${brl(po.reduce((s, p) => s + p.total, 0))}), ${meta(po)} com origem Meta`);
  } else l.push('Vendas do site: não consegui ler o WooCommerce agora');
  const diasSaldo = e.saldo !== null && e.gastoDia ? Math.floor(e.saldo / e.gastoDia) : null;
  const vendasOntem = pedidos ? pedidos.filter((p) => pago(p) && p.pago && diaLocal(p.pago) === ontem).length : null;
  const destaques: Destaque[] = [
    { rotulo: 'Entrega dos anúncios', valor: e.situacao === 'ok' ? 'Normal' : e.situacao === 'parado' ? 'Parada' : 'Atenção', tom: e.situacao === 'ok' ? 'ok' : e.situacao === 'parado' ? 'ruim' : 'atencao' },
    { rotulo: 'Gasto ontem', valor: brl(tOntem.gasto) },
    { rotulo: 'Vendas pagas ontem (site)', valor: vendasOntem === null ? 'sem leitura' : String(vendasOntem), tom: vendasOntem ? 'ok' : 'neutro' },
    e.saldo !== null
      ? { rotulo: 'Saldo pré-pago', valor: `${brl(e.saldo)}${diasSaldo !== null ? ` · ~${diasSaldo}d` : ''}`, tom: diasSaldo !== null && diasSaldo <= 1 ? 'ruim' : diasSaldo !== null && diasSaldo <= 3 ? 'atencao' : 'ok' }
      : { rotulo: 'Exibições hoje', valor: String(tHoje.impressoes) },
  ];
  return { linhas: l, destaques };
}

async function atendimento(agora: number): Promise<Coleta> {
  const { listarConversas } = await import('../automacao/conversas');
  const r = resumirConversas(await listarConversas(60), agora);
  const l = [
    `Conversas lidas (mais recentes): ${r.lidas}`,
    `Paradas há 30 min ou mais esperando resposta: ${r.paradas.length}`,
    `Passadas para uma pessoa da loja: ${r.comPessoaTotal} (${r.comPessoaSemResposta} com o cliente esperando)`,
    `Sem resposta de propósito (robô ou propaganda de outra empresa): ${r.quietas}`,
    `IA do WhatsApp: ${process.env.WHATSAPP_IA === 'false' ? 'desligada' : 'ligada'}`,
  ];
  for (const p of r.paradas) {
    l.push(
      `${p.ref}: esperando ${p.esperandoMin} min${p.comPessoa ? ', passada para pessoa' : ''}${p.janelaFechaEmH === null ? '' : p.janelaFechaEmH === 0 ? ', janela de 24h já fechou' : `, janela de 24h fecha em ${p.janelaFechaEmH} h`}${p.pedidos.length ? `, pedido(s) #${p.pedidos.join(', #')}` : ''}`
    );
  }
  l.push('Detalhes no painel: Atendimento > WhatsApp');
  const destaques: Destaque[] = [
    { rotulo: 'Conversas esperando resposta', valor: String(r.paradas.length), tom: r.paradas.length ? 'atencao' : 'ok' },
    { rotulo: 'Com pessoa e cliente esperando', valor: String(r.comPessoaSemResposta), tom: r.comPessoaSemResposta ? 'atencao' : 'ok' },
  ];
  return { linhas: l, destaques };
}

async function pedidos(agora: number): Promise<Coleta> {
  const { pedidosRecentes } = await import('../painel/dados');
  const { pendencias } = await import('../painel/metricas');
  const { diasEsperando, ehPendente } = await import('../painel/pendenciasLogica');
  const lista = await pedidosRecentes(30);
  const l: string[] = [];
  const aEnviar = lista.filter(ehPendente).sort((a, b) => (a.pago || a.criado) - (b.pago || b.criado));
  l.push(`Pagos sem rastreio (a enviar): ${aEnviar.length}${aEnviar.length ? `: ${aEnviar.map((p) => `#${p.id} (${diasEsperando(p, agora)} dia(s))`).join(', ')}` : ''}`);
  for (const p of pendencias(lista, { bling: integracoes.bling(), envios: integracoes.melhorEnvio() }, agora)) {
    if (p.tipo === 'pix') continue; // Pix não pago não é pedido pago
    l.push(`${p.titulo}: ${p.pedidos.map((x) => `#${x.id}`).join(', ')}`);
  }
  if (integracoes.melhorEnvio()) {
    const { consultarEnvio } = await import('../automacao/melhorenvio');
    const comEnvio = lista.filter((p) => p.marcas.envio && (p.status === 'processing' || p.status === 'completed')).slice(0, 25);
    const res = await Promise.allSettled(comEnvio.map(async (p) => ({ id: p.id, status: (await consultarEnvio(p.marcas.envio!)).status })));
    const problemas = res.flatMap((r) => (r.status === 'fulfilled' && problemaDoEnvio(r.value.status) ? [`#${r.value.id} ${problemaDoEnvio(r.value.status)}`] : []));
    const falhas = res.filter((r) => r.status === 'rejected').length;
    l.push(`Entregas com problema no Melhor Envio (${comEnvio.length} envios conferidos${falhas ? `, ${falhas} sem resposta` : ''}): ${problemas.length ? problemas.join('; ') : 'nenhuma'}`);
  } else l.push('Entregas: Melhor Envio não configurado, não conferido');
  const atrasados = aEnviar.filter((p) => diasEsperando(p, agora) >= 2).length;
  const destaques: Destaque[] = [
    { rotulo: 'Pagos a enviar', valor: String(aEnviar.length), tom: atrasados ? 'ruim' : aEnviar.length ? 'atencao' : 'ok' },
    { rotulo: 'Esperando há 2 dias ou mais', valor: String(atrasados), tom: atrasados ? 'ruim' : 'ok' },
  ];
  return { linhas: l, destaques };
}

async function conteudo(agora: number): Promise<Coleta> {
  const { listarConteudo } = await import('./conteudo');
  const r = resumirConteudo(await listarConteudo(), agora);
  const fmt = (p: { titulo: string; formato: string; horario: string | null; status: string; nota?: string }) =>
    `${p.horario ?? 'sem horário'} · ${p.formato} · ${p.titulo} · ${p.status}${p.nota ? ` · ${p.nota}` : ''}`;
  const linhas = [
    `Peças de hoje: ${r.hoje.length}`,
    ...r.hoje.map((p) => `hoje: ${fmt(p)}`),
    `Esperando aprovação do Felipe: ${r.esperandoAprovacao.length}`,
    ...r.esperandoAprovacao.map((p) => `aprovar: ${fmt(p)}`),
    `Falharam ao publicar (2 dias): ${r.falhas.length}`,
    ...r.falhas.map((p) => `falha: ${fmt(p)}`),
    `Aprovadas com horário passado e não publicadas: ${r.atrasadas.length}`,
    ...r.atrasadas.map((p) => `atrasada: ${fmt(p)}`),
  ];
  const rascunhosHoje = r.hoje.filter((p) => p.status === 'rascunho').length;
  const destaques: Destaque[] = [
    { rotulo: 'Peças de hoje', valor: String(r.hoje.length) },
    { rotulo: 'Ainda em rascunho hoje', valor: String(rascunhosHoje), tom: rascunhosHoje ? 'atencao' : 'ok' },
    { rotulo: 'Esperando sua aprovação', valor: String(r.esperandoAprovacao.length), tom: r.esperandoAprovacao.length ? 'atencao' : 'ok' },
    { rotulo: 'Falharam ou atrasaram', valor: String(r.falhas.length + r.atrasadas.length), tom: r.falhas.length + r.atrasadas.length ? 'ruim' : 'ok' },
  ];
  return { linhas, destaques };
}

async function redes(agora: number): Promise<Coleta> {
  const s = await import('./social');
  const [com, conv, num] = await Promise.all([s.lerComentarios(), s.lerConversas(), s.lerNumerosRedes()]);
  const comentarios = [...com.instagram.itens, ...com.facebook.itens];
  const conversas = [...conv.instagram.itens, ...conv.facebook.itens];
  if (com.instagram.erro && com.facebook.erro && num.instagram.erro) throw new Error(com.instagram.erro);
  const r = resumirRedes(comentarios, conversas, num.instagram.itens, agora);
  // Seguidores: guarda o 1º número de cada dia para comparar com ontem.
  const hoje = diaSPAgentes(agora);
  const ontem = diaSPAgentes(agora - DIA);
  type Snap = { ig?: number; fb?: number };
  const chave = (d: string) => `growth:agentes:seguidores:${d}`;
  const [snapHoje, snapOntem] = await Promise.all([kvGet<Snap>(chave(hoje)).catch(() => null), kvGet<Snap>(chave(ontem)).catch(() => null)]);
  if (!snapHoje && (num.instagram.seguidores !== undefined || num.facebook.seguidores !== undefined)) {
    await kvSet(chave(hoje), { ig: num.instagram.seguidores, fb: num.facebook.seguidores }, 40 * 86_400).catch(() => {});
  }
  const variacao = (agoraN?: number, antes?: number) => (agoraN === undefined || antes === undefined ? '' : ` (${agoraN - antes >= 0 ? '+' : ''}${agoraN - antes} desde ontem)`);
  const l: string[] = [];
  l.push(`Comentários sem resposta da loja (últimos 12 posts de cada rede, até 3 dias): ${r.totalSemResposta}`);
  for (const g of r.semResposta) l.push(`${g.rede} · post "${g.post}": ${g.qtd} sem resposta, o mais antigo há ${g.maisAntigoH} h`);
  for (const [rede, x] of [['Instagram', com.instagram], ['Facebook', com.facebook]] as const) if (x.erro) l.push(`Comentários do ${rede}: não lidos (${x.erro})`);
  const errosDm = [conv.instagram.erro && `Instagram: ${conv.instagram.erro}`, conv.facebook.erro && `Messenger: ${conv.facebook.erro}`].filter(Boolean);
  l.push(`Mensagens diretas esperando resposta (janela de 24 h aberta): ${r.dmsEsperando}${r.dmMaisAntigaH !== null ? `, a mais antiga há ${r.dmMaisAntigaH} h` : ''}${errosDm.length ? ` · não lidas: ${errosDm.join('; ')}` : ''}`);
  l.push(
    num.instagram.seguidores !== undefined
      ? `Seguidores no Instagram: ${num.instagram.seguidores}${variacao(num.instagram.seguidores, snapOntem?.ig)}`
      : `Seguidores no Instagram: não lidos${num.instagram.erro ? ` (${num.instagram.erro})` : ''}`
  );
  l.push(
    num.facebook.seguidores !== undefined
      ? `Seguidores no Facebook: ${num.facebook.seguidores}${variacao(num.facebook.seguidores, snapOntem?.fb)}`
      : `Seguidores no Facebook: não lidos${num.facebook.erro ? ` (${num.facebook.erro})` : ''}`
  );
  l.push(`Posts do Instagram nas últimas 48 h: ${r.posts48h.length}${r.medianaCurtidas !== null ? ` (mediana dos 12 últimos: ${r.medianaCurtidas} curtidas)` : ''}`);
  for (const p of r.posts48h) l.push(`post "${p.resumo}": ${p.curtidas ?? '?'} curtidas, ${p.comentarios ?? '?'} comentários${p.destaque ? ' · DESTAQUE: bem acima da média' : ''}`);
  l.push(num.mencoes.erro ? `Marcações da loja: não lidas (${num.mencoes.erro})` : `Marcações da loja em posts de outros (últimas 24 h): ${num.mencoes.itens.filter((m) => m.em > agora - DIA).length}`);
  l.push('Alcance e salvamentos: aguardando integração (precisa da permissão de estatísticas do Instagram)');
  l.push('Detalhes no painel: Atendimento > Instagram e Facebook');
  const destaques: Destaque[] = [
    { rotulo: 'Comentários sem resposta', valor: String(r.totalSemResposta), tom: r.totalSemResposta ? 'atencao' : 'ok' },
    { rotulo: 'Mensagens diretas esperando', valor: errosDm.length === 2 ? 'sem leitura' : String(r.dmsEsperando), tom: r.dmsEsperando ? 'atencao' : 'neutro' },
    { rotulo: 'Seguidores Instagram', valor: num.instagram.seguidores !== undefined ? `${num.instagram.seguidores}${snapOntem?.ig !== undefined ? ` (${num.instagram.seguidores - snapOntem.ig >= 0 ? '+' : ''}${num.instagram.seguidores - snapOntem.ig})` : ''}` : 'sem leitura' },
    { rotulo: 'Posts em destaque (48 h)', valor: String(r.posts48h.filter((p) => p.destaque).length), tom: r.posts48h.some((p) => p.destaque) ? 'ok' : 'neutro' },
  ];
  return { linhas: l, destaques };
}

/** Monta as 5 seções (cada uma falha sozinha, sem derrubar as outras). */
export async function montarResumoAgentes(agora = Date.now()) {
  const secoes = await Promise.all([
    secao('Anúncios', () => anuncios(agora)),
    secao('Atendimento', () => atendimento(agora)),
    secao('Pedidos', () => pedidos(agora)),
    secao('Conteúdo', () => conteudo(agora)),
    secao('Redes sociais', () => redes(agora)),
  ]);
  return { secoes, ...montarEmail(secoes, agora) };
}

/**
 * Passo `agentes` do cron. Sem `forcar`, só manda no horário devido (SLOTS_AGENTES) e 1 vez por horário.
 * Devolve só situação (o retorno vai para o log PÚBLICO do GitHub Actions): nada de números da loja.
 */
export async function rotinaResumoAgentes(forcar = false, agora = Date.now()) {
  const para = (process.env.AGENTES_EMAIL || '').trim();
  if (!para) return { pulado: 'AGENTES_EMAIL não configurado' };
  if (!integracoes.email()) return { pulado: 'e-mail (Resend) não configurado' };
  const devido = slotDevido(agora);
  if (!forcar) {
    if (!devido) return { pulado: 'fora do horário de envio' };
    if (!(await adquirirTrava(`growth:agentes:enviado:${devido.chave}`, 2 * 86_400))) return { pulado: `horário ${devido.slot} já enviado` };
  }
  const r = await montarResumoAgentes(agora);
  // O PDF é só para o Felipe; se falhar, o e-mail sai sem ele (os agentes leem o texto).
  const pdf = await (await import('./agentesPdf')).gerarPdfResumo(r.secoes, agora).catch(() => null);
  const nomePdf = `resumo-samba-vest-${diaSPAgentes(agora)}-${(devido?.slot ?? 'manual').replace(':', 'h')}.pdf`;
  await enviarEmail(para, `[${config.lojaNome}] ${r.assunto}`, r.html, {
    texto: r.texto,
    anexos: pdf ? [{ filename: nomePdf, content: Buffer.from(pdf).toString('base64') }] : [],
  });
  await kvSet(CHAVE_ULTIMO, { em: agora, secoes: r.secoes.map((s) => ({ titulo: s.titulo, ok: s.ok, erro: s.erro })) }, 30 * 86_400).catch(() => {});
  return { enviado: true, marca: MARCA_RESUMO, horario: devido?.slot ?? 'manual', secoes: Object.fromEntries(r.secoes.map((s) => [s.titulo, s.ok ? 'lido' : 'não lido'])) };
}
