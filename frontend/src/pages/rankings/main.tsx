import { useState, type ReactNode } from 'react';
import { LuSearch, LuSwords } from 'react-icons/lu';
import { endpoints, type RankPlayer } from '../../lib/api';
import { useAsync, useDebounced, useQueryParam } from '../../lib/hooks';
import { colorClaseNombre, n, retratoRazaNombre } from '../../lib/wow';
import { AppPage, mount } from '../../shell/shell';
import { Aviso, Vacio } from '../../ui/ui';
import { Actividad } from './actividad';
import { Arenas } from './arenas';
import { Muertes } from './muertes';
import { Perfil, type SeccionPerfil } from './perfil';
import { Controles, Retrato, textoVacio, useEstadoRanking, type AbrirJugador, type PistaJugador } from './piezas';
import { PODIO, pct } from './comun';
import './rankings.css';

/** Página PVP Rankings: tres vistas en pestañas, Duelos, Arenas y Muertes totales.
 *  ?v=arenas o ?v=muertes abren directamente esa vista; ?jugador=<guid> abre la ficha de un jugador.
 *  Cada vista pinta su propio encabezado (título, guía y buscador) y debajo las pestañas. */
function Pagina() {
  const [vista, setVista] = useQueryParam('v', 'duelos');
  const arenas = vista === 'arenas';
  const muertes = vista === 'muertes';

  // Ficha unificada del jugador (una sola para las tres vistas)
  const [jugadorTexto, setJugador] = useQueryParam('jugador', '');
  const [pista, setPista] = useState<PistaJugador | null>(null);
  const guid = Number(jugadorTexto) > 0 ? Number(jugadorTexto) : 0;
  const abrir: AbrirJugador = (p) => { setPista(p); setJugador(String(p.guid)); };
  const seccion: SeccionPerfil = arenas ? 'arenas' : muertes ? 'muertes' : 'duelos';

  const pestanas = (
    <div className="segmentos ranking-vistas" role="tablist" aria-label="Tipo de ranking">
      <button type="button" role="tab" aria-selected={!arenas && !muertes} onClick={() => setVista('duelos')}>Duelos</button>
      <button type="button" role="tab" aria-selected={arenas} onClick={() => setVista('arenas')}>Arenas</button>
      <button type="button" role="tab" aria-selected={muertes} onClick={() => setVista('muertes')}>Muertes totales</button>
    </div>
  );
  return (
    <>
      {arenas ? <Arenas pestanas={pestanas} onOpen={abrir} /> : muertes ? <Muertes pestanas={pestanas} onOpen={abrir} /> : <Rankings pestanas={pestanas} onOpen={abrir} />}
      <Perfil guid={guid} pista={pista?.guid === guid ? pista : null} inicial={seccion} onClose={() => setJugador('')} onOpen={abrir} />
    </>
  );
}

