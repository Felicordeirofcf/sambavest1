'use client';

// Ao abrir a Central social, pede à IA a sugestão dos comentários sem resposta que ainda não têm uma.
// Roda uma vez por abertura e depois recarrega os cards. Nada é enviado: só preenche as caixas.
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { ComentarioParaIA } from '../../../lib/growth/respostaLogica';
import { prepararSugestoesAcao } from './actions';

export function PrepararSugestoes({ pendentes }: { pendentes: ComentarioParaIA[] }) {
  const router = useRouter();
  const rodou = useRef(false);
  const [estado, setEstado] = useState<'preparando' | 'pronto' | 'erro'>('preparando');
  const [resumo, setResumo] = useState('');

  useEffect(() => {
    if (rodou.current || !pendentes.length) return;
    rodou.current = true;
    prepararSugestoesAcao(pendentes).then(
      (r) => {
        setEstado('pronto');
        setResumo(r.falhas ? `${r.prontas} prontas; ${r.falhas} não saíram (dá para pedir no card).` : `${r.prontas} prontas.`);
        if (r.prontas) router.refresh();
      },
      () => {
        setEstado('erro');
        setResumo('A IA não terminou agora. As que ficaram prontas aparecem ao abrir de novo; nas outras, use o botão do card.');
        router.refresh();
      },
    );
  }, [pendentes, router]);

  if (estado === 'preparando' && !pendentes.length) return null;
  return (
    <p className={`rounded-lg px-3 py-2 text-xs ${estado === 'erro' ? 'bg-amber-50 text-amber-800' : 'bg-violet-50 text-violet-800'}`}>
      {estado === 'preparando'
        ? `A IA está preparando a resposta de ${pendentes.length} ${pendentes.length === 1 ? 'comentário' : 'comentários'} sem resposta. Nenhuma é enviada: elas só aparecem nas caixas para você revisar.`
        : estado === 'pronto'
          ? `Respostas sugeridas: ${resumo} Revise e aperte Enviar em cada uma que quiser.`
          : resumo}
    </p>
  );
}
