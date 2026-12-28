import { useState, type FormEvent } from 'react';
import { LuCoins, LuHistory, LuSearch, LuUserSearch } from 'react-icons/lu';
import { endpoints, mensajeDe, type TokenAccount } from '../../lib/api';
import { useAsync, useDebounced } from '../../lib/hooks';
import { n } from '../../lib/wow';
import { useSession } from '../../shell/shell';
import { Aviso, Dialog, Giro, Tokens, Vacio, useToast } from '../../ui/ui';

// Tope de la columna tokens en la base de datos
const MAX_TOKENS = 65535;

function fecha(v: string) {
  const d = new Date(v);
  return isNaN(+d) ? v : d.toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Buscar una cuenta, darle o quitarle tokens y ver quién lo hizo, cuándo y por qué. */
export function TokensCuentas() {
  const toast = useToast();
  const { refreshTokens } = useSession();
  const [busqueda, setBusqueda] = useState('');
  const q = useDebounced(busqueda.trim(), 300);
  // Cada respuesta recuerda de qué búsqueda es: una respuesta atrasada no se muestra.
  const cuentas = useAsync(async () => ({ q, lista: q ? await endpoints.admin.tokenAccounts(q) : [] }), [q]);
  const [filtro, setFiltro] = useState<TokenAccount | null>(null);
  const registro = useAsync(async () => ({ cuenta: filtro?.accountId, lista: await endpoints.admin.tokenLog(filtro?.accountId) }), [filtro?.accountId]);
  const [editando, setEditando] = useState<TokenAccount | null>(null);

  const lista = cuentas.data?.q === q ? cuentas.data.lista : undefined;
  const movimientos = registro.data && registro.data.cuenta === filtro?.accountId ? registro.data.lista : undefined;

  async function guardado(mensaje: string) {
    setEditando(null);
    toast({ kind: 'ok', title: mensaje });
    // El saldo de la cabecera también cambia si el GM se dio tokens a sí mismo
    await Promise.all([cuentas.reload(), registro.reload(), refreshTokens()]);
  }

  return (
    <>
      <div className="encabezado">
        <div>
          <h1 className="titulo-pagina">Tokens</h1>
          <p className="texto-guia">Busca una cuenta para darle o quitarle tokens. Cada cambio queda anotado abajo.</p>
        </div>
      </div>

      <div className="barra-admin">
        <div className="entrada-con-icono" style={{ flex: 1 }}>
          <LuSearch aria-hidden="true" />
          <input className="entrada" type="search" maxLength={32} placeholder="Nombre de la cuenta o su ID" aria-label="Buscar cuenta" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </div>
      </div>

      {!q ? null : cuentas.error ? (
        <Aviso kind="error">No pudimos buscar. {cuentas.error.message}</Aviso>
      ) : !lista ? (
        <div style={{ padding: 'var(--s-5)', display: 'grid', placeItems: 'center' }}><Giro label="Buscando" /></div>
      ) : lista.length === 0 ? (
        <Vacio icon={<LuUserSearch />} title="Ninguna cuenta coincide" />
      ) : (
        <div className="tabla-marco">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Cuenta</th>
                <th scope="col">ID</th>
                <th scope="col" className="der">Saldo</th>
                <th scope="col"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.accountId}>
                  <td><strong>{c.username}</strong></td>
                  <td className="num">{c.accountId}</td>
                  <td className="der"><Tokens value={c.tokens} /></td>
                  <td>
                    <div className="acciones">
                      <button type="button" className="btn btn-secundario btn-chico" onClick={() => setEditando(c)}>
                        <LuCoins aria-hidden="true" /> Dar o quitar
                      </button>
                      <button type="button" className="btn btn-fantasma btn-chico" onClick={() => setFiltro(c)}>
                        <LuHistory aria-hidden="true" /> Movimientos
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="titulo-tokens">
        <h2 className="titulo-seccion">{filtro ? `Movimientos de ${filtro.username}` : 'Últimos movimientos'}</h2>
        {filtro && <button type="button" className="btn btn-secundario btn-chico" onClick={() => setFiltro(null)}>Ver todas las cuentas</button>}
      </div>

      {registro.error ? (
        <Aviso kind="error">
          No pudimos cargar los movimientos. {registro.error.message}{' '}
          <button type="button" className="btn btn-secundario btn-chico" onClick={registro.reload}>Reintentar</button>
        </Aviso>
      ) : !movimientos ? (
        <div style={{ padding: 'var(--s-7)', display: 'grid', placeItems: 'center' }}><Giro label="Cargando movimientos" /></div>
      ) : movimientos.length === 0 ? (
        <Vacio icon={<LuHistory />} title={filtro ? 'Esta cuenta no tiene movimientos' : 'Aún no has dado ni quitado tokens'} />
      ) : (
        <div className="tabla-marco">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Cuenta</th>
                <th scope="col" className="der">Cambio</th>
                <th scope="col" className="der">Saldo</th>
                <th scope="col">Motivo</th>
                <th scope="col">Por</th>
                <th scope="col">Fecha</th>
              </tr>
            </thead>
            <tbody>
              {movimientos.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.account_name ?? `Cuenta ${m.accountId}`}</strong></td>
                  <td className="der num"><span className={'cambio-tokens ' + (m.amount > 0 ? 'mas' : 'menos')}>{m.amount > 0 ? '+' : '−'}{n(Math.abs(m.amount))}</span></td>
                  <td className="der num">{n(m.balance)}</td>
                  <td className="celda-motivo">{m.reason}</td>
                  <td className="texto-meta">{m.handled_by}</td>
                  <td className="texto-meta num celda-fecha">{fecha(m.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editando && <CambiarTokens key={editando.accountId} cuenta={editando} onClose={() => setEditando(null)} onGuardado={guardado} />}
    </>
  );
}

function CambiarTokens({ cuenta, onClose, onGuardado }: { cuenta: TokenAccount; onClose: () => void; onGuardado: (mensaje: string) => void }) {
  const [accion, setAccion] = useState<'add' | 'remove'>('add');
  const [cantidad, setCantidad] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const num = /^[1-9]\d{0,9}$/.test(cantidad) ? Number(cantidad) : 0;
  const nuevo = cuenta.tokens + (accion === 'add' ? num : -num);
  const problema = cantidad !== '' && !num ? 'Escribe un número entero mayor que 0.'
    : nuevo < 0 ? `Solo tiene ${n(cuenta.tokens)} tokens.`
    : nuevo > MAX_TOKENS ? `Una cuenta puede tener hasta ${n(MAX_TOKENS)} tokens.`
    : '';
  const valido = num > 0 && !problema && motivo.trim().length >= 3;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!valido || guardando) return;
    setError('');
    setGuardando(true);
    try {
      const r = await endpoints.admin.adjustTokens(cuenta.accountId, accion, num, motivo.trim());
      onGuardado(r.message);
    } catch (err) {
      setError(mensajeDe(err));
      setGuardando(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      locked={guardando}
      title={`Tokens de ${cuenta.username}`}
      footer={
        <>
          <button type="button" className="btn btn-secundario" onClick={onClose} disabled={guardando}>Cancelar</button>
          <button type="submit" form="cambiar-tokens" className={'btn ' + (accion === 'add' ? 'btn-primario' : 'btn-peligro-lleno')} disabled={!valido || guardando}>
            {guardando ? <Giro label="Guardando" /> : `${accion === 'add' ? 'Dar' : 'Quitar'} ${num ? n(num) + ' ' : ''}${num === 1 ? 'token' : 'tokens'}`}
          </button>
        </>
      }
    >
      <form id="cambiar-tokens" onSubmit={guardar} className="formulario" noValidate>
        <div className="segmentos" role="tablist" aria-label="Qué hacer">
          <button type="button" role="tab" aria-selected={accion === 'add'} onClick={() => setAccion('add')}>Dar tokens</button>
          <button type="button" role="tab" aria-selected={accion === 'remove'} onClick={() => setAccion('remove')}>Quitar tokens</button>
        </div>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="t-cantidad">Cantidad</label>
          <input id="t-cantidad" className="entrada num" inputMode="numeric" autoComplete="off" autoFocus value={cantidad} onChange={(e) => setCantidad(e.target.value.trim())} aria-invalid={!!problema || undefined} aria-describedby={problema ? 't-cantidad-error' : undefined} />
          {problema && <p id="t-cantidad-error" className="campo-error">{problema}</p>}
        </div>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="t-motivo">Motivo</label>
          <input id="t-motivo" className="entrada" maxLength={200} autoComplete="off" placeholder="Por ejemplo: premio del evento" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </div>
        <p className="saldo-nuevo" aria-live="polite">
          <span>Saldo actual: <Tokens value={cuenta.tokens} /></span>
          {num > 0 && !problema && <span>Quedará en: <Tokens value={nuevo} /></span>}
        </p>
        {error && <Aviso kind="error">{error}</Aviso>}
      </form>
    </Dialog>
  );
}