function Rankings({ pestanas, onOpen }: { pestanas: ReactNode; onOpen: AbrirJugador }) {
  const [top, setTop] = useState<10 | 50>(10);
  const [texto, setTexto] = useState('');
  const q = useDebounced(texto.trim(), 300);
  const buscando = q.length >= 2;
  const estado = useEstadoRanking();

  const ranking = useAsync(() => (estado.listo ? endpoints.rankings(top, estado.consulta) : Promise.resolve([] as RankPlayer[])), [top, estado.clave]);
  const busqueda = useAsync(
    () => (buscando && estado.listo ? endpoints.rankingSearch(q, estado.consulta) : Promise.resolve([] as RankPlayer[])),
    [q, estado.clave],
  );

  const lista = buscando ? busqueda : ranking;
  const jugadores = lista.data ?? [];
  const podio = buscando ? [] : jugadores.slice(0, 3);
  const tabla = buscando ? jugadores : jugadores.slice(3);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1 className="titulo-pagina">PVP Rankings</h1>
          <p className="texto-guia">Los mejores duelistas del servidor, por duelos válidos ganados. Elige un jugador para ver su ficha y contra quién ha peleado.</p>
        </div>
        <div className="entrada-con-icono ranking-busqueda">
          <LuSearch aria-hidden="true" />
          <input
            className="entrada"
            type="search"
            placeholder="Buscar jugador"
            aria-label="Buscar jugador por nombre"
            maxLength={30}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </div>
      </div>
      {pestanas}
      <Actividad onOpen={onOpen} />
      <Controles estado={estado} que="los duelos válidos" />

      {!estado.listo ? (
        <Vacio icon={<LuSwords />} title="Todavía no hay temporadas cerradas">La primera se guarda al terminar el mes en curso.</Vacio>
      ) : lista.error ? (
        <Aviso kind="error">
          No pudimos cargar el ranking. {lista.error.message}{' '}
          <button type="button" className="btn btn-secundario btn-chico" onClick={lista.reload}>Reintentar</button>
        </Aviso>
      ) : lista.loading && !lista.data ? (
        <div className="ranking-cargando" aria-hidden="true">
          <div className="podio">{[0, 1, 2].map((i) => <div key={i} className="esqueleto" style={{ height: 132 }} />)}</div>
          {Array.from({ length: 5 }, (_, i) => <div key={i} className="esqueleto" style={{ height: 44 }} />)}
        </div>
      ) : jugadores.length === 0 ? (
        <Vacio icon={buscando ? <LuSearch /> : <LuSwords />} title={textoVacio(estado, buscando, q, 'duelista', 'Todavía no hay duelos válidos registrados')} />
      ) : (
        <>
          {buscando && <p className="texto-meta resultados" aria-live="polite">{jugadores.length === 1 ? '1 jugador encontrado' : `${n(jugadores.length)} jugadores encontrados`}</p>}

          {podio.length > 0 && (
            <ol className="podio">
              {podio.map((p, i) => {
                const m = PODIO[i];
                const retrato = retratoRazaNombre(p.raceName, p.gender);
                return (
                  <li key={p.guid}>
                    <button type="button" className="podio-carta" style={{ ['--tono' as string]: m.tono }} onClick={() => onOpen(p)}>
                      {/* Con retrato, la corona o medalla pasa a ser una insignia en la esquina */}
                      <span className={'podio-icono' + (retrato ? ' con-retrato' : '')} aria-hidden="true">
                        {retrato && <img src={retrato} alt="" width={95} height={95} decoding="async" />}
                        <m.icon />
                      </span>
                      <span className="podio-remaches" aria-hidden="true" />
                      <span className="sr-only">{m.titulo}: </span>
                      <span className="podio-nombre" style={{ color: colorClaseNombre(p.className) }}>{p.name}</span>
                      <span className="texto-meta">{p.raceName} · {p.className}</span>
                      <span className="podio-cifras num">
                        <span className="gana">{n(p.won)}</span> victorias · <span className="pierde">{n(p.lost)}</span> derrotas · {pct(p.won, p.lost)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}

          {tabla.length > 0 && <Tabla jugadores={tabla} onOpen={onOpen} />}

          {!buscando && (
            <div className="ranking-pie">
              <button type="button" className="btn btn-secundario btn-chico" onClick={() => setTop(top === 10 ? 50 : 10)} disabled={ranking.loading}>
                {top === 10 ? 'Ver el top 50' : 'Ver solo el top 10'}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function Tabla({ jugadores, onOpen }: { jugadores: RankPlayer[]; onOpen: (p: RankPlayer) => void }) {
  return (
    <div className="ranking-marco">
      <table className="ranking-tabla">
        <thead>
          <tr>
            <th scope="col" className="col-puesto">#</th>
            <th scope="col">Jugador</th>
            <th scope="col" className="col-clase">Raza · clase</th>
            <th scope="col" className="der"><span className="largo">Ganados</span><abbr className="corto" title="Ganados">G</abbr></th>
            <th scope="col" className="der"><span className="largo">Perdidos</span><abbr className="corto" title="Perdidos">P</abbr></th>
            <th scope="col" className="der"><span className="largo">% victorias</span><abbr className="corto" title="% de victorias">%</abbr></th>
          </tr>
        </thead>
        <tbody>
          {jugadores.map((p) => (
            <tr key={p.guid} onClick={() => onOpen(p)}>
              <td className="col-puesto num">{p.position}</td>
              <td>
                <div className="ranking-jugador">
                  <Retrato p={p} className="ranking-retrato" />
                  <div>
                    <button type="button" className="ranking-nombre" style={{ color: colorClaseNombre(p.className) }} onClick={(e) => { e.stopPropagation(); onOpen(p); }}>
                      {p.name}
                    </button>
                    <span className="texto-meta ranking-sub">Nivel {p.level}<span className="solo-movil"> · {p.className}</span></span>
                  </div>
                </div>
              </td>
              <td className="col-clase texto-meta">{p.raceName} · {p.className}</td>
              <td className="der num gana">{n(p.won)}</td>
              <td className="der num pierde">{n(p.lost)}</td>
              <td className="der num">{pct(p.won, p.lost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

mount(
  <AppPage section="rankings">
    <Pagina />
  </AppPage>,
);
