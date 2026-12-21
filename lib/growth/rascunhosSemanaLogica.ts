// Agente de Conteúdo: rascunhos da semana seguinte (regras puras, testadas em tests/rascunhosSemana.test.ts).
// Pedido do Felipe em 21/12/2026: o agente cria as peças no padrão profissional para ele só aprovar.
// Tudo entra como RASCUNHO: nada é enviado para aprovação, aprovado ou publicado por aqui.
import { campoDoMs, diaSP, inicioDaSemana, type Conteudo, type Formato } from './conteudoLogica.ts';
import { escolherModalidade, pautaDaPeca, type Escolha } from './distribuicaoLogica.ts';
import { MODALIDADES } from './modalidadesLogica.ts';

const DIA_MS = 86_400_000;

/** Grade fixa da semana (0 = segunda). 25 peças: Reel e Stories todo dia, carrossel ou post ao meio-dia, canal 4x. */
export type Vaga = { dia: number; hora: string; formato: Formato };
export const GRADE_SEMANA: Vaga[] = [0, 1, 2, 3, 4, 5, 6].flatMap((dia): Vaga[] => [
  { dia, hora: '12:30', formato: dia % 2 === 0 ? 'carrossel' : 'post' },
  { dia, hora: '15:00', formato: 'stories' },
  { dia, hora: '18:30', formato: 'reel' },
  ...(dia % 2 === 0 ? [{ dia, hora: '19:00', formato: 'canal' as Formato }] : []),
]);

export const MAX_POR_SEMANA = 25;
export const MAX_POR_RODADA = 3;
const NOMES_DIA = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];

/**
 * Semana a preparar: só no domingo (São Paulo), das 8h até a meia-noite, e só para a semana que começa
 * na segunda seguinte. Fora disso, null (a rodada só pula).
 */
export function semanaAlvo(agora: number): number | null {
  const dia = diaSP(agora);
  const w = new Date(Date.parse(`${dia}T12:00:00Z`)).getUTCDay(); // 0 = domingo
  if (w !== 0) return null;
  const hora = Number(campoDoMs(agora).slice(11, 13));
  if (hora < 8) return null;
  return inicioDaSemana(agora) + 7 * DIA_MS;
}

export const quandoDaVaga = (semana: number, v: Vaga) => Date.parse(`${diaSP(semana + v.dia * DIA_MS + 12 * 3_600_000)}T${v.hora}:00-03:00`);
export const chaveDaVaga = (semana: number, v: Vaga) => `agente:${diaSP(semana)}:${v.dia}:${v.hora}:${v.formato}`;

/** A vaga já está ocupada: peça do mesmo formato a menos de 2 h, ou qualquer peça a menos de 20 min, ou o agente já criou. */
export function vagaOcupada(semana: number, v: Vaga, pecas: Conteudo[]): boolean {
  const quando = quandoDaVaga(semana, v);
  const chave = chaveDaVaga(semana, v);
  return pecas.some(
    (c) =>
      c.chave === chave ||
      (c.status !== 'arquivado' &&
        !!c.quando &&
        ((c.formato === v.formato && Math.abs(c.quando - quando) < 2 * 3_600_000) || Math.abs(c.quando - quando) < 20 * 60_000))
  );
}

/** Vagas vazias da semana, em ordem de data, respeitando o teto da semana (contando as que o agente já criou). */
export function vagasVazias(semana: number, pecas: Conteudo[]): Vaga[] {
  const prefixo = `agente:${diaSP(semana)}:`;
  const jaFeitas = pecas.filter((c) => c.chave?.startsWith(prefixo)).length;
  const vazias = GRADE_SEMANA.filter((v) => !vagaOcupada(semana, v, pecas)).sort((a, b) => quandoDaVaga(semana, a) - quandoDaVaga(semana, b));
  return vazias.slice(0, Math.max(0, MAX_POR_SEMANA - jaFeitas));
}

