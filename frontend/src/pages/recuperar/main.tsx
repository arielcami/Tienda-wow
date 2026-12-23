import { useEffect, useState, type FormEvent } from 'react';
import { LuMailCheck } from 'react-icons/lu';
import { endpoints, mensajeDe } from '../../lib/api';
import { correoValido, leerCuenta } from '../../lib/cuenta';
import { PaginaAcceso, mountPublic } from '../../public/public';
import { Aviso, Giro } from '../../ui/ui';

/** "Olvidé mi contraseña": envía una solicitud que un GM atiende desde Administración. */
function Recuperar() {
  const [cuenta] = useState(leerCuenta);
  const [correo, setCorreo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [enviado, setEnviado] = useState(false);

  useEffect(() => { if (!cuenta) location.replace('/auth/login/'); }, [cuenta]);
  if (!cuenta) return null;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!correoValido(correo)) { setError('Escribe un correo electrónico válido.'); return; }
    setError('');
    setEnviando(true);
    try {
      await endpoints.forgotPassword(cuenta, correo.trim());
      setEnviado(true);
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  }

  if (enviado) {
    return (
      <PaginaAcceso>
        <div className="intro">
          <LuMailCheck aria-hidden="true" style={{ width: 40, height: 40, color: 'var(--ok)' }} />
          <h1>Solicitud enviada</h1>
          <p className="texto-guia">
            Si la cuenta <strong className="cuenta-elegida">{cuenta}</strong> existe, un GM revisará la solicitud y te escribirá a{' '}
            <strong className="cuenta-elegida">{correo.trim()}</strong>. Revisa también el correo no deseado.
          </p>
        </div>
        <a className="btn btn-secundario btn-bloque" href="/auth/login/">Volver al inicio de sesión</a>
      </PaginaAcceso>
    );
  }

  return (
    <PaginaAcceso>
      <div className="intro">
        <h1>Recupera tu cuenta</h1>
        <p className="texto-guia">
          Cuenta <strong className="cuenta-elegida">{cuenta}</strong>. <a href="/auth/login/">Usar otra</a>
        </p>
      </div>
      <form className="acceso-form" onSubmit={enviar} noValidate>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="correo">Correo electrónico</label>
          <input id="correo" type="email" className="entrada" autoComplete="email" maxLength={254} autoFocus value={correo} onChange={(e) => { setCorreo(e.target.value); setError(''); }} aria-describedby="correo-ayuda" />
          <p className="campo-ayuda" id="correo-ayuda">Usa el correo registrado en tu cuenta. Un GM te enviará ahí una contraseña nueva.</p>
        </div>
        {error && <Aviso kind="error">{error}</Aviso>}
        <button type="submit" className="btn btn-primario btn-bloque" disabled={enviando || !correo.trim()}>
          {enviando ? <Giro label="Enviando" /> : 'Enviar solicitud'}
        </button>
      </form>
      <p className="acceso-alterno"><a href="/auth/clave/">Ya la recordé</a></p>
    </PaginaAcceso>
  );
}

mountPublic(<Recuperar />);
