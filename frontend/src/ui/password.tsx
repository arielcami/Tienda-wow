import { useState, type InputHTMLAttributes } from 'react';
import { LuCheck, LuEye, LuEyeOff, LuX } from 'react-icons/lu';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { invalid?: boolean };

export function PasswordInput({ invalid, ...props }: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="entrada-con-boton">
      <input {...props} type={visible ? 'text' : 'password'} className="entrada" aria-invalid={invalid || undefined} />
      <button
        type="button"
        className="btn btn-fantasma btn-icono"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        aria-pressed={visible}
      >
        {visible ? <LuEyeOff /> : <LuEye />}
      </button>
    </div>
  );
}

export function Requisitos({ items, id }: { items: { ok: boolean; text: string }[]; id?: string }) {
  return (
    <ul className="requisitos" id={id}>
      {items.map((r) => (
        <li key={r.text} className={r.ok ? 'cumple' : undefined}>
          {r.ok ? <LuCheck aria-hidden="true" /> : <LuX aria-hidden="true" style={{ opacity: 0.5 }} />}
          <span>{r.text}</span>
          <span className="sr-only">{r.ok ? '(cumple)' : '(pendiente)'}</span>
        </li>
      ))}
    </ul>
  );
}