/** Pedido para a IA desta vaga: o formato manda; o assunto a IA escolhe, variando escolas e o mix. */
export function ideiaDaVaga(semana: number, v: Vaga): string {
  const data = diaSP(quandoDaVaga(semana, v));
  const quando = `${NOMES_DIA[v.dia]} ${data.slice(8, 10)}/${data.slice(5, 7)} às ${v.hora}`;
  const dica: Record<Formato, string> = {
    reel: 'Reel no padrão profissional de vídeo: gancho no 1º segundo, gente e movimento, fim pedindo envio.',
    stories: 'Stories em vídeo (3 a 5 telas de 5 a 7 s), de agenda do dia, bastidor ou "você sabia", sem figurinha.',
    carrossel: 'Carrossel de história, curiosidade ou notícia explicada, que dê vontade de salvar e mandar.',
    post: 'Post de uma arte só, de pergunta para a comunidade ou dado marcante.',
    canal: 'Mensagem curta para o canal do WhatsApp com a notícia ou o assunto do dia.',
    youtube: 'Vídeo longo do YouTube, deitado, com capítulos.',
  };
  return `Peça do agente de Conteúdo para ${quando}. ${dica[v.formato]} Escolha o assunto sem repetir o que já está no calendário e variando as escolas.`;
}

/**
 * Peças desta semana para refazer no padrão novo (pedido do Felipe em 21/12/2026: "ficou com o motor antigo"):
 * Reel e Stories, ainda em rascunho ou em revisão, com horário daqui para a frente até domingo, que ainda não foram refeitas.
 * Aprovada, programada e publicada ficam de fora (refazer tiraria a aprovação).
 */
export function pecasParaRefazer(pecas: Conteudo[], agora: number, refeitas: Set<string>): Conteudo[] {
  const fim = inicioDaSemana(agora) + 7 * DIA_MS;
  return pecas
    .filter((c) => (c.formato === 'reel' || c.formato === 'stories') && (c.status === 'rascunho' || c.status === 'revisao') && !!c.quando && c.quando >= agora && c.quando < fim && !refeitas.has(c.id) && !/^repost/i.test((c.titulo || '').trim()))
    .sort((a, b) => (a.quando || 0) - (b.quando || 0));
}

/**
 * Modalidade do vídeo lida do próprio conteúdo (título, legenda, roteiro, datas das fontes), pela mesma regra do painel.
 * O motor só faz as da etapa 1: entrevista e bastidores sem material enviado viram notícia.
 */
export function modalidadeParaVideo(c: Conteudo, agora: number): Escolha {
  // A legenda costuma chamar para a loja ("camisa", "loja"): o assunto do vídeo sai do título e do roteiro.
  // Produto relacionado serve à legenda; o vídeo só é de camisa quando o título ou o roteiro falam da camisa.
  const sobreCamisa = /\b(camisas?|camisetas?|uniformes?|cole[çc][ãa]o)\b/i.test([c.titulo, ...(c.roteiro || [])].join(' '));
  const pauta = { ...pautaDaPeca(c), texto: [c.titulo, ...(c.roteiro || [])].join('\n'), ...(sobreCamisa ? {} : { produto: undefined }) };
  let e = escolherModalidade(pauta, agora);
  // Divulgação de camisas só com a camisa escolhida (produto relacionado); sem ela o vídeo não tem o que mostrar.
  if (e.modalidade === 'camisas' && (!c.produto || !sobreCamisa)) e = escolherModalidade({ ...pauta, produto: undefined, texto: pauta.texto.replace(/\b(camisas?|camisetas?|cole[çc][ãa]o|vitrine|loja)\b/gi, ' ') }, agora);
  if (MODALIDADES[e.modalidade].etapa === 1) return e;
  return { modalidade: 'noticia', motivo: `${e.motivo} Sem material enviado, começa como notícia.`, confianca: 'baixa' };
}
