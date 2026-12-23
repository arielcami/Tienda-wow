// registerLimiter.js - Limita cuántas cuentas se pueden crear desde una misma IP.
// Máximo 3 cuentas por hora por IP. Se guarda en memoria: si reinicias el portal, se reinicia.
// Si el portal está detrás de un proxy (Nginx, Cloudflare...), pon TRUST_PROXY=1 en .env
// para que cada jugador cuente con su IP real.

const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_IP = 3;

const registros = new Map(); // ip -> [momentos de cada cuenta creada]

function recientes(ip) {
    const ahora = Date.now();
    const lista = (registros.get(ip) || []).filter((t) => ahora - t < WINDOW_MS);
    if (lista.length > 0) registros.set(ip, lista);
    else registros.delete(ip);
    return lista;
}

/**
 * Aparta un cupo para esta IP ANTES de crear la cuenta. Devuelve false si ya usó el máximo.
 * Así, muchos registros enviados a la vez no pasan todos antes de que se anote el primero.
 */
export function reserveRegistration(ip) {
    const lista = recientes(String(ip));
    if (lista.length >= MAX_PER_IP) return false;
    lista.push(Date.now());
    registros.set(String(ip), lista);
    return true;
}

/** Devuelve el cupo si al final la cuenta no se creó. */
export function releaseRegistration(ip) {
    const lista = recientes(String(ip));
    lista.pop();
    if (lista.length === 0) registros.delete(String(ip));
}

// Limpieza periódica para que el mapa no crezca sin límite
setInterval(() => {
    for (const ip of [...registros.keys()]) recientes(ip);
}, WINDOW_MS).unref();
