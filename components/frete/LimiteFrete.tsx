'use client';

// Limite do frete grátis nas telas da loja. Começa com o padrão do código e troca pelo
// valor em vigor (aprovado na Central de aprovações) assim que /api/frete-config responde.
// Uma busca só por visita, compartilhada por todos os componentes da página.
import { useSyncExternalStore } from 'react';
import { FREE_SHIPPING_THRESHOLD, formatarLimite, limiteFreteValido, textoFreteGratis } from '../../lib/shipping';

let atual = FREE_SHIPPING_THRESHOLD;
let buscou = false;
const ouvintes = new Set<() => void>();

function buscar() {
  if (buscou) return;
  buscou = true;
  fetch('/api/frete-config')
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { limite?: unknown } | null) => {
      if (j && limiteFreteValido(j.limite) && j.limite !== atual) {
        atual = j.limite;
        ouvintes.forEach((f) => f());
      }
    })
    .catch(() => {
      // Sem resposta: segue o padrão do código. O checkout confere o valor de verdade.
    });
}

function assinar(f: () => void) {
  ouvintes.add(f);
  buscar();
  return () => {
    ouvintes.delete(f);
  };
}

/** Limite do frete grátis em vigor (R$). */
export function useLimiteFrete(): number {
  return useSyncExternalStore(
    assinar,
    () => atual,
    () => FREE_SHIPPING_THRESHOLD
  );
}

/** "198" (ou "198,50"), para usar dentro de um texto. */
export function LimiteFrete() {
  return <>{formatarLimite(useLimiteFrete())}</>;
}

/** "Frete grátis a partir de R$ 198". */
export function TextoFreteGratis() {
  return <>{textoFreteGratis(useLimiteFrete())}</>;
}
