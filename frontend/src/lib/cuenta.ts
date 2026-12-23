// La cuenta escrita en el paso 1 del inicio de sesión. Vive solo en esta pestaña:
// así no aparece en la dirección de la página.
const CLAVE = 'wowone.cuenta';

export function leerCuenta(): string {
  try { return sessionStorage.getItem(CLAVE) ?? ''; } catch { return ''; }
}

export function guardarCuenta(cuenta: string) {
  try { sessionStorage.setItem(CLAVE, cuenta); } catch { /* sin almacenamiento: el paso 2 volverá a pedirla */ }
}

/** Revisión rápida en pantalla; el servidor hace la definitiva. */
export const correoValido = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
