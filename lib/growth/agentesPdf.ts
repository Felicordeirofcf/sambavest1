// PDF do resumo da loja (anexo do e-mail dos agentes), com o mesmo conteúdo do e-mail. Sem dados de clientes.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { quandoSP, semDadoPessoal, type Secao, type Tom } from './agentesLogica.ts';

const A4 = { w: 595.28, h: 841.89 };
const MARGEM = 40;

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const COR: Record<Tom, { fundo: string; texto: string }> = {
  ok: { fundo: '#E8F5E9', texto: '#1B5E20' },
  atencao: { fundo: '#FFF4E0', texto: '#8A5300' },
  ruim: { fundo: '#FDECEA', texto: '#B3261E' },
  neutro: { fundo: '#F3F3F3', texto: '#222222' },
};

/** As fontes padrão do PDF só escrevem o alfabeto latino (WinAnsi): o resto (emoji etc.) sai. */
const EXTRAS = new Set('—–“”‘’•…€'.split(''));
export function textoPdf(t: string): string {
  return Array.from(t)
    .filter((c) => c.charCodeAt(0) <= 0xff || EXTRAS.has(c))
    .join('')
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function quebrar(t: string, fonte: PDFFont, tam: number, largura: number): string[] {
  const linhas: string[] = [];
  let atual = '';
  for (const palavra of t.split(' ')) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (fonte.widthOfTextAtSize(tentativa, tam) <= largura) atual = tentativa;
    else {
      if (atual) linhas.push(atual);
      atual = palavra;
      while (fonte.widthOfTextAtSize(atual, tam) > largura && atual.length > 1) {
        let corte = atual.length - 1;
        while (corte > 1 && fonte.widthOfTextAtSize(atual.slice(0, corte), tam) > largura) corte--;
        linhas.push(atual.slice(0, corte));
        atual = atual.slice(corte);
      }
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

export async function gerarPdfResumo(secoes: Secao[], agora: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Resumo da loja Samba Vest ${quandoSP(agora)}`);
  doc.setAuthor('Samba Vest');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const largura = A4.w - 2 * MARGEM;

  let pagina: PDFPage = doc.addPage([A4.w, A4.h]);
  let y = A4.h - MARGEM;
  const novaPagina = () => {
    pagina = doc.addPage([A4.w, A4.h]);
    y = A4.h - MARGEM;
  };
  const precisa = (altura: number) => {
    if (y - altura < MARGEM) novaPagina();
  };
  const escrever = (t: string, op: { fonte?: PDFFont; tam?: number; cor?: string; x?: number; larg?: number; espaco?: number } = {}) => {
    const fonte = op.fonte || normal;
    const tam = op.tam || 10;
    const x = op.x ?? MARGEM;
    for (const l of quebrar(textoPdf(t), fonte, tam, op.larg ?? largura - (x - MARGEM))) {
      precisa(tam + 4);
      pagina.drawText(l, { x, y: y - tam, size: tam, font: fonte, color: hex(op.cor || '#222222') });
      y -= tam + (op.espaco ?? 4);
    }
  };

  // Cabeçalho
  pagina.drawRectangle({ x: MARGEM, y: y - 64, width: largura, height: 64, color: hex('#111111') });
  pagina.drawText('SAMBA VEST', { x: MARGEM + 14, y: y - 20, size: 9, font: negrito, color: hex('#E0A100') });
  pagina.drawText('Resumo da loja', { x: MARGEM + 14, y: y - 40, size: 18, font: negrito, color: rgb(1, 1, 1) });
  pagina.drawText(textoPdf(`${quandoSP(agora)} (São Paulo) · só leitura · sem dados de clientes`), { x: MARGEM + 14, y: y - 55, size: 9, font: normal, color: hex('#CCCCCC') });
  y -= 80;

  for (const s of secoes) {
    precisa(60);
    escrever(s.titulo, { fonte: negrito, tam: 14, cor: '#111111', espaco: 6 });
    if (!s.ok) escrever(`Não consegui ler agora: ${semDadoPessoal(s.erro || 'erro desconhecido')}`, { cor: COR.ruim.texto });
    const d = s.destaques || [];
    const caixa = (largura - 8) / 2;
    for (let i = 0; i < d.length; i += 2) {
      precisa(48);
      for (const [j, item] of [d[i], d[i + 1]].entries()) {
        if (!item) continue;
        const c = COR[item.tom || 'neutro'];
        const x = MARGEM + j * (caixa + 8);
        pagina.drawRectangle({ x, y: y - 42, width: caixa, height: 42, color: hex(c.fundo) });
        pagina.drawText(textoPdf(item.rotulo).slice(0, 48), { x: x + 8, y: y - 14, size: 8.5, font: normal, color: hex('#555555') });
        pagina.drawText(textoPdf(item.valor).slice(0, 28), { x: x + 8, y: y - 34, size: 15, font: negrito, color: hex(c.texto) });
      }
      y -= 48;
    }
    y -= 2;
    for (const l of s.linhas) {
      precisa(14);
      pagina.drawText('•', { x: MARGEM + 2, y: y - 10, size: 10, font: normal, color: hex('#777777') });
      escrever(semDadoPessoal(l), { x: MARGEM + 12, tam: 9.5, cor: '#333333', espaco: 3 });
      y -= 2;
    }
    y -= 12;
  }
  return doc.save();
}
