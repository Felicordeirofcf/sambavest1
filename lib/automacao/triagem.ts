// Triagem de quem escreve primeiro para a loja (contato novo, sem campanha nem aviso antes).
// Ideia: a IA responde cliente de verdade e fica calada com golpe, propaganda e robô de outra empresa.
//  1) Veio de anúncio (clique no botão do WhatsApp do anúncio)  -> responde.
//  2) Tem sinal de golpe/robô (link, menu automático, "parceria", "empréstimo"...) -> não responde, vai para uma pessoa.
//  3) Fala de compra (camisa, tamanho, preço, frete, escola...) ou é um "oi/bom dia" curto -> responde.
//  4) O resto -> responde também: cliente de verdade nem sempre usa uma palavra de compra. A IA
//     ainda pode ficar calada sozinha (nao_responder) se perceber que é robô.
// Aviso automático de empresa (mensagemAutomaticaDeEmpresa) nem chega aqui: fica sem resposta.
// Depois da primeira resposta, a própria IA ainda pode calar (semResposta) se perceber que é robô,
// e o limite por hora em `excedeuLimiteRobo` corta conversa em loop com outro robô.

const sem = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const SINAIS_ROBO_OU_GOLPE = [
  /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|site|online|shop|store|link|ly)(\.br)?\b/,
  /\bdigite\s+\d|\bopcao\s+\d|\bmenu\b|\b1\s*[-–)]\s*\w+.*\b2\s*[-–)]/,
  /mensagem automatica|atendimento automatico|resposta automatica|assistente virtual|sou um robo|sou uma ia/,
  /parceria|proposta comercial|representante comercial|nossa empresa|nossos servicos|agencia|marketing digital|trafego pago|gestor de trafego|seguidores|impulsionar/,
  /emprestimo|credito pre.?aprovado|consignado|investimento|renda extra|ganhe dinheiro|lucro garantido|bitcoin|cripto|apostas?\b|bet\b|cassino|pix premiado|premiad[oa]|sorteio|voce ganhou/,
  /codigo de (verificacao|seguranca|confirmacao)|atualize seus dados|conta (sera )?bloqueada|boleto (em )?atraso|divida|cpf (irregular|bloqueado)/,
  /\bcnpj\b|nota fiscal eletronica|fornecedor|atacado|revenda|catalogo de produtos/,
];

const SINAIS_COMPRA = [
  /camis[ae]|blusa|abada|fantasia|kit|combo|enredo|carnaval|samba|escola/,
  /grande rio|beija.?flor|mangueira|salgueiro|portela|imperatriz|vila isabel|viradouro|mocidade|tijuca|tuiuti|sao clemente|uniao da ilha|vai.?vai|gavioes|mancha verde/,
  /tamanho|\b(pp|p|m|g|gg|xg|xgg|exg|g\d)\b|medida|infantil|baby ?look|feminin|masculin|unissex|unisex/,
  /preco|valor|quanto (custa|fica|e|sai)|\bcomprar|\bcompra|pedido|encomenda|frete|entrega|envio|prazo|rastreio|correios|pix|cartao|parcel|desconto|cupom|promoc/,
  /tem (disponivel|ainda|esse|essa|a da|a do)|disponivel|estoque|vi (o|no|seu|sua) (anuncio|insta|instagram|site|story|post)|anuncio/,
];

const SAUDACAO_CURTA = /^(oi+|ola+|opa|e ai|eai|bom dia|boa tarde|boa noite|tudo bem|blz|salve|hello|hi)\b[\s!.,?🙂😊👋]*\S{0,20}$/;

export type Triagem = { responder: boolean; motivo: string };

export function triagemContatoNovo(texto: string, veioDeAnuncio: boolean): Triagem {
  const t = sem(texto).trim();
  if (veioDeAnuncio) return { responder: true, motivo: 'veio de anúncio' };
  if (!t) return { responder: false, motivo: 'sem texto' };
  if (t.length > 500) return { responder: false, motivo: 'texto longo demais (cara de robô/propaganda)' };
  for (const re of SINAIS_ROBO_OU_GOLPE) if (re.test(t)) return { responder: false, motivo: 'sinal de golpe, propaganda ou robô' };
  for (const re of SINAIS_COMPRA) if (re.test(t)) return { responder: true, motivo: 'fala de compra' };
  if (t.length <= 40 && SAUDACAO_CURTA.test(t)) return { responder: true, motivo: 'saudação curta' };
  return { responder: true, motivo: 'contato novo sem sinal de golpe (a IA decide)' };
}

