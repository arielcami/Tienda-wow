import { useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { cargarSite, sesionActual, type Site } from '../lib/site';
import { Marca } from '../ui/marca';
import { Marco } from '../ui/ambiente';
import { Providers } from '../ui/ui';
import './public.css';

/* Glifos rúnicos originales: combinaciones de trazos sobre un eje vertical. */
function glifo(i: number) {
  const s = (i * 7919) % 97;
  const trazos = ['M0 -7V7'];
  if (s % 2) trazos.push('M0 -7l4 4');
  if (s % 3 === 0) trazos.push('M0 -2l-4 4');
  if (s % 5 < 2) trazos.push('M0 3l4 4');
  if (s % 7 < 3) trazos.push('M0 -7l-4 4');
  if (s % 4 === 1) trazos.push('M-3 0h6');
  return trazos.join(' ');
}

/** Círculo rúnico que gira lentamente detrás del título de la portada. */
export function CirculoRunico() {
  const runas = Array.from({ length: 36 }, (_, i) => i);
  const estrella = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI * 2) / 8 - Math.PI / 2;
    return `${Math.cos(a) * 205},${Math.sin(a) * 205}`;
  });
  return (
    <svg className="circulo-runico" viewBox="-320 -320 640 640" aria-hidden="true">
      <defs>
        <radialGradient id="nucleo">
          <stop offset="0" stopColor="#ffcc33" stopOpacity="0.35" />
          <stop offset="0.45" stopColor="#a335ee" stopOpacity="0.16" />
          <stop offset="1" stopColor="#a335ee" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r="300" fill="url(#nucleo)" />
      <g className="anillo-externo" fill="none" stroke="#ffd100">
        <circle r="296" strokeOpacity="0.55" strokeWidth="1.5" />
        <circle r="286" strokeOpacity="0.25" />
        <circle r="250" strokeOpacity="0.5" strokeWidth="1.2" />
        {runas.map((i) => (
          <path key={i} d={glifo(i)} transform={`rotate(${i * 10}) translate(0 -268)`} strokeOpacity="0.85" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        ))}
      </g>
      <g className="anillo-interno" fill="none" stroke="#ffd100">
        <polygon points={[0, 3, 6, 1, 4, 7, 2, 5].map((k) => estrella[k]).join(' ')} strokeOpacity="0.45" strokeWidth="1.2" />
        <circle r="205" strokeOpacity="0.3" strokeDasharray="2 8" />
        <circle r="150" strokeOpacity="0.4" />
        {estrella.map((p, i) => {
          const [x, y] = p.split(',').map(Number);
          return <rect key={i} x={x - 5} y={y - 5} width="10" height="10" transform={`rotate(45 ${x} ${y})`} fill="#ffd100" fillOpacity="0.85" stroke="none" />;
        })}
      </g>
    </svg>
  );
}

export function useSiteYSesion() {
  const [site, setSite] = useState<Site | null>(null);
  const [usuario, setUsuario] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    cargarSite().then(setSite);
    sesionActual().then(setUsuario);
  }, []);
  return { site, usuario };
}

export function CabeceraPublica({ usuario }: { usuario: string | null | undefined }) {
  return (
    <header className="pub-cabecera">
      <Marca />
      <nav className="pub-nav" aria-label="Principal">
        {usuario === undefined ? null : usuario ? (
          <a className="btn btn-primario btn-chico" href="/tienda">Ir a la tienda</a>
        ) : (
          <>
            <a className="btn btn-fantasma btn-chico" href="/auth/login">Iniciar sesión</a>
            <a className="btn btn-primario btn-chico" href="/auth/register">Crear cuenta</a>
          </>
        )}
      </nav>
    </header>
  );
}

/** Marco para login y registro: una sola columna, centrada, con el círculo rúnico detrás. */
export function PaginaAcceso({ children }: { children: ReactNode }) {
  return (
    <div className="acceso">
      <div className="acceso-runas"><CirculoRunico /></div>
      <header className="acceso-marca"><Marca /></header>
      <Marco as="main" className="acceso-panel">{children}</Marco>
    </div>
  );
}

export function mountPublic(node: ReactNode) {
  createRoot(document.getElementById('root')!).render(<Providers>{node}</Providers>);
}
