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

/** ¿Esta IP ya creó el máximo de cuentas en la última hora? */
export function registrationBlocked(ip) {
    return recientes(String(ip)).length >= MAX_PER_IP;
}

/** Anota una cuenta creada desde esta IP. */
export function noteRegistration(ip) {
    const lista = recientes(String(ip));
    lista.push(Date.now());
    registros.set(String(ip), lista);
}

// Limpieza periódica para que el mapa no crezca sin límite
setInterval(() => {
    for (const ip of [...registros.keys()]) recientes(ip);
}, WINDOW_MS).unref();
