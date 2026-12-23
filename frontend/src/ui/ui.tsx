import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { LuCircleAlert, LuCircleCheck, LuCoins, LuInfo, LuStar, LuX } from 'react-icons/lu';
import { ICONO_VACIO, n, retratoRaza } from '../lib/wow';
import { Ambiente, Marco } from './ambiente';

/* --------------------------------- Tokens --------------------------------- */

export function Tokens({ value, label = false }: { value: number; label?: boolean }) {
  return (
    <span className="tokens num" aria-label={`${n(value)} tokens`}>
      <LuCoins aria-hidden="true" />
      {n(value)}
      {label && <span style={{ fontWeight: 400, color: 'var(--texto-2)' }}>tokens</span>}
    </span>
  );
}

/* --------------------------------- Ranura --------------------------------- */

export function Ranura({ src, size = 48, alt = '' }: { src?: string | null; size?: number; alt?: string }) {
  return (
    <span className="ranura" style={{ ['--tam' as string]: `${size}px` }}>
      <img
        src={src || ICONO_VACIO}
        alt={alt}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={(e) => {
          const img = e.currentTarget;
          if (!img.src.endsWith(ICONO_VACIO)) img.src = ICONO_VACIO;
        }}
      />
    </span>
  );
}

/* --------------------------- Retrato de personaje --------------------------- */

/** Retrato de la raza (con su género) al elegir personaje en las compras. Si la raza no se reconoce no se muestra nada.
 *  alt vacío: la raza ya aparece escrita al lado. */
export function RetratoPersonaje({ raza, genero }: { raza: number; genero: number }) {
  const src = retratoRaza(raza, genero);
  return src ? <img className="opcion-retrato" src={src} alt="" width={40} height={40} decoding="async" /> : null;
}

export function Giro({ label }: { label?: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }} role="status">
      <span className="giro" aria-hidden="true" />
      {label ? <span>{label}</span> : <span className="sr-only">Cargando</span>}
    </span>
  );
}

/* ------------------------------ Diálogo nativo ------------------------------ */

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** Mientras algo se procesa, no dejamos cerrar por accidente. */
  locked?: boolean;
};

function useNativeDialog(open: boolean, onClose: () => void, locked?: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onCancel = (e: Event) => { e.preventDefault(); if (!lockedRef.current) onClose(); };
    const onClick = (e: MouseEvent) => { if (e.target === d && !lockedRef.current) onClose(); };
    d.addEventListener('cancel', onCancel);
    d.addEventListener('click', onClick);
    return () => { d.removeEventListener('cancel', onCancel); d.removeEventListener('click', onClick); };
  }, [onClose]);
  return ref;
}

export function Dialog({ open, onClose, title, description, children, footer, wide, locked }: DialogProps) {
  const ref = useNativeDialog(open, onClose, locked);
  const titleId = useId();
  return (
    <dialog ref={ref} className={'dialogo' + (wide ? ' ancho' : '')} aria-labelledby={titleId}>
      {open && (
        <Marco>
          <div className="dialogo-cabeza">
            <div style={{ display: 'grid', gap: 6 }}>
              <h2 id={titleId} className="titulo-seccion">{title}</h2>
              {description && <p className="texto-guia">{description}</p>}
            </div>
            <button type="button" className="btn btn-fantasma btn-icono cerrar" onClick={onClose} disabled={locked} aria-label="Cerrar">
              <LuX />
            </button>
          </div>
          {children && <div className="dialogo-cuerpo">{children}</div>}
          {footer && <div className="dialogo-pie">{footer}</div>}
        </Marco>
      )}
    </dialog>
  );
}

type SheetProps = { open: boolean; onClose: () => void; header: ReactNode; label: string; children: ReactNode; footer?: ReactNode; locked?: boolean };

