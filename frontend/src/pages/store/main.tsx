import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { LuMail, LuPackageOpen, LuSearch, LuStar, LuUserRound } from 'react-icons/lu';
import { endpoints, mensajeDe, type Item, type ServiceCharacter } from '../../lib/api';
import { useAsync, useDebounced, useMedia, useQueryParam } from '../../lib/hooks';
import { colorClase, estrellas, n, nombreClase, nombreRaza } from '../../lib/wow';
import { AppPage, mount, useSession } from '../../shell/shell';
import { Aviso, Giro, Pasos, Ranura, RetratoPersonaje, Sheet, Tokens, Vacio, Valoracion, useToast } from '../../ui/ui';
import { Marco } from '../../ui/ambiente';
import './store.css';

const ORDENES = {
  nombre: { label: 'Nombre', fn: (a: Item, b: Item) => a.name.localeCompare(b.name, 'es') },
  barato: { label: 'Precio: menor a mayor', fn: (a: Item, b: Item) => a.token_cost - b.token_cost },
  caro: { label: 'Precio: mayor a menor', fn: (a: Item, b: Item) => b.token_cost - a.token_cost },
  vendidos: { label: 'Más comprados', fn: (a: Item, b: Item) => (b.times || 0) - (a.times || 0) },
  valorados: { label: 'Mejor valorados', fn: (a: Item, b: Item) => (Number(b.stars) || 0) - (Number(a.stars) || 0) },
} as const;
type Orden = keyof typeof ORDENES;

function normalizar(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function Tienda() {
  const items = useAsync(endpoints.items);
  const [categoria, setCategoria] = useQueryParam('categoria');
  const [orden, setOrden] = useQueryParam('orden', 'nombre');
  const [busqueda, setBusqueda] = useState('');
  const q = useDebounced(busqueda);
  const [abierto, setAbierto] = useState<Item | null>(null);

  const categorias = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const it of items.data ?? []) {
      const c = it.category || 'Otros';
      cuenta.set(c, (cuenta.get(c) || 0) + 1);
    }
    return [...cuenta.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }, [items.data]);

  const visibles = useMemo(() => {
    const term = normalizar(q.trim());
    const fn = ORDENES[(orden as Orden) in ORDENES ? (orden as Orden) : 'nombre'].fn;
    return (items.data ?? [])
      .filter((it) => !categoria || (it.category || 'Otros') === categoria)
      .filter((it) => !term || normalizar(it.name).includes(term) || String(it.entry) === term)
      .sort(fn);
  }, [items.data, categoria, q, orden]);

  // Si la categoría de la URL ya no existe, volvemos a "Todas".
  useEffect(() => {
    if (items.data && categoria && !categorias.some(([c]) => c === categoria)) setCategoria('');
  }, [items.data, categoria, categorias, setCategoria]);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1 className="titulo-pagina">Tienda</h1>
          <p className="texto-guia">Cada objeto llega por correo al buzón del personaje que elijas, aunque esté conectado.</p>
        </div>
      </div>

      <div className="tienda">
        <aside className="categorias-marco" aria-label="Categorías">
          <Marco className="categorias">
          <h2 className="categorias-titulo">Categorías</h2>
          <button type="button" className="categoria" aria-pressed={!categoria} onClick={() => setCategoria('')}>
            <span>Todas</span>
            <span className="num">{items.data?.length ?? ''}</span>
          </button>
          {categorias.map(([c, total]) => (
            <button key={c} type="button" className="categoria" aria-pressed={categoria === c} onClick={() => setCategoria(c)}>
              <span>{c}</span>
              <span className="num">{total}</span>
            </button>
          ))}
          </Marco>
        </aside>

        <section aria-labelledby="resultados" className="tienda-lista">
          <div className="barra">
            <div className="entrada-con-icono barra-busqueda">
              <LuSearch aria-hidden="true" />
              <input
                className="entrada"
                type="search"
                placeholder="Buscar por nombre o ID"
                aria-label="Buscar objetos"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
              />
            </div>
            <label className="barra-orden">
              <span className="sr-only">Ordenar por</span>
              <select className="entrada" value={orden} onChange={(e) => setOrden(e.target.value)}>
                {Object.entries(ORDENES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </label>
          </div>

          <p id="resultados" className="texto-meta resultados" aria-live="polite">
            {items.loading ? 'Cargando objetos…' : `${n(visibles.length)} ${visibles.length === 1 ? 'objeto' : 'objetos'}${categoria ? ` en ${categoria}` : ''}`}
          </p>

          {items.error ? (
            <Aviso kind="error">
              No pudimos cargar la tienda. {items.error.message}{' '}
              <button type="button" className="btn btn-secundario btn-chico" onClick={items.reload}>Reintentar</button>
            </Aviso>
          ) : items.loading ? (
            <div className="rejilla" aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => <div key={i} className="esqueleto" style={{ height: 92 }} />)}
            </div>
          ) : visibles.length === 0 ? (
            <Vacio icon={<LuPackageOpen />} title={q ? `Nada coincide con “${q}”` : 'No hay objetos en esta categoría'}>
              {(q || categoria) && (
                <button type="button" className="btn btn-secundario btn-chico" onClick={() => { setBusqueda(''); setCategoria(''); }}>
                  Ver todos los objetos
                </button>
              )}
            </Vacio>
          ) : (
            <Rejilla items={visibles} onOpen={setAbierto} />
          )}
        </section>
      </div>

      <Detalle item={abierto} onClose={() => setAbierto(null)} onBought={items.reload} />
    </>
  );
}

