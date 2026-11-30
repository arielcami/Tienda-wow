// Datos editables del sitio. Viven en public/site.json para que puedas cambiarlos
// (por ejemplo el realmlist) sin volver a compilar.

export type Site = { nombre: string; realmlist: string; descargaCliente: string; discord: string };

const porDefecto: Site = { nombre: 'Wow One', realmlist: '', descargaCliente: '', discord: '' };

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
