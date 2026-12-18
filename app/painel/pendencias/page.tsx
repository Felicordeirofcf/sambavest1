import Link from 'next/link';
import { Aviso, Cartao, Kpi, brl, dataHora } from '../../../components/painel/ui';
import { exigirLogin } from '../../../lib/painel/auth';
import { dadosDeReserva, pedidosRecentes } from '../../../lib/painel/dados';
import {
  diasEsperando,
  freteGratis,
  nomeSemTamanho,
  pendentesAEnviar,
  resumoPendencias,
  servicoFrete,
  situacaoEtiqueta,
  situacaoNota,
  tamanhoDoItem,
  type Situacao,
} from '../../../lib/painel/pendenciasLogica';

export const metadata = { title: 'Pendências a enviar' };

function Selo({ s }: { s: Situacao }) {
  const cor =
    s.ok === true
      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
      : s.ok === 'meio'
        ? 'bg-amber-50 text-amber-800 ring-amber-200'
        : 'bg-slate-50 text-slate-500 ring-slate-200';
  return <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] ring-1 whitespace-nowrap ${cor}`}>{s.texto}</span>;
}

export default async function Pendencias() {
  await exigirLogin();

  let erro = '';
  let lista: Awaited<ReturnType<typeof pedidosRecentes>> = [];
  try {
    lista = await pedidosRecentes(90, { rapido: true });
  } catch (e) {
    erro = (e as Error).message;
  }
  const reserva = dadosDeReserva();
  const pendentes = pendentesAEnviar(lista);
  const r = resumoPendencias(pendentes);

  return (
    <div className="space-y-4 max-w-6xl">
      <div>
        <h1 className="text-2xl md:text-3xl">Pendências a enviar</h1>
        <p className="text-sm text-slate-500 mt-1">
          Pedidos pagos dos últimos 90 dias que ainda não têm rastreio, do pago há mais tempo para o mais novo. Esta tela só lê: não gera nota, não compra etiqueta e não avisa
          cliente.
        </p>
      </div>

      {erro && <Aviso tipo="erro">Não consegui ler os pedidos: {erro}</Aviso>}
      {reserva && <Aviso>O WooCommerce não respondeu agora. Mostrando a leitura de {dataHora(reserva)}.</Aviso>}

      {!erro && (
        <div className="grid grid-cols-3 gap-3">
          <Kpi rotulo="Pedidos a enviar" valor={String(r.pedidos)} />
          <Kpi rotulo="Peças" valor={String(r.pecas)} />
          <Kpi rotulo="Frete cobrado dos clientes" valor={brl(r.freteCobrado)} ajuda="Soma do frete pago pelos clientes nesses pedidos (frete grátis conta zero)." />
        </div>
      )}

      {!erro && pendentes.length === 0 && <Aviso tipo="ok">Nenhum pedido pago esperando envio.</Aviso>}

      {pendentes.length > 0 && (
        <div className="grid md:grid-cols-2 gap-4">
          <Cartao titulo="Por envio escolhido">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-1.5 font-medium">Serviço</th>
                  <th className="py-1.5 font-medium text-right">Pedidos</th>
                  <th className="py-1.5 font-medium text-right">Frete cobrado</th>
                </tr>
              </thead>
              <tbody>
                {r.porServico.map((s) => (
                  <tr key={s.servico} className="border-b border-slate-100">
                    <td className="py-1.5">{s.servico}</td>
                    <td className="py-1.5 text-right tabular-nums">
                      {s.pedidos}
                      {s.gratis > 0 && <span className="text-xs text-slate-500"> ({s.gratis} grátis)</span>}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{brl(s.frete)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Cartao>
          <Cartao titulo="Peças a separar">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-1.5 font-medium">Produto</th>
                  <th className="py-1.5 font-medium">Tamanho</th>
                  <th className="py-1.5 font-medium text-right">Qtd</th>
                </tr>
              </thead>
              <tbody>
                {r.porPeca.map((l) => (
                  <tr key={`${l.produto}|${l.tamanho}`} className="border-b border-slate-100">
                    <td className="py-1.5">{l.produto}</td>
                    <td className="py-1.5">{l.tamanho || '—'}</td>
                    <td className="py-1.5 text-right tabular-nums">{l.qtd}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Cartao>
        </div>
      )}

      <div className="space-y-3">
        {pendentes.map((p) => {
          const dias = diasEsperando(p);
          const gratis = freteGratis(p.freteNome);
          return (
            <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <Link href={`/painel/pedidos/${p.id}`} className="text-lg font-medium text-sky-800 underline">
                  #{p.id}
                </Link>
                <span className="font-medium">{p.cliente.nome}</span>
                <span className="text-sm text-slate-500">
                  {p.cliente.cidade}
                  {p.cliente.uf && ` / ${p.cliente.uf}`}
                </span>
                <span className={`ml-auto text-xs ${dias >= 2 ? 'text-amber-700' : 'text-slate-500'}`}>
                  Pago em {dataHora(p.pago || p.criado)}
                  {dias > 0 && ` · há ${dias} dia${dias > 1 ? 's' : ''}`}
                </span>
              </div>

              <table className="w-full text-sm mt-3">
                <thead className="text-left text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-1.5 font-medium">Blusa</th>
                    <th className="py-1.5 font-medium">Tamanho</th>
                    <th className="py-1.5 font-medium text-right">Qtd</th>
                    <th className="py-1.5 font-medium text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {p.itens.map((i, n) => {
                    const tamanho = i.tamanho ?? tamanhoDoItem(i.nome);
                    return (
                      <tr key={n} className="border-b border-slate-100">
                        <td className="py-1.5">
                          {nomeSemTamanho(i.nome, tamanho)}
                          {i.sku && <div className="text-xs text-slate-500">SKU {i.sku}</div>}
                        </td>
                        <td className="py-1.5 font-medium">{tamanho || '—'}</td>
                        <td className="py-1.5 text-right tabular-nums">{i.qtd}</td>
                        <td className="py-1.5 text-right tabular-nums">{brl(i.total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="mt-3 grid sm:grid-cols-3 gap-2 text-sm">
                <div>
                  <div className="text-xs text-slate-500">Envio escolhido</div>
                  <div className="font-medium">{servicoFrete(p.freteNome)}</div>
                  <div className="tabular-nums">{gratis ? 'Frete grátis (R$ 0,00 para o cliente)' : brl(p.frete)}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Total do pedido</div>
                  <div className="tabular-nums">
                    {brl(p.total)} · {p.metodo.includes('pix') ? 'Pix' : p.metodoNome}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 content-start sm:justify-end">
                  <Selo s={situacaoNota(p.marcas)} />
                  <Selo s={situacaoEtiqueta(p.marcas)} />
                </div>
              </div>
              {p.marcas.erro && <p className="mt-2 text-xs text-red-700">Último erro da automação: {p.marcas.erro}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
