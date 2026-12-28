// purchaseHistoryModel.js - Historial de compras del jugador (Mi cuenta > Compras): objetos y servicios juntos.
// Las compras viven en la DB characters y los catálogos en world: se consultan por separado.

import database from '../config/database.js';
import { professionFromDetails } from '../util/professions.js';

const { charactersPool, worldPool } = database;

export const MAX_COMPRAS = 100;

async function comprasDeObjetos(accountId) {
    let rows;
    try {
        [rows] = await charactersPool.execute(
            `SELECT id, playerName, purchase, price_paid, estado, created_at
             FROM aa_tienda_purchases
             WHERE accountId = ?
             ORDER BY created_at DESC, id DESC
             LIMIT ${MAX_COMPRAS + 1}`,
            [accountId]
        );
    } catch (error) {
        // Sin las columnas nuevas no se sabe de qué cuenta es cada compra: se muestran solo los servicios
        if (error.code !== 'ER_BAD_FIELD_ERROR') throw error;
        console.error('[AVISO] El historial no muestra objetos: ejecuta "Crear tablas Tokens e Historial.SQL" en la DB characters.');
        return [];
    }
    if (rows.length === 0) return [];

    const [items] = await worldPool.query(
        'SELECT entry, name FROM aa_store_items WHERE entry IN (?)',
        [[...new Set(rows.map((r) => r.purchase))]]
    );
    const catalogo = new Map(items.map((i) => [i.entry, i.name]));

    return rows.map((r) => ({
        kind: 'item',
        id: r.id,
        name: catalogo.get(r.purchase) ?? `Objeto retirado (ID ${r.purchase})`,
        character_name: r.playerName,
        price_paid: r.price_paid, // null en las compras anteriores a este historial
        status: Number(r.estado) === 2 ? 'failed' : 'completed',
        created_at: r.created_at
    }));
}

async function comprasDeServicios(accountId) {
    const [rows] = await charactersPool.execute(
        `SELECT id, service_id, character_name, price_paid, status, details, created_at
         FROM aa_tienda_service_purchases
         WHERE accountId = ?
         ORDER BY created_at DESC, id DESC
         LIMIT ${MAX_COMPRAS + 1}`,
        [accountId]
    );
    if (rows.length === 0) return [];

    const [services] = await worldPool.query(
        'SELECT id, name FROM aa_tienda_services WHERE id IN (?)',
        [[...new Set(rows.map((r) => r.service_id))]]
    );
    const catalogo = new Map(services.map((s) => [s.id, s.name]));

    return rows.map((r) => {
        const profesion = professionFromDetails(r.details)?.name;
        const nombre = catalogo.get(r.service_id) ?? 'Servicio retirado';
        return {
            kind: 'service',
            id: r.id,
            name: profesion ? `${nombre}: ${profesion}` : nombre,
            character_name: r.character_name,
            price_paid: r.price_paid,
            status: r.status,
            created_at: r.created_at
        };
    });
}

/** Las compras más recientes de la cuenta. more = hay más antiguas que no se incluyen. */
export async function listPurchases(accountId) {
    const [objetos, servicios] = await Promise.all([comprasDeObjetos(accountId), comprasDeServicios(accountId)]);
    const todas = [...objetos, ...servicios].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return { purchases: todas.slice(0, MAX_COMPRAS), more: todas.length > MAX_COMPRAS };
}
