import { useState, type CSSProperties, type ReactNode } from 'react';
import { LuCrown, LuSearch, LuSwords } from 'react-icons/lu';
import { endpoints, type ArenaMember, type ArenaTeam, type ArenaType } from '../../lib/api';
import { useAsync, useDebounced, useQueryParam } from '../../lib/hooks';
import { colorClase, n, nombreClase, nombreRaza, retratoRaza } from '../../lib/wow';
import { Aviso, Sheet, Vacio } from '../../ui/ui';
import { PODIO, pct } from './comun';
import { Controles, useEstadoRanking, type AbrirJugador } from './piezas';

// Vista Arenas de PVP Rankings: misma línea que Duelos (podio, tabla y panel lateral),
// con pestañas por modalidad, buscador de equipos y "Tus equipos" para la cuenta con sesión.

const MODOS: ArenaType[] = [2, 3, 5];
export const modo = (t: number) => `${t}v${t}`;
const perdidos = (r: { games: number; wins: number }) => Math.max(0, r.games - r.wins);

// En la página el MMR se llama "Rating real" (la sigla no se entiende); el tooltip explica qué es.
export const AYUDA_RATING_REAL = 'Valor oculto que usa el juego para buscarte rivales de tu nivel. Tu rating visible tiende a acercarse a él.';

/** Estandarte del equipo con los colores que eligió en el juego (fondo, borde y emblema). */
export function Estandarte({ team, className = '' }: { team: ArenaTeam; className?: string }) {
  const estilo = { '--e-fondo': team.colors.background, '--e-borde': team.colors.border, color: team.colors.emblem } as CSSProperties;
  return (
    <span className={'estandarte ' + className} style={estilo} aria-hidden="true">
      <LuSwords />
    </span>
  );
}

/** Retrato de un integrante; el nombre va en title para verlo al pasar el mouse. */
function RetratoMiembro({ m, className }: { m: ArenaMember; className: string }) {
  const src = retratoRaza(m.race, m.gender);
  return src ? <img className={className} src={src} alt="" title={m.name} width={95} height={95} decoding="async" /> : null;
}

function Integrantes({ team }: { team: ArenaTeam }) {
  return (
    <span className="arena-integrantes">
      {team.members.map((m) => <RetratoMiembro key={m.guid} m={m} className="arena-mini" />)}
      <span className="sr-only">{team.members.map((m) => m.name).join(', ')}</span>
    </span>
  );
}

