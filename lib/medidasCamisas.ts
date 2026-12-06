/**
 * Medidas conferidas com fita na PEÇA REAL, por escola.
 *
 * Só o GG de cada escola foi medido; os outros tamanhos são estimados a partir dele,
 * aplicando os degraus da grade do fornecedor por POSIÇÃO na escada (cada escola nomeia
 * os dois últimos à sua maneira: umas XGG/EXG, outras XG/XGG).
 *
 * barra  = largura reta na barra da camisa, deitada
 * manga  = de uma ponta de manga à outra
 * altura = do ombro até a barra
 *
 * Medido em 05/12/2026. Serve tanto para o atendimento no WhatsApp quanto para a
 * tabela da página do produto: um lugar só, para as duas nunca divergirem.
 */
export type PecaMedida = {
  escola: string;
  /** Tamanho que foi medido com fita. */
  tamanho: string;
  manga: number;
  barra: number;
  altura: number;
  /** Tamanhos que esta escola realmente vende, em ordem. */
  tamanhos: string[];
  /** Pedaços do nome do produto que identificam esta escola. */
  termos: string[];
};

export const PECAS_MEDIDAS: PecaMedida[] = [
  { escola: 'Grande Rio 2027', tamanho: 'GG', manga: 85, barra: 53, altura: 80, tamanhos: ['P', 'M', 'G', 'GG', 'XG', 'XGG'], termos: ['grande rio', 'sankofa'] },
  { escola: 'Beija-Flor 2027', tamanho: 'GG', manga: 92, barra: 63, altura: 78, tamanhos: ['P', 'M', 'G', 'GG', 'XGG', 'EXG'], termos: ['beija-flor', 'beija flor', 'zeneida'] },
];

const DEGRAUS: { larg: number; alt: number }[] = [
  { larg: -12, alt: -9 },
  { larg: -9, alt: -9 },
  { larg: -3, alt: -3 },
  { larg: 0, alt: 0 },
  { larg: 3, alt: 8 },
  { larg: 9, alt: 16 },
];

export type LinhaMedida = { tamanho: string; barra: number; manga: number; altura: number; medido: boolean };

/** A escada de uma escola, a partir do GG medido. Só o GG é medido; o resto é conta. */
export function escadaDaEscola(m: PecaMedida): LinhaMedida[] {
  const base = Math.max(0, m.tamanhos.indexOf(m.tamanho));
  const zero = DEGRAUS[base] ?? { larg: 0, alt: 0 };
  return m.tamanhos.map((tamanho, i) => {
    const d = DEGRAUS[i] ?? DEGRAUS[DEGRAUS.length - 1];
    return {
      tamanho,
      barra: m.barra + d.larg - zero.larg,
      manga: m.manga + d.larg - zero.larg,
      altura: m.altura + d.alt - zero.alt,
      medido: tamanho === m.tamanho,
    };
  });
}

/** Acha a escola pelo nome do produto. Sem medida conferida, devolve null. */
export function medidaDoProduto(nomeProduto: string): PecaMedida | null {
  const n = (nomeProduto || '').toLowerCase();
  return PECAS_MEDIDAS.find((m) => m.termos.some((t) => n.includes(t))) || null;
}
