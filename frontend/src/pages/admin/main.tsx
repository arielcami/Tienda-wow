import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { LuBan, LuCheck, LuHammer, LuImagePlus, LuPackageOpen, LuPencil, LuPlus, LuRotateCcw, LuSearch, LuStar, LuTrash2, LuUndo2 } from 'react-icons/lu';
import { endpoints, mensajeDe, type Item, type ProfessionPurchase, type ProfessionPurchaseStatus } from '../../lib/api';
import { useAsync, useDebounced, useQueryParam } from '../../lib/hooks';
import { estrellas, n } from '../../lib/wow';
import { AppPage, mount } from '../../shell/shell';
import { Aviso, Giro, Ranura, Sheet, Tokens, Vacio, useConfirm, useToast } from '../../ui/ui';
import { PestanasAdmin, type SeccionAdmin } from './pestanas';
import { TokensCuentas } from './tokens';
import './admin.css';

// Debe coincidir con las categorías que ya usaba el panel anterior.
const CATEGORIAS = [
  'Hacha', 'Hacha de dos manos', 'Espada', 'Espada de dos manos', 'Maza', 'Maza de dos manos', 'Arma de asta', 'Bastón', 'Daga',
  'Arma de puño', 'Arco', 'Ballesta', 'Arma arrojadiza', 'Varita', 'Sostén en mano izquierda', 'Arma de fuego', 'Tótem', 'Tratado',
  'Sigilo', 'Ídolo', 'Camisa', 'Armadura de tela', 'Armadura de cuero', 'Armadura de malla', 'Armadura de placas', 'Escudo', 'Anillo',
  'Cuello', 'Abalorio', 'Capa', 'Tabardo', 'Bolsa', 'Gema', 'Encantamiento', 'Montura', 'Mascota', 'Consumible', 'Receta',
];

const activo = (it: Item) => Number(it.estado) === 1;

/** Tres vistas: objetos de la tienda, compras de profesiones que un GM debe entregar y tokens de las cuentas.
 *  Solicitudes (contraseñas olvidadas) es una página aparte: /admin/solicitudes. */
function Admin() {
  const [vista, setVista] = useQueryParam('vista');
  const actual = vista === 'profesiones' || vista === 'tokens' ? vista : 'objetos';
  function ir(s: SeccionAdmin) {
    if (s === 'solicitudes') location.href = '/admin/solicitudes';
    else setVista(s === 'objetos' ? '' : s);
  }
  return (
    <>
      <PestanasAdmin actual={actual} onIr={ir} />
      {actual === 'profesiones' ? <Profesiones /> : actual === 'tokens' ? <TokensCuentas /> : <Objetos />}
    </>
  );
}

