// Biblioteca de identidade visual das escolas de samba. Regras puras, sem banco.
//
// Cada escola tem nome, apelidos, cores e, quando o Felipe cadastrar, o escudo e outros elementos
// autorizados. Enquanto ele não manda os arquivos oficiais, a arte usa só o nome e as cores: o painel
// nunca desenha nem altera escudo. As cores iniciais vêm marcadas "a confirmar" até ele conferir.

export const GRUPOS = {
  especial: 'Grupo Especial',
  serie_ouro: 'Série Ouro',
  intendente: 'Intendente Magalhães',
  outro: 'Outro',
} as const;
export type Grupo = keyof typeof GRUPOS;

export type Cor = { nome: string; hex: string };
export type Elemento = { descricao: string; url?: string; autorizado: boolean };

export type Escola = {
  slug: string;
  nome: string;
  apelidos: string[];
  grupo: Grupo;
  cores: Cor[];
  /** Ele conferiu as cores. Até lá, a tela da biblioteca mostra "a confirmar". */
  coresConfirmadas: boolean;
  escudoUrl?: string;
  /** Só entra na arte quando ele marcou que tem autorização para usar este arquivo. */
  escudoAutorizado: boolean;
  elementos: Elemento[];
  notas?: string;
  atualizadoEm: number;
};

export type Identidade = { nome: string; cores: string[]; escudoUrl?: string };

const c = (nome: string, hex: string): Cor => ({ nome, hex });
const AZUL = c('azul', '#1D4F9C');
const BRANCO = c('branco', '#FFFFFF');
const VERMELHO = c('vermelho', '#C8102E');
const VERDE = c('verde', '#00843D');

/** As 12 do Grupo Especial 2027 (ordem dos desfiles). Cores a confirmar; sem escudo até ele cadastrar. */
export const ESCOLAS_INICIAIS: Omit<Escola, 'atualizadoEm'>[] = [
  { slug: 'uniao-de-marica', nome: 'União de Maricá', apelidos: ['Maricá'], cores: [] },
  { slug: 'beija-flor', nome: 'Beija-Flor de Nilópolis', apelidos: ['Beija-Flor', 'Beija Flor'], cores: [AZUL, BRANCO] },
  { slug: 'tuiuti', nome: 'Paraíso do Tuiuti', apelidos: ['Tuiuti'], cores: [c('amarelo', '#F2C200'), AZUL] },
  { slug: 'vila-isabel', nome: 'Unidos de Vila Isabel', apelidos: ['Vila Isabel'], cores: [AZUL, BRANCO] },
  { slug: 'mocidade', nome: 'Mocidade Independente de Padre Miguel', apelidos: ['Mocidade'], cores: [VERDE, BRANCO] },
  { slug: 'unidos-da-tijuca', nome: 'Unidos da Tijuca', apelidos: ['Tijuca'], cores: [c('amarelo-ouro', '#E0A800'), c('azul-pavão', '#0F6E8C')] },
  { slug: 'salgueiro', nome: 'Acadêmicos do Salgueiro', apelidos: ['Salgueiro'], cores: [VERMELHO, BRANCO] },
  { slug: 'imperatriz', nome: 'Imperatriz Leopoldinense', apelidos: ['Imperatriz'], cores: [VERDE, BRANCO, c('ouro', '#C9A227')] },
  { slug: 'portela', nome: 'Portela', apelidos: [], cores: [c('azul', '#1F6FB2'), BRANCO] },
  { slug: 'viradouro', nome: 'Unidos do Viradouro', apelidos: ['Viradouro'], cores: [VERMELHO, BRANCO] },
  { slug: 'grande-rio', nome: 'Acadêmicos do Grande Rio', apelidos: ['Grande Rio'], cores: [VERMELHO, VERDE, BRANCO] },
  { slug: 'mangueira', nome: 'Estação Primeira de Mangueira', apelidos: ['Mangueira'], cores: [VERDE, c('rosa', '#E4007C')] },
].map((e) => ({ ...e, grupo: 'especial' as Grupo, coresConfirmadas: false, escudoAutorizado: false, elementos: [] }));

