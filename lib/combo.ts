// Combo "1 camisa de enredo 2027 + 1 Clássica (enredo antigo) por R$ 199,90" e perfume
// por R$ 44,90 levando camisa.
//
// Regra unica, usada pelo servidor (que e quem cobra, app/api/checkout/route.ts) e pelas
// telas. Politica do Felipe (22/12/2026):
//   - todas as camisas a R$ 149,90 (o preco mora no WooCommerce: lib/automacao/precosCamisas.ts);
//   - 1 camisa 2027 + 1 camisa de enredo antigo (2026, 2025, 2024, 2023...) = R$ 199,90 as duas.
//     A Retro (Viradouro Retro 80 anos) NAO e "antiga": e linha a parte e fica fora do combo;
//   - perfume oficial Grande Rio por R$ 44,90 para quem leva camisa (um por camisa);
//   - desconto do Pix (10%) continua valendo em cima desses precos, combo incluido.
//     O perfume segue sem Pix (lib/pix.ts). O minimo do frete gratis conta o valor antes do Pix.
//
// Como o combo e cobrado: a camisa 2027 sai no preco dela e a antiga sai por
// PRECO_COMBO_ANTIGA = 199,90 - 149,90. Uma antiga por camisa 2027 levada.

/** Preco unico das camisas, definido pelo Felipe em 22/12/2026. */
export const PRECO_CAMISA = 149.9;

/** Preco das duas camisas do combo (2027 + enredo antigo). */
export const PRECO_COMBO_PAR = 199.9;

/** A camisa antiga dentro do combo: R$ 199,90 - R$ 149,90 = R$ 50,00. */
export const PRECO_COMBO_ANTIGA = Math.round((PRECO_COMBO_PAR - PRECO_CAMISA) * 100) / 100;

/** Perfume oficial da Grande Rio levado junto com uma camisa (qualquer uma): R$ 44,90 (Felipe, 22/12/2026). Avulso: R$ 69,90. */
export const PRECO_COMBO_PERFUME = 44.9;

// Escada das camisas atuais (Felipe, 22/12/2026): 1 por R$ 149,90, 2 por R$ 249,90 e
// 3 por R$ 329,90. Pix: 10% em 1 e 2 camisas; no trio, 5% desde 27/12/2026 (DESCONTO_PIX_COMBO_3). "Atuais" sao as
// camisas de enredo 2027 e a Retro 80 ("Entra na escada"). As Classicas (enredos antigos)
// continuam no combo 2027 + Classica e nao entram na escada.
// No ar desde 22/12/2026 (Felipe: "Publicar agora"; antes estava marcada para 26/12).

/** Duas camisas atuais. */
export const PRECO_ESCADA_2 = 249.9;
/** Tres camisas atuais. */
export const PRECO_ESCADA_3 = 329.9;
/**
 * Pix do Combo 3 camisas (o degrau de 3 da escada): 5% em vez de 10% (Felipe, 27/12/2026: "Baixar
 * para 5%"). Vale so nos trios; a camisa avulsa e o par de R$ 249,90 seguem com o Pix normal.
 * 329,90 com 5% = R$ 313,40.
 */
export const DESCONTO_PIX_COMBO_3 = 0.05;

/** O Pix normal (igual a DESCONTO_PIX_PADRAO de lib/pix.ts; repetido aqui porque os testes importam
 * este arquivo direto, sem o Next). */
const DESCONTO_PIX_PADRAO = 0.1;

/** Inicio da escada, horario de Sao Paulo. Troca por NEXT_PUBLIC_ESCADA_INICIO sem deploy de codigo. */
export const INICIO_ESCADA = '2026-12-22T00:00:00-03:00';

export function ehPrevia(): boolean {
  if (typeof process !== 'undefined' && process.env?.VERCEL_ENV === 'preview') return true;
  if (typeof window !== 'undefined') return /\.vercel\.app$/.test(window.location.hostname);
  return false;
}

