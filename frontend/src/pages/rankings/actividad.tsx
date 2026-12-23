import { useEffect, useState } from 'react';
import { LuActivity, LuSkull, LuSwords } from 'react-icons/lu';
import { endpoints, type ActivityPlayer } from '../../lib/api';
import { useAsync, useMedia } from '../../lib/hooks';
import { colorClase, colorClaseNombre } from '../../lib/wow';
import type { AbrirJugador } from './piezas';

// Actividad reciente: las últimas muertes y duelos válidos, para que el portal se sienta vivo.
// Se refresca sola cada minuto mientras la pestaña del navegador está a la vista.
// En celular empieza plegada para no empujar el ranking hacia abajo.

const REFRESCO = 60 * 1000;

function hace(segundos: number) {
  if (segundos < 60) return 'hace un momento';
  const min = Math.floor(segundos / 60);
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const dias = Math.floor(h / 24);
  return dias === 1 ? 'hace 1 día' : `hace ${dias} días`;
}

export function Actividad({ onOpen }: { onOpen: AbrirJugador }) {
  const escritorio = useMedia('(min-width: 48rem)');
  const [abierta, setAbierta] = useState(escritorio);
  const datos = useAsync(() => endpoints.pvpActivity(), []);
  const { reload } = datos;

  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, REFRESCO);
    return () => clearInterval(t);
  }, [reload]);

  const eventos = datos.data ?? [];
  // Sin actividad (o si falla) el bloque no se muestra: no es lo principal de la página
  if (datos.error || (datos.data && eventos.length === 0)) return null;

  const Nombre = ({ p }: { p: ActivityPlayer }) => (
    <button type="button" className="rival-nombre" style={{ color: p.classId ? colorClase(p.classId) : colorClaseNombre(p.className) }} onClick={() => onOpen({ guid: p.guid, name: p.name, classId: p.classId || undefined, className: p.className })}>
      {p.name}
    </button>
  );

  return (
    <details className="actividad" open={abierta} onToggle={(e) => setAbierta((e.currentTarget as HTMLDetailsElement).open)}>
      <summary><LuActivity aria-hidden="true" /> Actividad reciente</summary>
      {!datos.data ? (
        <div className="actividad-lista" aria-hidden="true">
          {[0, 1, 2].map((i) => <div key={i} className="esqueleto" style={{ height: 28 }} />)}
        </div>
      ) : (
        <ul className="actividad-lista">
          {eventos.map((e) => (
            <li key={e.id}>
              {e.kind === 'muerte' ? <LuSkull className="pierde" aria-label="Muerte" /> : <LuSwords className="gana" aria-label="Duelo" />}
              <span className="actividad-texto">
                <Nombre p={e.a} /> {e.kind === 'muerte' ? 'mató a' : 'venció en duelo a'} <Nombre p={e.b} />
              </span>
              <span className="texto-meta actividad-hace">{hace(e.ago)}</span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
