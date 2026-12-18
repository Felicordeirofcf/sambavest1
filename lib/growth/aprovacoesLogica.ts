// Central de aprovações: regras puras (sem banco), para poder testar.
//
// Um pedido de aprovação é qualquer ação que só o dono decide (seção 3 do Projeto Master):
// publicar em produção, mudar preço ou frete, gastar, publicar conteúdo, envio em massa etc.
// A central registra a decisão. Só os tipos de mudança liberados em execucaoLogica.ts (hoje, o
// limite do frete grátis) são aplicados sozinhos ao aprovar, com registro e botão Desfazer.
// Todo o resto (preço, cupom, anúncio, custo, envio em massa) continua só registrando.
import { execucaoValida, type Aplicacao, type Execucao } from './execucaoLogica.ts';

export const STATUS_APROVACAO = {
  pendente: 'Aguardando você',
  aprovada: 'Aprovada',
  recusada: 'Recusada',
  adiada: 'Adiada',
  nova_versao: 'Pediu nova versão',
} as const;
export type StatusAprovacao = keyof typeof STATUS_APROVACAO;

export const ACOES_APROVACAO = ['aprovar', 'recusar', 'adiar', 'nova_versao', 'editar', 'reabrir'] as const;
export type AcaoAprovacao = (typeof ACOES_APROVACAO)[number];

export const MODULOS = {
  producao: 'Publicação do site',
  precos: 'Preços, frete e cupons',
  anuncios: 'Anúncios e orçamento',
  conteudo: 'Conteúdo e redes sociais',
  mensagens: 'Mensagens em massa',
  custos: 'Ferramentas e custos',
  rotina: 'Minha rotina',
  outro: 'Outro',
} as const;
export type Modulo = keyof typeof MODULOS;

export type Evento = { em: number; acao: AcaoAprovacao | 'criada' | 'aplicada' | 'falhou' | 'desfeita'; nota?: string };

export type Aprovacao = {
  id: string;
  /** Evita pedido repetido: a mesma chave não cria um segundo pedido em aberto. */
  chave?: string;
  titulo: string;
  modulo: Modulo;
  descricao: string;
  motivo: string;
  /** Efeito esperado, em palavras. Números só se vierem de dado real. */
  impacto?: string;
  risco?: string;
  /** Custo em reais, quando houver. */
  custo?: number;
  status: StatusAprovacao;
  criadaEm: number;
  atualizadaEm: number;
  adiadaAte?: number;
  /** Quem criou: o sistema (regra automática) ou o próprio dono pelo painel. */
  origem: 'sistema' | 'painel';
  historico: Evento[];
  /** Mudança que o pedido aplica sozinho ao ser aprovado (só tipos liberados, ver execucaoLogica.ts). */
  execucao?: Execucao;
  /** Resultado da aplicação, com o valor anterior para desfazer. */
  aplicacao?: Aplicacao;
};

export type NovaAprovacao = Pick<Aprovacao, 'titulo' | 'modulo' | 'descricao' | 'motivo'> &
  Partial<Pick<Aprovacao, 'chave' | 'impacto' | 'risco' | 'custo' | 'origem' | 'execucao'>>;

const limpar = (t: unknown, max: number) => (typeof t === 'string' ? t.replace(/[<>]/g, '').trim().slice(0, max) : '');

export function validarNova(n: NovaAprovacao): string | null {
  if (!limpar(n.titulo, 140)) return 'Dê um título ao pedido.';
  if (!(n.modulo in MODULOS)) return 'Escolha a área do pedido.';
  if (!limpar(n.descricao, 2000)) return 'Descreva o que será feito.';
  if (n.custo !== undefined && (!Number.isFinite(n.custo) || n.custo < 0)) return 'O custo precisa ser um valor em reais.';
  if (n.execucao !== undefined && !execucaoValida(n.execucao)) return 'A mudança automática deste pedido não é válida.';
  return null;
}

export function criarAprovacao(n: NovaAprovacao, id: string, agora: number): Aprovacao {
  return {
    id,
    chave: n.chave ? limpar(n.chave, 120) : undefined,
    titulo: limpar(n.titulo, 140),
    modulo: n.modulo,
    descricao: limpar(n.descricao, 2000),
    motivo: limpar(n.motivo, 1000),
    impacto: limpar(n.impacto, 1000) || undefined,
    risco: limpar(n.risco, 1000) || undefined,
    custo: n.custo,
    status: 'pendente',
    criadaEm: agora,
    atualizadaEm: agora,
    origem: n.origem || 'painel',
    historico: [{ em: agora, acao: 'criada' }],
    ...(n.execucao ? { execucao: { tipo: n.execucao.tipo, para: n.execucao.para } } : {}),
  };
}

/** Já existe pedido em aberto com a mesma chave? (aberto = pendente, adiado ou pedindo nova versão) */
export function jaExisteAberta(lista: Aprovacao[], chave: string | undefined): boolean {
  if (!chave) return false;
  return lista.some((a) => a.chave === chave && a.status !== 'aprovada' && a.status !== 'recusada');
}

/**
 * Aplica uma decisão. Devolve o pedido novo (não altera o recebido) ou um erro em palavras.
 * Adiar exige uma data futura; editar só vale enquanto o pedido não foi decidido.
 */
