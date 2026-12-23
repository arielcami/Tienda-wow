import { useState, type FormEvent } from 'react';
import { LuHistory } from 'react-icons/lu';
import { endpoints, mensajeDe } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { correoValido } from '../lib/cuenta';
import { Aviso, Dialog, Giro, Tokens, Vacio } from '../ui/ui';
import { PasswordInput, Requisitos } from '../ui/password';

type Tab = 'datos' | 'clave' | 'historial';

export function AccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('datos');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title="Mi cuenta" wide locked={busy}>
      <div className="segmentos" role="tablist" aria-label="Secciones de la cuenta">
        {([['datos', 'Datos'], ['clave', 'Contraseña'], ['historial', 'Servicios comprados']] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'datos' && <Datos />}
      {tab === 'clave' && <CambiarClave onBusy={setBusy} />}
      {tab === 'historial' && <Historial />}
    </Dialog>
  );
}

function Datos() {
  const { data, error, loading, set } = useAsync(endpoints.accountInfo);
  if (loading) return <div style={{ padding: 'var(--s-5) 0' }}><Giro label="Cargando tu cuenta" /></div>;
  if (error || !data) return <Aviso kind="error">No pudimos cargar tu cuenta. {error?.message}</Aviso>;

  const silenciado = data.mutetime !== 'No silenciado' && data.mutetime !== 'Silencio expirado';
  return (
    <div style={{ display: 'grid', gap: 'var(--s-4)' }}>
      {silenciado && (
        <Aviso kind="atencion">
          Tu cuenta está silenciada: {data.mutetime}. Motivo: {data.mutereason}. Aplicado por {data.muteby}.
        </Aviso>
      )}
      <dl className="datos">
        <dt>Usuario</dt><dd>{data.username}</dd>
        <dt>Estado</dt><dd>{data.online}</dd>
        <dt>Cuenta creada</dt><dd>{data.joindate}</dd>
        <dt>Tiempo jugado</dt><dd>{data.totaltime}</dd>
        <dt>Expansión</dt><dd>{data.expansion}</dd>
        <dt>Sistema</dt><dd>{data.os}</dd>
        <dt>Última IP</dt><dd>{data.last_ip}</dd>
      </dl>
      <Correo actual={data.email} onGuardado={(email) => set({ ...data, email })} />
    </div>
  );
}

/** Correo de la cuenta: con él un GM comprueba al dueño si olvida su contraseña. */
function Correo({ actual, onGuardado }: { actual: string; onGuardado: (email: string) => void }) {
  const [editando, setEditando] = useState(false);
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!correoValido(correo)) { setError('Escribe un correo electrónico válido.'); return; }
    setError('');
    setGuardando(true);
    try {
      const r = await endpoints.saveEmail(clave, correo.trim());
      setEditando(false);
      setClave('');
      onGuardado(r.email);
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setGuardando(false);
    }
  }

  if (!editando) {
    return (
      <Aviso kind={actual ? 'info' : 'atencion'}>
        {actual ? <>Correo de la cuenta: <strong style={{ overflowWrap: 'anywhere' }}>{actual}</strong>.</> : 'Tu cuenta no tiene correo. Agrégalo para poder recuperarla si olvidas la contraseña.'}{' '}
        <button type="button" className="btn btn-secundario btn-chico" onClick={() => { setCorreo(actual); setEditando(true); }}>
          {actual ? 'Cambiar correo' : 'Agregar correo'}
        </button>
      </Aviso>
    );
  }

  return (
    <form onSubmit={guardar} style={{ display: 'grid', gap: 'var(--s-4)' }} noValidate>
      <div className="campo">
        <label className="campo-etiqueta" htmlFor="cuenta-correo">Correo electrónico</label>
        <input id="cuenta-correo" type="email" className="entrada" autoComplete="email" maxLength={254} autoFocus value={correo} onChange={(e) => { setCorreo(e.target.value); setError(''); }} />
      </div>
      <div className="campo">
        <label className="campo-etiqueta" htmlFor="cuenta-correo-clave">Contraseña actual</label>
        <PasswordInput id="cuenta-correo-clave" autoComplete="current-password" value={clave} onChange={(e) => { setClave(e.target.value); setError(''); }} />
      </div>
      {error && <Aviso kind="error">{error}</Aviso>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--s-3)' }}>
        <button type="button" className="btn btn-secundario" onClick={() => { setEditando(false); setClave(''); setError(''); }} disabled={guardando}>Cancelar</button>
        <button type="submit" className="btn btn-primario" disabled={guardando || !correo.trim() || !clave}>
          {guardando ? <Giro label="Guardando" /> : 'Guardar correo'}
        </button>
      </div>
    </form>
  );
}

type CambiarClaveProps = { onBusy?: (b: boolean) => void; guia?: string; etiquetaActual?: string };

