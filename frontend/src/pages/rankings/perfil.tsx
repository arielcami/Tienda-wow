import { useState } from 'react';
import { endpoints, type PvpProfile, type PvpStanding } from '../../lib/api';
import { useAsync } from '../../lib/hooks';
import { colorClase, n } from '../../lib/wow';
import { Aviso, Sheet } from '../../ui/ui';
import { Estandarte, AYUDA_RATING_REAL, modo } from './arenas';
import { am, pct } from './comun';
import { datosJugador, EtiquetaAM, Retrato, Rivales, type AbrirJugador, type PistaJugador } from './piezas';

// Ficha unificada del jugador: Duelos, Muertes totales y Arenas del mismo personaje, en el panel lateral.
// Se abre desde cualquier ranking, la actividad reciente o un rival; su enlace es /rankings?jugador=<guid>.

export type SeccionPerfil = 'duelos' | 'muertes' | 'arenas';

export function Perfil({ guid, pista, inicial, onClose, onOpen }: {
  guid: number;
  pista: PistaJugador | null;
  inicial: SeccionPerfil;
  onClose: () => void;
  onOpen: AbrirJugador;
}) {
  if (!guid) return <Sheet open={false} onClose={onClose} header={null} label="">{null}</Sheet>;
  return <PerfilAbierto key={guid} guid={guid} pista={pista} inicial={inicial} onClose={onClose} onOpen={onOpen} />;
}

function PerfilAbierto({ guid, pista, inicial, onClose, onOpen }: {
  guid: number;
  pista: PistaJugador | null;
  inicial: SeccionPerfil;
  onClose: () => void;
  onOpen: AbrirJugador;
}) {
  const datos = useAsync(() => endpoints.pvpPlayer(guid), [guid]);
  const [seccion, setSeccion] = useState<SeccionPerfil>(inicial);
  const perfil = datos.data;
  const jugador: PistaJugador | null = perfil ? perfil.player : pista;
  const d = jugador ? datosJugador(jugador) : null;

  return (
    <Sheet
      open
      onClose={onClose}
      label={`Ficha de ${jugador?.name ?? 'jugador'}`}
      header={
        <div className="detalle-jugador">
          {jugador && <Retrato p={jugador} className="detalle-retrato" />}
          <div className="detalle-textos">
            <h2 className="titulo-seccion" style={{ color: d?.color }}>{jugador?.name ?? 'Cargando…'}</h2>
            {jugador && d && (
              <p className="texto-meta">
                {jugador.level ? <>Nivel {jugador.level} · </> : null}{[d.raza, d.clase].filter(Boolean).join(' · ')}
                {d.faccion && <> · <span className={d.faccion === 'Alianza' ? 'faccion-alianza' : 'faccion-horda'}>{d.faccion}</span></>}
              </p>
            )}
          </div>
        </div>
      }
    >
      <div className="detalle-cuerpo">
        <div className="segmentos perfil-secciones" role="tablist" aria-label="Sección de la ficha">
          <button type="button" role="tab" aria-selected={seccion === 'duelos'} onClick={() => setSeccion('duelos')}>Duelos</button>
          <button type="button" role="tab" aria-selected={seccion === 'muertes'} onClick={() => setSeccion('muertes')}>Muertes</button>
          <button type="button" role="tab" aria-selected={seccion === 'arenas'} onClick={() => setSeccion('arenas')}>Arenas</button>
        </div>

        {datos.error ? (
          <Aviso kind="error">
            {datos.error.message}{' '}
            <button type="button" className="btn btn-secundario btn-chico" onClick={datos.reload}>Reintentar</button>
          </Aviso>
        ) : !perfil ? (
          <div aria-hidden="true" style={{ display: 'grid', gap: 8 }}>
            {[0, 1, 2].map((i) => <div key={i} className="esqueleto" style={{ height: 64 }} />)}
          </div>
        ) : seccion === 'duelos' ? (
          <Duelos perfil={perfil} onOpen={onOpen} />
        ) : seccion === 'muertes' ? (
          <Muertes perfil={perfil} onOpen={onOpen} />
        ) : (
          <Arenas perfil={perfil} />
        )}
      </div>
    </Sheet>
  );
}

