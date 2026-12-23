import { useState } from 'react';
import { LuChevronLeft, LuChevronRight } from 'react-icons/lu';
import { endpoints, type RankPeriod, type RankQuery, type RankRivalsPage, type SeasonList } from '../../lib/api';
import { useAsync, useQueryParam } from '../../lib/hooks';
import { CLASES_IDS, RAZAS_IDS, colorClase, colorClaseNombre, faccion, idRazaNombre, n, nombreClase, nombreRaza, retratoRaza, retratoRazaNombre } from '../../lib/wow';
import { Aviso } from '../../ui/ui';

// Piezas de PVP Rankings con JSX, compartidas por las vistas y la ficha del jugador:
// periodo (temporadas) y filtros, retrato, etiqueta A/M y listas de rivales.

/* ------------------------------ Jugador ------------------------------ */

/** Lo que sabemos de un jugador antes de cargar su ficha (sale de la fila del ranking que se tocó). */
export type PistaJugador = {
  guid: number;
  name: string;
  level?: number;
  gender?: 0 | 1;
  /** Ranking de Duelos y Muertes: clase y raza como texto. Arenas y characters: como id. */
  className?: string | null;
  raceName?: string | null;
  classId?: number;
  raceId?: number;
};
export type AbrirJugador = (p: PistaJugador) => void;

/** Textos y color de un jugador, venga con ids o con nombres. */
export function datosJugador(p: PistaJugador) {
  const genero = p.gender ?? 0;
  const raza = p.raceId || idRazaNombre(p.raceName);
  return {
    clase: p.classId ? nombreClase(p.classId, genero) : p.className || '',
    raza: p.raceId ? nombreRaza(p.raceId, genero) : p.raceName || '',
    color: p.classId ? colorClase(p.classId) : colorClaseNombre(p.className),
    retrato: p.raceId ? retratoRaza(p.raceId, genero) : retratoRazaNombre(p.raceName, genero),
    faccion: raza ? faccion(raza) : null,
  };
}

/** Retrato de la raza (con su género). Si la raza no se reconoce no se muestra nada.
 *  alt vacío: la raza ya aparece escrita al lado. */
export function Retrato({ p, className }: { p: PistaJugador; className: string }) {
  const src = datosJugador(p).retrato;
  return src ? <img className={className} src={src} alt="" width={95} height={95} decoding="async" /> : null;
}

// El color guía la lectura: asesinatos en verde, muertes en rojo, y en "A/M" la A verde y la M roja.
export function EtiquetaAM() {
  return <abbr title="Asesinatos por cada muerte"><span className="gana">A</span>/<span className="pierde">M</span></abbr>;
}

/* ------------------------------ Periodo y filtros ------------------------------ */

// Las temporadas se piden una sola vez por visita a la página
let temporadasPedidas: Promise<SeasonList> | null = null;
function cargarTemporadas() {
  temporadasPedidas ??= endpoints.pvpSeasons().catch((e) => { temporadasPedidas = null; throw e; });
  return temporadasPedidas;
}
export function useTemporadas() {
  return useAsync(cargarTemporadas, []);
}

/** Periodo y filtros guardados en la URL (?periodo=historico&faccion=horda&clase=2&raza=10), para poder compartirlos. */
export function useEstadoRanking() {
  const [periodo, setPeriodo] = useQueryParam('periodo', 'actual');
  const [faccionTexto, setFaccion] = useQueryParam('faccion', '');
  const [claseTexto, setClase] = useQueryParam('clase', '');
  const [razaTexto, setRaza] = useQueryParam('raza', '');

  const faction: 'alianza' | 'horda' | null = faccionTexto === 'alianza' || faccionTexto === 'horda' ? faccionTexto : null;
  const classId = CLASES_IDS.includes(Number(claseTexto)) ? Number(claseTexto) : null;
  const raceId = RAZAS_IDS.includes(Number(razaTexto)) ? Number(razaTexto) : null;
  const idTemporada = Number(periodo);
  const period: RankPeriod | null =
    periodo === 'historico' ? 'historico' : Number.isInteger(idTemporada) && idTemporada > 0 ? idTemporada : periodo === 'pasadas' ? null : 'actual';

  const consulta: RankQuery = { period: period ?? 'actual', faction, classId, raceId };
  return {
    periodo,
    setPeriodo,
    faction, classId, raceId,
    setFaccion, setClase, setRaza,
    /** false cuando se eligió "Temporadas pasadas" y todavía no hay ninguna cerrada */
    listo: period !== null,
    consulta,
    /** Para las dependencias de useAsync */
    clave: JSON.stringify(consulta),
    hayFiltros: Boolean(faction || classId || raceId),
    limpiar: () => { setFaccion(''); setClase(''); setRaza(''); },
  };
}
export type EstadoRanking = ReturnType<typeof useEstadoRanking>;

const ALIANZA_IDS = RAZAS_IDS.filter((r) => faccion(r) === 'Alianza');
const HORDA_IDS = RAZAS_IDS.filter((r) => faccion(r) === 'Horda');

