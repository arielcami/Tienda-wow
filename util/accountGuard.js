// accountGuard.js - Controles de seguridad de la cuenta en la tienda:
//   - cuentas baneadas en el juego (no pueden entrar ni comprar),
//   - sesiones anuladas al cambiar la contraseña,
//   - mensajes de error seguros para el jugador (sin detalles internos).

import database from '../config/database.js';

const { authPool } = database;

export const BANNED_MESSAGE = 'Tu cuenta está suspendida. No puedes usar la tienda mientras dure la suspensión.';

/**
 * ¿La cuenta tiene un baneo activo en el juego?
 * Mismo criterio que AzerothCore: active = 1 y, o es permanente (unbandate = bandate),
 * o todavía no vence (unbandate en el futuro).
 */
export async function isAccountBanned(accountId) {
    const [rows] = await authPool.execute(
        `SELECT 1 FROM account_banned
         WHERE id = ? AND active = 1 AND (unbandate = bandate OR unbandate > UNIX_TIMESTAMP())
         LIMIT 1`,
        [accountId]
    );
    return rows.length > 0;
}

/** Middleware para las rutas de compra: una cuenta baneada no puede comprar. */
export async function rejectBanned(req, res, next) {
    try {
        if (await isAccountBanned(req.session.user.accountId)) {
            return res.status(403).json({ success: false, error: BANNED_MESSAGE });
        }
        next();
    } catch (error) {
        console.error('Error revisando baneo de la cuenta:', error);
        res.status(500).json({ success: false, error: 'Error del servidor' });
    }
}

// Momento del último cambio de contraseña de cada cuenta. Se guarda en memoria, igual que
// las sesiones: si el portal se reinicia, se pierden ambas cosas a la vez.
const passwordChangedAt = new Map();

/** Anula las sesiones de la cuenta iniciadas antes de este momento. */
export function markPasswordChanged(accountId) {
    passwordChangedAt.set(Number(accountId), Date.now());
}

/**
 * Middleware general: si la contraseña de la cuenta cambió después de que esta sesión
 * inició, la sesión deja de valer (por ejemplo, la de alguien que la había robado).
 */
export function sessionGuard(req, res, next) {
    const user = req.session && req.session.user;
    if (user) {
        const cambio = passwordChangedAt.get(Number(user.accountId));
        if (cambio && (Number(user.loginAt) || 0) < cambio) {
            delete req.session.user;
        }
    }
    next();
}

const GENERIC_MESSAGE = 'No se pudo completar la operación. Intenta de nuevo en unos minutos.';

/**
 * Mensaje de error que se le muestra al jugador. Los errores esperados ("Tokens insuficientes",
 * "Nivel mínimo requerido"...) se muestran tal cual; los internos (MySQL, worldserver, red)
 * se reemplazan por un mensaje genérico. El detalle completo queda en el log del portal.
 */
export function publicMessage(error) {
    const mensaje = String((error && error.message) || '');
    const codigo = error && typeof error.code === 'string' ? error.code : '';
    const interno = Boolean(error && error.sqlMessage)
        || /^(ER_|E[A-Z]{3,})/.test(codigo)
        || /SOAP|worldserver|ECONN|ETIMEDOUT|socket|connect\b/i.test(mensaje);
    return interno || !mensaje ? GENERIC_MESSAGE : mensaje;
}
