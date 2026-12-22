// Coloca TODAS as camisas a R$ 149,90 no WooCommerce, que é de onde o checkout tira o preço.
// Pedido do Felipe em 22/12/2026 ("vms colocar todas as blusas por 149,90", "sim todas").
//
// Uso (GitHub Actions → tarefa):
//   precos-camisas          → simulação: só mostra o que mudaria
//   precos-camisas-aplicar  → aplica: preço normal 149,90 em cada variação e tira o preço
//                             promocional (e o agendamento dele), para não sobrar um R$ 99 antigo.
// O perfume fica de fora (ele tem preço próprio: R$ 69,90 avulso, R$ 44,90 levando camisa).
// O retorno vai para o log do GitHub: só nomes de produto, preços públicos e contagens.
import { ehCamisa, PRECO_CAMISA } from '../combo';
import { wc } from './woocommerce';

type Produto = { id: number; name: string; type: string; status: string; price: string; regular_price: string; sale_price: string };
type Variacao = { id: number; price: string; regular_price: string; sale_price: string };

const ALVO = PRECO_CAMISA.toFixed(2);
const jaCerto = (v: { regular_price: string; sale_price: string }) =>
  Number(v.regular_price) === PRECO_CAMISA && !(Number(v.sale_price) > 0);
const novoPreco = { regular_price: ALVO, sale_price: '', date_on_sale_from: null, date_on_sale_to: null };

export async function precosCamisas(aplicar: boolean): Promise<Record<string, unknown>> {
  const produtos: Produto[] = [];
  for (let pagina = 1; pagina <= 5; pagina++) {
    const lote = await wc<Produto[]>(`/products?status=publish&per_page=100&page=${pagina}`);
    produtos.push(...lote);
    if (lote.length < 100) break;
  }

  const r: Record<string, unknown> = {
    modo: aplicar ? 'APLICADO' : 'simulação (nada foi alterado)',
    preco_novo: `R$ ${ALVO.replace('.', ',')}`,
  };
  const fora: string[] = [];
  let total = 0;

  for (const p of produtos) {
    if (!ehCamisa(p)) {
      fora.push(p.name);
      continue;
    }
    if (p.type === 'variable') {
      const vs = await wc<Variacao[]>(`/products/${p.id}/variations?per_page=100`);
      const mudar = vs.filter((v) => !jaCerto(v)).map((v) => ({ id: v.id, ...novoPreco }));
      if (aplicar) {
        for (let i = 0; i < mudar.length; i += 50) {
          await wc(`/products/${p.id}/variations/batch`, { method: 'POST', body: { update: mudar.slice(i, i + 50) } });
        }
      }
      const precos = [...new Set(vs.map((v) => Number(v.price)).filter((n) => n > 0))].sort((a, b) => a - b);
      total += mudar.length;
      r[p.name] = {
        hoje: precos.map((n) => `R$ ${n.toFixed(2).replace('.', ',')}`).join(' / ') || 'sem preço',
        variacoes: vs.length,
        [aplicar ? 'alteradas' : 'seriam_alteradas']: mudar.length,
      };
    } else {
      const muda = !jaCerto(p);
      if (aplicar && muda) await wc(`/products/${p.id}`, { method: 'PUT', body: novoPreco });
      total += muda ? 1 : 0;
      r[p.name] = {
        hoje: `R$ ${Number(p.price).toFixed(2).replace('.', ',')}`,
        [aplicar ? 'alterado' : 'seria_alterado']: muda,
      };
    }
  }
  r.fora_da_mudanca = fora;
  r[aplicar ? 'total_alterado' : 'total_que_mudaria'] = total;
  return r;
}