/** Selector de temporada y filtros de facción, clase y raza. Arenas usa solo la facción (soloFaccion). */
export function Controles({ estado, que, soloFaccion = false }: { estado: EstadoRanking; que?: string; soloFaccion?: boolean }) {
  const temporadas = useTemporadas();
  const t = temporadas.data;
  const modo = estado.periodo === 'historico' ? 'historico' : estado.periodo === 'actual' ? 'actual' : 'pasadas';
  const razas = estado.faction === 'alianza' ? ALIANZA_IDS : estado.faction === 'horda' ? HORDA_IDS : RAZAS_IDS;

  const elegirFaccion = (v: string) => {
    estado.setFaccion(v);
    // Si la raza elegida no es de la nueva facción, se quita
    if (estado.raceId && v && faccion(estado.raceId).toLowerCase() !== v) estado.setRaza('');
  };

  let nota = '';
  if (!soloFaccion) {
    if (modo === 'actual') nota = t?.current ? `Temporada de ${t.current.name}: cuenta desde el día 1 y se reinicia cada mes.` : 'Temporada del mes en curso: se reinicia cada mes.';
    else if (modo === 'historico') nota = `Todos ${que ?? 'los resultados'} desde que existe el ranking.`;
    else {
      const elegida = t?.past.find((s) => String(s.id) === estado.periodo);
      if (elegida) nota = `Resultado final de ${elegida.name} (se guardan los 50 primeros).`;
    }
  }

  return (
    <div className="ranking-controles">
      {!soloFaccion && (
        <div className="ranking-periodo">
          <div className="segmentos" role="tablist" aria-label="Periodo del ranking">
            <button type="button" role="tab" aria-selected={modo === 'actual'} onClick={() => estado.setPeriodo('actual')}><span className="largo">Temporada actual</span><span className="corto" aria-hidden="true">Actual</span></button>
            <button type="button" role="tab" aria-selected={modo === 'pasadas'} onClick={() => estado.setPeriodo(t?.past[0] ? String(t.past[0].id) : 'pasadas')}><span className="largo">Temporadas pasadas</span><span className="corto" aria-hidden="true">Pasadas</span></button>
            <button type="button" role="tab" aria-selected={modo === 'historico'} onClick={() => estado.setPeriodo('historico')}>Histórico</button>
          </div>
          {modo === 'pasadas' && t && t.past.length > 0 && (
            <select className="entrada ranking-mes" aria-label="Temporada" value={estado.periodo} onChange={(e) => estado.setPeriodo(e.target.value)}>
              {t.past.map((s) => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
            </select>
          )}
        </div>
      )}

      <div className="ranking-filtros">
        <select className="entrada" aria-label="Facción" value={estado.faction ?? ''} onChange={(e) => elegirFaccion(e.target.value)}>
          <option value="">Facción</option>
          <option value="alianza">Alianza</option>
          <option value="horda">Horda</option>
        </select>
        {!soloFaccion && (
          <>
            <select className="entrada" aria-label="Clase" value={estado.classId ?? ''} onChange={(e) => estado.setClase(e.target.value)}>
              <option value="">Clase</option>
              {CLASES_IDS.map((c) => <option key={c} value={c}>{nombreClase(c)}</option>)}
            </select>
            <select className="entrada" aria-label="Raza" value={estado.raceId ?? ''} onChange={(e) => estado.setRaza(e.target.value)}>
              <option value="">Raza</option>
              {razas.map((r) => <option key={r} value={r}>{nombreRaza(r)}</option>)}
            </select>
          </>
        )}
        {estado.hayFiltros && (
          <button type="button" className="btn btn-fantasma btn-chico" onClick={estado.limpiar}>Quitar filtros</button>
        )}
      </div>

      {(nota || estado.hayFiltros) && (
        <p className="texto-meta ranking-nota">
          {nota}{estado.hayFiltros && !soloFaccion && ' Con filtros, el puesto es dentro del filtro.'}
          {estado.hayFiltros && soloFaccion && 'Con facción elegida, el puesto es dentro de esa facción.'}
        </p>
      )}
    </div>
  );
}

/** Título del estado vacío según periodo, filtros y búsqueda. */
export function textoVacio(estado: EstadoRanking, buscando: boolean, q: string, quien: string, nada: string) {
  if (buscando) return `Ningún ${quien} coincide con «${q}»${estado.hayFiltros ? ' con estos filtros' : ''}`;
  if (estado.hayFiltros) return `Ningún ${quien} con estos filtros${estado.periodo === 'actual' ? ' esta temporada' : ''}`;
  if (estado.periodo === 'actual') return `${nada} esta temporada`;
  return nada;
}

/* ------------------------------ Rivales ------------------------------ */

/** Lista paginada de rivales (a quién venció o mató más, o quién lo venció o mató más).
 *  bueno: verde si es a favor del jugador, rojo si es en contra. */
export function Rivales({ guid, cargar, bueno, titulo, vacio, onOpen }: {
  guid: number;
  cargar: (page: number) => Promise<RankRivalsPage>;
  bueno: boolean;
  titulo: string;
  vacio: string;
  onOpen: AbrirJugador;
}) {
  const [pagina, setPagina] = useState(1);
  const datos = useAsync(() => cargar(pagina), [guid, pagina]);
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
                <button type="button" className="rival-nombre" style={{ color: colorClaseNombre(r.className) }} onClick={() => onOpen({ guid: r.guid, name: r.name, className: r.className })}>
                  {r.name}
                </button>
                <span className={'num ' + (bueno ? 'gana' : 'pierde')}>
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
