import { useEffect, useState } from 'react';
import { leerCuenta } from '../../lib/cuenta';
import { sesionActual } from '../../lib/site';
import { PaginaAcceso, mountPublic } from '../../public/public';
import { Realmlist } from '../../public/realmlist';
import { PasswordInput } from '../../ui/password';
import { Aviso, Giro } from '../../ui/ui';

// Paso 2 de 2: la contraseña. El formulario se envía de forma nativa a POST /auth/login:
// el backend valida, crea la sesión y redirige (o vuelve aquí con ?error=).
function Clave() {
  const [error] = useState(() => new URLSearchParams(location.search).get('error'));
  const [cuenta] = useState(leerCuenta);
  const [enviando, setEnviando] = useState(false);
  const [clave, setClave] = useState('');

  useEffect(() => {
    // Sin cuenta escrita (por ejemplo, un enlace guardado) se empieza por el paso 1.
    if (!cuenta) {
      location.replace('/auth/login/' + location.search);
      return;
    }
    sesionActual().then((u) => { if (u) location.replace('/tienda'); });
    if (error) history.replaceState(null, '', location.pathname);
    // Si el navegador restaura la página desde caché tras volver atrás, reactivamos el botón.
    const show = (e: PageTransitionEvent) => { if (e.persisted) setEnviando(false); };
    addEventListener('pageshow', show);
    return () => removeEventListener('pageshow', show);
  }, [cuenta, error]);

  if (!cuenta) return null;

  return (
    <PaginaAcceso>
      <div className="intro">
        <h1>Tu contraseña</h1>
        <p className="texto-guia">
          Cuenta <strong className="cuenta-elegida">{cuenta}</strong>. <a href="/auth/login/">Usar otra</a>
        </p>
      </div>
      {error && <Aviso kind="error">{error}</Aviso>}
      <form method="POST" action="/auth/login" className="acceso-form" onSubmit={() => setEnviando(true)}>
        {/* Oculto a la vista, pero presente: así el navegador guarda la contraseña con su cuenta. */}
        <input className="sr-only" name="username" autoComplete="username" value={cuenta} readOnly tabIndex={-1} aria-hidden="true" />
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="password">Contraseña</label>
          <PasswordInput id="password" name="password" autoComplete="current-password" required autoFocus value={clave} onChange={(e) => setClave(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primario btn-bloque" disabled={enviando || !clave}>
          {enviando ? <Giro label="Entrando" /> : 'Iniciar sesión'}
        </button>
      </form>
      <p className="acceso-alterno"><a href="/auth/recuperar/">Olvidé mi contraseña</a></p>
      <div className="acceso-realmlist"><Realmlist /></div>
    </PaginaAcceso>
  );
}

mountPublic(<Clave />);
