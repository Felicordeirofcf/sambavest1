/**
 * Validação de CPF e CNPJ pelos dígitos verificadores (módulo 11).
 *
 * Antes o checkout só conferia o tamanho (11 ou 14 dígitos): um CPF digitado
 * errado passava, virava cobrança na AppMax e o cliente não conseguia pagar.
 */

const soDigitos = (v: string) => (v || '').replace(/\D/g, '');

function digitoModulo11(base: string, pesoInicial: number): number {
  let soma = 0;
  let peso = pesoInicial;
  for (const char of base) {
    soma += Number(char) * peso;
    peso -= 1;
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function cpfValido(valor: string): boolean {
  const cpf = soDigitos(valor);
  if (cpf.length !== 11) return false;
  // 000.000.000-00, 111.111.111-11 etc. passam na conta, mas não existem.
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  const d1 = digitoModulo11(cpf.slice(0, 9), 10);
  const d2 = digitoModulo11(cpf.slice(0, 10), 11);
  return d1 === Number(cpf[9]) && d2 === Number(cpf[10]);
}

export function cnpjValido(valor: string): boolean {
  const cnpj = soDigitos(valor);
  if (cnpj.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false;

  // No CNPJ os pesos vão de 5 a 2 e recomeçam em 9; por isso a conta é própria.
  const calcula = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = base.split('').reduce((s, c, i) => s + Number(c) * pesos[i], 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };

  const d1 = calcula(cnpj.slice(0, 12));
  const d2 = calcula(cnpj.slice(0, 13));
  return d1 === Number(cnpj[12]) && d2 === Number(cnpj[13]);
}

/** Aceita CPF (11) ou CNPJ (14), sempre conferindo os dígitos verificadores. */
export function documentoValido(valor: string): boolean {
  const n = soDigitos(valor);
  if (n.length === 11) return cpfValido(n);
  if (n.length === 14) return cnpjValido(n);
  return false;
}
