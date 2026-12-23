import database from '../config/database.js';
import { isGamePasswordValid } from '../util/gamePassword.js';
import { reserveIp, reserveAccount, registerSuccess } from '../util/loginLimiter.js';
import { isAccountBanned, BANNED_MESSAGE } from '../util/accountGuard.js';
import { mustChangePassword } from './passwordRequestModel.js';

const { authPool, charactersPool } = database;

class AuthModel {
    // Verificar credenciales con la contraseña del juego (tabla account de la DB auth)
    static async loginTienda(username, password, ip = 'desconocida') {
        // Mismo mensaje si el usuario no existe o la clave es incorrecta:
        // así no se puede averiguar qué cuentas existen.
        const INVALID = { success: false, message: 'Usuario o contraseña incorrectos' };

        if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
            return INVALID;
        }

        const pausa = (min) => ({ success: false, message: `Demasiados intentos fallidos. Intenta de nuevo en ${min} minuto(s).` });

        // El intento se cuenta desde ya; si la contraseña es correcta, se descuenta más abajo.
        const porIp = reserveIp(ip);
        if (porIp.blocked) return pausa(porIp.retryInMin);

        try {
            const [rows] = await authPool.execute(
                'SELECT id, username, salt, verifier FROM account WHERE username = ?',
                [username]
            );

            const porCuenta = reserveAccount(rows.length > 0 ? rows[0].username : username);
            if (porCuenta.blocked) return pausa(porCuenta.retryInMin);

            if (rows.length === 0) {
                return INVALID;
            }

            const account = rows[0];

            // Verificar contraseña
            if (!isGamePasswordValid(account, password)) {
                return INVALID;
            }

            // Contraseña correcta: este intento no cuenta como fallo
            registerSuccess(account.username, ip);

            // Cuenta suspendida en el juego: no entra a la tienda
            if (await isAccountBanned(account.id)) {
                return { success: false, message: BANNED_MESSAGE };
            }

            // ¿Entró con la clave temporal que le puso el GM? Entonces solo podrá cambiarla
            const cambioObligatorio = await mustChangePassword(account);

            // Las cuentas creadas fuera de la tienda no tienen fila de tokens: se crea en 0
            await AuthModel.ensureTokensRow(account.id);

            return { 
                success: true, 
                user: { 
                    accountId: account.id, 
                    username: account.username.toLowerCase(),
                    mustChangePassword: cambioObligatorio
                } 
            };

        } catch (error) {
            console.error('Error en login:', error);
            return { success: false, message: 'Error del servidor' };
        }
    }

    // Crear la fila de tokens (en 0) si la cuenta no la tiene. Si ya existe, no la modifica.
    static async ensureTokensRow(accountId) {
        try {
            await charactersPool.execute(
                'INSERT IGNORE INTO aa_tienda_tokens (accountId, tokens) VALUES (?, 0)',
                [accountId]
            );
        } catch (error) {
            // No impide entrar a la tienda
            console.error('Error creando la fila de tokens:', error);
        }
    }

    // Obtener tokens del usuario
    static async getUserTokens(accountId) {
        try {
            const [rows] = await charactersPool.execute(
                'SELECT tokens FROM aa_tienda_tokens WHERE accountId = ?',
                [accountId]
            );
            return rows.length > 0 ? rows[0].tokens : 0;
        } catch (error) {
            console.error('Error obteniendo tokens:', error);
            return 0;
        }
    }
}

export default AuthModel;