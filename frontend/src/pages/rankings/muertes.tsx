import { useState, type ReactNode } from 'react';
import { LuSearch, LuSkull } from 'react-icons/lu';
import { endpoints, type KillPlayer } from '../../lib/api';
import { useAsync, useDebounced } from '../../lib/hooks';
import { colorClaseNombre, n, retratoRazaNombre } from '../../lib/wow';
import { Aviso, Vacio } from '../../ui/ui';
import { Actividad } from './actividad';
import { PODIO, am } from './comun';
import { Controles, EtiquetaAM, Retrato, textoVacio, useEstadoRanking, type AbrirJugador } from './piezas';

// Vista "Muertes totales" de PVP Rankings: misma línea que Duelos (podio, tabla y panel lateral).
// Cuentan las muertes en BG y mundo abierto entre jugadores de nivel 79-80; las arenas no.
// El punto es para quien da el golpe final.

export function Muertes({ pestanas, onOpen }: { pestanas: ReactNode; onOpen: AbrirJugador }) {
  const [top, setTop] = useState<10 | 50>(10);
  const [texto, setTexto] = useState('');
  const q = useDebounced(texto.trim(), 300);
  const buscando = q.length >= 2;
  const estado = useEstadoRanking();

  const ranking = useAsync(() => (estado.listo ? endpoints.kills(top, estado.consulta) : Promise.resolve([] as KillPlayer[])), [top, estado.clave]);
  const busqueda = useAsync(
    () => (buscando && estado.listo ? endpoints.killSearch(q, estado.consulta) : Promise.resolve([] as KillPlayer[])),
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
          <p className="texto-guia">Los jugadores que más han matado en campos de batalla y mundo abierto, entre niveles 79 y 80. Elige un jugador para ver su ficha, a quién ha matado y quién lo ha matado.</p>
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
      <Controles estado={estado} que="las muertes válidas" />

      {!estado.listo ? (
        <Vacio icon={<LuSkull />} title="Todavía no hay temporadas cerradas">La primera se guarda al terminar el mes en curso.</Vacio>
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
        <Vacio icon={buscando ? <LuSearch /> : <LuSkull />} title={textoVacio(estado, buscando, q, 'jugador', 'Todavía no hay muertes válidas registradas')} />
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
                        <span className="gana">{n(p.kills)} asesinatos</span> · <span className="pierde">{n(p.deaths)} muertes</span> · <EtiquetaAM /> {am(p.kills, p.deaths)}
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

function Tabla({ jugadores, onOpen }: { jugadores: KillPlayer[]; onOpen: (p: KillPlayer) => void }) {
  return (
    <div className="ranking-marco">
      <table className="ranking-tabla">
        <thead>
          <tr>
            <th scope="col" className="col-puesto">#</th>
            <th scope="col">Jugador</th>
            <th scope="col" className="col-clase">Raza · clase</th>
            <th scope="col" className="der"><span className="gana"><span className="largo">Asesinatos</span><abbr className="corto" title="Asesinatos">A</abbr></span></th>
            <th scope="col" className="der"><span className="pierde"><span className="largo">Muertes</span><abbr className="corto" title="Muertes">M</abbr></span></th>
            <th scope="col" className="der"><EtiquetaAM /></th>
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
              <td className="der num gana">{n(p.kills)}</td>
              <td className="der num pierde">{n(p.deaths)}</td>
              <td className="der num">{am(p.kills, p.deaths)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
