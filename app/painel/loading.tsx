// Enquanto a tela do painel busca os dados no servidor, o menu continua na tela e aparece
// este esqueleto na hora do clique. Sem ele, o clique parecia não fazer nada até a página chegar.
export default function CarregandoPainel() {
  const bloco = 'animate-pulse rounded-xl border border-slate-200 bg-white';
  return (
    <div className="mx-auto max-w-6xl space-y-6" role="status" aria-live="polite">
      <span className="sr-only">Carregando…</span>
      <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200/70" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${bloco} h-24`} />
        ))}
      </div>
      <div className={`${bloco} h-56`} />
      <div className="grid gap-3 md:grid-cols-2">
        <div className={`${bloco} h-40`} />
        <div className={`${bloco} h-40`} />
      </div>
    </div>
  );
}