export const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const slugDe = (nome: string) => semAcento(nome).replace(/\s+/g, '-').slice(0, 60);

/** Acha a escola pelo nome escrito na peça ("Grande Rio", "Acadêmicos do Grande Rio", "grande rio 2027"). */
export function acharEscola(lista: Escola[], texto?: string): Escola | undefined {
  if (!texto) return undefined;
  const t = semAcento(texto);
  if (!t) return undefined;
  const nomes = (e: Escola) => [e.nome, ...e.apelidos].map(semAcento).filter(Boolean);
  return lista.find((e) => nomes(e).includes(t)) ?? lista.find((e) => nomes(e).some((n) => t.includes(n) || n.includes(t)));
}

/** O que a arte e o motor usam: nome, cores e o escudo só se autorizado. */
export function identidadeDe(e: Escola | undefined): Identidade | undefined {
  if (!e) return undefined;
  return { nome: e.apelidos[0] || e.nome, cores: e.cores.map((x) => x.hex), escudoUrl: e.escudoAutorizado ? e.escudoUrl : undefined };
}

const HEX = /^#[0-9a-f]{6}$/i;

/** "vermelho #C8102E" por linha → cores. Linha sem hex válido é ignorada. */
export function lerCores(texto: string): Cor[] {
  return texto
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const hex = (l.match(/#[0-9a-f]{6}\b/i) || [''])[0];
      const nome = l.replace(hex, '').replace(/[,;:|]+/g, ' ').trim().slice(0, 30);
      return { nome: nome || hex, hex: hex.toUpperCase() };
    })
    .filter((x) => HEX.test(x.hex))
    .slice(0, 6);
}

/** "descrição | https://… | autorizado" por linha. */
export function lerElementos(texto: string): Elemento[] {
  return texto
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [d = '', u = '', a = ''] = l.split('|').map((x) => x.trim());
      const url = /^https:\/\/[^\s<>"]+$/i.test(u) ? u.slice(0, 500) : undefined;
      return { descricao: d.replace(/[<>]/g, '').slice(0, 120), url, autorizado: /^(sim|autorizado|ok|s)$/i.test(a) };
    })
    .filter((e) => e.descricao)
    .slice(0, 12);
}

export type DadosEscola = { nome: string; apelidos: string; grupo: string; cores: string; coresConfirmadas: boolean; elementos: string; notas: string; escudoAutorizado: boolean };

export function aplicarDados(atual: Escola | undefined, slug: string, d: DadosEscola, agora: number): Escola | { erro: string } {
  const nome = d.nome.replace(/[<>]/g, '').trim().slice(0, 80);
  if (!nome) return { erro: 'Dê o nome da escola.' };
  const grupo = (d.grupo in GRUPOS ? d.grupo : 'outro') as Grupo;
  return {
    slug,
    nome,
    apelidos: d.apelidos
      .split(',')
      .map((a) => a.replace(/[<>]/g, '').trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 6),
    grupo,
    cores: lerCores(d.cores),
    coresConfirmadas: d.coresConfirmadas,
    escudoUrl: atual?.escudoUrl,
    escudoAutorizado: !!atual?.escudoUrl && d.escudoAutorizado,
    elementos: lerElementos(d.elementos),
    notas: d.notas.replace(/[<>]/g, '').trim().slice(0, 500) || undefined,
    atualizadoEm: agora,
  };
}

/** Cor de destaque para a arte: a primeira cor que não seja quase branca (o fundo da arte é escuro). */
export function corDestaque(cores: string[]): string | undefined {
  const clara = (h: string) => {
    const n = parseInt(h.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return 0.299 * r + 0.587 * g + 0.114 * b > 225;
  };
  return cores.find((h) => HEX.test(h) && !clara(h));
}
