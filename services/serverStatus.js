// serverStatus.js - ¿El servidor del juego está encendido y cuántos personajes hay conectados?
// "Encendido" = el worldserver acepta conexiones. No se usa la marca de realmlist porque,
// si el worldserver se cierra por un fallo, esa marca sigue diciendo que está encendido.

import net from 'net';
import database from '../config/database.js';
import { cacheCorta } from '../util/cacheCorta.js';

const { authPool, charactersPool } = database;

// SOAP corre dentro del worldserver: su máquina es la del juego
const HOST = process.env.SOAP_HOST || '127.0.0.1';
const SOAP_PORT = Number(process.env.SOAP_PORT) || 7878;
const WORLD_PORT = 8085; // el de AzerothCore por defecto; se usa el de realmlist si está

const ESPERA_MS = 2000;

function aceptaConexion(port) {
    return new Promise((resolve) => {
        const socket = net.connect({ host: HOST, port });
        const fin = (ok) => {
            socket.destroy();
            resolve(ok);
        };
        socket.setTimeout(ESPERA_MS, () => fin(false));
        socket.once('connect', () => fin(true));
        socket.once('error', () => fin(false));
    });
}

async function consultar() {
    const [realms] = await authPool.execute('SELECT port FROM realmlist ORDER BY id LIMIT 1');
    const puerto = Number(realms[0]?.port) || WORLD_PORT;

    // Si el puerto del juego no responde en esta dirección (BindIP distinto), vale el de SOAP
    const online = (await aceptaConexion(puerto)) || (await aceptaConexion(SOAP_PORT));
    if (!online) return { online: false, players: 0 };

    const [rows] = await charactersPool.execute('SELECT COUNT(*) AS total FROM characters WHERE online = 1');
    return { online: true, players: Number(rows[0].total) };
}

/** Es público y lo pide cada visita a la portada: se consulta como mucho una vez cada 15 segundos. */
export function serverStatus() {
    return cacheCorta('estado-servidor', consultar);
}
