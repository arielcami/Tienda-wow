import { useEffect, useState, type CSSProperties } from 'react';
import { LuCheck, LuCopy } from 'react-icons/lu';
import { copiarTexto } from '../lib/copiar';
import { direccionRealmlist } from '../lib/site';

/** La línea para realmlist.wtf, con la dirección que tiene el servidor en su base de datos. */
export function Realmlist() {
  const [direccion, setDireccion] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    let vivo = true;
    direccionRealmlist().then((d) => { if (vivo) setDireccion(d); });
    return () => { vivo = false; };
  }, []);

  if (direccion === null) return null;
  if (!direccion) return <p className="texto-meta">La dirección del servidor no está disponible en este momento.</p>;

  const linea = `Set realmlist ${direccion}`;
  async function copiar() {
    if (!(await copiarTexto(linea))) return; // el texto sigue visible para copiarlo a mano
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }
  return (
    <div className="realmlist" style={{ '--letras': linea.length } as CSSProperties}>
      <code>{linea}</code>
      <button type="button" className="btn btn-secundario btn-chico" onClick={copiar} aria-live="polite">
        {copiado ? <><LuCheck aria-hidden="true" /> Copiado</> : <><LuCopy aria-hidden="true" /> Copiar</>}
      </button>
    </div>
  );
}
