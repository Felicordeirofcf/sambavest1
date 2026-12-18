'use client';

// Caixa de resposta de um comentário: a IA sugere, o Felipe edita, e só sai quando ele aperta Enviar.
import { useState, useTransition } from 'react';
import { BotaoEnviando } from '../../../components/painel/BotaoEnviando';
import { botaoPrincipal, botaoSecundario, campo } from '../../../components/growth/partes';
import { LIMITE_RESPOSTA } from '../../../lib/growth/socialLogica';
import type { ComentarioParaIA } from '../../../lib/growth/respostaLogica';
import { responderComentarioAcao, sugerirRespostaAcao } from './actions';

type Props = {
  comentario: ComentarioParaIA;
  inicial?: { resposta: string; avisos: string[] };
  podeResponder: boolean;
  iaLigada: boolean;
};

export function RespostaComentario({ comentario, inicial, podeResponder, iaLigada }: Props) {
  const [texto, setTexto] = useState(inicial?.resposta ?? '');
  const [avisos, setAvisos] = useState<string[]>(inicial?.avisos ?? []);
  const [veioDaIA, setVeioDaIA] = useState(Boolean(inicial));
  const [erro, setErro] = useState('');
  const [pensando, iniciar] = useTransition();

  const sugerir = () => {
    setErro('');
    iniciar(async () => {
      const r = await sugerirRespostaAcao(comentario);
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      setTexto(r.resposta);
      setAvisos(r.avisos);
      setVeioDaIA(true);
      if (!r.resposta) setErro('A IA sugere não responder este em público. Veja o aviso abaixo.');
    });
  };

  return (
    <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-violet-800">
          {veioDaIA && texto ? 'Resposta sugerida pela IA (pode editar)' : 'Sua resposta'}
        </p>
        {iaLigada ? (
          <button type="button" onClick={sugerir} disabled={pensando} className={botaoSecundario}>
            {pensando ? 'Lendo o comentário…' : veioDaIA ? 'Sugerir outra' : 'Sugerir resposta com IA'}
          </button>
        ) : (
          <span className="text-xs text-slate-500">IA: aguardando integração (ANTHROPIC_API_KEY)</span>
        )}
      </div>

      <form action={responderComentarioAcao} className="space-y-2">
        <input type="hidden" name="rede" value={comentario.rede} />
        <input type="hidden" name="id" value={comentario.id} />
        <input type="hidden" name="autor" value={comentario.autor} />
        <textarea
          name="texto"
          rows={3}
          maxLength={LIMITE_RESPOSTA.comentario}
          required
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className={campo}
          placeholder={iaLigada ? 'Toque em "Sugerir resposta com IA" ou escreva a sua.' : 'Escreva a resposta.'}
        />
        {erro && <p className="text-xs text-amber-800">{erro}</p>}
        {avisos.length > 0 && (
          <ul className="space-y-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
            {avisos.map((a, i) => (
              <li key={i}>Conferir: {a}</li>
            ))}
          </ul>
        )}
        {podeResponder ? (
          <div className="flex flex-wrap items-center gap-2">
            <BotaoEnviando texto="Enviar resposta" enviando="Enviando…" className={botaoPrincipal} />
            <span className="text-xs text-slate-500">Sai pública, como Samba Vest, só quando você apertar.</span>
          </div>
        ) : (
          <p className="text-xs text-slate-500">Enviar está desligado (falta SOCIAL_PUBLICAR=true na Vercel). Dá para copiar o texto e responder pelo Instagram.</p>
        )}
      </form>
    </div>
  );
}
