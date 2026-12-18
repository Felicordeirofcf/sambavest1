'use client';

// Menu do painel por departamento: barra lateral que recolhe no computador e gaveta no celular
// (sem a faixa que rolava de lado). A tela atual fica marcada.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import TemaEscuro from './TemaEscuro';

const ic = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

const ICONES: Record<string, ReactNode> = {
  comando: ic(<><circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8 4.8-2.2Z" /></>),
  rotina: ic(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16M8.5 14.5l2 2 4-4" /></>),
  metas: ic(<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1" /></>),
  aprovacoes: ic(<><path d="M9 4h6l1 2h3v14H5V6h3l1-2Z" /><path d="m9 13 2 2 4-4" /></>),
  vendas: ic(<path d="M4 19V10m6 9V5m6 14v-7m4 7H3" />),
  geral: ic(<path d="M4 19V10m6 9V5m6 14v-7m4 7H3" />),
  pedidos: ic(<><path d="M6 7h12l-1 13H7L6 7Z" /><path d="M9 7a3 3 0 0 1 6 0" /></>),
  financeiro: ic(<><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M7 15h3" /></>),
  margem: ic(<><path d="M4 20 20 4" /><circle cx="7.5" cy="7.5" r="2.5" /><circle cx="16.5" cy="16.5" r="2.5" /></>),
  crm: ic(<><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12Z" /><path d="M9 11h.01M12 11h.01M15 11h.01" /></>),
  clientes: ic(<><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.6M18.5 19a5 5 0 0 0-2.4-4.3" /></>),
  atendimento: ic(<><path d="M4 13v-1a8 8 0 0 1 16 0v1" /><rect x="3" y="13" width="4" height="6" rx="1.5" /><rect x="17" y="13" width="4" height="6" rx="1.5" /></>),
  produtos: ic(<><path d="M8 4 4 7l2 3 2-1v11h8V9l2 1 2-3-4-3-2 2h-4L8 4Z" /></>),
  envios: ic(<><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.6" /><circle cx="17" cy="17.5" r="1.6" /></>),
  integracoes: ic(<><path d="M9 7V4M15 7V4M7 7h10v4a5 5 0 0 1-10 0V7ZM12 16v4" /></>),
  alertas: ic(<><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z" /><path d="M10 20a2 2 0 0 0 4 0" /></>),
  anuncios: ic(<><path d="M4 10v4h3l6 4V6l-6 4H4Z" /><path d="M17 9a4 4 0 0 1 0 6" /></>),
  social: ic(<><path d="M4 5h16v11H9l-5 4V5Z" /><path d="M8 9h8M8 12h5" /></>),
  conteudo: ic(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></>),
  fotos: ic(<><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="m21 16-5-5-8 8" /></>),
  ranking: ic(<><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" /><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" /></>),
  gastos: ic(<><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" /><path d="M9 8h6M9 12h6M9 16h3" /></>),
  woo: ic(<><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>),
};

type Item = { href: string; rotulo: string; icone: string };
type Grupo = { titulo: string; itens: Item[] };

// Departamentos. O que é técnico ou raro fica em Configurações.
const GRUPOS: Grupo[] = [
  {
    titulo: 'Comando',
    itens: [
      { href: '/painel', rotulo: 'Central de comando', icone: 'comando' },
      { href: '/painel/rotina', rotulo: 'Minha rotina', icone: 'rotina' },
      { href: '/painel/metas', rotulo: 'Metas', icone: 'metas' },
      { href: '/painel/aprovacoes', rotulo: 'Aprovações', icone: 'aprovacoes' },
    ],
  },
  {
    titulo: 'Vendas',
    itens: [
      { href: '/painel/vendas', rotulo: 'Desempenho', icone: 'vendas' },
      { href: '/painel/pedidos', rotulo: 'Pedidos', icone: 'pedidos' },
      { href: '/painel/clientes', rotulo: 'Clientes', icone: 'clientes' },
      { href: '/painel/mais-vendidas', rotulo: 'Ranking', icone: 'ranking' },
    ],
  },
  {
    titulo: 'Atendimento',
    itens: [
      { href: '/painel/crm', rotulo: 'WhatsApp', icone: 'crm' },
      { href: '/painel/social', rotulo: 'Instagram e Facebook', icone: 'social' },
    ],
  },
  {
    titulo: 'Marketing',
    itens: [
      { href: '/painel/conteudo', rotulo: 'Conteúdo', icone: 'conteudo' },
      { href: '/painel/anuncios', rotulo: 'Anúncios', icone: 'anuncios' },
    ],
  },
  {
    titulo: 'Operação',
    itens: [
      { href: '/painel/pendencias', rotulo: 'Pendências a enviar', icone: 'envios' },
      { href: '/painel/produtos', rotulo: 'Estoque', icone: 'produtos' },
    ],
  },
  {
    titulo: 'Financeiro',
    itens: [
      { href: '/painel/financeiro', rotulo: 'Financeiro', icone: 'financeiro' },
      { href: '/painel/margem', rotulo: 'Margem', icone: 'margem' },
      { href: '/painel/gastos', rotulo: 'Gastos', icone: 'gastos' },
    ],
  },
];

/** Telas que ficam dentro de Configurações (o ícone de engrenagem acende nelas). */
export const TELAS_CONFIG = ['/painel/configuracoes', '/painel/alertas', '/painel/whatsapp', '/painel/integracoes', '/painel/fotos-black'];

const ENGRENAGEM = ic(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </>
);
const SAIR = ic(<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l4-4-4-4M14 12H4" />);
const RECOLHER = ic(<path d="M15 6l-6 6 6 6" />);
const ABRIR = ic(<path d="M9 6l6 6-6 6" />);
const HAMBURGUER = ic(<path d="M4 7h16M4 12h16M4 17h16" />);
const FECHAR = ic(<path d="M6 6l12 12M18 6 6 18" />);

export default function Menu({
  inicialFechado,
  escuro,
  sair,
  pendentes,
  growth,
}: {
  inicialFechado: boolean;
  escuro: boolean;
  sair: () => Promise<void>;
  /** Pedidos esperando decisão na Central de aprovações. */
  pendentes: number;
  /** Falso quando o Growth está desligado (GROWTH_DESLIGADO=true): volta ao menu antigo. */
  growth: boolean;
}) {
  const caminho = usePathname() || '';
  const [fechado, setFechado] = useState(inicialFechado);
  // A gaveta do celular guarda a tela em que foi aberta: ao trocar de tela ela fecha sozinha.
  const [abertoEm, setAbertoEm] = useState<string | null>(null);
  const aberto = abertoEm === caminho;
  const setAberto = (v: boolean) => setAbertoEm(v ? caminho : null);

  // Esc fecha a gaveta
  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setAbertoEm(null);
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aberto]);

  const recolher = () => {
    const novo = !fechado;
    setFechado(novo);
    document.cookie = `sv_menu=${novo ? 'fechado' : 'aberto'}; path=/; max-age=31536000; samesite=lax`;
  };

  const ativo = (href: string) => {
    if (href === '/painel') return caminho === '/painel';
    // WhatsApp abre no CRM; as conversas (atendimento) fazem parte dele
    if (href === '/painel/crm' && caminho.startsWith('/painel/atendimento')) return true;
    return caminho === href || caminho.startsWith(`${href}/`);
  };
  const naConfig = TELAS_CONFIG.some((t) => caminho === t || caminho.startsWith(`${t}/`));
  const grupos = growth
    ? GRUPOS
    : GRUPOS.filter((g) => g.titulo !== 'Comando').map((g) => (g.titulo === 'Vendas' ? { ...g, itens: [{ ...g.itens[0], href: '/painel', rotulo: 'Início' }, ...g.itens.slice(1)] } : g));

  const selo = (href: string) =>
    href === '/painel/aprovacoes' && pendentes > 0 ? (
      <span className="sv-lat-selo" aria-label={`${pendentes} esperando você`}>
        {pendentes > 9 ? '9+' : pendentes}
      </span>
    ) : null;

  return (
    <>
      {/* Celular: barra de cima com o botão do menu */}
      <header className="sv-topo sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-2 md:hidden">
        <button type="button" className="sv-icone-botao" onClick={() => setAberto(true)} aria-label="Abrir menu" aria-expanded={aberto} aria-controls="sv-menu-lateral">
          {HAMBURGUER}
        </button>
        <Link href="/painel" className="sv-display text-[12px] font-extrabold uppercase tracking-[0.25em] text-slate-600">
          SVEST
        </Link>
        {growth && pendentes > 0 ? (
          <Link href="/painel/aprovacoes" className="sv-icone-botao relative" aria-label={`Aprovações: ${pendentes} esperando você`}>
            {ICONES.aprovacoes}
            <span className="sv-lat-selo absolute -right-0.5 -top-0.5">{pendentes > 9 ? '9+' : pendentes}</span>
          </Link>
        ) : (
          <span className="w-10" aria-hidden />
        )}
      </header>
      {aberto && <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setAberto(false)} aria-hidden />}

      <aside id="sv-menu-lateral" className={`sv-lateral ${fechado ? 'sv-lateral-fechada' : ''} ${aberto ? 'sv-lateral-aberta' : ''}`} aria-label="Menu do painel">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-100 px-3 md:h-16">
          <Link href="/painel" className="sv-display sv-lat-rotulo text-[12px] font-extrabold uppercase tracking-[0.25em] text-slate-500" title="Samba Vest">
            SAMBA VEST
          </Link>
          <button type="button" className="sv-icone-botao hidden md:grid" onClick={recolher} aria-label={fechado ? 'Abrir menu' : 'Recolher menu'} title={fechado ? 'Abrir menu' : 'Recolher menu'}>
            {fechado ? ABRIR : RECOLHER}
          </button>
          <button type="button" className="sv-icone-botao md:hidden" onClick={() => setAberto(false)} aria-label="Fechar menu">
            {FECHAR}
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 pb-3">
          {grupos.map((g) => (
            <div key={g.titulo} className="mt-3">
              <p className="sv-lat-grupo">{g.titulo}</p>
              <ul className="space-y-0.5">
                {g.itens.map((i) => (
                  <li key={i.href}>
                    <Link href={i.href} className="sv-lat-link" aria-current={ativo(i.href) ? 'page' : undefined} title={i.rotulo}>
                      {ICONES[i.icone]}
                      <span className="sv-lat-rotulo">{i.rotulo}</span>
                      {selo(i.href)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="shrink-0 space-y-0.5 border-t border-slate-100 px-2 py-2">
          <Link href="/painel/configuracoes" className="sv-lat-link" aria-current={naConfig ? 'page' : undefined} title="Configurações">
            {ENGRENAGEM}
            <span className="sv-lat-rotulo">Configurações</span>
          </Link>
          <TemaEscuro inicial={escuro} className="sv-lat-link w-full" />
          <form action={sair}>
            <button className="sv-lat-link w-full" title="Sair">
              {SAIR}
              <span className="sv-lat-rotulo">Sair</span>
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