/** También la usa la página de cambio obligatorio (clave temporal puesta por un GM). */
export function CambiarClave({
  onBusy = () => {},
  guia = 'La nueva contraseña reemplaza la del juego y la de la tienda. Al guardarla se cerrará tu sesión.',
  etiquetaActual = 'Contraseña actual',
}: CambiarClaveProps) {
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetir, setRepetir] = useState('');
  const [error, setError] = useState<{ campo?: 'actual' | 'nueva'; msg: string } | null>(null);
  const [estado, setEstado] = useState<'editando' | 'enviando' | 'listo'>('editando');

  const largo = nueva.length >= 8 && nueva.length <= 16;
  const simple = nueva.length > 0 && /^[\x20-\x7E]+$/.test(nueva);
  const coincide = nueva.length > 0 && nueva === repetir;
  const valido = actual.length > 0 && largo && simple && coincide;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!valido) return;
    setError(null);
    setEstado('enviando');
    onBusy(true);
    try {
      await endpoints.changePassword(actual, nueva, repetir);
      setEstado('listo');
      setTimeout(() => { location.href = '/auth/logout'; }, 2500);
    } catch (err) {
      const msg = mensajeDe(err);
      setEstado('editando');
      onBusy(false);
      if (/actual es incorrecta/i.test(msg)) setError({ campo: 'actual', msg: `La ${etiquetaActual.toLowerCase()} no es correcta.` });
      else setError({ msg });
    }
  }

  if (estado === 'listo') {
    return (
      <Aviso kind="ok">
        Contraseña cambiada. Ya funciona en el juego y en la tienda. Te llevamos al inicio de sesión para que entres con la nueva.
      </Aviso>
    );
  }

  return (
    <form onSubmit={enviar} style={{ display: 'grid', gap: 'var(--s-4)' }} noValidate>
      <p className="texto-guia">{guia}</p>
      <div className="campo">
        <label className="campo-etiqueta" htmlFor="clave-actual">{etiquetaActual}</label>
        <PasswordInput id="clave-actual" autoComplete="current-password" value={actual} onChange={(e) => { setActual(e.target.value); setError(null); }} invalid={error?.campo === 'actual'} aria-describedby={error?.campo === 'actual' ? 'clave-actual-error' : undefined} />
        {error?.campo === 'actual' && <p className="campo-error" id="clave-actual-error">{error.msg}</p>}
      </div>
      <div className="campo">
        <label className="campo-etiqueta" htmlFor="clave-nueva">Contraseña nueva</label>
        <PasswordInput id="clave-nueva" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} aria-describedby="clave-reqs" />
      </div>
      <div className="campo">
        <label className="campo-etiqueta" htmlFor="clave-repetir">Repite la contraseña nueva</label>
        <PasswordInput id="clave-repetir" autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} invalid={repetir.length > 0 && !coincide} aria-describedby="clave-reqs" />
      </div>
      <Requisitos id="clave-reqs" items={[{ ok: largo, text: 'Entre 8 y 16 caracteres' }, { ok: simple, text: 'Sin ñ ni acentos' }, { ok: coincide, text: 'Las dos contraseñas coinciden' }]} />
      {error && !error.campo && <Aviso kind="error">{error.msg}</Aviso>}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="submit" className="btn btn-primario" disabled={!valido || estado === 'enviando'}>
          {estado === 'enviando' ? <Giro label="Guardando" /> : 'Guardar contraseña'}
        </button>
      </div>
    </form>
  );
}

function fecha(v: unknown) {
  if (!v) return '';
  const d = new Date(String(v));
  return isNaN(+d) ? String(v) : d.toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
}

function Historial() {
  const { data, error, loading } = useAsync(endpoints.servicePurchases);
  if (loading) return <div style={{ padding: 'var(--s-5) 0' }}><Giro label="Cargando historial" /></div>;
  if (error) return <Aviso kind="error">No pudimos cargar tu historial. {error.message}</Aviso>;
  if (!data?.length) {
    return (
      <Vacio icon={<LuHistory />} title="Aún no compraste servicios">
        <a href="/servicios">Ver servicios disponibles</a>
      </Vacio>
    );
  }
  return (
    <ul className="historial">
      {data.map((p, i) => {
        const personaje = p.character_name as string | undefined;
        const costo = p.price_paid as number | undefined;
        const cuando = fecha(p.completed_at ?? p.created_at);
        const estado = p.status === 'pending' ? 'Pendiente de entrega'
          : p.status === 'cancelled' ? 'Cancelada, tokens devueltos'
          : p.status === 'failed' ? 'En revisión: si no se aplicó, avisa a un GM'
          : '';
        return (
          <li key={i}>
            <div>
              <strong>{p.service_name}{p.profession_name ? `: ${p.profession_name}` : ''}</strong>
              <span className="texto-meta">{personaje ? `Para ${personaje}` : ''}{personaje && cuando ? ', ' : ''}{cuando}</span>
              {estado && <span className={'historial-estado ' + p.status}>{estado}</span>}
            </div>
            {costo != null && <Tokens value={Number(costo)} />}
          </li>
        );
      })}
    </ul>
  );
}
