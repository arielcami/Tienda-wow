import { useEffect, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { LuCheck, LuCopy, LuKeyRound, LuMailQuestion, LuTrash2 } from 'react-icons/lu';
import { endpoints, mensajeDe, type PasswordRequest, type PasswordRequestStatus } from '../../lib/api';
import { useAsync } from '../../lib/hooks';
import { AppPage, mount } from '../../shell/shell';
import { Aviso, Giro, Vacio, useConfirm, useToast } from '../../ui/ui';
import { PestanasAdmin, type SeccionAdmin } from '../admin/pestanas';
import '../admin/admin.css';

const ESTADOS: { id: PasswordRequestStatus; label: string; vacio: string }[] = [
  { id: 'pending', label: 'Pendientes', vacio: 'No hay solicitudes pendientes' },
  { id: 'reset', label: 'Reiniciadas', vacio: 'Aún no has reiniciado contraseñas' },
  { id: 'discarded', label: 'Descartadas', vacio: 'No hay solicitudes descartadas' },
];

function fecha(v: string | null) {
  if (!v) return '';
  const d = new Date(v);
  return isNaN(+d) ? v : d.toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
}

function ir(s: SeccionAdmin) {
  if (s === 'objetos') location.href = '/admin';
  if (s === 'profesiones') location.href = '/admin?vista=profesiones';
}

const nombreDe = (s: PasswordRequest) => s.account_name ?? `Cuenta ${s.accountId}`;

/** Compara el correo de la solicitud con el que la cuenta tiene registrado. */
function Correo({ s }: { s: PasswordRequest }) {
  return (
    <div className="celda-correo">
      <strong>{s.email}</strong>
      {s.email_match ? (
        <span className="estado on">Coincide con el registrado</span>
      ) : s.registered_email ? (
        <span className="estado mal">No coincide. Registrado: {s.registered_email}</span>
      ) : (
        <span className="estado duda">La cuenta no tiene correo registrado</span>
      )}
    </div>
  );
}

/** Copia sin tocar la selección visible de la página. */
async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Sin HTTPS (por ejemplo, entrando por la IP) el navegador no ofrece el portapapeles moderno:
    // se copia desde un campo fuera de la pantalla y se devuelve el foco a donde estaba.
    const foco = document.activeElement as HTMLElement | null;
    const aux = document.createElement('textarea');
    aux.value = texto;
    aux.readOnly = true;
    aux.style.cssText = 'position:fixed;top:0;left:-9999px';
    document.body.append(aux);
    aux.select();
    const ok = document.execCommand('copy');
    aux.remove();
    foco?.focus({ preventScroll: true });
    return ok;
  }
}

/** La clave nueva: un clic la copia y el aviso sale junto al cursor. */
function ClaveParaCopiar({ clave, cuenta }: { clave: string; cuenta: string }) {
  const toast = useToast();
  const [aviso, setAviso] = useState<{ x: number; y: number; id: number } | null>(null);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 1600);
    return () => clearTimeout(t);
  }, [aviso]);

  async function copiar(e: MouseEvent<HTMLButtonElement>) {
    // Con el teclado no hay cursor (detail 0): el aviso sale sobre el campo
    const caja = e.currentTarget.getBoundingClientRect();
    const [x, y] = e.detail === 0 ? [caja.left + caja.width / 2, caja.top] : [e.clientX, e.clientY];
    if (await copiarTexto(clave)) setAviso({ x: Math.min(Math.max(x, 110), innerWidth - 110), y: Math.max(y, 50), id: Date.now() });
    else toast({ kind: 'error', title: 'No se pudo copiar', detail: 'El navegador no lo permitió. Escríbela a mano.' });
  }

  return (
    <>
      <button type="button" className="entrada clave-copiar" onClick={copiar} aria-label={`Copiar la contraseña nueva de ${cuenta}: ${clave}`}>
        <span>{clave}</span>
        <LuCopy aria-hidden="true" />
      </button>
      {aviso && createPortal(
        <div key={aviso.id} className="aviso-copiado" role="status" style={{ left: aviso.x, top: aviso.y }}>Copiado al portapapeles</div>,
        document.body,
      )}
    </>
  );
}

