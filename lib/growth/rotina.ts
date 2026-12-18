// Minha rotina no servidor: gera, guarda e analisa. Roda pelo cron da própria loja
// (/api/cron/automacao?tarefa=rotina), então funciona com o Claude Code fechado.
import { diaLocal } from '../painel/metricas';
import { comTrava, lerPerfil, lerRotina, salvarRotina } from './armazem';
import { contextoDaRotina, lerEstado, valoresDoIntervalo, type Estado } from './contexto';
import { inicioDoDiaSP } from './metasLogica';
import { analisarDia, gerarRotina, remarcadasPara, revisaoSemanal, type Revisao, type Rotina } from './rotinaLogica';

const DIA = 86_400_000;

/** Rotina do dia: lê a salva ou gera uma nova. Com `forcar`, gera de novo mantendo o que já foi marcado. */
export async function rotinaDoDia(estado: Estado, forcar = false): Promise<Rotina> {
  const salva = await lerRotina(estado.dia);
  if (salva && !forcar) return salva;
  return comTrava(`growth:rotina:${estado.dia}`, async () => {
    const atual = await lerRotina(estado.dia);
    if (atual && !forcar) return atual;
    const perfil = await lerPerfil();
    const anteriores = (await Promise.all([1, 2, 3, 4, 5, 6, 7].map((n) => lerRotina(diaLocal(estado.agora - n * DIA))))).filter(Boolean) as Rotina[];
    const r = gerarRotina(contextoDaRotina(estado), perfil, estado.agora, atual, remarcadasPara(anteriores, estado.dia));
    await salvarRotina(r);
    return r;
  });
}

/** Análise do dia (vendas reais do dia separando faturamento e lucro estimado). */
export function analiseDoDia(r: Rotina, estado: Estado) {
  const inicio = inicioDoDiaSP(Date.parse(`${r.dia}T12:00:00-03:00`));
  const v = valoresDoIntervalo(estado.pedidos, inicio, inicio + DIA);
  return analisarDia(r, { pedidos: v.pedidos, faturamento: v.faturamento, lucro: v.lucro });
}

/** Revisão dos últimos 7 dias. */
export async function revisaoDaSemana(estado: Estado): Promise<Revisao> {
  const dias = [1, 2, 3, 4, 5, 6, 7].map((n) => diaLocal(estado.agora - n * DIA));
  const rotinas = (await Promise.all(dias.map(lerRotina))).filter(Boolean) as Rotina[];
  const vendas = dias.map((dia) => {
    const inicio = inicioDoDiaSP(Date.parse(`${dia}T12:00:00-03:00`));
    const v = valoresDoIntervalo(estado.pedidos, inicio, inicio + DIA);
    return { dia, pedidos: v.pedidos, faturamento: v.faturamento };
  });
  return revisaoSemanal(rotinas, vendas);
}

/**
 * Tarefa do cron: fecha o dia anterior (guarda a análise) e gera a rotina de hoje, uma vez.
 * Idempotente: rodar várias vezes no dia não duplica nada.
 */
export async function rotinaCron(forcar = false, jaLido?: Estado): Promise<{ dia: string; gerada: boolean; tarefas: number; analiseOntem: boolean; falhas: number }> {
  const estado = jaLido || (await lerEstado());
  const ontem = diaLocal(estado.agora - DIA);
  let analiseOntem = false;
  const rOntem = await lerRotina(ontem);
  if (rOntem && !rOntem.analise) {
    await salvarRotina({ ...rOntem, analise: analiseDoDia(rOntem, estado) });
    analiseOntem = true;
  }
  const jaTinha = !!(await lerRotina(estado.dia));
  const r = await rotinaDoDia(estado, forcar);
  return { dia: estado.dia, gerada: !jaTinha || forcar, tarefas: r.tarefas.length, analiseOntem, falhas: estado.falhas.length };
}

/**
 * O cron de 30 em 30 min chama a rotina em "todas". Para não ler a loja inteira toda vez,
 * só roda quando a rotina de hoje ainda não existe e já passou das 6h (São Paulo).
 */
export async function rotinaPrecisaRodar(agora = Date.now()): Promise<boolean> {
  const hora = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(new Date(agora)));
  if (hora < 6) return false;
  return !(await lerRotina(diaLocal(agora)));
}
