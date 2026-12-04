// Recomendação de tamanho para o atendente do WhatsApp.
//
// A regra é a MESMA que a loja já usava no texto de MEDIDAS: o cliente mede, deitada na mesa, uma
// camisa dele que vista bem (de axila a axila) e a gente compara com a largura da grade. O que muda
// é que agora a conta é feita aqui, no servidor, e a IA recebe UM tamanho pronto com a frase para
// dizer — em vez de ler a tabela e interpretar.
//
// Continua valendo a decisão da loja de NÃO chutar tamanho por altura e peso: quem chama sem a
// medida da camisa recebe de volta o passo a passo de como medir, não um palpite.
import { GRADE, type LinhaGrade } from './conhecimentoLoja';

export type Caimento = 'justo' | 'normal' | 'solto';

export type Recomendacao = {
  modelo: string;
  tamanho?: string;
  alternativa?: string;
  explicacao: string;
  /** Quando falta a medida: o que a IA deve pedir ao cliente. */
  pedir_ao_cliente?: string;
};

const MODELOS = GRADE.map((g) => g.modelo);

function acharGrade(modelo: string) {
  const m = (modelo || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/baby|feminin/.test(m)) return GRADE.find((g) => g.modelo === 'Baby look');
  if (/regata|cavad/.test(m)) return GRADE.find((g) => g.modelo === 'Regata');
  if (/vestido|batinha/.test(m)) return GRADE.find((g) => g.modelo === 'Vestido');
  if (/unissex|masculin|tradicional|basica|camisa/.test(m)) return GRADE.find((g) => g.modelo === 'Unissex');
  return undefined;
}

/**
 * Folga que a peça precisa ter sobre a camisa medida, em cm de largura.
 * A medida vem de uma camisa que JÁ veste bem, então "normal" é casar com ela.
 */
const FOLGA: Record<Caimento, number> = { justo: -1.5, normal: 0, solto: 3 };

export function recomendarTamanho(params: {
  modelo?: string;
  largura_camisa_cm?: number;
  caimento?: Caimento;
}): Recomendacao {
  const grade = acharGrade(params.modelo || '');
  if (!grade) {
    return {
      modelo: params.modelo || '(não informado)',
      explicacao: `Modelo não reconhecido. Os modelos com grade são: ${MODELOS.join(', ')}.`,
      pedir_ao_cliente: 'Pergunte qual modelo o cliente quer (unissex, baby look, regata ou vestido).',
    };
  }

  const largura = Number(params.largura_camisa_cm);
  if (!(largura > 20 && largura < 100)) {
    return {
      modelo: grade.modelo,
      explicacao:
        'Sem a medida da camisa não dá para recomendar tamanho, e a loja não chuta por altura e peso.',
      pedir_ao_cliente:
        'Peça assim: "Pega uma camisa sua que veste bem, deita ela na mesa bem esticadinha e mede de uma axila até a outra. Me manda esse número em centímetros que eu te digo o tamanho certo." Se o cliente não conseguir medir, transfira para uma pessoa.',
    };
  }

  const caimento: Caimento = params.caimento || 'normal';
  const alvo = largura + FOLGA[caimento];

  // O menor tamanho que alcança o alvo; se nenhum alcança, o maior da grade.
  const ordenadas = [...grade.linhas].sort((a, b) => a.largura - b.largura);
  const idx = ordenadas.findIndex((l) => l.largura >= alvo - 0.5);
  const escolhido: LinhaGrade = idx >= 0 ? ordenadas[idx] : ordenadas[ordenadas.length - 1];
  const vizinho = idx >= 0 ? ordenadas[idx + 1] : undefined;

  const acimaDaGrade = idx < 0;
  const comoVeste =
    escolhido.largura > largura + 2
      ? 'vai ficar um pouco mais folgada que a sua'
      : escolhido.largura < largura - 2
        ? 'vai ficar um pouco mais justa que a sua'
        : 'fica bem na medida da sua';

  const explicacao = acimaDaGrade
    ? `A camisa medida (${largura} cm) é mais larga que o maior tamanho desta grade (${escolhido.tamanho}, ${escolhido.largura} cm de largura). Diga isso com franqueza ao cliente e ofereça o ${escolhido.tamanho}, avisando que fica mais justo; se ele preferir, transfira para uma pessoa conferir.`
    : `A camisa do cliente mede ${largura} cm de largura e ele quer caimento ${caimento}. No modelo ${grade.modelo}, o ${escolhido.tamanho} tem ${escolhido.largura} cm de largura por ${escolhido.altura} cm de altura, então ${comoVeste}.${
        vizinho
          ? ` Se ele quiser mais folga, o ${vizinho.tamanho} tem ${vizinho.largura} cm.`
          : ''
      } Lembre que a peça pode variar até 2 cm para mais ou para menos.`;

  return {
    modelo: grade.modelo,
    tamanho: escolhido.tamanho,
    alternativa: vizinho?.tamanho,
    explicacao,
  };
}
