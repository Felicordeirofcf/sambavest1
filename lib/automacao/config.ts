// Configuração central das automações da Samba Vest.
// Tudo vem de variáveis de ambiente (Vercel → Settings → Environment Variables).
// Cada integração só liga quando as variáveis dela estão preenchidas.

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== '' ? v.trim() : undefined;
}

function flag(name: string, padrao: boolean): boolean {
  const v = env(name);
  if (v === undefined) return padrao;
  return ['1', 'true', 'sim', 'yes', 'on'].includes(v.toLowerCase());
}

function num(name: string, padrao: number): number {
  const v = Number(env(name));
  return Number.isFinite(v) && v > 0 ? v : padrao;
}

function num0(name: string, padrao: number): number {
  const v = Number(env(name));
  return env(name) !== undefined && Number.isFinite(v) && v >= 0 ? v : padrao;
}

function lista(name: string, padrao: string): number[] {
  const v = env(name) ?? padrao;
  if (v.toLowerCase() === 'todos') return [];
  return v.split(',').map((s) => Number(s.trim())).filter((n) => n > 0);
}

export const config = {
  siteUrl: env('NEXT_PUBLIC_SITE_URL') || 'https://sambavest.com',
  lojaNome: env('LOJA_NOME') || 'Samba Vest',
  /** Usado no pedido quando o cliente não quer dar o e-mail: o aviso vai por WhatsApp. */
  lojaEmail: env('LOJA_EMAIL') || 'adm@sambavest.com',

  woo: {
    url: env('NEXT_PUBLIC_WC_URL') || 'https://api.sambavest.com',
    key: env('WC_CONSUMER_KEY'),
    secret: env('WC_CONSUMER_SECRET'),
    webhookSecret: env('WC_WEBHOOK_SECRET'),
    // Ao receber o código de rastreio, muda o pedido para "Concluído".
    concluirAoEnviar: flag('WC_CONCLUIR_AO_ENVIAR', true),
  },

  kv: {
    // Upstash Redis (Vercel Marketplace → Upstash). Aceita os dois nomes de variável.
    url: env('KV_REST_API_URL') || env('UPSTASH_REDIS_REST_URL'),
    token: env('KV_REST_API_TOKEN') || env('UPSTASH_REDIS_REST_TOKEN'),
  },

  cronSecret: env('CRON_SECRET'),

  bling: {
    clientId: env('BLING_CLIENT_ID'),
    clientSecret: env('BLING_CLIENT_SECRET'),
    // Usados só na primeira vez; depois os tokens renovados ficam salvos no KV.
    accessToken: env('BLING_ACCESS_TOKEN'),
    refreshToken: env('BLING_REFRESH_TOKEN'),
    lojaId: env('BLING_LOJA_ID'),
    enviarPedidos: flag('BLING_ENVIAR_PEDIDOS', true),
    emitirNfe: flag('BLING_EMITIR_NFE', false),
    sincronizarEstoque: flag('BLING_SINCRONIZAR_ESTOQUE', false),
  },

  melhorEnvio: {
    token: env('MELHOR_ENVIO_TOKEN'),
    sandbox: flag('MELHOR_ENVIO_SANDBOX', false),
    userAgent: env('MELHOR_ENVIO_USER_AGENT') || 'Samba Vest',
    // Nota e etiqueta são feitas pelo Bling: o site não cria envios no Melhor Envio (ligue com true para voltar)
    criarEnvios: flag('MELHOR_ENVIO_CRIAR_ENVIOS', false),
    // Compra a etiqueta com o saldo da carteira do Melhor Envio. Desligado por padrão.
    comprarEtiqueta: flag('MELHOR_ENVIO_COMPRAR_ETIQUETA', false),
    // Client secret do aplicativo do Melhor Envio (Área Dev). Valida a assinatura dos webhooks.
    webhookSecret: env('MELHOR_ENVIO_WEBHOOK_SECRET') || env('MELHOR_ENVIO_CLIENT_SECRET'),
    // Serviços oferecidos na cotação (IDs do Melhor Envio). Padrão: Correios PAC, SEDEX e Mini Envios,
    // Jadlog .Package e .Com, Loggi Express e Jadlog .Package Centralizado.
    // Vazio ("todos") mostra tudo o que o Melhor Envio devolver.
    servicos: lista('MELHOR_ENVIO_SERVICOS', '1,2,17,3,4,31,27'),
    // Agência de postagem por serviço, quando a transportadora exige (Jadlog, Azul, Latam...).
    // Formato: "3:123,4:123" (serviço:agência).
    agencias: Object.fromEntries(
      (env('MELHOR_ENVIO_AGENCIAS') || '')
        .split(',')
        .map((par) => par.split(':').map((s) => Number(s.trim())))
        .filter(([s, a]) => s > 0 && a > 0)
    ) as Record<number, number>,
    // Pacote: o mesmo na cotação do checkout e na etiqueta.
    pesoPorPecaKg: num('PESO_POR_PECA_KG', 0.3),
    pesoCaixaKg: num0('PESO_CAIXA_KG', 0),
    caixa: {
      largura: num('CAIXA_LARGURA_CM', 20),
      altura: num('CAIXA_ALTURA_CM', 10),
      comprimento: num('CAIXA_COMPRIMENTO_CM', 15),
    },
    remetente: {
      nome: env('REMETENTE_NOME') || 'Samba Vest',
      telefone: env('REMETENTE_TELEFONE'),
      email: env('REMETENTE_EMAIL'),
      documento: env('REMETENTE_CPF'),
      cnpj: env('REMETENTE_CNPJ'),
      ie: env('REMETENTE_IE'),
      endereco: env('REMETENTE_ENDERECO'),
      numero: env('REMETENTE_NUMERO'),
      complemento: env('REMETENTE_COMPLEMENTO'),
      bairro: env('REMETENTE_BAIRRO'),
      cidade: env('REMETENTE_CIDADE'),
      uf: env('REMETENTE_UF'),
      cep: env('CEP_ORIGEM'),
    },
  },

  whatsapp: {
    // PAUSA DE ENVIO EM MASSA (11/12/2026: o número 9903 tomou restrição). Ligada por padrão:
    // bloqueia o "rastreio-whatsapp" em lote e a marcação do disparo de campanha. NÃO afeta
    // responder quem escreve (atendimento e IA), o aviso individual de pagamento aprovado/pedido
    // enviado, nem os lembretes de Pix/cartão/carrinho (esses seguem WHATSAPP_LEMBRETES, a pedido
    // do dono). Para voltar: WHATSAPP_PAUSA_EM_MASSA=false.
    pausaEmMassa: flag('WHATSAPP_PAUSA_EM_MASSA', true),
    token: env('WHATSAPP_TOKEN'),
    phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID'),
    // Versão da Graph API. Versões antigas saem do ar ~2 anos após o lançamento.
    apiVersion: env('WHATSAPP_API_VERSION') || 'v23.0',
    // Webhook de mensagens recebidas (Meta → /api/webhooks/whatsapp)
    verifyToken: env('WHATSAPP_VERIFY_TOKEN'),
    appSecret: env('WHATSAPP_APP_SECRET'),
    // Número do dono (55 + DDD + número) para receber alertas de mensagens novas
    numeroDono: env('WHATSAPP_NUMERO_DONO'),
    // Template opcional para alertar o dono quando a janela de 24h dele estiver fechada
    templateAlertaDono: env('WHATSAPP_TEMPLATE_ALERTA_DONO'),
    // Não repete o alerta da mesma conversa antes deste intervalo (minutos)
    alertaIntervaloMin: num('WHATSAPP_ALERTA_INTERVALO_MIN', 15),
    // Coexistência: o número continua no app WhatsApp Business (celular e PC) e também na API.
    // O site recebe cópia do que você manda pelo app (campo smb_message_echoes).
    coexistencia: flag('WHATSAPP_COEXISTENCIA', false),
    // Quando alertar o dono: todas | humano (só quando precisa de uma pessoa) | nenhum.
    // Padrão: "humano" com coexistência (você já vê tudo no app), "todas" sem.
    alertas: (env('WHATSAPP_ALERTAS') || (flag('WHATSAPP_COEXISTENCIA', false) ? 'humano' : 'todas')).toLowerCase(),
    // Sem senha própria, o atendimento usa a mesma senha do painel de gestão (/painel).
    painelSenha: env('ATENDIMENTO_SENHA') || env('PAINEL_SENHA'),
    respostas: {
      // Liga as respostas automáticas (status do pedido, tamanhos, prazo)
      ativas: flag('WHATSAPP_RESPOSTAS_AUTOMATICAS', false),
      // Textos aprovados pelo dono. Vazio = essa dúvida vai para o atendimento humano.
      // Placeholders aceitos: {nome}, {pedido}, {status}, {rastreio}, {link}, {site}
      status: env('WHATSAPP_RESPOSTA_STATUS'),
      tamanhos: env('WHATSAPP_RESPOSTA_TAMANHOS'),
      // Prazo informado pelo dono: 3 a 7 dias úteis.
      prazo: env('WHATSAPP_RESPOSTA_PRAZO') || 'O prazo de envio é de 3 a 7 dias úteis.',
      boasVindas: env('WHATSAPP_RESPOSTA_BOAS_VINDAS'),
      humano: env('WHATSAPP_RESPOSTA_HUMANO'),
      // Só responde automaticamente quem a loja já procurou antes (campanha, aviso de
      // pedido, lembrete de carrinho ou mensagem de uma pessoa). Contato que chega
      // sozinho vai para uma pessoa. Desligue com WHATSAPP_SO_QUEM_JA_FALAMOS=false.
      soQuemJaFalamos: flag('WHATSAPP_SO_QUEM_JA_FALAMOS', true),
      // Depois que a conversa vai para o humano, o robô fica quieto por estas horas
      // 12h era a conversa inteira: uma resposta de manha matava o atendimento ate a noite.
      silencioHoras: num('WHATSAPP_HUMANO_SILENCIO_HORAS', 2),
    },
    // Atendente com IA (Claude). Sem WHATSAPP_IA=true ou sem a chave, segue o robô de regras.
    ia: {
      ativa: flag('WHATSAPP_IA', false),
      chave: env('ANTHROPIC_API_KEY'),
      // Haiku: rápido e barato para atendimento. Troque por um Sonnet se quiser respostas mais elaboradas.
      modelo: env('WHATSAPP_IA_MODELO') || 'claude-haiku-5-5',
      // Texto livre com o que a IA pode afirmar além do que as ferramentas trazem:
      // medidas das camisas, formas de pagamento, horário de atendimento, promoções vigentes...
      // Use \n para quebrar linha. Tudo que não estiver aqui nem nas ferramentas vai para uma pessoa.
      conhecimento: env('WHATSAPP_IA_CONHECIMENTO'),
      // Quantas mensagens anteriores da conversa a IA lê (contexto). Mais = mais caro.
      // 12 era pouco: numa venda real (foto, tamanho, CEP, escolha de escola, pagamento)
      // o começo da conversa saía da janela e a IA repetia pergunta já respondida ou
      // esquecia o que o cliente tinha escolhido. Com cache de prompt o custo disso é baixo.
      historico: num('WHATSAPP_IA_HISTORICO', 40),
    },
    idioma: env('WHATSAPP_TEMPLATE_IDIOMA') || 'pt_BR',
    templates: {
      recebido: env('WHATSAPP_TEMPLATE_RECEBIDO'),
      pago: env('WHATSAPP_TEMPLATE_PAGO') || 'pagamento_aprovado',
      enviado: env('WHATSAPP_TEMPLATE_ENVIADO') || 'pedido_enviado',
      pixLembrete: env('WHATSAPP_TEMPLATE_PIX_LEMBRETE') || 'lembrete_pix',
    },
  },

  // Evolution API (WhatsApp pelo QR Code, não oficial). Recebe e responde as conversas do painel;
  // com WHATSAPP_IA=true a IA responde os clientes por ela (mesmo fluxo da API oficial).
  evolution: {
    // Aceita o endereço copiado do gerenciador (…/manager) e barras no final
    url: (env('EVOLUTION_URL') || '').trim().replace(/\/+$/, '').replace(/\/manager$/i, '') || undefined,
    apiKey: env('EVOLUTION_API_KEY'),
    instancia: env('EVOLUTION_INSTANCIA') || 'sambavest',
    // Senha que vai na URL do webhook (?token=...), para só a Evolution conseguir entregar mensagens
    webhookToken: env('EVOLUTION_WEBHOOK_TOKEN'),
  },

  // Alertas para o celular do dono (venda, Pix parado, estoque, erros, resumo do dia)
  alertas: {
    // Robô do Telegram (crie no @BotFather). O chat é conectado pelo painel (/painel/alertas).
    telegramToken: env('TELEGRAM_BOT_TOKEN'),
    telegramChatId: env('TELEGRAM_CHAT_ID'),
    // WhatsApp pessoal (55 + DDD + número), enviado pela Evolution quando ela estiver ligada
    whatsappNumero: env('ALERTA_WHATSAPP_NUMERO') || env('WHATSAPP_NUMERO_DONO'),
    // Hora do resumo do dia (horário de Brasília)
    horaResumo: num('ALERTA_HORA_RESUMO', 21),
    // Pix parado há mais de X minutos vira alerta
    pixMinutos: num('ALERTA_PIX_MINUTOS', 30),
    // Tamanho com menos de X unidades vira alerta
    estoqueMinimo: num('ALERTA_ESTOQUE_MINIMO', 3),
  },

  email: {
    resendKey: env('RESEND_API_KEY'),
    remetente: env('EMAIL_REMETENTE'),
    admin: env('EMAIL_ADMIN'),
  },

  meta: {
    // Mesmo ID do Pixel usado no site
    pixelId: env('META_PIXEL_ID') || env('NEXT_PUBLIC_FACEBOOK_PIXEL_ID') || '2779685332183949',
    capiToken: env('META_CAPI_TOKEN'),
    // Código de teste do Gerenciador de Eventos (aba "Testar eventos"). Apague depois de testar.
    testEventCode: env('META_TEST_EVENT_CODE'),
  },

  // Relatórios dos anúncios (Marketing API, só leitura). Token de usuário do sistema com "ads_read".
  metaAds: {
    token: env('META_ADS_TOKEN'),
    conta: (env('META_AD_ACCOUNT_ID') || '315563831612360').replace(/^act_/, ''),
    versao: env('META_API_VERSION') || 'v23.0',
  },

  avisos: {
    // "Pedido recebido" (antes do pagamento) é opcional.
    recebido: flag('AVISAR_PEDIDO_RECEBIDO', false),
    // Eventos que também vão por e-mail. O WooCommerce já manda e-mail de pagamento
    // aprovado e de pedido concluído, então por padrão só enviamos rastreio e lembrete de Pix.
    eventosEmail: (env('AVISOS_EMAIL_EVENTOS') || 'enviado,pixLembrete').split(',').map((s) => s.trim()),
  },

  pix: {
    // 40 min: e quando o Pix da AppMax expira. Uma tentativa so, nunca mais que isso -
    // somando a mensagem original, o cliente recebe no maximo DUAS. Quem nao pagou
    // depois da segunda nao vai pagar por insistencia, so vai se irritar.
    lembreteAposMinutos: num('PIX_LEMBRETE_APOS_MINUTOS', 40),
    lembreteAteHoras: num('PIX_LEMBRETE_ATE_HORAS', 24),
  },
};

