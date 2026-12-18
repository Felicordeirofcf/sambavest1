// Partes puras da conexão com a Meta (testadas sem banco): cifra do token e escolha da Página.
import crypto from 'node:crypto';

export type PaginaCandidata = { id: string; nome: string; igId?: string; igUsuario?: string; token: string };

/** AES-256-GCM; devolve iv.tag.dados em base64url. */
export function cifrarCom(texto: string, k: Buffer): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const dados = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), dados].map((b) => b.toString('base64url')).join('.');
}

export function decifrarCom(guardado: string, k: Buffer): string {
  const [iv, tag, dados] = guardado.split('.').map((p) => Buffer.from(p, 'base64url'));
  const d = crypto.createDecipheriv('aes-256-gcm', k, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(dados), d.final()]).toString('utf8');
}

/** Se só há uma Página, ou uma só com "samba" no nome, escolhe sozinho; senão devolve null. */
export function escolherPagina(lista: PaginaCandidata[]): PaginaCandidata | null {
  if (lista.length === 1) return lista[0];
  const samba = lista.filter((p) => /samba/i.test(p.nome));
  return samba.length === 1 ? samba[0] : null;
}
