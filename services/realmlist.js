// realmlist.js - La dirección que los jugadores ponen en realmlist.wtf.
// Se lee de la tabla realmlist de la base de datos auth, la misma que usa el servidor del juego.

import database from '../config/database.js';
import { cacheCorta } from '../util/cacheCorta.js';

const { authPool } = database;

async function consultar() {
    const [rows] = await authPool.execute('SELECT address FROM realmlist WHERE id = 1');
    return String(rows[0]?.address ?? '').trim();
}

/** Es público y lo pide cada visita al login y a la portada: se consulta como mucho una vez cada 15 segundos. */
export function realmlistAddress() {
    return cacheCorta('realmlist-address', consultar);
}
