import { compararFretePedido } from '../../lib/painel/compararFrete';
import type { WcPedido } from '../../lib/automacao/woocommerce';
import { Cartao, brl } from './ui';

const TITULO = 'Frete: comparação no Melhor Envio';

/** Cartão do pedido: o frete usado contra todas as opções que o Melhor Envio cota hoje. */
export async function CompararFrete({ pedido }: { pedido: WcPedido }) {
  let c;
  try {
    c = await compararFretePedido(pedido);
  } catch (e) {
    return (
      <Cartao titulo={TITULO}>
        <p className="text-sm text-slate-500">Não consegui cotar agora: {(e as Error).message}</p>
      </Cartao>
    );
  }

  const cor =
    c.veredito.tipo === 'alerta'
      ? 'bg-amber-50 text-amber-900 border-amber-200'
      : c.veredito.tipo === 'ok'
        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
        : 'bg-slate-50 text-slate-700 border-slate-200';

  return (
    <Cartao titulo={TITULO}>
      <div className={`border rounded-lg px-4 py-3 text-sm mb-4 ${cor}`}>{c.veredito.texto}</div>
      {c.opcoes.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                <th className="py-2">Serviço</th>
                <th className="py-2 text-right">Preço</th>
                <th className="py-2 text-right">Prazo</th>
                <th className="py-2 pl-3"></th>
              </tr>
            </thead>
            <tbody>
              {c.opcoes.slice(0, 10).map((o) => {
                const marcas = [
                  o.id === c.usado?.id && 'usado',
                  o.id === c.maisBarato?.id && 'mais barato',
                  o.id === c.maisRapido?.id && 'mais rápido',
                ].filter(Boolean) as string[];
                return (
                  <tr key={o.id} className={`border-b border-slate-100 ${o.id === c.usado?.id ? 'bg-sky-50 font-medium' : ''}`}>
                    <td className="py-2">{o.nome}</td>
                    <td className="py-2 text-right tabular-nums">{brl(o.preco)}</td>
                    <td className="py-2 text-right tabular-nums">{o.prazo} d</td>
                    <td className="py-2 pl-3 text-xs text-slate-500">{marcas.join(' · ')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">
        Cotação de agora para o CEP {c.cep.slice(0, 5)}-{c.cep.slice(5)}, {c.pecas} peça(s), com todos os serviços (inclusive os
        que o site não oferece). Pode diferir do preço do dia do pedido. Algumas transportadoras pedem postagem em agência.
      </p>
    </Cartao>
  );
}
