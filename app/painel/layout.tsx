// Painel de gestão da Samba Vest: vendas, pedidos, clientes, estoque e atendimento.
// Fica por cima do layout da loja (cabeçalho/rodapé do site não aparecem aqui).
import type { Metadata } from 'next';
import { Bricolage_Grotesque, Manrope } from 'next/font/google';
import type { ReactNode } from 'react';
import Menu from '../../components/painel/menu';
import { logado } from '../../lib/painel/auth';
import { cookies } from 'next/headers';
import { growthLigado } from '../../lib/growth/flag';
import { modoTeste } from '../../lib/automacao/config';
import { sair } from './actions';
import './painel.css';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--sv-fonte-display', weight: ['500', '700', '800'] });
const texto = Manrope({ subsets: ['latin'], variable: '--sv-fonte-texto' });

export const metadata: Metadata = { title: 'Painel · Samba Vest', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function PainelLayout({ children }: { children: ReactNode }) {
  const entrou = await logado();
  const jarra = await cookies();
  const escuro = jarra.get('sv_tema')?.value === 'escuro';
  const menuFechado = jarra.get('sv_menu')?.value === 'fechado';
  const growth = growthLigado();
  // Número no selo de Aprovações. Se o banco falhar, o menu abre sem o número.
  let pendentes = 0;
  if (entrou && growth) {
    try {
      const { contarPendentes } = await import('../../lib/growth/armazem');
      pendentes = await contarPendentes();
    } catch {
      pendentes = 0;
    }
  }
  return (
    <div className={`sv ${escuro ? 'sv-escuro' : ''} ${display.variable} ${texto.variable} fixed inset-0 z-[1000] overflow-y-auto antialiased`}>
      {/* a página da loja fica atrás do painel: trava a rolagem dela */}
      <style>{'body{overflow:hidden} a[aria-label="Falar no WhatsApp"]{display:none!important}'}</style>
      {entrou ? (
        <div className="min-h-full md:flex">
          <Menu inicialFechado={menuFechado} escuro={escuro} sair={sair} pendentes={pendentes} growth={growth} />
          <div className="min-w-0 flex-1 p-4 md:p-8 lg:p-10">
            {modoTeste() && (
              <div role="status" className="mb-4 rounded-xl border-2 border-amber-500 bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-950">
                Ambiente de testes. Os dados aqui são uma cópia separada: nada é publicado, enviado ou gravado na loja de verdade.
              </div>
            )}
            {children}
          </div>
        </div>
      ) : (
        <div className="min-h-full bg-[var(--sv-noite)]">
          <div className="sv-faixa" aria-hidden />
          {children}
        </div>
      )}
    </div>
  );
}
