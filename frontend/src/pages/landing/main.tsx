import { useState } from 'react';
import { LuCheck, LuCopy, LuSwords, LuWandSparkles } from 'react-icons/lu';
import { CabeceraPublica, CirculoRunico, mountPublic, useSiteYSesion } from '../../public/public';
import { Marco } from '../../ui/ambiente';
import { Marca } from '../../ui/marca';
import './landing.css';

function Realmlist({ valor }: { valor: string }) {
  const linea = `set realmlist ${valor}`;
  const [copiado, setCopiado] = useState(false);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(linea);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch { /* el texto sigue visible para copiarlo a mano */ }
  }
  return (
    <div className="realmlist">
      <code>{linea}</code>
      <button type="button" className="btn btn-secundario btn-chico" onClick={copiar} aria-live="polite">
        {copiado ? <><LuCheck aria-hidden="true" /> Copiado</> : <><LuCopy aria-hidden="true" /> Copiar</>}
      </button>
    </div>
  );
}

function Portada() {
  const { site, usuario } = useSiteYSesion();
  const realmlist = site?.realmlist?.trim();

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
                {realmlist ? <Realmlist valor={realmlist} /> : <p className="texto-meta">La dirección del servidor se publicará aquí muy pronto.</p>}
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
