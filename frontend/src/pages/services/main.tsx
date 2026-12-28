import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { IconType } from 'react-icons';
import {
  LuChevronRight, LuChevronsUp, LuCircleCheck, LuCoins, LuDna, LuFlag, LuHammer, LuLifeBuoy, LuPalette, LuRocket, LuSignature, LuSparkles, LuUserRound,
} from 'react-icons/lu';
import { endpoints, mensajeDe, type Service, type ServiceCharacter } from '../../lib/api';
import { useAsync, useQueryParam } from '../../lib/hooks';
import { colorClase, n, nombreClase, nombreRaza, iconoProfesion, oro } from '../../lib/wow';
import { AppPage, mount, useSession } from '../../shell/shell';
import { Aviso, Giro, RetratoPersonaje, Sheet, Tokens, Vacio, useToast } from '../../ui/ui';
import './services.css';

// Cada tipo de servicio lleva un color de calidad del juego para reconocerlo de un vistazo.
const TIPOS: Record<string, { icon: IconType; label: string; q: string }> = {
  level_up: { icon: LuChevronsUp, label: 'Nivel', q: 'epico' },
  gold: { icon: LuCoins, label: 'Oro', q: 'oro' },
  xp_boost: { icon: LuRocket, label: 'Experiencia', q: 'raro' },
  rename: { icon: LuSignature, label: 'Nombre', q: 'poco' },
  customize: { icon: LuPalette, label: 'Apariencia', q: 'raro' },
  faction_change: { icon: LuFlag, label: 'Facción', q: 'legend' },
  race_change: { icon: LuDna, label: 'Raza', q: 'epico' },
  unstuck: { icon: LuLifeBuoy, label: 'Desatascar', q: 'poco' },
  spell: { icon: LuHammer, label: 'Profesión', q: 'raro' },
};
const tipo = (t: string) => TIPOS[t] ?? { icon: LuSparkles, label: 'Servicio', q: 'raro' };

/** Motivo por el que un personaje no puede recibir el servicio (o null si puede). El backend vuelve a validarlo. */
function bloqueo(s: Service, c: ServiceCharacter): string | null {
  if (s.service_type === 'xp_boost' && c.online === 1) return 'Desconéctalo del juego primero';
  if (s.service_type === 'level_up' && c.level >= 80) return 'Ya es nivel 80';
  if (s.required_level && c.level < s.required_level) return `Requiere nivel ${s.required_level}`;
  if (s.max_level && c.level > s.max_level) return `Solo hasta nivel ${s.max_level}`;
  return null;
}

function condiciones(s: Service): string[] {
  const out: string[] = [];
  if (s.required_level) out.push(`Para personajes desde nivel ${s.required_level}.`);
  if (s.max_level) out.push(`Para personajes hasta nivel ${s.max_level}.`);
  if (s.service_type === 'xp_boost') out.push('El personaje debe estar desconectado al comprarlo.');
  if (['rename', 'customize', 'faction_change', 'race_change'].includes(s.service_type) || s.at_login_flag)
    out.push('El cambio se aplica la próxima vez que entres al juego con ese personaje.');
  if (s.service_type === 'gold') out.push('El oro llega al buzón del personaje.');
  if (s.service_type === 'spell') {
    out.push('Un personaje puede tener como máximo 2 profesiones principales. Las compras pendientes de entrega también cuentan.');
    out.push('Cocina, Primeros auxilios y Pesca son secundarias: no cuentan para ese límite y tienen su propio precio.');
  }
  return out;
}

/** Icono de la profesión. alt vacío: el nombre ya aparece escrito al lado. */
function IconoProfesion({ clave }: { clave: string }) {
  const src = iconoProfesion(clave);
  return src ? <img className="opcion-profesion-icono" src={src} alt="" width={40} height={40} decoding="async" /> : null;
}