export function Arenas({ pestanas, onOpen }: { pestanas: ReactNode; onOpen: AbrirJugador }) {
  const [modoTexto, setModo] = useQueryParam('modo', '2');
  const tipo = (MODOS.includes(Number(modoTexto) as ArenaType) ? Number(modoTexto) : 2) as ArenaType;
  const [top, setTop] = useState<10 | 30>(10);
  const [texto, setTexto] = useState('');
  const q = useDebounced(texto.trim(), 300);
  const buscando = q.length >= 2;
  const [abierto, setAbierto] = useState<ArenaTeam | null>(null);
  // De los filtros, Arenas usa solo la facción (un equipo mezcla clases y razas)
  const estado = useEstadoRanking();

  const ranking = useAsync(() => endpoints.arena(tipo, top, estado.faction), [tipo, top, estado.faction]);
  const busqueda = useAsync(() => (buscando ? endpoints.arenaSearch(q) : Promise.resolve([] as ArenaTeam[])), [q]);
  const mios = useAsync(() => endpoints.arenaMine(), []);

  const lista = buscando ? busqueda : ranking;
  const equipos = lista.data ?? [];
  const podio = buscando ? [] : equipos.slice(0, 3);
  const tabla = buscando ? equipos : equipos.slice(3);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1 className="titulo-pagina">PVP Rankings</h1>
          <p className="texto-guia">Los mejores equipos de arena de la temporada, por rating. Elige un equipo para ver a sus integrantes, su rating personal y su rating real.</p>
        </div>
        <div className="entrada-con-icono ranking-busqueda">
          <LuSearch aria-hidden="true" />
          <input
            className="entrada"
            type="search"
            placeholder="Buscar equipo o jugador"
            aria-label="Buscar equipo de arena por su nombre o el de un integrante"
            maxLength={30}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </div>
      </div>
      {pestanas}

      {!buscando && mios.data && mios.data.length > 0 && (
        <section className="arena-mios" aria-label="Tus equipos">
          <h2 className="rivales-titulo">Tus equipos</h2>
          <ul>
            {mios.data.map((t) => (
              <li key={t.id}>
                <button type="button" className="arena-mio" onClick={() => setAbierto(t)}>
                  <Estandarte team={t} className="estandarte-chico" />
                  <span>
                    <strong>{t.name}</strong>
                    <span className="texto-meta">
                      {modo(t.type)} · {t.position ? <>Puesto <span className="puesto num">#{t.position}</span></> : 'Sin partidos esta temporada'} · Rating <span className="num">{t.rating}</span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!buscando && (
        <div className="segmentos arena-modos" role="tablist" aria-label="Modalidad">
          {MODOS.map((m) => (
            <button key={m} type="button" role="tab" aria-selected={m === tipo} onClick={() => { setModo(String(m)); setTop(10); }}>
              {modo(m)}
            </button>
          ))}
        </div>
      )}
      {!buscando && <Controles estado={estado} soloFaccion />}

      {lista.error ? (
        <Aviso kind="error">
          No pudimos cargar las arenas. {lista.error.message}{' '}
          <button type="button" className="btn btn-secundario btn-chico" onClick={lista.reload}>Reintentar</button>
        </Aviso>
      ) : lista.loading && !lista.data ? (
        <div className="ranking-cargando" aria-hidden="true">
          <div className="podio">{[0, 1, 2].map((i) => <div key={i} className="esqueleto" style={{ height: 150 }} />)}</div>
          {Array.from({ length: 5 }, (_, i) => <div key={i} className="esqueleto" style={{ height: 52 }} />)}
        </div>
      ) : equipos.length === 0 ? (
        buscando
          ? <Vacio icon={<LuSearch />} title={`Ningún equipo ni jugador coincide con «${q}»`} />
          : <Vacio icon={<LuSwords />} title={estado.faction ? `Ningún equipo de la ${estado.faction === 'horda' ? 'Horda' : 'Alianza'} ha jugado ${modo(tipo)} esta temporada` : `Todavía no hay partidos de ${modo(tipo)} esta temporada`} />
      ) : (
        <>
          {buscando && (
            <p className="texto-meta resultados" aria-live="polite">
              {equipos.length === 1 ? '1 equipo encontrado' : `${n(equipos.length)} equipos encontrados`} en todas las modalidades
            </p>
          )}

          {podio.length > 0 && (
            <ol className="podio">
              {podio.map((t, i) => {
                const m = PODIO[i];
                return (
                  <li key={t.id}>
                    <button type="button" className="podio-carta" style={{ ['--tono' as string]: m.tono }} onClick={() => setAbierto(t)}>
                      <span className="podio-icono con-retrato" aria-hidden="true">
                        <Estandarte team={t} />
                        <m.icon />
                      </span>
                      <span className="podio-remaches" aria-hidden="true" />
                      <span className="sr-only">{m.titulo}: </span>
                      <span className="podio-nombre arena-nombre">{t.name}</span>
                      <span className="texto-meta">
                        Rating <strong className="puesto num">{t.rating}</strong>{t.mmr !== null && <> · <span title={AYUDA_RATING_REAL}>Rating real</span> <span className="num">{t.mmr}</span></>}
                      </span>
                      <Integrantes team={t} />
                      <span className="podio-cifras num">
                        <span className="gana">{n(t.season.wins)}</span> victorias · <span className="pierde">{n(perdidos(t.season))}</span> derrotas · {pct(t.season.wins, perdidos(t.season))}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}

          {tabla.length > 0 && <Tabla equipos={tabla} conModo={buscando} onOpen={setAbierto} />}

          {!buscando && (
            <div className="ranking-pie">
              <button type="button" className="btn btn-secundario btn-chico" onClick={() => setTop(top === 10 ? 30 : 10)} disabled={ranking.loading}>
                {top === 10 ? 'Ver el top 30' : 'Ver solo el top 10'}
              </button>
            </div>
          )}
        </>
      )}

      <Detalle equipo={abierto} onClose={() => setAbierto(null)} onOpen={(p) => { setAbierto(null); onOpen(p); }} />
    </>
  );
}

function Tabla({ equipos, conModo, onOpen }: { equipos: ArenaTeam[]; conModo: boolean; onOpen: (t: ArenaTeam) => void }) {
  return (
    <div className="ranking-marco">
      <table className="ranking-tabla">
        <thead>
          <tr>
            <th scope="col" className="col-puesto">#</th>
            <th scope="col">Equipo</th>
            <th scope="col" className="der">Rating</th>
            <th scope="col" className="der col-clase"><abbr title={AYUDA_RATING_REAL}>Rating real</abbr></th>
            <th scope="col" className="der"><span className="largo">Ganados</span><abbr className="corto" title="Ganados">G</abbr></th>
            <th scope="col" className="der"><span className="largo">Perdidos</span><abbr className="corto" title="Perdidos">P</abbr></th>
            <th scope="col" className="der"><span className="largo">% victorias</span><abbr className="corto" title="% de victorias">%</abbr></th>
          </tr>
        </thead>
        <tbody>
          {equipos.map((t) => (
            <tr key={t.id} onClick={() => onOpen(t)}>
              <td className="col-puesto num">{t.position ?? '—'}</td>
              <td>
                <div className="ranking-jugador">
                  <Estandarte team={t} className="estandarte-chico" />
                  <div>
                    <button type="button" className="ranking-nombre" onClick={(e) => { e.stopPropagation(); onOpen(t); }}>
                      {t.name}
                    </button>
                    <span className="texto-meta ranking-sub">
                      {conModo && <span className="arena-etiqueta">{modo(t.type)}</span>}
                      <Integrantes team={t} />
                    </span>
                  </div>
                </div>
              </td>
              <td className="der num puesto">{t.rating}</td>
              <td className="der num col-clase">{t.mmr ?? '—'}</td>
              <td className="der num gana">{n(t.season.wins)}</td>
              <td className="der num pierde">{n(perdidos(t.season))}</td>
              <td className="der num">{pct(t.season.wins, perdidos(t.season))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------ Ficha del equipo ------------------------------ */

function Detalle({ equipo, onClose, onOpen }: { equipo: ArenaTeam | null; onClose: () => void; onOpen: AbrirJugador }) {
  if (!equipo) return <Sheet open={false} onClose={onClose} header={null} label="">{null}</Sheet>;
  return (
    <Sheet
      open
      onClose={onClose}
      label={`Equipo de arena ${equipo.name}`}
      header={
        <div className="detalle-jugador">
          <Estandarte team={equipo} className="detalle-retrato" />
          <div className="detalle-textos">
            <h2 className="titulo-seccion arena-nombre">{equipo.name}</h2>
            <p className="texto-meta">
              {equipo.position ? <>Puesto <strong className="puesto num">#{equipo.position}</strong> · </> : null}
              {modo(equipo.type)} · Rating <strong className="puesto num">{equipo.rating}</strong>
              {equipo.mmr !== null && <> · <span title={AYUDA_RATING_REAL}>Rating real</span> <span className="num">{equipo.mmr}</span></>}
            </p>
          </div>
        </div>
      }
    >
      <Ficha key={equipo.id} inicial={equipo} onOpen={onOpen} />
    </Sheet>
  );
}

/** Se muestran los datos que ya tenemos y se refrescan con la ficha completa del servidor. */
function Ficha({ inicial, onOpen }: { inicial: ArenaTeam; onOpen: AbrirJugador }) {
  const datos = useAsync(() => endpoints.arenaTeam(inicial.id), [inicial.id]);
  const t = datos.data ?? inicial;

  return (
    <div className="detalle-cuerpo">
      {datos.error && (
        <Aviso kind="error">
          {datos.error.message}{' '}
          <button type="button" className="btn btn-secundario btn-chico" onClick={datos.reload}>Reintentar</button>
        </Aviso>
      )}
      {!t.position && <p className="texto-meta">Este equipo todavía no ha jugado esta temporada, por eso no tiene puesto.</p>}

      <Cifras titulo="Temporada" r={t.season} />
      <Cifras titulo="Esta semana" r={t.week} />

      <section className="rivales" aria-label="Integrantes">
        <h3 className="rivales-titulo">Integrantes</h3>
        <ul className="arena-miembros">
          {t.members.map((m) => (
            <li key={m.guid}>
              <RetratoMiembro m={m} className="ranking-retrato" />
              <div className="arena-miembro-datos">
                <span className="arena-miembro-nombre" style={{ color: colorClase(m.class) }}>
                  {/* Abre la ficha del jugador (duelos, muertes y arenas) */}
                  <button type="button" className="rival-nombre" onClick={() => onOpen({ guid: m.guid, name: m.name, level: m.level, gender: m.gender, classId: m.class, raceId: m.race })}>
                    {m.name}
                  </button>
                  {m.captain && <LuCrown className="arena-capitan" aria-label="Capitán" />}
                </span>
                <span className="texto-meta ranking-sub">Nivel {m.level} · {nombreRaza(m.race, m.gender)} · {nombreClase(m.class, m.gender)}</span>
                <span className="texto-meta ranking-sub num">
                  Temporada <span className="gana">{n(m.season.wins)}</span>/<span className="pierde">{n(perdidos(m.season))}</span>
                  {' · '}Semana <span className="gana">{n(m.week.wins)}</span>/<span className="pierde">{n(perdidos(m.week))}</span>
                </span>
              </div>
              <dl className="arena-miembro-cifras">
                <div><dt>Rating</dt><dd className="num">{m.personalRating}</dd></div>
                <div><dt title={AYUDA_RATING_REAL + (m.maxMmr !== null ? ` Máximo histórico: ${m.maxMmr}.` : '')}>Rating real</dt><dd className="num">{m.mmr ?? '—'}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Cifras({ titulo, r }: { titulo: string; r: { games: number; wins: number } }) {
  return (
    <section className="rivales" aria-label={titulo}>
      <h3 className="rivales-titulo">{titulo}</h3>
      <dl className="cifras">
        <div><dt>Partidos</dt><dd className="num">{n(r.games)}</dd></div>
        <div><dt>Ganados</dt><dd className="num gana">{n(r.wins)}</dd></div>
        <div><dt>Perdidos</dt><dd className="num pierde">{n(perdidos(r))}</dd></div>
        <div><dt>% victorias</dt><dd className="num">{pct(r.wins, perdidos(r))}</dd></div>
      </dl>
    </section>
  );
}