export function aplicarDecisao(
  a: Aprovacao,
  acao: AcaoAprovacao,
  opcoes: { nota?: string; adiarAte?: number; edicao?: Partial<Pick<Aprovacao, 'titulo' | 'descricao' | 'motivo' | 'impacto' | 'risco'>> },
  agora: number
): Aprovacao | { erro: string } {
  const nota = limpar(opcoes.nota, 500) || undefined;
  const decidida = a.status === 'aprovada' || a.status === 'recusada';
  const novo: Aprovacao = { ...a, historico: [...a.historico], atualizadaEm: agora };
  switch (acao) {
    case 'aprovar':
    case 'recusar':
      if (decidida) return { erro: 'Este pedido já foi decidido. Reabra antes de mudar a decisão.' };
      novo.status = acao === 'aprovar' ? 'aprovada' : 'recusada';
      novo.adiadaAte = undefined;
      break;
    case 'adiar':
      if (decidida) return { erro: 'Este pedido já foi decidido.' };
      if (!opcoes.adiarAte || opcoes.adiarAte <= agora) return { erro: 'Escolha uma data futura para rever.' };
      novo.status = 'adiada';
      novo.adiadaAte = opcoes.adiarAte;
      break;
    case 'nova_versao':
      if (decidida) return { erro: 'Este pedido já foi decidido.' };
      if (!nota) return { erro: 'Diga o que precisa mudar na nova versão.' };
      novo.status = 'nova_versao';
      break;
    case 'editar': {
      if (decidida) return { erro: 'Pedidos decididos não podem ser editados.' };
      const e = opcoes.edicao || {};
      if (e.titulo !== undefined) novo.titulo = limpar(e.titulo, 140) || a.titulo;
      if (e.descricao !== undefined) novo.descricao = limpar(e.descricao, 2000) || a.descricao;
      if (e.motivo !== undefined) novo.motivo = limpar(e.motivo, 1000);
      if (e.impacto !== undefined) novo.impacto = limpar(e.impacto, 1000) || undefined;
      if (e.risco !== undefined) novo.risco = limpar(e.risco, 1000) || undefined;
      // Editado volta para a fila
      novo.status = 'pendente';
      novo.adiadaAte = undefined;
      break;
    }
    case 'reabrir':
      if (a.status === 'pendente') return { erro: 'Este pedido já está aberto.' };
      if (a.aplicacao?.ok && !a.aplicacao.desfeitaEm) return { erro: 'Esta mudança está valendo na loja. Desfaça antes de reabrir.' };
      novo.status = 'pendente';
      novo.adiadaAte = undefined;
      // Aprovar de novo aplica de novo, guardando o valor que estiver valendo nessa hora.
      novo.aplicacao = undefined;
      break;
    default:
      return { erro: 'Ação desconhecida.' };
  }
  novo.historico.push({ em: agora, acao, nota });
  return novo;
}

/** Adiados cuja data chegou voltam para "Aguardando você". */
export function reativarAdiadas(lista: Aprovacao[], agora: number): { lista: Aprovacao[]; mudou: boolean } {
  let mudou = false;
  const nova = lista.map((a) => {
    if (a.status === 'adiada' && a.adiadaAte && a.adiadaAte <= agora) {
      mudou = true;
      return { ...a, status: 'pendente' as const, adiadaAte: undefined, atualizadaEm: agora, historico: [...a.historico, { em: agora, acao: 'reabrir' as const, nota: 'Data de revisão chegou' }] };
    }
    return a;
  });
  return { lista: nova, mudou };
}

/** Ordem da fila: pendentes primeiro (mais antigos no topo), depois o resto pelo mais recente. */
export function ordenarFila(lista: Aprovacao[]): Aprovacao[] {
  const peso = (s: StatusAprovacao) => (s === 'pendente' ? 0 : s === 'nova_versao' ? 1 : s === 'adiada' ? 2 : 3);
  return [...lista].sort((a, b) => peso(a.status) - peso(b.status) || (peso(a.status) === 0 ? a.criadaEm - b.criadaEm : b.atualizadaEm - a.atualizadaEm));
}

// ---------- Nível de autonomia por área ----------

export const NIVEIS = {
  0: 'Desligado',
  1: 'Só sugere',
  2: 'Prepara e pede aprovação',
  3: 'Executa sozinho e avisa',
} as const;
export type Nivel = 0 | 1 | 2 | 3;

/**
 * Áreas que nunca passam de "Prepara e pede aprovação" (seção 3 do Projeto Master):
 * produção, preços/cupons, anúncios, custos, envio em massa e publicação de conteúdo.
 */
export const TETO_NIVEL: Record<Modulo, Nivel> = {
  producao: 2,
  precos: 2,
  anuncios: 2,
  conteudo: 2,
  mensagens: 2,
  custos: 2,
  rotina: 3,
  outro: 2,
};

export const NIVEL_PADRAO: Record<Modulo, Nivel> = {
  producao: 2,
  precos: 2,
  anuncios: 1,
  conteudo: 2,
  mensagens: 2,
  custos: 2,
  rotina: 3,
  outro: 1,
};

export function nivelPermitido(modulo: Modulo, pedido: number): Nivel {
  const n = Math.max(0, Math.min(3, Math.round(Number(pedido) || 0))) as Nivel;
  return Math.min(n, TETO_NIVEL[modulo]) as Nivel;
}