function Solicitudes() {
  const toast = useToast();
  const confirm = useConfirm();
  const [estado, setEstado] = useState<PasswordRequestStatus>('pending');
  // Cada respuesta recuerda de qué filtro es: al cambiar de filtro no se ve la lista anterior.
  const solicitudes = useAsync(async () => ({ estado, lista: await endpoints.admin.passwordRequests(estado) }), [estado]);
  const pendientes = useAsync(endpoints.admin.passwordRequestCount);
  const [ocupado, setOcupado] = useState<number | null>(null);
  const datos = solicitudes.data?.estado === estado ? solicitudes.data.lista : undefined;

  async function reiniciar(s: PasswordRequest) {
    const ok = await confirm({
      title: `¿Reiniciar la contraseña de ${nombreDe(s)}?`,
      body: s.email_match
        ? 'La contraseña actual dejará de funcionar en la tienda y en el juego.'
        : `${s.registered_email ? 'El correo NO coincide con el registrado' : 'La cuenta no tiene un correo registrado'}: quien la pide podría no ser el dueño. Compruébalo por otro medio antes de seguir.`,
      confirm: 'Reiniciar contraseña',
      danger: !s.email_match,
    });
    if (!ok) return;
    if (await atender(s, () => endpoints.admin.resetPassword(s.id))) setEstado('reset');
  }

  async function descartar(s: PasswordRequest) {
    const ok = await confirm({
      title: `¿Descartar la solicitud de ${nombreDe(s)}?`,
      body: 'La contraseña de la cuenta no cambia. El jugador puede enviar otra solicitud.',
      confirm: 'Descartar',
      danger: true,
    });
    if (ok) await atender(s, () => endpoints.admin.discardPasswordRequest(s.id));
  }

  async function atender(s: PasswordRequest, accion: () => Promise<{ message: string }>) {
    setOcupado(s.id);
    try {
      const r = await accion();
      toast({ kind: 'ok', title: r.message });
      return true;
    } catch (e) {
      toast({ kind: 'error', title: 'No se pudo atender la solicitud', detail: mensajeDe(e) });
      return false;
    } finally {
      setOcupado(null);
      await Promise.all([solicitudes.reload(), pendientes.reload()]);
    }
  }

  return (
    <>
      <PestanasAdmin actual="solicitudes" onIr={ir} pendientes={pendientes.data ?? 0} />
      <div className="encabezado">
        <div>
          <h1 className="titulo-pagina">Solicitudes</h1>
          <p className="texto-guia">Jugadores que olvidaron su contraseña. Reiníciala, cópiala y envíala al correo de la solicitud.</p>
        </div>
      </div>

      <div className="barra-admin">
        <div className="segmentos" role="tablist" aria-label="Filtrar por estado" style={{ minWidth: '20rem' }}>
          {ESTADOS.map((e) => (
            <button key={e.id} type="button" role="tab" aria-selected={estado === e.id} onClick={() => setEstado(e.id)}>{e.label}</button>
          ))}
        </div>
      </div>

      {solicitudes.error ? (
        <Aviso kind="error">
          No pudimos cargar las solicitudes. {solicitudes.error.message}{' '}
          <button type="button" className="btn btn-secundario btn-chico" onClick={solicitudes.reload}>Reintentar</button>
        </Aviso>
      ) : !datos ? (
        <div style={{ padding: 'var(--s-7)', display: 'grid', placeItems: 'center' }}><Giro label="Cargando solicitudes" /></div>
      ) : datos.length === 0 ? (
        <Vacio icon={<LuMailQuestion />} title={ESTADOS.find((e) => e.id === estado)!.vacio} />
      ) : (
        <div className="tabla-marco">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Cuenta</th>
                <th scope="col">ID</th>
                <th scope="col">Correo</th>
                <th scope="col">{estado === 'pending' ? 'Enviada' : estado === 'reset' ? 'Reiniciada' : 'Descartada'}</th>
                {estado === 'reset' && <th scope="col">Contraseña nueva</th>}
                {estado === 'pending' && <th scope="col"><span className="sr-only">Acciones</span></th>}
              </tr>
            </thead>
            <tbody>
              {datos.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.account_name ?? 'Cuenta eliminada'}</strong></td>
                  <td className="num">{s.accountId}</td>
                  <td><Correo s={s} /></td>
                  <td className="texto-meta num">{fecha(estado === 'pending' ? s.created_at : s.handled_at)}</td>
                  {estado === 'reset' && (
                    <td>
                      {s.new_password
                        ? <ClaveParaCopiar clave={s.new_password} cuenta={nombreDe(s)} />
                        : <span className="clave-cambiada"><LuCheck aria-hidden="true" /> Cambiada</span>}
                    </td>
                  )}
                  {estado === 'pending' && (
                    <td>
                      <div className="acciones">
                        {ocupado === s.id ? <Giro label="Guardando" /> : (
                          <>
                            {s.is_soap ? (
                              <span className="texto-meta">Cuenta de SOAP: no se reinicia aquí</span>
                            ) : s.is_protected ? (
                              <span className="texto-meta">Cuenta GM: solo desde la consola</span>
                            ) : s.account_name && (
                              <button type="button" className="btn btn-secundario btn-chico" onClick={() => reiniciar(s)} disabled={ocupado !== null}>
                                <LuKeyRound aria-hidden="true" /> Reiniciar contraseña
                              </button>
                            )}
                            <button type="button" className="btn btn-fantasma btn-chico" onClick={() => descartar(s)} disabled={ocupado !== null}>
                              <LuTrash2 aria-hidden="true" /> Descartar
                            </button>
                          </>
                        )}
                      </div>
                    </td>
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

mount(<AppPage section="admin"><Solicitudes /></AppPage>);
