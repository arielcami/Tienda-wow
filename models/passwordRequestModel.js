// passwordRequestModel.js - Solicitudes de "Olvidé mi contraseña" (tabla aa_tienda_password_requests).
// El jugador la crea desde la web, el GM la atiende en Administración > Solicitudes y la clave
// temporal se guarda en texto plano solo hasta que el jugador la cambia.

import crypto from 'crypto';
import database from '../config/database.js';
import { isGamePasswordValid } from '../util/gamePassword.js';
import { executeCommand, isSoapAccount } from '../util/soapClient.js';
import { sameEmail } from '../util/email.js';
import { markPasswordChanged } from '../util/accountGuard.js';
import { clearAccountFailures, clearPasswordChangeFailures } from '../util/loginLimiter.js';

const { authPool, charactersPool } = database;

export const REQUEST_STATUSES = ['pending', 'reset', 'discarded'];

// Solicitudes pendientes por cuenta con un correo distinto al registrado (frena el relleno de la lista)
const MAX_PENDING_PER_ACCOUNT = 5;

// Sin 0/O, 1/I/L: se confunden al copiarlas a mano. El juego no distingue mayúsculas de minúsculas.
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LARGO_CLAVE = 12;

/** Error con un mensaje que el GM puede ver tal cual. */
export class RequestError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

// Qué decirle al GM según la causa del fallo de SOAP (ver util/soapClient.js)
function causaSoap(error) {
    switch (error.reason) {
        case 'config':
            return 'Faltan SOAP_USER o SOAP_PASSWORD en el archivo .env de la tienda.';
        case 'connection':
            return 'La tienda no pudo conectarse al worldserver. Revisa que esté encendido, que SOAP esté activado en worldserver.conf y que la dirección y el puerto del .env sean correctos.';
        case 'credentials':
            return 'El worldserver rechazó el usuario o la contraseña de SOAP. Revisa SOAP_USER y SOAP_PASSWORD en el .env y reinicia la tienda.';
        case 'level':
            return 'La cuenta de SOAP_USER no tiene nivel GM 3. Devuélveselo desde la consola del worldserver.';
        case 'rejected':
            return `El worldserver rechazó el comando: "${String(error.detail).slice(0, 200)}".`;
        default:
            return 'El worldserver no hizo el cambio. Revisa la ventana de la tienda para ver el error.';
    }
}

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function generarClave() {
    return Array.from({ length: LARGO_CLAVE }, () => LETRAS[crypto.randomInt(LETRAS.length)]).join('');
}

async function cuentasPorId(ids) {
    if (ids.length === 0) return new Map();
    const [rows] = await authPool.query('SELECT id, username, email, salt, verifier FROM account WHERE id IN (?)', [ids]);
    return new Map(rows.map((r) => [r.id, r]));
}

// La cuenta ID 1 y toda cuenta con rango GM: por SOAP el core no las protege, así que se protegen aquí.
async function cuentasProtegidas(ids) {
    if (ids.length === 0) return new Set();
    const [rows] = await authPool.query('SELECT DISTINCT id FROM account_access WHERE gmlevel > 0 AND id IN (?)', [ids]);
    return new Set([...rows.map((r) => r.id), 1]);
}

/** El jugador pide recuperar su cuenta. No informa si la cuenta existe. */
export async function createRequest(username, email) {
    const [accounts] = await authPool.execute('SELECT id, email FROM account WHERE username = ?', [username]);
    if (accounts.length === 0) return;
    const account = accounts[0];

    const [pendientes] = await charactersPool.execute(
        "SELECT email FROM aa_tienda_password_requests WHERE accountId = ? AND status = 'pending'",
        [account.id]
    );
    if (pendientes.some((p) => sameEmail(p.email, email))) return;
    // El correo registrado siempre entra: nadie puede llenar el cupo para bloquear al dueño
    if (pendientes.length >= MAX_PENDING_PER_ACCOUNT && !sameEmail(account.email, email)) return;

    await charactersPool.execute(
        'INSERT INTO aa_tienda_password_requests (accountId, email) VALUES (?, ?)',
        [account.id, email]
    );
}