function Servicios() {
  const servicios = useAsync(endpoints.services);
  const [categoria, setCategoria] = useQueryParam('categoria');
  const [abierto, setAbierto] = useState<Service | null>(null);

  const categorias = useMemo(
    () => [...new Set((servicios.data ?? []).map((s) => s.category || 'Otros'))].sort((a, b) => a.localeCompare(b, 'es')),
    [servicios.data],
  );
  const visibles = (servicios.data ?? []).filter((s) => !categoria || (s.category || 'Otros') === categoria);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1 className="titulo-pagina">Servicios</h1>
          <p className="texto-guia">Cambios que se aplican directamente a uno de tus personajes.</p>
        </div>
      </div>

      {categorias.length > 1 && (
        <div className="filtros" role="group" aria-label="Filtrar por categoría">
          <button type="button" aria-pressed={!categoria} onClick={() => setCategoria('')}>Todos</button>
          {categorias.map((c) => (
            <button key={c} type="button" aria-pressed={categoria === c} onClick={() => setCategoria(c)}>{c}</button>
          ))}
        </div>
      )}

      {servicios.error ? (
        <Aviso kind="error">
          No pudimos cargar los servicios. {servicios.error.message}{' '}
          <button type="button" className="btn btn-secundario btn-chico" onClick={servicios.reload}>Reintentar</button>
        </Aviso>
      ) : servicios.loading ? (
        <div className="servicios" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="esqueleto" style={{ height: 84 }} />)}
        </div>
      ) : visibles.length === 0 ? (
        <Vacio icon={<LuSparkles />} title="No hay servicios disponibles por ahora" />
      ) : (
        <ul className="servicios">
          {visibles.map((s) => {
            const t = tipo(s.service_type);
            return (
              <li key={s.id}>
                <button type="button" className="servicio" data-q={t.q} onClick={() => setAbierto(s)}>
                  <span className="servicio-icono" aria-hidden="true"><t.icon /></span>
                  <span className="servicio-texto">
                    <span className="servicio-nombre q-texto">{s.name}</span>
                    {s.description && <span className="servicio-desc">{s.description}</span>}
                  </span>
                  <Tokens value={s.token_cost} />
                  <LuChevronRight className="servicio-flecha" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Detalle servicio={abierto} onClose={() => setAbierto(null)} onDone={servicios.reload} />
    </>
  );
}

function Detalle({ servicio, onClose, onDone }: { servicio: Service | null; onClose: () => void; onDone: () => void }) {
  const { tokens, setTokens } = useSession();
  const toast = useToast();
  const personajes = useAsync(endpoints.serviceCharacters);
  const [pj, setPj] = useState<ServiceCharacter | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState<{ message?: string; newBalance: number; serviceCost?: number; pending?: boolean; uncertain?: boolean } | null>(null);

  // "Comprar profesión": el jugador elige la profesión y el backend revisa al momento si ese personaje puede comprarla.
  const esProfesion = servicio?.service_type === 'spell';
  const profesiones = useAsync(endpoints.professions);
  const [prof, setProf] = useState('');
  const [revision, setRevision] = useState<{ cargando: boolean; motivo: string }>({ cargando: false, motivo: '' });

  useEffect(() => {
    if (servicio) { setPj(null); setProf(''); setError(''); setHecho(null); personajes.reload(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [servicio]);

  useEffect(() => {
    if (!servicio || servicio.service_type !== 'spell' || !pj || !prof) {
      setRevision({ cargando: false, motivo: '' });
      return;
    }
    let vivo = true;
    setRevision({ cargando: true, motivo: '' });
    endpoints.validateService(pj.guid, servicio.id, prof)
      .then(() => { if (vivo) setRevision({ cargando: false, motivo: '' }); })
      .catch((e) => { if (vivo) setRevision({ cargando: false, motivo: mensajeDe(e) }); });
    return () => { vivo = false; };
  }, [servicio, pj, prof]);

  if (!servicio) return <Sheet open={false} onClose={onClose} header={null} label="">{null}</Sheet>;
  const t = tipo(servicio.service_type);
  const notas = condiciones(servicio);
  const profElegida = profesiones.data?.find((p) => p.key === prof);
  const nombreProf = profElegida?.name ?? '';
  // Precio: el de la profesión elegida si tiene uno propio (secundarias); si no, el del servicio
  const precioBase = servicio.token_cost;
  const costo = esProfesion && profElegida && profElegida.tokenCost !== null ? profElegida.tokenCost : precioBase;
  const falta = tokens !== null ? Math.max(0, costo - tokens) : 0;

  async function aplicar() {
    if (!servicio || !pj) return;
    if (esProfesion && !prof) return;
    setError('');
    setCargando(true);
    try {
      await endpoints.validateService(pj.guid, servicio.id, esProfesion ? prof : undefined);
      const r = await endpoints.purchaseService(pj.guid, servicio.id, pj.name, esProfesion ? prof : undefined);
      setHecho(r);
      setTokens(Number(r.newBalance));
      toast({ kind: 'ok', title: esProfesion ? `${nombreProf || servicio.name} comprada para ${pj.name}` : `${servicio.name} aplicado a ${pj.name}` });
      onDone();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setCargando(false);
    }
  }

  const header = (
    <div className="detalle-cabeza" data-q={t.q}>
      <span className="servicio-icono grande" aria-hidden="true"><t.icon /></span>
      <div>
        <h2 className="titulo-seccion q-texto">{servicio.name}</h2>
        <p className="texto-meta">{servicio.category || t.label}</p>
      </div>
    </div>
  );

  if (hecho && pj) {
    return (
      <Sheet open onClose={onClose} header={header} label={servicio.name} footer={<button type="button" className="btn btn-secundario btn-bloque" onClick={onClose}>Listo</button>}>
        <div className="listo">
          <span className="listo-icono"><LuCircleCheck aria-hidden="true" /></span>
          <h3 className="titulo-seccion">{hecho.uncertain ? 'Compra en revisión' : hecho.pending ? `Compra registrada para ${pj.name}` : esProfesion ? `${nombreProf} entregada a ${pj.name}` : `Aplicado a ${pj.name}`}</h3>
          {hecho.message && hecho.message !== 'Servicio aplicado exitosamente' && <p className="texto-guia">{hecho.message}</p>}
          <dl className="datos" style={{ width: '100%' }}>
            <dt>Pagaste</dt><dd><Tokens value={hecho.serviceCost ?? costo} /></dd>
            <dt>Tu saldo ahora</dt><dd><Tokens value={hecho.newBalance} /></dd>
          </dl>
        </div>
      </Sheet>
    );
  }

  const motivoPj = pj ? bloqueo(servicio, pj) : null;
  const faltaProf = esProfesion && (!prof || revision.cargando || !!revision.motivo);

  let textoBoton: ReactNode;
  if (cargando) textoBoton = <Giro label={esProfesion ? 'Comprando' : 'Aplicando'} />;
  else if (esProfesion && !prof) textoBoton = 'Elige una profesión';
  else if (!pj) textoBoton = 'Elige un personaje';
  else if (esProfesion && revision.cargando) textoBoton = <Giro label="Revisando" />;
  else if (esProfesion) textoBoton = <>Comprar {nombreProf} para {pj.name} por {n(costo)} tokens</>;
  else textoBoton = <>Aplicar a {pj.name} por {n(costo)} tokens</>;

  return (
    <Sheet
      open
      onClose={onClose}
      header={header}
      label={servicio.name}
      locked={cargando}
      footer={
        <>
          {esProfesion && revision.motivo && <Aviso kind="atencion">{revision.motivo}</Aviso>}
          {error && <Aviso kind="error">{error}</Aviso>}
          <button type="button" className="btn btn-primario btn-bloque" onClick={aplicar} disabled={!pj || !!motivoPj || faltaProf || cargando || falta > 0}>
            {textoBoton}
          </button>
        </>
      }
    >
      {servicio.description && <p className="servicio-descripcion">{servicio.description}</p>}
      {notas.length > 0 && (
        <ul className="condiciones">
          {notas.map((x) => <li key={x}>{x}</li>)}
        </ul>
      )}
      <dl className="datos">
        <dt>Precio</dt><dd><Tokens value={costo} /></dd>
        <dt>Tu saldo</dt><dd>{tokens === null ? '…' : <Tokens value={tokens} />}</dd>
      </dl>
      {falta > 0 && <Aviso kind="atencion">Te faltan {n(falta)} tokens para este servicio.</Aviso>}

      {esProfesion && (
        <section className="compra" aria-label="Elegir profesión">
          <h3 className="titulo-bloque">¿Qué profesión?</h3>
          {profesiones.loading && !profesiones.data ? (
            <Giro label="Cargando profesiones" />
          ) : profesiones.error ? (
            <Aviso kind="error">No pudimos cargar las profesiones. {profesiones.error.message}</Aviso>
          ) : (
            <div className="opciones opciones-profesion" role="radiogroup" aria-label="Profesión">
              {(profesiones.data ?? []).map((p) => (
                <button key={p.key} type="button" role="radio" aria-checked={prof === p.key} className="opcion" onClick={() => setProf(p.key)}>
                  <span className="opcion-marca" aria-hidden="true" />
                  <IconoProfesion clave={p.key} />
                  <span className="opcion-texto"><strong>{p.name}</strong><span className="texto-meta">{p.secondary ? 'Secundaria · ' : ''}{n(p.tokenCost ?? precioBase)} tokens</span></span>
                </button>
              ))}
            </div>
          )}
          {profElegida && (
            <p className="texto-guia">
              {profElegida.automatic
                ? `${profElegida.name} se entrega al instante. El personaje debe estar desconectado del juego al comprarla.`
                : `Un GM te entregará ${profElegida.name} en el juego. Hasta entonces, la compra queda pendiente en Mi cuenta.`}
            </p>
          )}
        </section>
      )}

      <section className="compra" aria-label="Elegir personaje">
        <h3 className="titulo-bloque">¿A qué personaje?</h3>
        {personajes.loading && !personajes.data ? (
          <Giro label="Buscando tus personajes" />
        ) : personajes.error ? (
          <Aviso kind="error">No pudimos cargar tus personajes. {personajes.error.message}</Aviso>
        ) : !personajes.data?.length ? (
          <Vacio icon={<LuUserRound />} title="No tienes personajes">
            <p>Crea un personaje en el juego y vuelve para aplicarle servicios.</p>
          </Vacio>
        ) : (
          <div className="opciones" role="radiogroup" aria-label="Personaje">
            {personajes.data.map((c) => {
              const motivo = bloqueo(servicio, c);
              return (
                <button key={c.guid} type="button" role="radio" aria-checked={pj?.guid === c.guid} className="opcion" disabled={!!motivo} onClick={() => setPj(c)}>
                  <span className="opcion-marca" aria-hidden="true" />
                  <RetratoPersonaje raza={c.race} genero={c.gender} />
                  <span className="opcion-texto">
                    <strong style={{ color: colorClase(c.class) }}>{c.name}</strong>
                    <span>{motivo ?? `${nombreRaza(c.race, c.gender)} ${nombreClase(c.class, c.gender).toLowerCase()}, nivel ${c.level}`}</span>
                  </span>
                  <span className="opcion-lado">
                    <span className={'punto' + (c.online === 1 ? ' en-linea' : '')}>{c.online === 1 ? 'En el juego' : 'Desconectado'}</span>
                    <span className="num">{oro(c.money)} de oro</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </Sheet>
  );
}

mount(
  <AppPage section="servicios">
    <Servicios />
  </AppPage>,
);
