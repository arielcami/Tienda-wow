import { endpoints } from '../../lib/api';
import { useAsync } from '../../lib/hooks';

export type SeccionAdmin = 'objetos' | 'profesiones' | 'tokens' | 'solicitudes';

/** Pestañas de Administración. Solicitudes es una página aparte; `pendientes` evita pedir el número dos veces. */
export function PestanasAdmin({ actual, onIr, pendientes }: { actual: SeccionAdmin; onIr: (s: SeccionAdmin) => void; pendientes?: number }) {
  const cuenta = useAsync(() => (pendientes === undefined ? endpoints.admin.passwordRequestCount() : Promise.resolve(0)));
  const total = pendientes ?? cuenta.data ?? 0;
  const pestanas: [SeccionAdmin, string][] = [
    ['objetos', 'Objetos de la tienda'],
    ['profesiones', 'Profesiones por entregar'],
    ['tokens', 'Tokens'],
    ['solicitudes', 'Solicitudes'],
  ];
  return (
    <div className="segmentos pestanas-admin" role="tablist" aria-label="Secciones de administración">
      {pestanas.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={actual === id} onClick={() => onIr(id)}>
          {label}
          {id === 'solicitudes' && total > 0 && <span className="pestana-numero num" aria-label={`${total} pendientes`}>{total}</span>}
        </button>
      ))}
    </div>
  );
}
