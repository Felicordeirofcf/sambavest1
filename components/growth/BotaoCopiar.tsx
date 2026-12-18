'use client';

// Copia um texto para a área de transferência (legenda pronta para colar no Business Suite).
import { useState } from 'react';

export function BotaoCopiar({ texto, rotulo = 'Copiar', className }: { texto: string; rotulo?: string; className?: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setCopiado(true);
          setTimeout(() => setCopiado(false), 2000);
        } catch {
          setCopiado(false);
        }
      }}
    >
      {copiado ? 'Copiado' : rotulo}
    </button>
  );
}
