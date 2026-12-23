// recoveryLimiter.js - Limita las solicitudes de "Olvidé mi contraseña" desde una misma IP.
// Máximo 3 por hora por IP. Se guarda en memoria: si reinicias el portal, se reinicia.
// Si el portal está detrás de un proxy (Nginx, Cloudflare...), pon TRUST_PROXY=1 en .env
// para que cada jugador cuente con su IP real.

const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_IP = 3;

const solicitudes = new Map(); // ip -> [momentos de cada solicitud]

function recientes(ip) {
    const ahora = Date.now();
    const lista = (solicitudes.get(ip) || []).filter((t) => ahora - t < WINDOW_MS);
    if (lista.length > 0) solicitudes.set(ip, lista);
    else solicitudes.delete(ip);
    return lista;
}

/** Cuenta una solicitud de esta IP. Devuelve false si ya usó el máximo. */
export function reserveRecovery(ip) {
    const lista = recientes(String(ip));
    if (lista.length >= MAX_PER_IP) return false;
    lista.push(Date.now());
    solicitudes.set(String(ip), lista);
    return true;
}

// Limpieza periódica para que el mapa no crezca sin límite
setInterval(() => {
    for (const ip of [...solicitudes.keys()]) recientes(ip);
}, WINDOW_MS).unref();