/**
 * Ambiente de testes (cópia do painel num preview da Vercel): PAINEL_TESTE=1.
 * Os dados do KV ganham o prefixo "teste:" (a produção fica intocada) e tudo o que fala com
 * fora (Bling, Melhor Envio, WhatsApp, e-mail, Meta, Telegram, gravações no WooCommerce) fica desligado.
 */
export function modoTeste(): boolean {
  return flag('PAINEL_TESTE', false);
}

/** Erro padrão quando algo que sairia do painel é chamado no ambiente de testes. */
export function bloqueadoNoTeste(o_que: string): Error {
  return new Error(`${o_que} fica desligado no ambiente de testes (nada sai daqui).`);
}

const foraDoTeste = (ligado: boolean) => ligado && !modoTeste();

export const integracoes = {
  woo: () => Boolean(config.woo.key && config.woo.secret),
  kv: () => Boolean(config.kv.url && config.kv.token),
  bling: () => foraDoTeste(Boolean(config.bling.clientId && config.bling.clientSecret)),
  melhorEnvio: () => foraDoTeste(Boolean(config.melhorEnvio.token)),
  whatsapp: () => foraDoTeste(Boolean(config.whatsapp.token && config.whatsapp.phoneNumberId)),
  evolution: () => foraDoTeste(Boolean(config.evolution.url && config.evolution.apiKey && config.evolution.webhookToken)),
  email: () => foraDoTeste(Boolean(config.email.resendKey && config.email.remetente)),
  meta: () => foraDoTeste(Boolean(config.meta.pixelId && config.meta.capiToken)),
  telegram: () => foraDoTeste(Boolean(config.alertas.telegramToken)),
  metaAds: () => foraDoTeste(Boolean(config.metaAds.token && config.metaAds.conta)),
};
