// Registro de auditoria do painel: quem fez o quê, quando e de onde.
//
// Guardado num sorted set do Upstash (pontuação = data em ms), então ler os
// últimos eventos é barato e não precisa de banco novo. Nunca derruba a ação:
// se o registro falhar, a ação do painel continua normalmente.
import { headers } from 'next/headers';
import { kvZAdd, kvZRemAbaixoDe, kvZRevRange } from '../automacao/kv';

const CHAVE = 'auditoria:painel';
const GUARDAR_DIAS = 90;

export type Acao = {
  em: number;
  acao: string;
  detalhe?: string;
  ip?: string;
};

async function origem(): Promise<string> {
  try {
    const h = await headers();
    return (h.get('x-forwarded-for') || '').split(',')[0].trim() || 'desconhecido';
  } catch {
    return 'desconhecido';
  }
}

/** Anota uma ação do painel. Nunca lança erro. */
export async function auditar(acao: string, detalhe?: string): Promise<void> {
  try {
    const registro: Acao = { em: Date.now(), acao, detalhe: detalhe?.slice(0, 200), ip: await origem() };
    // o membro precisa ser único, senão o sorted set sobrescreve ações iguais no mesmo ms
    await kvZAdd(CHAVE, registro.em, JSON.stringify({ ...registro, n: Math.random().toString(36).slice(2, 8) }));
    if (Math.random() < 0.02) await kvZRemAbaixoDe(CHAVE, Date.now() - GUARDAR_DIAS * 86_400_000);
  } catch {
    // auditoria nunca atrapalha o painel
  }
}

/** Últimas ações, da mais recente para a mais antiga. */
export async function ultimasAcoes(quantidade = 50): Promise<Acao[]> {
  try {
    const itens = await kvZRevRange(CHAVE, 0, quantidade - 1);
    return itens
      .map((i) => {
        try {
          return JSON.parse(i) as Acao;
        } catch {
          return null;
        }
      })
      .filter((a): a is Acao => Boolean(a && a.em && a.acao));
  } catch {
    return [];
  }
}
