// Triagem de quem escreve primeiro para a loja (contato novo, sem campanha nem aviso antes).
// Ideia: a IA responde cliente de verdade e fica calada com golpe, propaganda e robô de outra empresa.
//  1) Veio de anúncio (clique no botão do WhatsApp do anúncio)  -> responde.
//  2) Tem sinal de golpe/robô (link, menu automático, "parceria", "empréstimo"...) -> não responde, vai para uma pessoa.
//  3) Fala de compra (camisa, tamanho, preço, frete, escola...) ou é um "oi/bom dia" curto -> responde.
//  4) O resto -> responde também. 23/12: dois clientes de verdade ficaram sem resposta por
//     escreverem algo fora da lista de palavras de compra. A IA ainda pode ficar calada
//     sozinha (nao_responder) se perceber que é robô, e o limite por hora segura loop.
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

/** A mensagem chegou pelo botão de WhatsApp de um anúncio (Click to WhatsApp). */
export function mensagemDeAnuncio(message: unknown): boolean {
  try {
    const s = JSON.stringify(message || {});
    return /externalAdReply|"conversionSource"|ctwa|"entryPointConversionSource":"(ctwa|ad)/i.test(s);
  } catch {
    return false;
  }
}

/** Corta loop com robô de outra empresa: a IA não manda mais que `max` mensagens por hora na mesma conversa. */
export function excedeuLimiteRobo(mensagens: { de: string; em: number }[], agora = Date.now(), max = 8): boolean {
  return mensagens.filter((m) => m.de === 'robo' && agora - m.em < 3_600_000).length >= max;
}
