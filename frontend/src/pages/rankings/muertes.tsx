import { useState, type ReactNode } from 'react';
import { LuChevronLeft, LuChevronRight, LuSearch, LuSkull } from 'react-icons/lu';
import { endpoints, type KillPlayer } from '../../lib/api';
import { useAsync, useDebounced } from '../../lib/hooks';
import { colorClaseNombre, n, retratoRazaNombre } from '../../lib/wow';
import { Aviso, Sheet, Vacio } from '../../ui/ui';
import { PODIO } from './comun';

// Vista "Muertes totales" de PVP Rankings: misma línea que Duelos (podio, tabla y panel lateral).
// Cuentan las muertes en BG y mundo abierto entre jugadores de nivel 79-80; las arenas no.
// El punto es para quien da el golpe final.

/** Asesinatos por cada muerte recibida (A/M), con dos decimales. Sin muertes recibidas, vale lo mismo que los asesinatos. */
function am(kills: number, deaths: number) {
  if (kills + deaths === 0) return '—';
  return (deaths > 0 ? kills / deaths : kills).toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// El color guía la lectura: asesinatos en verde, muertes en rojo, y en "A/M" la A verde y la M roja.
const AYUDA_AM = 'Asesinatos por cada muerte';
function EtiquetaAM() {
  return <abbr title={AYUDA_AM}><span className="gana">A</span>/<span className="pierde">M</span></abbr>;
}

/** Retrato de la raza (con su género). Si la raza no se reconoce no se muestra nada.
 *  alt vacío: la raza ya aparece escrita al lado. */
function Retrato({ p, className }: { p: KillPlayer; className: string }) {
  const src = retratoRazaNombre(p.raceName, p.gender);
  return src ? <img className={className} src={src} alt="" width={95} height={95} decoding="async" /> : null;
}

export function Muertes({ pestanas }: { pestanas: ReactNode }) {
  const [top, setTop] = useState<10 | 50>(10);
  const [texto, setTexto] = useState('');
  const q = useDebounced(texto.trim(), 300);
  const buscando = q.length >= 2;
  const [abierto, setAbierto] = useState<KillPlayer | null>(null);

  const ranking = useAsync(() => endpoints.kills(top), [top]);
  const busqueda = useAsync(() => (buscando ? endpoints.killSearch(q) : Promise.resolve([] as KillPlayer[])), [q]);

  const lista = buscando ? busqueda : ranking;
  const jugadores = lista.data ?? [];
  const podio = buscando ? [] : jugadores.slice(0, 3);
  const tabla = buscando ? jugadores : jugadores.slice(3);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1 className="titulo-pagina">PVP Rankings</h1>
          <p className="texto-guia">Los jugadores que más han matado en campos de batalla y mundo abierto, entre niveles 79 y 80. Elige un jugador para ver a quién ha matado y quién lo ha matado.</p>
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

      {lista.error ? (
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
        buscando
          ? <Vacio icon={<LuSearch />} title={`Ningún jugador coincide con «${q}»`} />
          : <Vacio icon={<LuSkull />} title="Todavía no hay muertes válidas registradas" />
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
                    <button type="button" className="podio-carta" style={{ ['--tono' as string]: m.tono }} onClick={() => setAbierto(p)}>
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

          {tabla.length > 0 && <Tabla jugadores={tabla} onOpen={setAbierto} />}

          {!buscando && (
            <div className="ranking-pie">
              <button type="button" className="btn btn-secundario btn-chico" onClick={() => setTop(top === 10 ? 50 : 10)} disabled={ranking.loading}>
                {top === 10 ? 'Ver el top 50' : 'Ver solo el top 10'}
              </button>
            </div>
          )}
        </>
      )}

      <Detalle jugador={abierto} onClose={() => setAbierto(null)} />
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

/* ------------------------------ Detalle del jugador ------------------------------ */

function Detalle({ jugador, onClose }: { jugador: KillPlayer | null; onClose: () => void }) {
  if (!jugador) return <Sheet open={false} onClose={onClose} header={null} label="">{null}</Sheet>;
  return (
    <Sheet
      open
      onClose={onClose}
      label={`Muertes de ${jugador.name}`}
      header={
        <div className="detalle-jugador">
          <Retrato p={jugador} className="detalle-retrato" />
          <div className="detalle-textos">
            <h2 className="titulo-seccion" style={{ color: colorClaseNombre(jugador.className) }}>{jugador.name}</h2>
            <p className="texto-meta">Puesto <strong className="puesto num">#{jugador.position}</strong> · Nivel {jugador.level} · {jugador.raceName} · {jugador.className}</p>
          </div>
        </div>
      }
    >
      <Resumen key={jugador.guid} guid={jugador.guid} />
    </Sheet>
  );
}

function Resumen({ guid }: { guid: number }) {
  const datos = useAsync(() => endpoints.killPlayer(guid), [guid]);
  const p = datos.data;

  if (datos.error) {
    return (
      <Aviso kind="error">
        {datos.error.message}{' '}
        <button type="button" className="btn btn-secundario btn-chico" onClick={datos.reload}>Reintentar</button>
      </Aviso>
    );
  }

  return (
    <div className="detalle-cuerpo">
      <dl className="cifras">
        <div><dt><span className="gana">Asesinatos</span></dt><dd className="num gana">{p ? n(p.kills) : '…'}</dd></div>
        <div><dt><span className="pierde">Muertes</span></dt><dd className="num pierde">{p ? n(p.deaths) : '…'}</dd></div>
        <div><dt><EtiquetaAM /></dt><dd className="num">{p ? am(p.kills, p.deaths) : '…'}</dd></div>
        <div><dt title="Jugadores distintos a los que ha matado o que lo han matado">Rivales</dt><dd className="num">{p ? n(p.rivals) : '…'}</dd></div>
      </dl>
      <Rivales guid={guid} side="kills" titulo="A quién ha matado más veces" vacio="Todavía no ha matado a nadie en una muerte válida." />
      <Rivales guid={guid} side="deaths" titulo="Quién lo ha matado más veces" vacio="Nadie lo ha matado en una muerte válida." />
    </div>
  );
}

function Rivales({ guid, side, titulo, vacio }: { guid: number; side: 'kills' | 'deaths'; titulo: string; vacio: string }) {
  const [pagina, setPagina] = useState(1);
  const datos = useAsync(() => endpoints.killRivals(guid, side, pagina), [guid, side, pagina]);
  const d = datos.data;

  return (
    <section className="rivales" aria-label={titulo}>
      <h3 className="rivales-titulo">{titulo}</h3>
      {datos.error ? (
        <Aviso kind="error">
          {datos.error.message}{' '}
          <button type="button" className="btn btn-secundario btn-chico" onClick={datos.reload}>Reintentar</button>
        </Aviso>
      ) : !d ? (
        <div aria-hidden="true" style={{ display: 'grid', gap: 6 }}>
          {[0, 1, 2].map((i) => <div key={i} className="esqueleto" style={{ height: 30 }} />)}
        </div>
      ) : d.total === 0 ? (
        <p className="texto-meta">{vacio}</p>
      ) : (
        <>
          <ol className="rivales-lista" start={(d.page - 1) * 10 + 1} aria-busy={datos.loading}>
            {d.rivals.map((r) => (
              <li key={r.guid}>
                <span style={{ color: colorClaseNombre(r.className) }}>{r.name}</span>
                <span className={'num ' + (side === 'kills' ? 'gana' : 'pierde')}>
                  {r.times === 1 ? '1 vez' : `${n(r.times)} veces`}
                </span>
              </li>
            ))}
          </ol>
          {d.pages > 1 && (
            <div className="paginas">
              <button type="button" className="btn btn-fantasma btn-chico" disabled={d.page <= 1 || datos.loading} onClick={() => setPagina(d.page - 1)}>
                <LuChevronLeft aria-hidden="true" /> Anterior
              </button>
              <span className="texto-meta num">Página {d.page} de {d.pages}</span>
              <button type="button" className="btn btn-fantasma btn-chico" disabled={d.page >= d.pages || datos.loading} onClick={() => setPagina(d.page + 1)}>
                Siguiente <LuChevronRight aria-hidden="true" />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
