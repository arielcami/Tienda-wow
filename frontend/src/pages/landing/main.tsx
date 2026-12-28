import { useEffect, useState } from 'react';
import { LuChevronDown, LuSwords, LuWandSparkles } from 'react-icons/lu';
import { CabeceraPublica, CirculoRunico, mountPublic, useSiteYSesion } from '../../public/public';
import { Realmlist } from '../../public/realmlist';
import { Marco } from '../../ui/ambiente';
import { Marca } from '../../ui/marca';
import { estadoServidor, type EstadoServidor } from '../../lib/site';
import { n } from '../../lib/wow';
import './landing.css';

/** Encendido o apagado y cuántos hay jugando. Se actualiza cada minuto; si no se puede consultar, no se muestra nada. */
function EstadoDelServidor() {
  const [estado, setEstado] = useState<EstadoServidor | null>(null);
  useEffect(() => {
    let vivo = true;
    const consultar = () => { if (!document.hidden) estadoServidor().then((e) => { if (vivo) setEstado(e); }); };
    consultar();
    const cada = setInterval(consultar, 60_000);
    document.addEventListener('visibilitychange', consultar);
    return () => { vivo = false; clearInterval(cada); document.removeEventListener('visibilitychange', consultar); };
  }, []);

  return (
    <p className="heroe-estado" role="status">
      {estado && (
        <span className={'estado-servidor ' + (estado.online ? 'encendido' : 'apagado')}>
          <strong>{estado.online ? 'Servidor encendido' : 'Servidor apagado'}</strong>
          {estado.online && (
            <span className="num">{estado.players === 1 ? '1 jugador conectado' : `${n(estado.players)} jugadores conectados`}</span>
          )}
        </span>
      )}
    </p>
  );
}

function Portada() {
  const { site, usuario } = useSiteYSesion();

  return (
    <>
      <div className="portada">
        <CabeceraPublica usuario={usuario} />
        <section className="heroe" aria-labelledby="titulo">
          <div className="heroe-runas"><CirculoRunico /></div>
          <h1 id="titulo" className="heroe-titulo">Wow One</h1>
          <div className="separador heroe-separador" aria-hidden="true"><span /></div>
          <p className="heroe-lema">Rasganorte, como lo recuerdas.</p>
          <p className="heroe-bajada">
            Servidor de Wrath of the Lich King, parche 3.3.5a. Una sola cuenta para el juego y para la tienda.
          </p>
          <EstadoDelServidor />
          <div className="heroe-acciones">
            {usuario ? (
              <a className="btn btn-primario btn-grande" href="/tienda">Ir a la tienda</a>
            ) : (
              <>
                <a className="btn btn-primario btn-grande" href="/auth/register">Crear cuenta</a>
                <a className="btn btn-secundario btn-grande" href="/auth/login">Ya tengo cuenta</a>
              </>
            )}
          </div>
          <a className="heroe-bajar" href="#empezar">
            Cómo empezar a jugar
            <LuChevronDown aria-hidden="true" />
          </a>
        </section>
      </div>

      <main>
        <section className="seccion" id="empezar" aria-labelledby="t-empezar">
          <h2 id="t-empezar" className="seccion-titulo">Cómo empezar a jugar</h2>
          <div className="separador" aria-hidden="true"><span /></div>
          <ol className="pasos-portada">
            <li>
              <Marco className="paso">
                <span className="paso-numero" aria-hidden="true"><span>1</span></span>
                <h3 className="titulo-seccion">Crea tu cuenta</h3>
                <p>Elige un usuario y una contraseña. Son los mismos que vas a usar dentro del juego.</p>
                {!usuario && <a className="btn btn-secundario btn-chico" href="/auth/register">Crear cuenta</a>}
              </Marco>
            </li>
            <li>
              <Marco className="paso">
                <span className="paso-numero" aria-hidden="true"><span>2</span></span>
                <h3 className="titulo-seccion">Apunta tu cliente al servidor</h3>
                <p>
                  Abre <code>realmlist.wtf</code> en la carpeta <code>Data/esES</code> o <code>Data/esMX</code> de tu cliente y reemplaza su contenido por esta línea:
                </p>
                <Realmlist />
              </Marco>
            </li>
            <li>
              <Marco className="paso">
                <span className="paso-numero" aria-hidden="true"><span>3</span></span>
                <h3 className="titulo-seccion">Entra al juego</h3>
                <p>Necesitas un cliente de World of Warcraft 3.3.5a (versión 12340). Inicia sesión con tu cuenta y elige el reino.</p>
                {site?.descargaCliente && <a className="btn btn-secundario btn-chico" href={site.descargaCliente} rel="noopener">Descargar el cliente</a>}
              </Marco>
            </li>
          </ol>
        </section>

        <section className="seccion" aria-labelledby="t-tienda">
          <h2 id="t-tienda" className="seccion-titulo">La tienda</h2>
          <div className="separador" aria-hidden="true"><span /></div>
          <div className="tienda-columnas">
            <Marco className="oferta" >
              <span className="oferta-icono" data-q="legend" aria-hidden="true"><LuSwords /></span>
              <div>
                <h3 className="titulo-seccion">Objetos</h3>
                <p>Armas, armaduras, monturas y más. Eliges el personaje y el objeto llega a su buzón, aunque estés conectado.</p>
              </div>
            </Marco>
            <Marco className="oferta">
              <span className="oferta-icono" data-q="epico" aria-hidden="true"><LuWandSparkles /></span>
              <div>
                <h3 className="titulo-seccion">Servicios de personaje</h3>
                <p>Cambia el nombre, la apariencia, la raza o la facción de tu personaje, súbelo de nivel o sácalo de donde quedó atascado.</p>
              </div>
            </Marco>
          </div>
          <div className="tienda-cta">
            {usuario ? (
              <a className="btn btn-primario" href="/tienda">Ir a la tienda</a>
            ) : (
              <p className="texto-meta">Inicia sesión para ver los precios y comprar.</p>
            )}
          </div>
        </section>
      </main>

      <footer className="pie">
        <div className="separador" aria-hidden="true"><span /></div>
        <div className="pie-fila">
          <Marca />
          <div className="pie-links">
            {site?.discord && <a href={site.discord} rel="noopener">Discord</a>}
            {!usuario && <a href="/auth/login">Iniciar sesión</a>}
          </div>
        </div>
        <p className="pie-legal">
          Wow One es un proyecto de la comunidad y no está afiliado a Blizzard Entertainment. World of Warcraft y Wrath of the Lich King son marcas de Blizzard Entertainment, Inc.
        </p>
      </footer>
    </>
  );
}

mountPublic(<Portada />);
