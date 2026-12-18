'use client';

// Formulário do envio pelo celular: sobe cada arquivo direto para o Vercel Blob e depois registra o rascunho.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { upload } from '@vercel/blob/client';
import { botaoPrincipal, campo } from '../../../../components/growth/partes';
import { ENVIO_MAX_ARQUIVOS, ENVIO_MAX_BYTES, TIPOS_ENVIO, nomeDoArquivo, pastaDeEnvios, type ArquivoEnviado } from '../../../../lib/growth/enviosLogica';
import { SIGILOS, type Sigilo } from '../../../../lib/growth/modalidadesLogica';
import { registrarEnvioAcao } from '../actions';

const mb = (b: number) => `${(b / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;

export function EnvioCelular({ escolas, livreBytes }: { escolas: string[]; livreBytes: number }) {
  const router = useRouter();
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [sigilo, setSigilo] = useState<Sigilo | ''>('');
  const [entrevista, setEntrevista] = useState(false);
  const [progresso, setProgresso] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const total = arquivos.reduce((s, f) => s + f.size, 0);

  function escolher(lista: FileList | null) {
    setErro('');
    const fs = Array.from(lista || []);
    if (fs.length > ENVIO_MAX_ARQUIVOS) return setErro(`No máximo ${ENVIO_MAX_ARQUIVOS} arquivos por envio.`);
    for (const f of fs) {
      if (!TIPOS_ENVIO[f.type]) return setErro(`${f.name}: tipo não aceito. Use foto (JPG, PNG, WEBP, HEIC) ou vídeo (MP4, MOV, WEBM).`);
      if (f.size > ENVIO_MAX_BYTES) return setErro(`${f.name} passa de ${mb(ENVIO_MAX_BYTES)}.`);
    }
    setArquivos(fs);
  }

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro('');
    if (!arquivos.length) return setErro('Escolha pelo menos um arquivo.');
    if (total > livreBytes) return setErro(`Os arquivos somam ${mb(total)} e só há ${mb(livreBytes)} livres no armazenamento grátis.`);
    if (!sigilo) return setErro('Escolha se o material está liberado, exclusivo, restrito ou embargado.');
    const f = new FormData(e.currentTarget);
    const txt = (k: string) => String(f.get(k) || '').trim();
    setEnviando(true);
    try {
      const enviados: ArquivoEnviado[] = [];
      for (const [i, arq] of arquivos.entries()) {
        const nome = nomeDoArquivo(arq.name, arq.type);
        if (!nome) throw new Error(`${arq.name}: tipo não aceito.`);
        const blob = await upload(`${pastaDeEnvios(true)}/${nome}`, arq, {
          access: 'public',
          handleUploadUrl: '/api/envios',
          clientPayload: JSON.stringify({ bytes: arq.size }),
          contentType: arq.type,
          multipart: arq.size > 20 * 1024 * 1024,
          onUploadProgress: (p) => setProgresso(`Enviando ${i + 1} de ${arquivos.length}: ${Math.round(p.percentage)}%`),
        });
        enviados.push({ url: blob.url, pathname: blob.pathname, tipo: arq.type, bytes: arq.size, nome: arq.name });
      }
      setProgresso('Criando o rascunho…');
      const dur = Number(txt('duracaoSeg'));
      const r = await registrarEnvioAcao({
        arquivos: enviados,
        titulo: txt('titulo'),
        descricao: txt('descricao'),
        escola: txt('escola') || undefined,
        local: txt('local') || undefined,
        gravadoEm: txt('gravadoEm') || undefined,
        modalidade: txt('modalidade') || undefined,
        ehEntrevista: entrevista,
        entrevistado: entrevista ? txt('entrevistado') || undefined : undefined,
        duracaoSeg: Number.isFinite(dur) && dur > 0 ? dur : undefined,
        autorizacao: txt('autorizacao'),
        sigilo,
        embargoAte: sigilo === 'embargado' ? txt('embargoAte') || undefined : undefined,
      });
      if (!r.ok) throw new Error(r.erro);
      router.push(`/painel/conteudo/${r.id}?ok=${encodeURIComponent('Envio recebido. A peça está em rascunho para você revisar.')}`);
    } catch (err) {
      setErro((err as Error).message || 'Não deu para enviar. Tente de novo.');
      setProgresso('');
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
      <label className="block space-y-1">
        <span className="font-semibold">Fotos ou vídeos</span>
        <input type="file" multiple accept={Object.keys(TIPOS_ENVIO).join(',')} onChange={(e) => escolher(e.target.files)} className={campo} />
        {arquivos.length > 0 && (
          <span className="block text-xs text-slate-500">
            {arquivos.length} arquivo{arquivos.length === 1 ? '' : 's'}, {mb(total)}
          </span>
        )}
      </label>
      <label className="block space-y-1">
        <span className="font-semibold">Título</span>
        <input name="titulo" maxLength={160} placeholder="Ex.: Ensaio técnico da Mangueira na Sapucaí" className={campo} />
      </label>
      <label className="block space-y-1">
        <span className="font-semibold">O que aparece no material</span>
        <textarea name="descricao" rows={3} maxLength={1000} placeholder="Quem, onde, o que acontece. Só o que você viu." className={campo} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="font-semibold">Escola</span>
          <input name="escola" list="escolas-envio" maxLength={80} className={campo} />
          <datalist id="escolas-envio">
            {escolas.map((e) => (
              <option key={e} value={e} />
            ))}
          </datalist>
        </label>
        <label className="block space-y-1">
          <span className="font-semibold">Tipo</span>
          <select name="modalidade" defaultValue="" className={campo}>
            <option value="">O painel escolhe</option>
            <option value="bastidores">Bastidores</option>
            <option value="entrevista">Entrevista</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span className="font-semibold">Local</span>
          <input name="local" maxLength={120} placeholder="Ex.: barracão, quadra, Sapucaí" className={campo} />
        </label>
        <label className="block space-y-1">
          <span className="font-semibold">Gravado em</span>
          <input name="gravadoEm" type="date" className={campo} />
        </label>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={entrevista} onChange={(e) => setEntrevista(e.target.checked)} />
        <span>É uma entrevista</span>
      </label>
      {entrevista && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="font-semibold">Entrevistado</span>
            <input name="entrevistado" maxLength={80} className={campo} />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold">Duração (segundos)</span>
            <input name="duracaoSeg" type="number" min={1} max={7200} className={campo} />
          </label>
        </div>
      )}
      <label className="block space-y-1">
        <span className="font-semibold">Autorização</span>
        <input name="autorizacao" required maxLength={300} placeholder="Ex.: credencial LIESA, termo assinado, gravação própria" className={campo} />
      </label>
      <fieldset className="space-y-2">
        <legend className="font-semibold">Pode publicar?</legend>
        {(Object.keys(SIGILOS) as Sigilo[]).map((s) => (
          <label key={s} className="flex items-start gap-2">
            <input type="radio" name="sigilo" value={s} checked={sigilo === s} onChange={() => setSigilo(s)} className="mt-1" />
            <span>{SIGILOS[s]}</span>
          </label>
        ))}
      </fieldset>
      {sigilo === 'embargado' && (
        <label className="block space-y-1">
          <span className="font-semibold">Embargado até (horário de Brasília)</span>
          <input name="embargoAte" type="datetime-local" required className={campo} />
        </label>
      )}
      {erro && <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-800">{erro}</p>}
      {progresso && <p className="text-slate-500">{progresso}</p>}
      <button disabled={enviando} className={`${botaoPrincipal} w-full`}>
        {enviando ? 'Enviando…' : 'Enviar e criar rascunho'}
      </button>
    </form>
  );
}
