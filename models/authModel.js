import database from '../config/database.js';
import bcrypt from 'bcryptjs';
import { isBlocked, registerFailure, registerSuccess } from '../util/loginLimiter.js';
import { isAccountBanned, BANNED_MESSAGE } from '../util/accountGuard.js';

const { authPool, charactersPool } = database;

class AuthModel {
    // Verificar credenciales en aa_tienda_login
    static async loginTienda(username, password, ip = 'desconocida') {
        // Mismo mensaje si el usuario no existe o la clave es incorrecta:
        // así no se puede averiguar qué cuentas existen.
        const INVALID = { success: false, message: 'Usuario o contraseña incorrectos' };

        if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
            return INVALID;
        }

        const block = isBlocked(username, ip);
        if (block.blocked) {
            return { success: false, message: `Demasiados intentos fallidos. Intenta de nuevo en ${block.retryInMin} minuto(s).` };
        }

        // true en cuanto este intento se contó como fallido (para no contarlo dos veces)
        let falloContado = false;

        try {
            const [rows] = await authPool.execute(
                'SELECT * FROM aa_tienda_login WHERE accountUsername = ?',
                [username]
            );

            if (rows.length === 0) {
                registerFailure(username, ip);
                falloContado = true;
                return INVALID;
            }

            const user = rows[0];

            // Verificar contraseña
            const passwordMatch = await bcrypt.compare(password, user.password);

            if (!passwordMatch) {
                // Primero se cuenta el fallo en el limitador: así, pase lo que pase con la base de datos,
                // el intento siempre frena a quien prueba contraseñas.
                registerFailure(username, ip);
                falloContado = true;

                // Contador en la BD solo como registro. LEAST evita pasarse del máximo de la columna
                // (TINYINT, 127): antes, al llegar a 127 el UPDATE fallaba y el límite de intentos se perdía.
                try {
                    await authPool.execute(
                        'UPDATE aa_tienda_login SET try = LEAST(try + 1, 100) WHERE accountUsername = ?',
                        [username]
                    );
                } catch (contadorError) {
                    console.error('Error actualizando el contador de intentos:', contadorError);
                }
                return INVALID;
            }

            // Cuenta suspendida en el juego: no entra a la tienda
            if (await isAccountBanned(user.accountId)) {
                return { success: false, message: BANNED_MESSAGE };
            }

            registerSuccess(username);

            // Resetear intentos en login exitoso
            await authPool.execute('UPDATE aa_tienda_login SET try = 0 WHERE accountUsername = ?', [username]);

            return { 
                success: true, 
                user: { 
                    accountId: user.accountId, 
                    username: user.accountUsername 
                } 
            };

        } catch (error) {
            console.error('Error en login:', error);
            // Un error también cuenta como intento: provocar errores no sirve para saltarse el límite
            if (!falloContado) {
                registerFailure(username, ip);
            }
            return { success: false, message: 'Error del servidor' };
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