/** Panel lateral (en móvil, hoja inferior). Mantiene el contexto de la lista detrás. */
export function Sheet({ open, onClose, header, label, children, footer, locked }: SheetProps) {
  const ref = useNativeDialog(open, onClose, locked);
  return (
    <dialog ref={ref} className="lateral" aria-label={label}>
      {open && (
        <Marco>
          <div className="lateral-cabeza">
            <div style={{ flex: 1, minWidth: 0 }}>{header}</div>
            <button type="button" className="btn btn-fantasma btn-icono cerrar" onClick={onClose} disabled={locked} aria-label="Cerrar">
              <LuX />
            </button>
          </div>
          <div className="lateral-cuerpo">{children}</div>
          {footer && <div className="lateral-pie">{footer}</div>}
        </Marco>
      )}
    </dialog>
  );
}

/* ------------------------------- Confirmación ------------------------------- */

type ConfirmOpts = { title: string; body?: ReactNode; confirm: string; cancel?: string; danger?: boolean };
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

/* ------------------------------- Notificaciones ------------------------------ */

type Toast = { id: number; kind: 'ok' | 'error' | 'info'; title: string; detail?: string };
const ToastCtx = createContext<(t: Omit<Toast, 'id'>) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function Providers({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setToasts((all) => [...all.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((all) => all.filter((x) => x.id !== id)), t.kind === 'error' ? 7000 : 4500);
  }, []);

  const [pending, setPending] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setPending({ ...o, resolve })), []);
  const answer = (v: boolean) => { pending?.resolve(v); setPending(null); };

  const Icono = { ok: LuCircleCheck, error: LuCircleAlert, info: LuInfo };

  return (
    <ToastCtx.Provider value={push}>
      <ConfirmCtx.Provider value={confirm}>
        <Ambiente />
        {children}
        <Dialog
          open={!!pending}
          onClose={() => answer(false)}
          title={pending?.title}
          description={pending?.body}
          footer={
            <>
              <button type="button" className="btn btn-secundario" onClick={() => answer(false)}>{pending?.cancel ?? 'Cancelar'}</button>
              <button type="button" className={'btn ' + (pending?.danger ? 'btn-peligro-lleno' : 'btn-primario')} onClick={() => answer(true)} autoFocus>
                {pending?.confirm}
              </button>
            </>
          }
        />
        <div className="avisos-flotantes" aria-live="polite" aria-relevant="additions">
          {toasts.map((t) => {
            const I = Icono[t.kind];
            return (
              <div key={t.id} className={'toast toast-' + t.kind} role={t.kind === 'error' ? 'alert' : 'status'}>
                <I aria-hidden="true" />
                <div>
                  <p>{t.title}</p>
                  {t.detail && <p>{t.detail}</p>}
                </div>
              </div>
            );
          })}
        </div>
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  );
}

/* --------------------------------- Avisos --------------------------------- */

export function Aviso({ kind, children }: { kind: 'error' | 'ok' | 'info' | 'atencion'; children: ReactNode }) {
  const I = kind === 'ok' ? LuCircleCheck : kind === 'info' ? LuInfo : LuCircleAlert;
  return (
    <div className={'aviso aviso-' + kind} role={kind === 'error' ? 'alert' : undefined}>
      <I aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

/* ------------------------------ Valoración 1–10 ------------------------------ */

export function Valoracion({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="valoracion" role="radiogroup" aria-label="Valoración del 1 al 10" onMouseLeave={() => setHover(0)}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            aria-label={`${v} de 10`}
            data-on={v <= shown}
            onMouseEnter={() => setHover(v)}
            onClick={() => onChange(v)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); onChange(Math.min(10, (value || 0) + 1)); }
              if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); onChange(Math.max(1, (value || 2) - 1)); }
            }}
            tabIndex={value ? (value === v ? 0 : -1) : v === 1 ? 0 : -1}
          >
            <LuStar aria-hidden="true" />
          </button>
        ))}
      </div>
      <p className="texto-meta num" aria-live="polite">{shown ? `${shown} de 10` : 'Sin valorar todavía'}</p>
    </div>
  );
}

export function Vacio({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="vacio">
      {icon}
      <strong>{title}</strong>
      {children}
    </div>
  );
}

export function Pasos({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="pasos" aria-label="Pasos de la compra">
      {steps.map((s, i) => (
        <li key={s} aria-current={i === current ? 'step' : undefined} className={i < current ? 'hecho' : undefined}>
          <span className="n num"><span>{i + 1}</span></span>
          <span>{s}</span>
        </li>
      ))}
    </ol>
  );
}
