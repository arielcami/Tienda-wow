// tokenModel.js - Administración > Tokens: buscar cuentas, dar o quitar tokens y registro de cada movimiento.
// El saldo (aa_tienda_tokens) y el registro (aa_tienda_token_log) viven en la DB characters:
// se guardan en la misma transacción, así nunca cambia un saldo sin quedar anotado.

import database from '../config/database.js';

const { authPool, charactersPool } = database;

// Tope de la columna aa_tienda_tokens.tokens (SMALLINT UNSIGNED)
export const MAX_TOKENS = 65535;

const REASON_MIN = 3;
const REASON_MAX = 200;

/** Error esperado: su mensaje se le muestra al GM tal cual. */
export class TokenError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

// Entero positivo escrito solo con dígitos ("2e3", "1.5" o "-4" no valen)
function enteroPositivo(valor, mensaje) {
    if (!/^[1-9]\d{0,9}$/.test(String(valor))) throw new TokenError(mensaje);
    return Number(valor);
}

export function leerCuentaId(valor) {
    return enteroPositivo(valor, 'Cuenta no válida');
}

/** Busca por nombre de cuenta (o parte de él) o por ID. Devuelve hasta 20, con su saldo. */
export async function searchAccounts(texto) {
    const q = String(texto ?? '').trim();
    if (!q || q.length > 32) return [];

    const id = /^[1-9]\d{0,9}$/.test(q) ? Number(q) : 0;
    const patron = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const [accounts] = await authPool.execute(
        `SELECT id, username FROM account
         WHERE id = ? OR username LIKE ?
         ORDER BY (id = ?) DESC, (username = ?) DESC, username
         LIMIT 20`,
        [id, patron, id, q]
    );
    if (accounts.length === 0) return [];

    const [saldos] = await charactersPool.query(
        'SELECT accountId, tokens FROM aa_tienda_tokens WHERE accountId IN (?)',
        [accounts.map((a) => a.id)]
    );
    const porCuenta = new Map(saldos.map((s) => [s.accountId, s.tokens]));
    return accounts.map((a) => ({ accountId: a.id, username: a.username, tokens: porCuenta.get(a.id) ?? 0 }));
}

/** Da (action 'add') o quita ('remove') tokens y lo anota. Devuelve la cuenta y su saldo nuevo. */
export async function adjustTokens({ accountId, action, amount, reason }, adminUsername) {
    const id = leerCuentaId(accountId);
    if (action !== 'add' && action !== 'remove') throw new TokenError('Elige si vas a dar o a quitar tokens');
    const cantidad = enteroPositivo(amount, 'La cantidad debe ser un número entero mayor que 0');
    const motivo = typeof reason === 'string' ? reason.replace(/\s+/g, ' ').trim() : '';
    if (motivo.length < REASON_MIN) throw new TokenError('Escribe el motivo');
    if (motivo.length > REASON_MAX) throw new TokenError(`El motivo puede tener hasta ${REASON_MAX} caracteres`);

    const [accounts] = await authPool.execute('SELECT username FROM account WHERE id = ?', [id]);
    if (accounts.length === 0) throw new TokenError('La cuenta no existe', 404);
    const username = accounts[0].username;

    // Las cuentas creadas fuera de la tienda pueden no tener fila de tokens todavía. Va fuera de la
    // transacción: dentro, dos cambios a la vez sobre la misma cuenta se bloquearían entre sí.
    await charactersPool.execute('INSERT IGNORE INTO aa_tienda_tokens (accountId, tokens) VALUES (?, 0)', [id]);

    const connection = await charactersPool.getConnection();
    try {
        await connection.beginTransaction();

        // Bloquea el saldo hasta el commit: una compra simultánea espera su turno
        const [rows] = await connection.execute('SELECT tokens FROM aa_tienda_tokens WHERE accountId = ? FOR UPDATE', [id]);
        const saldo = rows[0].tokens;
        const cambio = action === 'add' ? cantidad : -cantidad;
        const nuevo = saldo + cambio;

        if (nuevo < 0) throw new TokenError(`No puedes quitar ${cantidad} tokens: ${username} tiene ${saldo}`);
        if (nuevo > MAX_TOKENS) throw new TokenError(`Una cuenta puede tener hasta ${MAX_TOKENS} tokens. ${username} tiene ${saldo}`);

        await connection.execute('UPDATE aa_tienda_tokens SET tokens = ? WHERE accountId = ?', [nuevo, id]);
        await connection.execute(
            'INSERT INTO aa_tienda_token_log (accountId, amount, balance, reason, handled_by) VALUES (?, ?, ?, ?, ?)',
            [id, cambio, nuevo, motivo, adminUsername]
        );

        await connection.commit();
        return { accountId: id, username, tokens: nuevo, amount: cambio };
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally {
        connection.release();
    }
}

/** Últimos 100 movimientos, de todas las cuentas o de una sola. */
export async function listTokenLog(accountId = null) {
    const [rows] = await charactersPool.execute(
        `SELECT id, accountId, amount, balance, reason, handled_by, created_at
         FROM aa_tienda_token_log
         ${accountId ? 'WHERE accountId = ?' : ''}
         ORDER BY id DESC
         LIMIT 100`,
        accountId ? [accountId] : []
    );
    if (rows.length === 0) return [];

    const [accounts] = await authPool.query('SELECT id, username FROM account WHERE id IN (?)', [[...new Set(rows.map((r) => r.accountId))]]);
    const nombres = new Map(accounts.map((a) => [a.id, a.username]));
    return rows.map((r) => ({ ...r, account_name: nombres.get(r.accountId) ?? null }));
}