async function borrarClaves(ids) {
    if (ids.length === 0) return;
    await charactersPool.query(
        'UPDATE aa_tienda_password_requests SET new_password = NULL, changed_at = NOW() WHERE id IN (?) AND new_password IS NOT NULL',
        [ids]
    );
}

export async function countPending() {
    const [rows] = await charactersPool.execute(
        "SELECT COUNT(*) AS total FROM aa_tienda_password_requests WHERE status = 'pending'"
    );
    return Number(rows[0].total);
}

export async function listRequests(status) {
    const orden = status === 'pending' ? 'created_at ASC, id ASC' : 'handled_at DESC, id DESC';
    const [rows] = await charactersPool.query(
        `SELECT id, accountId, email, status, new_password, handled_by, handled_at, created_at
         FROM aa_tienda_password_requests WHERE status = ? ORDER BY ${orden} LIMIT 200`,
        [status]
    );
    const ids = [...new Set(rows.map((r) => r.accountId))];
    const [cuentas, protegidas] = await Promise.all([cuentasPorId(ids), cuentasProtegidas(ids)]);

    // Claves cambiadas fuera de la web (por ejemplo, dentro del juego): ya no sirven, se borran
    const vencidas = rows
        .filter((r) => r.new_password && !(cuentas.has(r.accountId) && isGamePasswordValid(cuentas.get(r.accountId), r.new_password)))
        .map((r) => r.id);
    await borrarClaves(vencidas);

    return rows.map((r) => {
        const cuenta = cuentas.get(r.accountId);
        return {
            id: r.id,
            accountId: r.accountId,
            account_name: cuenta ? cuenta.username : null,
            email: r.email,
            registered_email: cuenta && cuenta.email ? cuenta.email : null,
            email_match: Boolean(cuenta && cuenta.email) && sameEmail(cuenta.email, r.email),
            is_soap: Boolean(cuenta) && isSoapAccount(cuenta.username),
            is_protected: protegidas.has(r.accountId),
            status: r.status,
            new_password: vencidas.includes(r.id) ? null : r.new_password,
            handled_by: r.handled_by,
            handled_at: r.handled_at,
            created_at: r.created_at
        };
    });
}

// El core guarda la clave en segundo plano: se espera a verla en la tabla account antes de darla por buena.
async function claveAplicada(accountId, clave) {
    for (let i = 0; i < 25; i++) {
        const cuenta = (await cuentasPorId([accountId])).get(accountId);
        if (cuenta && isGamePasswordValid(cuenta, clave)) return true;
        await esperar(200);
    }
    return false;
}

const enCurso = new Set(); // cuentas que se están reiniciando ahora (evita el doble clic)

