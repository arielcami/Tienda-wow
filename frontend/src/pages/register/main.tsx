import { useState, type FormEvent } from 'react';
import { LuCircleCheck } from 'react-icons/lu';
import { endpoints, mensajeDe } from '../../lib/api';
import { correoValido } from '../../lib/cuenta';
import { PaginaAcceso, mountPublic } from '../../public/public';
import { PasswordInput, Requisitos } from '../../ui/password';
import { Aviso, Giro } from '../../ui/ui';

function Registro() {
  const [usuario, setUsuario] = useState('');
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [repetir, setRepetir] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [creada, setCreada] = useState<string | null>(null);
  const [tocado, setTocado] = useState(false);

  const u = usuario.trim();
  const reqUsuario = [
    { ok: u.length >= 3 && u.length <= 16, text: 'Entre 3 y 16 caracteres' },
    { ok: /^[A-Za-z0-9]+$/.test(u), text: 'Solo letras y números (sin espacios, acentos ni símbolos)' },
  ];
  const reqClave = [
    { ok: clave.length >= 8 && clave.length <= 16, text: 'Entre 8 y 16 caracteres' },
    { ok: clave.length > 0 && /^[\x20-\x7E]+$/.test(clave), text: 'Sin ñ ni acentos' },
    { ok: clave.length > 0 && clave === repetir, text: 'Las dos contraseñas coinciden' },
  ];
  const valido = [...reqUsuario, ...reqClave].every((r) => r.ok) && correoValido(correo);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setTocado(true);
    if (!valido) return;
    setError('');
    setEnviando(true);
    try {
      await endpoints.register(u, correo.trim(), clave, repetir);
      setCreada(u.toLowerCase());
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  }

  if (creada) {
    return (
      <PaginaAcceso>
        <div className="intro" style={{ justifyItems: 'center', textAlign: 'center' }}>
          <LuCircleCheck aria-hidden="true" style={{ width: 40, height: 40, color: 'var(--ok)' }} />
          <h1>Tu cuenta está lista</h1>
          <p className="texto-guia">
            Entra con el usuario <strong style={{ color: 'var(--texto)' }}>{creada}</strong> aquí y en el juego.
          </p>
        </div>
        <a className="btn btn-primario btn-bloque" href="/auth/login">Iniciar sesión</a>
        <p className="acceso-alterno"><a href="/#empezar">Cómo configurar tu cliente</a></p>
      </PaginaAcceso>
    );
  }

  return (
    <PaginaAcceso>
      <div className="intro">
        <h1>Crea tu cuenta</h1>
        <p className="texto-guia">Con ella entras al juego y a la tienda.</p>
      </div>
      <form className="acceso-form" onSubmit={enviar} noValidate>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="r-usuario">Usuario</label>
          <input
            id="r-usuario" className="entrada" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={32} autoFocus
            value={usuario} onChange={(e) => { setUsuario(e.target.value); setError(''); }}
            aria-invalid={tocado && !reqUsuario.every((r) => r.ok) ? true : undefined} aria-describedby="r-usuario-reqs"
          />
          <Requisitos id="r-usuario-reqs" items={reqUsuario} />
        </div>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="r-correo">Correo electrónico</label>
          <input
            id="r-correo" type="email" className="entrada" autoComplete="email" maxLength={254}
            value={correo} onChange={(e) => { setCorreo(e.target.value); setError(''); }}
            aria-invalid={tocado && !correoValido(correo) ? true : undefined} aria-describedby="r-correo-ayuda"
          />
          {tocado && !correoValido(correo) && <p className="campo-error">Escribe un correo electrónico válido.</p>}
          <p className="campo-ayuda" id="r-correo-ayuda">Lo usaremos para comprobar que la cuenta es tuya si olvidas la contraseña.</p>
        </div>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="r-clave">Contraseña</label>
          <PasswordInput id="r-clave" autoComplete="new-password" value={clave} onChange={(e) => { setClave(e.target.value); setError(''); }} invalid={tocado && clave.length < 8} aria-describedby="r-clave-reqs" />
        </div>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="r-repetir">Repite la contraseña</label>
          <PasswordInput id="r-repetir" autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} invalid={(tocado || repetir.length > 0) && repetir !== clave} aria-describedby="r-clave-reqs" />
          <Requisitos id="r-clave-reqs" items={reqClave} />
        </div>
        {error && <Aviso kind="error">{error}</Aviso>}
        <button type="submit" className="btn btn-primario btn-bloque" disabled={enviando}>
          {enviando ? <Giro label="Creando tu cuenta" /> : 'Crear cuenta'}
        </button>
      </form>
      <p className="acceso-alterno">¿Ya tienes cuenta? <a href="/auth/login">Inicia sesión</a></p>
    </PaginaAcceso>
  );
}

mountPublic(<Registro />);