/** Bloque de cifras de un periodo (temporada actual o histórico). */
function Bloque({ titulo, s, vacio, columnas, rivales }: {
  titulo: string;
  s: PvpStanding;
  vacio: string;
  columnas: 'duelos' | 'muertes';
  rivales?: number;
}) {
  return (
    <section className="rivales" aria-label={titulo}>
      <h3 className="rivales-titulo">{titulo}</h3>
      {!s ? (
        <p className="texto-meta">{vacio}</p>
      ) : (
        <dl className="cifras">
          <div><dt>Puesto</dt><dd className="num puesto">#{s.position}</dd></div>
          {columnas === 'duelos' ? (
            <>
              <div><dt>Ganados</dt><dd className="num gana">{n(s.a)}</dd></div>
              <div><dt>Perdidos</dt><dd className="num pierde">{n(s.b)}</dd></div>
              <div><dt>% victorias</dt><dd className="num">{pct(s.a, s.b)}</dd></div>
            </>
          ) : (
            <>
              <div><dt><span className="gana">Asesinatos</span></dt><dd className="num gana">{n(s.a)}</dd></div>
              <div><dt><span className="pierde">Muertes</span></dt><dd className="num pierde">{n(s.b)}</dd></div>
              <div><dt><EtiquetaAM /></dt><dd className="num">{am(s.a, s.b)}</dd></div>
            </>
          )}
          {rivales !== undefined && (
            <div><dt title={columnas === 'duelos' ? 'Jugadores distintos contra los que ha tenido duelos válidos' : 'Jugadores distintos a los que ha matado o que lo han matado'}>Rivales</dt><dd className="num">{n(rivales)}</dd></div>
          )}
        </dl>
      )}
    </section>
  );
}

function Duelos({ perfil, onOpen }: { perfil: PvpProfile; onOpen: AbrirJugador }) {
  const { duels, season, player } = perfil;
  return (
    <>
      <Bloque titulo={season ? `Temporada actual · ${season.name}` : 'Temporada actual'} s={duels.season} columnas="duelos" vacio="Sin duelos válidos esta temporada." />
      <Bloque titulo="Histórico" s={duels.historic} columnas="duelos" rivales={duels.rivals} vacio="Todavía no figura en el ranking de duelos." />
      {duels.historic && (
        <>
          <Rivales guid={player.guid} bueno titulo="A quién ha derrotado más veces" vacio="Todavía no ha ganado ningún duelo válido."
            cargar={(p) => endpoints.rankingRivals(player.guid, 'won', p)} onOpen={onOpen} />
          <Rivales guid={player.guid} bueno={false} titulo="Quién lo ha derrotado más veces" vacio="Nadie lo ha derrotado en un duelo válido."
            cargar={(p) => endpoints.rankingRivals(player.guid, 'lost', p)} onOpen={onOpen} />
        </>
      )}
    </>
  );
}

function Muertes({ perfil, onOpen }: { perfil: PvpProfile; onOpen: AbrirJugador }) {
  const { kills, season, player } = perfil;
  return (
    <>
      <Bloque titulo={season ? `Temporada actual · ${season.name}` : 'Temporada actual'} s={kills.season} columnas="muertes" vacio="Sin muertes válidas esta temporada." />
      <Bloque titulo="Histórico" s={kills.historic} columnas="muertes" rivales={kills.rivals} vacio="Todavía no figura en el ranking de muertes totales." />
      {kills.historic && (
        <>
          <Rivales guid={player.guid} bueno titulo="A quién ha matado más veces" vacio="Todavía no ha matado a nadie en una muerte válida."
            cargar={(p) => endpoints.killRivals(player.guid, 'kills', p)} onOpen={onOpen} />
          <Rivales guid={player.guid} bueno={false} titulo="Quién lo ha matado más veces" vacio="Nadie lo ha matado en una muerte válida."
            cargar={(p) => endpoints.killRivals(player.guid, 'deaths', p)} onOpen={onOpen} />
        </>
      )}
    </>
  );
}

function Arenas({ perfil }: { perfil: PvpProfile }) {
  if (perfil.arenas.length === 0) return <p className="texto-meta">No pertenece a ningún equipo de arena.</p>;
  return (
    <section className="rivales" aria-label="Equipos de arena">
      <h3 className="rivales-titulo">Equipos de arena</h3>
      <ul className="arena-miembros">
        {perfil.arenas.map((t) => {
          const yo = t.members.find((m) => m.guid === perfil.player.guid);
          return (
            <li key={t.id}>
              <Estandarte team={t} className="estandarte-chico" />
              <div className="arena-miembro-datos">
                <span className="arena-miembro-nombre">{t.name}</span>
                <span className="texto-meta ranking-sub">
                  {modo(t.type)} · {t.position ? <>Puesto <span className="puesto num">#{t.position}</span></> : 'Sin partidos esta temporada'} · Rating del equipo <span className="num">{t.rating}</span>
                </span>
                <span className="texto-meta ranking-sub">
                  {t.members.map((m, i) => (
                    <span key={m.guid}>{i > 0 && ', '}<span style={{ color: colorClase(m.class) }}>{m.name}</span></span>
                  ))}
                </span>
              </div>
              {yo && (
                <dl className="arena-miembro-cifras">
                  <div><dt>Rating</dt><dd className="num">{yo.personalRating}</dd></div>
                  <div><dt title={AYUDA_RATING_REAL}>Rating real</dt><dd className="num">{yo.mmr ?? '—'}</dd></div>
                </dl>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