/* ------------------------------ Rejilla + tooltip ------------------------------ */

function Rejilla({ items, onOpen }: { items: Item[]; onOpen: (i: Item) => void }) {
  const puntero = useMedia('(hover: hover) and (pointer: fine)');
  const [tip, setTip] = useState<{ src: string; x: number; y: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const entrar = (it: Item, e: PointerEvent<HTMLButtonElement>) => {
    if (!puntero || !it.tooltip_image) return;
    const { clientX: x, clientY: y } = e;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setTip({ src: `/tooltips/${it.tooltip_image}`, x, y }), 180);
  };
  const salir = () => { window.clearTimeout(timer.current); setTip(null); };

  useEffect(() => {
    window.addEventListener('scroll', salir, { passive: true });
    return () => window.removeEventListener('scroll', salir);
  }, []);

  return (
    <>
      <ul className="rejilla">
        {items.map((it) => {
          const valor = estrellas(it.stars);
          return (
            <li key={it.entry}>
              <button
                type="button"
                className="vitrina"
                onClick={() => { salir(); onOpen(it); }}
                onPointerEnter={(e) => entrar(it, e)}
                onPointerMove={(e) => tip && setTip({ ...tip, x: e.clientX, y: e.clientY })}
                onPointerLeave={salir}
              >
                <span className="vitrina-escena" aria-hidden="true">
                  <span className="vitrina-aura" />
                  <span className="vitrina-pedestal" />
                  <span className="vitrina-chispas">
                    <i /><i /><i /><i /><i /><i />
                  </span>
                  <span className="vitrina-icono"><Ranura src={it.icon_url} size={64} /></span>
                </span>
                <span className="vitrina-nombre">{it.name}</span>
                <span className="vitrina-pie">
                  <Tokens value={it.token_cost} />
                  {valor && (
                    <span className="objeto-valor" aria-label={`Valoración ${valor} de 10`}>
                      <LuStar aria-hidden="true" /> {valor}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {tip && <TooltipFlotante {...tip} />}
    </>
  );
}

function TooltipFlotante({ src, x, y }: { src: string; x: number; y: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x + 18, top: y + 18 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = x + 18, top = y + 18;
    if (left + w > innerWidth - 12) left = Math.max(12, x - w - 18);
    if (top + h > innerHeight - 12) top = Math.max(12, innerHeight - h - 12);
    setPos({ left, top });
  }, [x, y]);
  return (
    <div ref={ref} className="tooltip-flotante" style={pos} aria-hidden="true">
      <img src={src} alt="" onLoad={() => ref.current && setPos((p) => ({ ...p }))} />
    </div>
  );
}

/* ---------------------------------- Detalle ---------------------------------- */

type Paso = 0 | 1 | 2 | 3; // personaje, valoración, confirmar, listo

function Detalle({ item, onClose, onBought }: { item: Item | null; onClose: () => void; onBought: () => void }) {
  const { tokens, setTokens } = useSession();
  const toast = useToast();
  // /api/services/characters devuelve los mismos personajes con género y estado de conexión.
  const personajes = useAsync(endpoints.serviceCharacters);
  const [paso, setPaso] = useState<Paso>(0);
  const [pj, setPj] = useState<ServiceCharacter | null>(null);
  const [nota, setNota] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [saldoPrevio, setSaldoPrevio] = useState<number | null>(null);
  const [resultado, setResultado] = useState<{ newBalance: number; averageRating: string; message?: string; uncertain?: boolean } | null>(null);
  const [verTooltip, setVerTooltip] = useState(true);

  useEffect(() => {
    if (item) { setPaso(0); setNota(0); setError(''); setResultado(null); setVerTooltip(true); setSaldoPrevio(null); }
  }, [item]);
  useEffect(() => {
    if (personajes.data?.length === 1) setPj(personajes.data[0]);
  }, [personajes.data]);

  if (!item) return <Sheet open={false} onClose={onClose} header={null} label="">{null}</Sheet>;

  const saldo = saldoPrevio ?? tokens ?? 0;
  const falta = tokens !== null ? Math.max(0, item.token_cost - tokens) : 0;
  const valor = estrellas(item.stars);

  async function continuar() {
    if (!item || !pj) return;
    setError('');
    setCargando(true);
    try {
      const v = await endpoints.validateItem(pj.guid, item.entry, pj.name);
      setSaldoPrevio(Number(v.currentTokens));
      setPaso(1);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setCargando(false);
    }
  }

  async function comprar() {
    if (!item || !pj || !nota) return;
    setError('');
    setCargando(true);
    try {
      const r = await endpoints.confirmItem(pj.guid, item.entry, pj.name, nota);
      setResultado(r);
      setTokens(Number(r.newBalance));
      setPaso(3);
      toast(r.uncertain
        ? { kind: 'error', title: 'No pudimos confirmar el envío', detail: r.message }
        : { kind: 'ok', title: `${item.name} va camino al buzón de ${pj.name}` });
      onBought();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setCargando(false);
    }
  }

  const header = (
    <div className="detalle-cabeza">
      <span className="detalle-icono"><Ranura src={item.icon_url} size={60} /></span>
      <div>
        <h2 className="titulo-seccion">{item.name}</h2>
        <p className="texto-meta">{item.category || 'Sin categoría'}</p>
      </div>
    </div>
  );

  let cuerpo: ReactNode;
  let pie: ReactNode;

  if (paso === 3 && resultado && pj) {
    cuerpo = (
      <div className="listo">
        <span className="listo-icono"><LuMail aria-hidden="true" /></span>
        <h3 className="titulo-seccion">{resultado.uncertain ? 'Compra en revisión' : `Enviado a ${pj.name}`}</h3>
        <p className="texto-guia">{resultado.uncertain ? resultado.message : 'Abre el buzón de tu personaje en el juego para recogerlo.'}</p>
        <dl className="datos" style={{ width: '100%' }}>
          <dt>Pagaste</dt><dd><Tokens value={item.token_cost} /></dd>
          <dt>Tu saldo ahora</dt><dd><Tokens value={resultado.newBalance} /></dd>
          <dt>Valoración media del objeto</dt><dd className="num">{Number(resultado.averageRating).toLocaleString('es', { maximumFractionDigits: 1 })} / 10</dd>
        </dl>
      </div>
    );
    pie = <button type="button" className="btn btn-secundario btn-bloque" onClick={onClose}>Seguir comprando</button>;
  } else {
    cuerpo = (
      <>
        {paso === 0 && (
          <>
            {item.tooltip_image && verTooltip && (
              <figure className="tooltip-marco">
                <img src={`/tooltips/${item.tooltip_image}`} alt={`Estadísticas de ${item.name}`} onError={() => setVerTooltip(false)} />
              </figure>
            )}
            <dl className="datos">
              <dt>Precio</dt><dd><Tokens value={item.token_cost} /></dd>
              <dt>Comprado</dt><dd className="num">{n(item.times || 0)} {item.times === 1 ? 'vez' : 'veces'}</dd>
              <dt>Valoración</dt>
              <dd className="num">{valor ? `${valor} / 10 (${n(item.total_ratings)})` : 'Sin valoraciones aún'}</dd>
            </dl>
          </>
        )}

        <section className="compra" aria-label="Comprar">
          <Pasos steps={['Personaje', 'Valoración', 'Confirmar']} current={paso} />

          {paso === 0 && (
            <>
              <h3 className="titulo-bloque">¿Quién lo recibe?</h3>
              {personajes.loading ? (
                <Giro label="Buscando tus personajes" />
              ) : personajes.error ? (
                <Aviso kind="error">No pudimos cargar tus personajes. {personajes.error.message}</Aviso>
              ) : !personajes.data?.length ? (
                <Vacio icon={<LuUserRound />} title="No tienes personajes">
                  <p>Crea un personaje en el juego y vuelve: el objeto se envía a su buzón.</p>
                </Vacio>
              ) : (
                <div className="opciones" role="radiogroup" aria-label="Personaje que recibe el objeto">
                  {personajes.data.map((c) => (
                    <button key={c.guid} type="button" role="radio" aria-checked={pj?.guid === c.guid} className="opcion" onClick={() => setPj(c)}>
                      <span className="opcion-marca" aria-hidden="true" />
                      <RetratoPersonaje raza={c.race} genero={c.gender} />
                      <span className="opcion-texto">
                        <strong style={{ color: colorClase(c.class) }}>{c.name}</strong>
                        <span>{nombreRaza(c.race, c.gender)} {nombreClase(c.class, c.gender).toLowerCase()}, nivel {c.level}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {falta > 0 && <Aviso kind="atencion">Te faltan {n(falta)} tokens para este objeto.</Aviso>}
            </>
          )}

          {paso === 1 && (
            <>
              <h3 className="titulo-bloque">¿Qué te parece {item.name}?</h3>
              <p className="texto-guia">Tu valoración se suma a la media que ven los demás jugadores.</p>
              <Valoracion value={nota} onChange={setNota} />
            </>
          )}

          {paso === 2 && pj && (
            <>
              <h3 className="titulo-bloque">Revisa tu compra</h3>
              <dl className="datos">
                <dt>Objeto</dt><dd>{item.name}</dd>
                <dt>Lo recibe</dt><dd style={{ color: colorClase(pj.class) }}>{pj.name}</dd>
                <dt>Tu valoración</dt><dd className="num">{nota} / 10</dd>
                <dt>Saldo actual</dt><dd><Tokens value={saldo} /></dd>
                <dt>Precio</dt><dd><Tokens value={item.token_cost} /></dd>
                <dt className="total">Saldo después</dt><dd className="total"><Tokens value={saldo - item.token_cost} /></dd>
              </dl>
            </>
          )}

          {error && <Aviso kind="error">{error}</Aviso>}
        </section>
      </>
    );

    pie = (
      <div className="pie-acciones">
        {paso > 0 && (
          <button type="button" className="btn btn-secundario" onClick={() => { setError(''); setPaso((paso - 1) as Paso); }} disabled={cargando}>
            Atrás
          </button>
        )}
        {paso === 0 && (
          <button type="button" className="btn btn-primario" onClick={continuar} disabled={!pj || cargando || falta > 0 || !personajes.data?.length}>
            {cargando ? <Giro label="Comprobando" /> : 'Continuar'}
          </button>
        )}
        {paso === 1 && (
          <button type="button" className="btn btn-primario" onClick={() => setPaso(2)} disabled={!nota}>
            Revisar compra
          </button>
        )}
        {paso === 2 && (
          <button type="button" className="btn btn-primario" onClick={comprar} disabled={cargando}>
            {cargando ? <Giro label="Comprando" /> : <>Comprar por {n(item.token_cost)} tokens</>}
          </button>
        )}
      </div>
    );
  }

  return (
    <Sheet open={!!item} onClose={onClose} header={header} label={`Detalle de ${item.name}`} footer={pie} locked={cargando}>
      {cuerpo}
    </Sheet>
  );
}

mount(
  <AppPage section="tienda">
    <Tienda />
  </AppPage>,
);
