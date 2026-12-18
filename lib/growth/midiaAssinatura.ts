// Endereço assinado das telas geradas (/api/midia/conteudo/<id>/<n>?t=...&s=...).
//
// A imagem precisa de um endereço público para a Meta buscar na hora de publicar, mas não deve
// ser adivinhável: a assinatura (HMAC com a senha do painel) amarra a peça, o número da tela e a
// última edição. Editou a peça, o endereço antigo deixa de valer e a imagem sai com o texto novo.
import crypto from 'node:crypto';

const CONTEXTO = 'sambavest-midia-v1';

export function assinarTela(segredo: string, id: string, n: number, marca: number): string {
  return crypto.createHmac('sha256', segredo).update(`${CONTEXTO}|${id}|${n}|${marca}`).digest('hex').slice(0, 32);
}

export function conferirTela(segredo: string, id: string, n: number, marca: number, assinatura: string): boolean {
  const esperada = assinarTela(segredo, id, n, marca);
  if (assinatura.length !== esperada.length) return false;
  return crypto.timingSafeEqual(Buffer.from(assinatura), Buffer.from(esperada));
}

/** Caminho relativo da tela n (começa em 1). */
export function caminhoTela(segredo: string, id: string, n: number, marca: number): string {
  return `/api/midia/conteudo/${encodeURIComponent(id)}/${n}?t=${marca}&s=${assinarTela(segredo, id, n, marca)}`;
}