const FALA_DE_ENTREGA =
  /rastre|transportadora|encomenda|meu pedido|minha(s)? (camisa|compra)|nao (chegou|veio|abre|atualiza|aparece|recebi)|cade\b|onde (esta|anda)|atras(ad|o)|demora|extravi|devolvid/;

/**
 * Cliente com pedido já enviado falando da entrega ou do rastreio (29/12): a IA tentou passar para
 * uma pessoa em 4 mensagens seguidas e o site devolveu todas, porque "rastreio" não estava na lista
 * de motivos. Sem pedido enviado, a mesma pergunta é de quem está comprando: a IA responde.
 */
export function problemaDeEntrega(falas: string[], temPedidoEnviado: boolean): boolean {
  return temPedidoEnviado && FALA_DE_ENTREGA.test(sem(falas.join('\n')));
}

/** Passada para uma pessoa (pela loja ou pela IA) e ainda não devolvida nem respondida. */
export function conversaComPessoa(c: { soHumano?: boolean; humanoAte?: number; aguardaPessoa?: boolean }, agora: number): boolean {
  return Boolean(c.soHumano || c.aguardaPessoa || (c.humanoAte && c.humanoAte > agora));
}

/** A mensagem chegou pelo botão de WhatsApp de um anúncio (Click to WhatsApp). */
export function mensagemDeAnuncio(message: unknown): boolean {
  try {
    const s = JSON.stringify(message || {});
    return /externalAdReply|"conversionSource"|ctwa|"entryPointConversionSource":"(ctwa|ad)/i.test(s);
  } catch {
    return false;
  }
}

/**
 * Mensagem que só conta de empresa (API oficial) consegue mandar: modelo, botões, lista.
 * Cliente comum não tem como enviar isso, então é aviso automático de outra empresa.
 * [placeholderMessage] fica de fora: é mensagem de cliente que o WhatsApp ainda não abriu.
 */
export function mensagemAutomaticaDeEmpresa(texto: string): boolean {
  return /^\[(templateMessage|buttonsMessage|listMessage|interactiveMessage|highlyStructuredMessage)\]$/.test(texto.trim());
}

const FALA_DE_ROBO =
  /mensagem automatica|atendimento automatico|resposta automatica|assistente (virtual|digital|bancari[oa]|financeir[oa]|inteligente)|sou (um|o|seu) robo|sou uma ia\b|\bdigite\s+\d|nao consegui processar sua solicitacao/;

/** Do outro lado parece um robô: se apresenta como um, ou repete a mesma frase 3 vezes. */
export function pareceRobo(falas: string[]): boolean {
  const vezes = new Map<string, number>();
  for (const f of falas) {
    const t = sem(f).trim();
    if (FALA_DE_ROBO.test(t) || mensagemAutomaticaDeEmpresa(f)) return true;
    if (t.length < 15) continue; // "sim", "ok", "bom dia" se repetem em conversa normal
    const n = (vezes.get(t) || 0) + 1;
    if (n >= 3) return true;
    vezes.set(t, n);
  }
  return false;
}

/**
 * Corta loop com robô de outra empresa.
 * Aconteceu em 27/12: um cliente comprando fez 8 perguntas em 6 minutos, bateu no limite fixo de
 * 8 respostas por hora e ficou sem resposta no meio da venda. Agora as 8 respostas só param a IA
 * se o outro lado parecer robô; para qualquer conversa, o teto é `teto` respostas por hora.
 */
export function excedeuLimiteRobo(mensagens: { de: string; em: number; texto?: string }[], agora = Date.now(), max = 8, teto = 30): boolean {
  const ultimaHora = mensagens.filter((m) => agora - m.em < 3_600_000);
  const daIA = ultimaHora.filter((m) => m.de === 'robo').length;
  if (daIA >= teto) return true;
  return daIA >= max && pareceRobo(ultimaHora.filter((m) => m.de === 'cliente').map((m) => m.texto || ''));
}
