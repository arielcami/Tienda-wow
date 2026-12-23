import { PaginaAcceso, mountPublic } from '../../public/public';
import { CambiarClave } from '../../shell/account';

/** Se muestra al entrar con la clave temporal que puso un GM: no se puede usar la tienda hasta cambiarla. */
function CambioObligatorio() {
  return (
    <PaginaAcceso>
      <div className="intro"><h1>Crea tu contraseña</h1></div>
      <CambiarClave
        guia="Entraste con una contraseña temporal. Elige una nueva para usar la tienda; también será la del juego."
        etiquetaActual="Contraseña temporal"
      />
      <p className="acceso-alterno"><a href="/auth/logout">Cerrar sesión</a></p>
    </PaginaAcceso>
  );
}

mountPublic(<CambioObligatorio />);
