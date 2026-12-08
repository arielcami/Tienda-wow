import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { LuChevronDown, LuLogOut, LuUserRound } from 'react-icons/lu';
import { endpoints } from '../lib/api';
import { Providers, Tokens } from '../ui/ui';
import { Marca } from '../ui/marca';
import { AccountDialog } from './account';
import './shell.css';

/* --------------------------------- Sesión --------------------------------- */

type Session = {
  username: string;
  tokens: number | null;
  isAdmin: boolean;
  setTokens: (n: number) => void;
  refreshTokens: () => Promise<void>;
};

const SessionCtx = createContext<Session>({ username: '', tokens: null, isAdmin: false, setTokens: () => {}, refreshTokens: async () => {} });
export const useSession = () => useContext(SessionCtx);

function SessionProvider({ children }: { children: ReactNode }) {
  const [username, setUsername] = useState('');
  const [tokens, setTokens] = useState<number | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const refreshTokens = useCallback(async () => {
    try { setTokens(await endpoints.tokens()); } catch { /* el saldo se reintenta en la próxima acción */ }
  }, []);

  useEffect(() => {
    endpoints.user().then((u) => setUsername(u.username)).catch(() => {});
    refreshTokens();
    endpoints.isAdmin().then(setIsAdmin);
  }, [refreshTokens]);

  return <SessionCtx.Provider value={{ username, tokens, isAdmin, setTokens, refreshTokens }}>{children}</SessionCtx.Provider>;
}

/* -------------------------------- Cabecera -------------------------------- */

type Section = 'tienda' | 'servicios' | 'rankings' | 'admin';

function MenuCuenta({ onAccount }: { onAccount: () => void }) {
  const { username } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div className="menu" ref={ref}>
      <button type="button" className="btn btn-fantasma menu-boton" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="avatar" aria-hidden="true">{(username || '·').slice(0, 1).toUpperCase()}</span>
        <span className="menu-nombre">{username || '…'}</span>
        <LuChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div className="menu-lista" role="menu">
          <button role="menuitem" type="button" onClick={() => { setOpen(false); onAccount(); }}>
            <LuUserRound aria-hidden="true" /> Mi cuenta
          </button>
          <a role="menuitem" href="/auth/logout">
            <LuLogOut aria-hidden="true" /> Cerrar sesión
          </a>
        </div>
      )}
    </div>
  );
}

function Cabecera({ section }: { section: Section }) {
  const { tokens, isAdmin } = useSession();
  const [account, setAccount] = useState(false);
  const links: { id: Section; href: string; label: string }[] = [
    { id: 'tienda', href: '/tienda', label: 'Tienda' },
    { id: 'servicios', href: '/servicios', label: 'Servicios' },
    { id: 'rankings', href: '/rankings', label: 'PVP Rankings' },
  ];
  if (isAdmin) links.push({ id: 'admin', href: '/admin', label: 'Administración' });

  return (
    <header className="cabecera">
      <div className="cabecera-fila">
        <Marca />
        <nav className="nav" aria-label="Secciones">
          {links.map((l) => (
            <a key={l.id} href={l.href} aria-current={l.id === section ? 'page' : undefined}>{l.label}</a>
          ))}
        </nav>
        <div className="cabecera-lado">
          <div className="saldo" title="Tu saldo de tokens">
            {tokens === null ? <span className="esqueleto" style={{ width: 64, height: 18 }} /> : <Tokens value={tokens} />}
          </div>
          <MenuCuenta onAccount={() => setAccount(true)} />
        </div>
      </div>
      <AccountDialog open={account} onClose={() => setAccount(false)} />
    </header>
  );
}

/* ---------------------------------- Montaje ---------------------------------- */

export function AppPage({ section, children }: { section: Section; children: ReactNode }) {
  return (
    <SessionProvider>
      <a className="saltar" href="#contenido">Saltar al contenido</a>
      <Cabecera section={section} />
      <main id="contenido" className="pagina">{children}</main>
    </SessionProvider>
  );
}

export function mount(node: ReactNode) {
  const el = document.getElementById('root')!;
  createRoot(el).render(<Providers>{node}</Providers>);
}
