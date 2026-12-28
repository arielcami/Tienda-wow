import { useEffect, useState, type FormEvent } from 'react';
import { guardarCuenta, leerCuenta } from '../../lib/cuenta';
import { sesionActual } from '../../lib/site';
import { PaginaAcceso, mountPublic } from '../../public/public';
import { Realmlist } from '../../public/realmlist';
import { Aviso } from '../../ui/ui';

// Paso 1 de 2: solo la cuenta. No se consulta al servidor, así que no dice si la cuenta existe.
function Login() {
  const [error] = useState(() => new URLSearchParams(location.search).get('error'));
  const [usuario, setUsuario] = useState(leerCuenta);

  useEffect(() => {
    sesionActual().then((u) => { if (u) location.replace('/tienda'); });
    // Quita ?error de la barra para que no reaparezca al recargar.
    if (error) history.replaceState(null, '', location.pathname);
  }, [error]);

  function continuar(e: FormEvent) {
    e.preventDefault();
    if (!usuario.trim()) return;
    guardarCuenta(usuario.trim());
    location.href = '/auth/clave/';
  }

  return (
    <PaginaAcceso>
      <div className="intro">
        <h1>Inicia sesión</h1>
        <p className="texto-guia">Usa la misma cuenta con la que entras al juego.</p>
      </div>
      {error && <Aviso kind="error">{error}</Aviso>}
      <form className="acceso-form" onSubmit={continuar}>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="username">Cuenta</label>
          <input id="username" name="username" className="entrada" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={32} required autoFocus value={usuario} onChange={(e) => setUsuario(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primario btn-bloque" disabled={!usuario.trim()}>Continuar</button>
      </form>
      <p className="acceso-alterno">¿Aún no tienes cuenta? <a href="/auth/register">Crea una</a></p>
      <div className="acceso-realmlist"><Realmlist /></div>
    </PaginaAcceso>
  );
}

mountPublic(<Login />);