function Objetos() {
  const items = useAsync(endpoints.admin.items);
  const toast = useToast();
  const confirm = useConfirm();
  const [busqueda, setBusqueda] = useState('');
  const q = useDebounced(busqueda);
  const [estado, setEstado] = useState<'todos' | 'activos' | 'inactivos'>('todos');
  const [editando, setEditando] = useState<Item | 'nuevo' | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);

  const lista = items.data ?? [];
  const resumen = useMemo(() => ({
    total: lista.length,
    activos: lista.filter(activo).length,
    categorias: new Set(lista.map((i) => i.category).filter(Boolean)).size,
    ventas: lista.reduce((s, i) => s + (i.times || 0), 0),
    recaudado: lista.reduce((s, i) => s + i.token_cost * (i.times || 0), 0),
  }), [lista]);

  const visibles = lista
    .filter((i) => estado === 'todos' || (estado === 'activos') === activo(i))
    .filter((i) => {
      const t = q.trim().toLowerCase();
      return !t || i.name.toLowerCase().includes(t) || String(i.entry).includes(t) || (i.category || '').toLowerCase().includes(t);
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

  async function cambiarEstado(it: Item) {
    const desactivar = activo(it);
    if (desactivar) {
      const ok = await confirm({
        title: `¿Desactivar ${it.name}?`,
        body: 'Deja de aparecer en la tienda. Puedes volver a activarlo cuando quieras.',
        confirm: 'Desactivar',
        danger: true,
      });
      if (!ok) return;
    }
    setOcupado(it.entry);
    try {
      if (desactivar) await endpoints.admin.deactivate(it.entry);
      else await endpoints.admin.reactivate(it.entry);
      toast({ kind: 'ok', title: desactivar ? `${it.name} desactivado` : `${it.name} activado` });
      await items.reload();
    } catch (e) {
      toast({ kind: 'error', title: 'No se pudo cambiar el estado', detail: mensajeDe(e) });
    } finally {
      setOcupado(null);
    }
  }

  return (
    <>
      <div className="encabezado">
        <div>
          <h1 className="titulo-pagina">Administración</h1>
          <p className="texto-guia">Objetos de la tienda: precios, categorías, imágenes y disponibilidad.</p>
        </div>
        <button type="button" className="btn btn-primario" onClick={() => setEditando('nuevo')}>
          <LuPlus aria-hidden="true" /> Nuevo objeto
        </button>
      </div>

      <dl className="resumen">
        <div><dt>Objetos activos</dt><dd className="num">{items.loading ? '…' : `${n(resumen.activos)} de ${n(resumen.total)}`}</dd></div>
        <div><dt>Categorías en uso</dt><dd className="num">{items.loading ? '…' : n(resumen.categorias)}</dd></div>
        <div><dt>Compras realizadas</dt><dd className="num">{items.loading ? '…' : n(resumen.ventas)}</dd></div>
        <div><dt>Tokens recaudados (aprox.)</dt><dd>{items.loading ? '…' : <Tokens value={resumen.recaudado} />}</dd></div>
      </dl>

      <div className="barra-admin">
        <div className="entrada-con-icono" style={{ flex: 1 }}>
          <LuSearch aria-hidden="true" />
          <input className="entrada" type="search" placeholder="Buscar por nombre, ID o categoría" aria-label="Buscar objetos" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </div>
        <div className="segmentos" role="tablist" aria-label="Filtrar por estado" style={{ minWidth: '20rem' }}>
          {(['todos', 'activos', 'inactivos'] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={estado === k} onClick={() => setEstado(k)}>
              {k === 'todos' ? 'Todos' : k === 'activos' ? 'Activos' : 'Inactivos'}
            </button>
          ))}
        </div>
      </div>

      {items.error ? (
        <Aviso kind="error">No pudimos cargar los objetos. {items.error.message}</Aviso>
      ) : items.loading ? (
        <div style={{ padding: 'var(--s-7)', display: 'grid', placeItems: 'center' }}><Giro label="Cargando objetos" /></div>
      ) : visibles.length === 0 ? (
        <Vacio icon={<LuPackageOpen />} title={lista.length ? 'Ningún objeto coincide con el filtro' : 'La tienda está vacía'}>
          {!lista.length && <button type="button" className="btn btn-primario btn-chico" onClick={() => setEditando('nuevo')}>Agregar el primer objeto</button>}
        </Vacio>
      ) : (
        <div className="tabla-marco">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Objeto</th>
                <th scope="col">Categoría</th>
                <th scope="col" className="der">Precio</th>
                <th scope="col" className="der">Compras</th>
                <th scope="col">Estado</th>
                <th scope="col"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((it) => {
                const valor = estrellas(it.stars);
                return (
                  <tr key={it.entry} data-inactivo={!activo(it) || undefined}>
                    <td>
                      <div className="celda-objeto">
                        <Ranura src={it.icon_url} size={36} />
                        <div>
                          <strong>{it.name}</strong>
                          <span className="texto-meta num">ID {it.entry}{it.tooltip_image ? '' : ', sin imagen de tooltip'}</span>
                        </div>
                      </div>
                    </td>
                    <td className="texto-meta">{it.category || 'Sin categoría'}</td>
                    <td className="der"><Tokens value={it.token_cost} /></td>
                    <td className="der num">
                      {n(it.times || 0)}
                      {valor && <span className="valor-mini"><LuStar aria-hidden="true" />{valor}</span>}
                    </td>
                    <td><span className={'estado ' + (activo(it) ? 'on' : 'off')}>{activo(it) ? 'Activo' : 'Inactivo'}</span></td>
                    <td>
                      <div className="acciones">
                        <button type="button" className="btn btn-fantasma btn-chico" onClick={() => setEditando(it)}>
                          <LuPencil aria-hidden="true" /> Editar
                        </button>
                        <button type="button" className="btn btn-fantasma btn-chico" onClick={() => cambiarEstado(it)} disabled={ocupado === it.entry}>
                          {ocupado === it.entry ? <Giro /> : activo(it) ? <><LuBan aria-hidden="true" /> Desactivar</> : <><LuRotateCcw aria-hidden="true" /> Activar</>}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Editor
        item={editando}
        onClose={() => setEditando(null)}
        onSaved={async (msg) => { setEditando(null); toast({ kind: 'ok', title: msg }); await items.reload(); }}
        existe={(entry) => lista.some((i) => i.entry === entry)}
      />
    </>
  );
}

/* -------------------------- Profesiones por entregar -------------------------- */

const ESTADOS: { id: ProfessionPurchaseStatus; label: string }[] = [
  { id: 'pending', label: 'Pendientes' },
  { id: 'completed', label: 'Entregadas' },
  { id: 'cancelled', label: 'Canceladas' },
];

function fecha(v: string | null) {
  if (!v) return '';
  const d = new Date(v);
  return isNaN(+d) ? v : d.toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
}

function Profesiones() {
  const toast = useToast();
  const confirm = useConfirm();
  const [estado, setEstado] = useState<ProfessionPurchaseStatus>('pending');
  const compras = useAsync(() => endpoints.admin.professionPurchases(estado), [estado]);
  const [ocupado, setOcupado] = useState<number | null>(null);
  const lista = compras.data ?? [];

  async function entregar(c: ProfessionPurchase) {
    const ok = await confirm({
      title: `¿Marcar ${c.profession_name} como entregada?`,
      body: `Hazlo después de darle la profesión a ${c.character_name} en el juego. El jugador la verá como entregada.`,
      confirm: 'Marcar como entregada',
    });
    if (!ok) return;
    await cerrar(c, () => endpoints.admin.deliverProfession(c.id));
  }

  async function cancelar(c: ProfessionPurchase) {
    const ok = await confirm({
      title: `¿Cancelar la compra de ${c.character_name}?`,
      body: `Se devuelven ${n(c.price_paid)} tokens a la cuenta ${c.account_name} y la compra de ${c.profession_name} queda cancelada. No se puede deshacer.`,
      confirm: 'Cancelar y devolver tokens',
      cancel: 'Volver',
      danger: true,
    });
    if (!ok) return;
    await cerrar(c, () => endpoints.admin.cancelProfession(c.id));
  }

  async function cerrar(c: ProfessionPurchase, accion: () => Promise<{ message: string }>) {
    setOcupado(c.id);
    try {
      const r = await accion();
      toast({ kind: 'ok', title: r.message });
    } catch (e) {
      toast({ kind: 'error', title: 'No se pudo actualizar la compra', detail: mensajeDe(e) });
    } finally {
      setOcupado(null);
      await compras.reload();
    }
  }

  return (
    <>
      <div className="encabezado">
        <div>
          <h1 className="titulo-pagina">Profesiones por entregar</h1>
          <p className="texto-guia">Compras de "Comprar profesión". Entrégala en el juego y luego márcala aquí como entregada.</p>
        </div>
      </div>

      <div className="barra-admin">
        <div className="segmentos" role="tablist" aria-label="Filtrar por estado" style={{ minWidth: '20rem' }}>
          {ESTADOS.map((e) => (
            <button key={e.id} type="button" role="tab" aria-selected={estado === e.id} onClick={() => setEstado(e.id)}>{e.label}</button>
          ))}
        </div>
      </div>

      {compras.error ? (
        <Aviso kind="error">
          No pudimos cargar las compras. {compras.error.message}{' '}
          <button type="button" className="btn btn-secundario btn-chico" onClick={compras.reload}>Reintentar</button>
        </Aviso>
      ) : compras.loading && !compras.data ? (
        <div style={{ padding: 'var(--s-7)', display: 'grid', placeItems: 'center' }}><Giro label="Cargando compras" /></div>
      ) : lista.length === 0 ? (
        <Vacio icon={<LuHammer />} title={estado === 'pending' ? 'No hay profesiones por entregar' : estado === 'completed' ? 'Aún no hay entregas' : 'No hay compras canceladas'} />
      ) : (
        <div className="tabla-marco">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Personaje</th>
                <th scope="col">Profesión</th>
                <th scope="col">Cuenta</th>
                <th scope="col">{estado === 'pending' ? 'Comprada' : estado === 'completed' ? 'Entregada' : 'Cancelada'}</th>
                <th scope="col" className="der">Pagó</th>
                {estado === 'pending' ? <th scope="col"><span className="sr-only">Acciones</span></th> : <th scope="col">Por</th>}
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.character_name}</strong></td>
                  <td>{c.profession_name}</td>
                  <td className="texto-meta">{c.account_name}</td>
                  <td className="texto-meta num">{fecha(estado === 'pending' ? c.created_at : c.completed_at ?? c.created_at)}</td>
                  <td className="der"><Tokens value={c.price_paid} /></td>
                  {estado === 'pending' ? (
                    <td>
                      <div className="acciones">
                        {ocupado === c.id ? <Giro label="Guardando" /> : (
                          <>
                            <button type="button" className="btn btn-fantasma btn-chico" onClick={() => entregar(c)} disabled={ocupado !== null}>
                              <LuCheck aria-hidden="true" /> Entregada
                            </button>
                            <button type="button" className="btn btn-fantasma btn-chico" onClick={() => cancelar(c)} disabled={ocupado !== null}>
                              <LuUndo2 aria-hidden="true" /> Cancelar y devolver
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  ) : (
                    <td className="texto-meta">{c.handled_by ?? ''}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/* ---------------------------------- Editor ---------------------------------- */

type EditorProps = { item: Item | 'nuevo' | null; onClose: () => void; onSaved: (msg: string) => void; existe: (entry: number) => boolean };

function Editor({ item, onClose, onSaved, existe }: EditorProps) {
  const toast = useToast();
  const confirm = useConfirm();
  const original = item && item !== 'nuevo' ? item : null;
  const [entry, setEntry] = useState('');
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState('Armadura de placas');
  const [precio, setPrecio] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [imagenActual, setImagenActual] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [arrastrando, setArrastrando] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!item) return;
    setError(''); setArchivo(null); setPreview(null); setProgreso(null);
    if (original) {
      setEntry(String(original.entry)); setNombre(original.name); setCategoria(original.category || 'Armadura de placas');
      setPrecio(String(original.token_cost)); setImagenActual(original.tooltip_image ? `/tooltips/${original.tooltip_image}?t=${Date.now()}` : null);
    } else {
      setEntry(''); setNombre(''); setCategoria('Armadura de placas'); setPrecio(''); setImagenActual(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  if (!item) return <Sheet open={false} onClose={onClose} header={null} label="">{null}</Sheet>;

  const entryNum = Number(entry);
  const entryValido = /^\d+$/.test(entry) && entryNum > 0;
  const entryRepetido = entryValido && entryNum !== original?.entry && existe(entryNum);
  const precioValido = /^\d+$/.test(precio) && Number(precio) > 0;
  const valido = entryValido && !entryRepetido && nombre.trim().length > 0 && precioValido;
  const guardando = progreso !== null;

  function elegir(f: File | undefined) {
    if (!f) return;
    if (!['image/jpeg', 'image/png', 'image/bmp'].includes(f.type)) { setError('La imagen debe ser JPG, PNG o BMP.'); return; }
    if (f.size > 5 * 1024 * 1024) { setError('La imagen pesa más de 5 MB.'); return; }
    setError('');
    setArchivo(f);
    setPreview(URL.createObjectURL(f));
  }

  async function quitarImagen() {
    if (!original) return;
    const ok = await confirm({ title: '¿Quitar la imagen de tooltip?', body: 'Se borra del servidor. Puedes subir otra después.', confirm: 'Quitar imagen', danger: true });
    if (!ok) return;
    try {
      await endpoints.admin.removeTooltip(original.entry);
      setImagenActual(null);
      toast({ kind: 'ok', title: 'Imagen quitada' });
    } catch (e) {
      toast({ kind: 'error', title: 'No se pudo quitar la imagen', detail: mensajeDe(e) });
    }
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!valido) return;
    setError('');
    const fd = new FormData();
    fd.append('entry', entry);
    fd.append('name', nombre.trim());
    fd.append('category', categoria);
    fd.append('token_cost', precio);
    if (original) {
      fd.append('original_entry', String(original.entry));
      fd.append('estado', String(original.estado ?? 1));
    }
    if (archivo) fd.append('tooltipImage', archivo);
    setProgreso(0);
    try {
      const r = await endpoints.admin.save(fd, setProgreso);
      onSaved(r.message || (original ? 'Objeto actualizado' : 'Objeto creado'));
    } catch (err) {
      setError(mensajeDe(err));
      setProgreso(null);
    }
  }

  const imagen = preview ?? imagenActual;

  return (
    <Sheet
      open
      onClose={onClose}
      locked={guardando}
      label={original ? `Editar ${original.name}` : 'Nuevo objeto'}
      header={
        <div style={{ display: 'grid', gap: 2 }}>
          <h2 className="titulo-seccion">{original ? 'Editar objeto' : 'Nuevo objeto'}</h2>
          {original && <p className="texto-meta">{original.name}</p>}
        </div>
      }
      footer={
        <>
          {error && <Aviso kind="error">{error}</Aviso>}
          <div className="pie-acciones">
            <button type="button" className="btn btn-secundario" onClick={onClose} disabled={guardando}>Cancelar</button>
            <button type="submit" form="editor-objeto" className="btn btn-primario" disabled={!valido || guardando}>
              {guardando ? <Giro label={archivo && progreso! < 100 ? `Subiendo ${progreso}%` : 'Guardando'} /> : original ? 'Guardar cambios' : 'Crear objeto'}
            </button>
          </div>
        </>
      }
    >
      <form id="editor-objeto" onSubmit={guardar} className="formulario" noValidate>
        <div className="dos-columnas">
          <div className="campo">
            <label className="campo-etiqueta" htmlFor="f-entry">ID del objeto</label>
            <input id="f-entry" className="entrada num" inputMode="numeric" value={entry} onChange={(e) => setEntry(e.target.value.trim())} aria-invalid={(entry !== '' && !entryValido) || entryRepetido || undefined} aria-describedby="f-entry-ayuda" />
            <p id="f-entry-ayuda" className={entryRepetido ? 'campo-error' : 'campo-ayuda'}>
              {entryRepetido ? 'Ya existe un objeto con ese ID.' : 'El entry de item_template.'}
            </p>
          </div>
          <div className="campo">
            <label className="campo-etiqueta" htmlFor="f-precio">Precio en tokens</label>
            <input id="f-precio" className="entrada num" inputMode="numeric" value={precio} onChange={(e) => setPrecio(e.target.value.trim())} aria-invalid={(precio !== '' && !precioValido) || undefined} />
          </div>
        </div>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="f-nombre">Nombre</label>
          <input id="f-nombre" className="entrada" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Tal como aparece en el juego" />
        </div>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="f-categoria">Categoría</label>
          <select id="f-categoria" className="entrada" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>

        <div className="campo">
          <span className="campo-etiqueta" id="f-imagen">Imagen de tooltip</span>
          <div
            className="zona-imagen"
            data-arrastrando={arrastrando || undefined}
            onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={(e) => { e.preventDefault(); setArrastrando(false); elegir(e.dataTransfer.files[0]); }}
          >
            {imagen ? (
              <img src={imagen} alt="Vista previa del tooltip" className="zona-preview" />
            ) : (
              <div className="zona-vacia">
                <LuImagePlus aria-hidden="true" />
                <p>Arrastra la captura del tooltip aquí</p>
                <p className="texto-meta">JPG, PNG o BMP, hasta 5 MB</p>
              </div>
            )}
            <div className="zona-acciones">
              <button type="button" className="btn btn-secundario btn-chico" onClick={() => fileRef.current?.click()} aria-describedby="f-imagen">
                {imagen ? 'Reemplazar imagen' : 'Elegir archivo'}
              </button>
              {archivo && (
                <button type="button" className="btn btn-fantasma btn-chico" onClick={() => { setArchivo(null); setPreview(null); }}>
                  Descartar
                </button>
              )}
              {!archivo && imagenActual && original && (
                <button type="button" className="btn btn-fantasma btn-chico" onClick={quitarImagen}>
                  <LuTrash2 aria-hidden="true" /> Quitar
                </button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/bmp" hidden onChange={(e) => { elegir(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          {archivo && <p className="campo-ayuda">Se guardará como {entry || '[ID]'}{archivo.name.slice(archivo.name.lastIndexOf('.')).toLowerCase()} al guardar el objeto.</p>}
        </div>
        {progreso !== null && archivo && (
          <div className="progreso" role="progressbar" aria-valuenow={progreso} aria-valuemin={0} aria-valuemax={100} aria-label="Subida de la imagen">
            <span style={{ width: `${progreso}%` }} />
          </div>
        )}
      </form>
    </Sheet>
  );
}

mount(
  <AppPage section="admin">
    <Admin />
  </AppPage>,
);