export async function resetRequest(id, handledBy) {
    const [rows] = await charactersPool.execute('SELECT accountId, status FROM aa_tienda_password_requests WHERE id = ?', [id]);
    if (rows.length === 0) throw new RequestError('Solicitud no encontrada', 404);
    if (rows[0].status !== 'pending') throw new RequestError('Esta solicitud ya no está pendiente. Recarga la lista.', 409);

    const accountId = rows[0].accountId;
    const cuenta = (await cuentasPorId([accountId])).get(accountId);
    if (!cuenta) throw new RequestError('La cuenta ya no existe. Puedes descartar la solicitud.', 404);
    // Aunque tenga nivel 0: si cambia su contraseña, la tienda pierde la conexión con el worldserver
    if (isSoapAccount(cuenta.username)) {
        throw new RequestError('Es la cuenta que la tienda usa para SOAP: su contraseña no se reinicia desde el panel.', 403);
    }
    if ((await cuentasProtegidas([accountId])).has(accountId)) {
        throw new RequestError('Es una cuenta GM: su contraseña solo se reinicia desde la consola del worldserver.', 403);
    }
    // El nombre va dentro de un comando de GM: sin espacios ni caracteres raros
    if (!/^[\x21-\x7E]+$/.test(cuenta.username)) {
        throw new RequestError('El nombre de esta cuenta tiene caracteres que el comando no admite. Reiníciala desde la consola del worldserver.');
    }

    if (enCurso.has(accountId)) throw new RequestError('Esta cuenta ya se está reiniciando. Espera unos segundos.', 409);
    enCurso.add(accountId);
    try {
        const clave = generarClave();
        try {
            await executeCommand(`.account set password ${cuenta.username} ${clave} ${clave}`);
        } catch (error) {
            console.error('Error reiniciando contraseña por SOAP:', error.message);
            // uncertain: el worldserver no contestó a tiempo, pero pudo ejecutar el comando
            if (!error.uncertain) {
                throw new RequestError(`${causaSoap(error)} La solicitud sigue pendiente.`, 502);
            }
        }
        if (!(await claveAplicada(accountId, clave))) {
            throw new RequestError('No se pudo confirmar el cambio en la cuenta. La solicitud sigue pendiente: vuelve a intentarlo.', 502);
        }

        // Las sesiones web abiertas dejan de valer y se quita la pausa por intentos fallidos
        markPasswordChanged(accountId);
        clearAccountFailures(cuenta.username);
        clearPasswordChangeFailures(accountId);

        const [guardada] = await charactersPool.execute(
            `UPDATE aa_tienda_password_requests
             SET status = 'reset', new_password = ?, handled_by = ?, handled_at = NOW()
             WHERE id = ? AND status = 'pending'`,
            [clave, handledBy, id]
        );
        if (guardada.affectedRows === 0) {
            throw new RequestError('La solicitud cambió mientras se reiniciaba la contraseña. Pide al jugador que envíe otra.', 409);
        }
        return cuenta.username;
    } finally {
        enCurso.delete(accountId);
    }
}

export async function discardRequest(id, handledBy) {
    const [result] = await charactersPool.execute(
        `UPDATE aa_tienda_password_requests SET status = 'discarded', handled_by = ?, handled_at = NOW()
         WHERE id = ? AND status = 'pending'`,
        [handledBy, id]
    );
    if (result.affectedRows === 0) throw new RequestError('Esta solicitud ya no está pendiente. Recarga la lista.', 409);
}

/** ¿La contraseña actual de la cuenta es la temporal que puso el GM? Entonces hay que cambiarla. */
export async function mustChangePassword(account) {
    let rows;
    try {
        [rows] = await charactersPool.execute(
            'SELECT id, new_password FROM aa_tienda_password_requests WHERE accountId = ? AND new_password IS NOT NULL',
            [account.id]
        );
    } catch (error) {
        // Tabla sin crear todavía: el login funciona igual que siempre
        if (error.code === 'ER_NO_SUCH_TABLE') return false;
        throw error;
    }
    const vigentes = rows.filter((r) => isGamePasswordValid(account, r.new_password));
    await borrarClaves(rows.filter((r) => !vigentes.includes(r)).map((r) => r.id));
    return vigentes.length > 0;
}

/** El jugador cambió su contraseña en la web: la temporal ya no sirve y se borra. */
export async function clearTemporaryPasswords(accountId) {
    try {
        await charactersPool.execute(
            'UPDATE aa_tienda_password_requests SET new_password = NULL, changed_at = NOW() WHERE accountId = ? AND new_password IS NOT NULL',
            [accountId]
        );
    } catch (error) {
        // No impide el cambio: el panel también la borra al ver que ya no es la de la cuenta
        if (error.code !== 'ER_NO_SUCH_TABLE') console.error('Error borrando la clave temporal:', error);
    }
}
