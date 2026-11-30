import { useEffect, useState } from 'react';
import { sesionActual } from '../../lib/site';
import { PaginaAcceso, mountPublic } from '../../public/public';
import { PasswordInput } from '../../ui/password';
import { Aviso, Giro } from '../../ui/ui';

// El formulario se envía de forma nativa a POST /auth/login, igual que antes:
// el backend valida, crea la sesión y redirige a /tienda (o vuelve aquí con ?error=).
function Login() {
  const error = new URLSearchParams(location.search).get('error');
  const [enviando, setEnviando] = useState(false);
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');

  useEffect(() => {
    sesionActual().then((u) => { if (u) location.replace('/tienda'); });
    // Quita ?error de la barra para que no reaparezca al recargar.
    if (error) history.replaceState(null, '', location.pathname);
    // Si el navegador restaura la página desde caché tras volver atrás, reactivamos el botón.
    const show = (e: PageTransitionEvent) => { if (e.persisted) setEnviando(false); };
    addEventListener('pageshow', show);
    return () => removeEventListener('pageshow', show);
  }, [error]);

  return (
    <PaginaAcceso>
      <div className="intro">
        <h1>Inicia sesión</h1>
        <p className="texto-guia">Usa la misma cuenta con la que entras al juego.</p>
      </div>
      {error && <Aviso kind="error">{error}</Aviso>}
      <form method="POST" action="/auth/login" className="acceso-form" onSubmit={() => setEnviando(true)}>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="username">Usuario</label>
          <input id="username" name="username" className="entrada" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus value={usuario} onChange={(e) => setUsuario(e.target.value)} />
        </div>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="password">Contraseña</label>
          <PasswordInput id="password" name="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primario btn-bloque" disabled={enviando || !usuario || !clave}>
          {enviando ? <Giro label="Entrando" /> : 'Iniciar sesión'}
        </button>
      </form>
      <p className="acceso-alterno">¿Aún no tienes cuenta? <a href="/auth/register">Crea una</a></p>
    </PaginaAcceso>
  );
}

mountPublic(<Login />);
