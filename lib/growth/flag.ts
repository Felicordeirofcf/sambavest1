// Chave geral do Growth. Com GROWTH_DESLIGADO=true o painel volta ao que era antes
// (início = desempenho de vendas, sem o grupo Comando) e a rotina automática não roda.
export function growthLigado(): boolean {
  return process.env.GROWTH_DESLIGADO !== 'true';
}
