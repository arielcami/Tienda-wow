// Datos editables del sitio. Viven en public/site.json para que puedas cambiarlos
// (por ejemplo el enlace de Discord) sin volver a compilar.

export type Site = { nombre: string; descargaCliente: string; discord: string };

const porDefecto: Site = { nombre: 'Wow One', descargaCliente: '', discord: '' };

let cache: Promise<Site> | null = null;

export function cargarSite(): Promise<Site> {
  if (!cache) {
    cache = fetch('/site.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => ({ ...porDefecto, ...d }))
      .catch(() => porDefecto);
  }
  return cache;
}

/** ¿Hay sesión iniciada? Sin redirecciones: /api/user redirige al login si no la hay. */
export async function sesionActual(): Promise<string | null> {
  try {
    const r = await fetch('/api/user', { redirect: 'manual', credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (r.type === 'opaqueredirect' || !r.ok) return null;
    const d = await r.json();
    return d?.username ?? null;
  } catch {
    return null;
  }
}

/** Dirección del servidor, de la tabla realmlist; vacía si no hay o si la tienda no pudo consultarla. */
export async function direccionRealmlist(): Promise<string> {
  try {
    const r = await fetch('/api/realmlist', { headers: { Accept: 'application/json' } });
    return r.ok ? (await r.json()).address ?? '' : '';
  } catch {
    return '';
  }
}

export type EstadoServidor = { online: boolean; players: number };

/** Estado del servidor del juego; null si la tienda no pudo consultarlo. */
export async function estadoServidor(): Promise<EstadoServidor | null> {
  try {
    const r = await fetch('/api/status', { headers: { Accept: 'application/json' } });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}
