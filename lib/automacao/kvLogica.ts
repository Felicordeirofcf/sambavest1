// Regras puras do banco (sem rede), testadas em tests/kv.test.ts.

/** Divide a lista em pedaços de até `tamanho` itens, na mesma ordem. */
export function emLotes<T>(lista: T[], tamanho: number): T[][] {
  const n = Math.max(1, Math.floor(tamanho));
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += n) lotes.push(lista.slice(i, i + n));
  return lotes;
}

/**
 * Lê muitas chaves com poucos comandos: um MGET por lote conta como 1 comando no Upstash, e um GET
 * por chave conta como 1 cada. Devolve os valores na ordem das chaves (null = não existe).
 * `tolerante`: lote que falhar vira null em vez de derrubar a leitura toda.
 */
export async function lerEmLotes<T>(
  chaves: string[],
  tamanho: number,
  ler: (lote: string[]) => Promise<(T | null)[]>,
  tolerante = false
): Promise<(T | null)[]> {
  const partes = await Promise.all(
    emLotes(chaves, tamanho).map((lote) => {
      const lido = ler(lote);
      return tolerante ? lido.catch(() => lote.map(() => null)) : lido;
    })
  );
  return partes.flat();
}

export const LIMITE_DO_MES = 'o banco de dados do painel chegou ao limite de acessos do mês';

/** Troca o erro cru do limite do Upstash por uma frase curta; os outros erros passam como vieram. */
export function motivoDoErro(erro: string): string {
  return /max requests limit exceeded/i.test(erro) ? LIMITE_DO_MES : erro;
}

/**
 * Sem banco não há onde anotar "já avisei". O aviso de banco parado sai então só no começo destas
 * horas de São Paulo, para o dono ficar sabendo sem receber a mesma mensagem a cada rodada.
 */
export function horaDeAvisarBancoParado(agora: number): boolean {
  const [h, m] = new Date(agora).toLocaleTimeString('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
  return [9, 15, 21].includes(h) && m < 15;
}

/** Junta "Fonte: motivo" com o mesmo motivo numa frase só: "Metas, WhatsApp (motivo)". */
export function agruparFalhas(falhas: string[]): string {
  const porMotivo = new Map<string, string[]>();
  for (const f of falhas) {
    const i = f.indexOf(': ');
    const fonte = i > 0 ? f.slice(0, i) : f;
    const motivo = i > 0 ? f.slice(i + 2) : '';
    porMotivo.set(motivo, [...(porMotivo.get(motivo) || []), fonte]);
  }
  return [...porMotivo].map(([motivo, fontes]) => (motivo ? `${fontes.join(', ')} (${motivo})` : fontes.join(', '))).join('; ');
}