/** A escada esta valendo? Na previa da Vercel, sempre (para conferir antes do dia). */
export function escadaAtiva(agora = Date.now()): boolean {
  if (ehPrevia()) return true;
  const inicio = Date.parse(
    (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_ESCADA_INICIO) || INICIO_ESCADA
  );
  return Number.isFinite(inicio) && agora >= inicio;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Só na prévia da Vercel: mostra e cobra as camisas a R$ 149,90, o preço novo, mesmo antes de o
 * WooCommerce (que é o mesmo da loja no ar) ser atualizado. Sem isso a prévia misturava a
 * Grande Rio a R$ 99 com a escada a 149,90 (Felipe, 22/12/2026). Na loja no ar não muda nada:
 * lá o preço é sempre o do WooCommerce.
 */
export function precoVitrine(preco: number, nome?: string | null): number {
  if (!ehPrevia() || !(preco > 0)) return preco;
  if (nome && RE_PERFUME.test(nome)) return preco;
  return PRECO_CAMISA;
}

/** Preco de N camisas atuais na escada: trios a 329,90, sobra de 2 a 249,90, sobra de 1 a 149,90. */
export function precoEscada(n: number): number {
  if (!(n > 0)) return 0;
  const trios = Math.floor(n / 3);
  const resto = n % 3;
  return r2(trios * PRECO_ESCADA_3 + (resto === 2 ? PRECO_ESCADA_2 : resto === 1 ? PRECO_CAMISA : 0));
}

/** O nome do produto carrega o ano do enredo; e o unico dado que a sacola guarda alem de id e preco. */
const RE_NOVA = /\b2027\b/;
/** Enredos de 2000 a 2026. */
const RE_ANTIGA = /\b20(0\d|1\d|2[0-6])\b/;
const RE_PERFUME = /perfume|col[oô]nia/i;
const RE_RETRO = /retr[oô]/i;

export type ItemCombo = {
  name?: string | null;
  price: number;
  quantity: number;
};

export function ehPerfume(item: { name?: string | null }): boolean {
  return RE_PERFUME.test(item.name || '');
}

function ehRetroItem(item: { name?: string | null }): boolean {
  return RE_RETRO.test(item.name || '');
}

export function ehNova(item: { name?: string | null }): boolean {
  return RE_NOVA.test(item.name || '') && !ehPerfume(item);
}

/** Camisa de enredo de ano anterior. A Retro nao conta, mesmo que o nome traga um ano. */
/** Camisa que entra na escada: enredo 2027 ou Retro. */
export function ehAtual(item: { name?: string | null }): boolean {
  return !ehPerfume(item) && (ehNova(item) || ehRetroItem(item));
}

export function ehAntiga(item: { name?: string | null }): boolean {
  const nome = item.name || '';
  return RE_ANTIGA.test(nome) && !RE_NOVA.test(nome) && !ehPerfume(item) && !ehRetroItem(item);
}

/** Qualquer camisa (tudo o que nao e perfume): libera o perfume a R$ 44,90. */
export function ehCamisa(item: { name?: string | null }): boolean {
  return !!(item.name || '').trim() && !ehPerfume(item);
}

export type LinhaCombo = {
  /** Quantas unidades daquela linha entram no preco de combo. */
  unidades: number;
  /** Preco unitario cobrado nessas unidades (antes do Pix). Na escada e a media, para exibir. */
  preco: number;
  /** Valor exato das `unidades` (antes do Pix), quando nao e preco x unidades (escada). */
  total?: number;
  /**
   * Parte do desconto do Pix que vale nessas unidades (1 = o Pix inteiro). So a escada usa: nos
   * trios o Pix e 5% (DESCONTO_PIX_COMBO_3), entao a linha recebe a media ponderada entre os trios
   * e a sobra. Use sempre fatorPixCombo().
   */
  fatorPix?: number;
  /** De onde vem o abatimento, para o rotulo do resumo. */
  tipo?: 'classica' | 'perfume' | 'escada';
};

/** Valor cobrado pelas unidades de combo de uma linha, antes do Pix. Use sempre esta funcao. */
export function valorCombo(linha: LinhaCombo): number {
  return typeof linha.total === 'number' ? linha.total : linha.preco * linha.unidades;
}

/** Fator do Pix nas unidades de combo de uma linha (1 quando a linha nao tem regra propria). */
export function fatorPixCombo(linha: LinhaCombo): number {
  return typeof linha.fatorPix === 'number' ? linha.fatorPix : 1;
}

/**
 * Fator do Pix para N camisas na escada: os trios (R$ 329,90 cada) tem Pix de 5% e a sobra (1 ou 2
 * camisas) o Pix normal. Devolve a media ponderada pelo valor, para multiplicar o Pix normal.
 */
export function fatorPixEscada(n: number): number {
  const valor = precoEscada(n);
  if (!(valor > 0)) return 1;
  const trios = Math.floor(n / 3) * PRECO_ESCADA_3;
  return (trios * (DESCONTO_PIX_COMBO_3 / DESCONTO_PIX_PADRAO) + (valor - trios)) / valor;
}

/** Pix do Combo 3 camisas para mostrar nas vitrines (R$ 313,40). 0% de Pix (Black Friday) devolve o cheio. */
export function precoPixCombo3(descontoPix: number): number {
  return descontoPix > 0 ? r2(PRECO_ESCADA_3 * (1 - descontoPix * (DESCONTO_PIX_COMBO_3 / DESCONTO_PIX_PADRAO))) : PRECO_ESCADA_3;
}

export type OpcoesCombo = {
  /** Liga ou desliga a escada; sem isto, segue escadaAtiva(agora). */
  escada?: boolean;
  agora?: number;
};

/**
 * Para cada item da sacola, quantas unidades entram no combo e por quanto.
 * Devolve um array na mesma ordem dos itens recebidos.
 */
export function calcularCombo(itens: ItemCombo[], opcoes: OpcoesCombo = {}): LinhaCombo[] {
  const contar = (f: (i: ItemCombo) => boolean) => itens.reduce((s, i) => s + (f(i) ? i.quantity : 0), 0);
  const novas = contar(ehNova);
  const comEscada = opcoes.escada ?? escadaAtiva(opcoes.agora ?? Date.now());
  const camisas = contar(ehCamisa);
  const linhas: LinhaCombo[] = itens.map((item) => ({ unidades: 0, preco: item.price }));

  /**
   * Preenche as vagas de um tipo de item; nada acontece se nao houver vaga.
   * Cada tipo tem a SUA cota: antiga = uma por camisa 2027; perfume = um por camisa levada.
   * A trava `item.price > precoCombo` impede o "combo" de sair mais caro que o avulso.
   */
  const preencher = (
    elegivel: (item: ItemCombo) => boolean,
    precoCombo: number,
    cota: number,
    tipo: 'classica' | 'perfume'
  ): number => {
    let vagas = cota;
    itens.forEach((item, i) => {
      if (vagas <= 0) return;
      if (!elegivel(item) || !(item.price > precoCombo)) return;
      const unidades = Math.min(vagas, item.quantity);
      vagas -= unidades;
      linhas[i] = { unidades, preco: precoCombo, tipo };
    });
    return cota - vagas;
  };

  const classicasNoCombo = preencher(ehAntiga, PRECO_COMBO_ANTIGA, novas, 'classica');

  // Escada: cada camisa 2027 que ja abriu uma Classica no combo paga o preco dela e fica
  // fora da escada (sem isso, 2 de 2027 + 1 Classica sairiam por 299,90, o pacote de 3
  // que da prejuizo no Pix). O resto das camisas atuais entra na escada.
  if (comEscada) {
    let reservadas = classicasNoCombo;
    const naEscada = itens.map((item) => {
      if (!ehAtual(item)) return 0;
      let unidades = item.quantity;
      if (ehNova(item) && reservadas > 0) {
        const tira = Math.min(reservadas, unidades);
        reservadas -= tira;
        unidades -= tira;
      }
      return unidades;
    });
    const n = naEscada.reduce((s, u) => s + u, 0);
    const cheio = r2(naEscada.reduce((s, u, i) => s + u * itens[i].price, 0));
    const valor = precoEscada(n);
    // Trava: a escada so vale quando sai mais barata que as camisas no preco delas.
    if (n >= 2 && valor < cheio - 0.004) {
      let restante = valor;
      const fatorPix = fatorPixEscada(n);
      const indices = naEscada.map((u, i) => (u > 0 ? i : -1)).filter((i) => i >= 0);
      indices.forEach((i, k) => {
        const unidades = naEscada[i];
        const parte =
          k === indices.length - 1 ? r2(restante) : r2((valor * unidades * itens[i].price) / cheio);
        restante = r2(restante - parte);
        linhas[i] = { unidades, preco: r2(parte / unidades), total: parte, tipo: 'escada', fatorPix };
      });
    }
  }

  preencher(ehPerfume, PRECO_COMBO_PERFUME, camisas, 'perfume');

  return linhas;
}

/** Vagas de combo ainda livres na sacola, por tipo (para as ofertas do checkout). */
export function vagasCombo(itens: ItemCombo[], opcoes: OpcoesCombo = {}): { antiga: number; perfume: number } {
  const linhas = calcularCombo(itens, opcoes);
  const soma = (f: (i: ItemCombo) => boolean) => itens.reduce((s, i) => s + (f(i) ? i.quantity : 0), 0);
  const usadas = (f: (i: ItemCombo) => boolean) =>
    linhas.reduce((s, l, i) => s + (f(itens[i]) && l.tipo !== 'escada' ? l.unidades : 0), 0);
  return {
    antiga: soma(ehNova) - usadas(ehAntiga),
    perfume: soma(ehCamisa) - usadas(ehPerfume),
  };
}

/** Quanto a sacola inteira economiza com o combo (sem contar Pix nem frete). */
export function economiaCombo(itens: ItemCombo[], opcoes: OpcoesCombo = {}): number {
  return calcularCombo(itens, opcoes).reduce(
    (s, linha, i) => s + linha.unidades * itens[i].price - valorCombo(linha),
    0
  );
}

/**
 * Para o empurrao "leve mais uma": quantas camisas atuais a sacola tem na escada e
 * quanto a proxima camisa atual custaria a mais.
 */
export function proximoDegrau(itens: ItemCombo[], opcoes: OpcoesCombo = {}): { naEscada: number; proxima: number } | null {
  if (!(opcoes.escada ?? escadaAtiva(opcoes.agora ?? Date.now()))) return null;
  const linhas = calcularCombo(itens, { ...opcoes, escada: true });
  const naEscadaComDesconto = linhas.reduce((s, l) => s + (l.tipo === 'escada' ? l.unidades : 0), 0);
  // Sem escada aplicada (1 camisa so), conta as atuais que existem.
  const atuais = naEscadaComDesconto || itens.reduce((s, i) => s + (ehAtual(i) ? i.quantity : 0), 0);
  return { naEscada: atuais, proxima: r2(precoEscada(atuais + 1) - precoEscada(atuais)) };
}
