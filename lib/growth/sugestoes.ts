// Pedidos de aprovação que o próprio sistema abre a partir dos dados.
// Cada um é aberto UMA vez por chave: se você recusou, ele não volta sozinho.
import { PREMISSAS } from '../painel/margem';
import { listarAprovacoes, pedirAprovacao } from './armazem';
import { simularLimiarFrete } from './comandoLogica';
import { pedidoMudarFrete } from './execucaoLogica';
import type { Estado } from './contexto';

export async function abrirPedidosDoSistema(e: Estado): Promise<number> {
  const existentes = await listarAprovacoes();
  const jaTeve = (chave: string) => existentes.some((a) => a.chave === chave);
  let abertos = 0;

  // Duas camisas Grande Rio somam R$ 198, R$ 2 abaixo do frete grátis de R$ 200 (auditoria de 16/12).
  // Aprovado em 18/12. Se o limite voltar acima de R$ 198, a chave já usada impede reabrir sozinho.
  const limite = e.limiteFrete;
  const chaveFrete = 'frete-gratis-198';
  if (!jaTeve(chaveFrete) && limite > 198) {
    const s = simularLimiarFrete(e.freteParaSimular.pagos, e.freteParaSimular.carrinhos, limite, 198, PREMISSAS.freteMedio);
    const r = await pedirAprovacao({
      execucao: pedidoMudarFrete(198, limite).execucao,
      chave: chaveFrete,
      origem: 'sistema',
      modulo: 'precos',
      titulo: `Frete grátis a partir de R$ 198 em vez de R$ ${limite}`,
      descricao: `Hoje o frete grátis começa em R$ ${limite} em camisas. Duas camisas Grande Rio (R$ 99 cada) somam R$ 198 e ficam de fora. A proposta muda só o mínimo para R$ 198. A regra antiga de "2 camisas ou mais" não volta.`,
      motivo: 'A auditoria de 16/12 mostrou esse caso como um dos motivos de abandono. Nos últimos 30 dias: ' + s.texto,
      impacto: `Custo estimado nos últimos 30 dias: cerca de R$ ${s.custoParaLoja.toFixed(2).replace('.', ',')} de frete pago pela loja. O ganho depende de mais gente fechar 2 camisas e só um teste mostra.`,
      risco: 'Reduz a margem de cada pedido que passar a ter frete grátis. Dá para voltar atrás mudando um número.',
    });
    if (r.ok && !r.jaExistia) abertos++;
  }
  return abertos;
}
