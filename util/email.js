// email.js - Validación y comparación de correos electrónicos.

const EMAIL_RE = /^[^\s@<>"'(),:;\\[\]]+@[^\s@<>"'(),:;\\[\]]+\.[^\s@<>"'(),:;\\[\]]{2,}$/;

/** Devuelve el correo sin espacios alrededor, o null si no es válido. */
export function cleanEmail(value) {
    if (typeof value !== 'string') return null;
    const email = value.trim();
    return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

/** ¿Es el mismo correo? No distingue mayúsculas (el core puede guardarlo en mayúsculas). */
export function sameEmail(a, b) {
    return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
}
