import express from 'express';
import database from '../config/database.js';
import crypto from 'crypto';
import { isGamePasswordValid } from '../util/gamePassword.js';
import { clearTemporaryPasswords } from '../models/passwordRequestModel.js';
import { cleanEmail } from '../util/email.js';
import { calculateVerifier } from '../util/srp6Util.js';
import { reservePasswordChange, clearPasswordChangeFailures } from '../util/loginLimiter.js';
import { markPasswordChanged } from '../util/accountGuard.js';
import { listPurchases } from '../models/purchaseHistoryModel.js';

// Misma regla que en el registro: 8 a 16 caracteres simples (el cliente 3.3.5a admite hasta 16)
const PASSWORD_RE = /^[\x20-\x7E]{8,16}$/;

const router = express.Router();
const { authPool } = database;

// Middleware para verificar autenticación (ya existe en app.js, pero lo incluimos por seguridad)
const requireAuth = (req, res, next) => {
    if (req.session.user && req.session.user.accountId) {
        next();
    } else {
        res.status(401).json({ error: 'No autenticado' });
    }
};

// Aplicar middleware a todas las rutas
router.use(requireAuth);

// Obtener información de la cuenta del usuario
router.get('/info', async (req, res) => {
    try {
        const accountId = req.session.user.accountId;

        // Obtener información básica de la cuenta del core
        const [accountRows] = await authPool.execute(
            `SELECT 
                username,
                email,
                joindate,
                last_ip,
                online,
                expansion,
                mutetime,
                mutereason,
                muteby,
                os,
                totaltime
            FROM account 
            WHERE id = ?`,
            [accountId]
        );

        if (accountRows.length === 0) {
            return res.status(404).json({ error: 'Cuenta no encontrada' });
        }

        const accountInfo = accountRows[0];

        // Formatear fechas y tiempos
        const formattedInfo = {
            username: accountInfo.username,
            email: accountInfo.email || '',
            joindate: accountInfo.joindate ? new Date(accountInfo.joindate).toLocaleString('es-ES') : 'No disponible',
            last_ip: accountInfo.last_ip || 'No registrada',
            online: accountInfo.online === 1 ? 'En línea' : 'Desconectado',
            expansion: getExpansionName(accountInfo.expansion),
            mutetime: formatMuteTime(accountInfo.mutetime),
            mutereason: accountInfo.mutereason || 'No aplica',
            muteby: accountInfo.muteby || 'Nadie',
            os: getOSName(accountInfo.os),
            totaltime: formatPlayTime(accountInfo.totaltime)
        };

        res.json({
            success: true,
            account: formattedInfo
        });

    } catch (error) {
        console.error('Error obteniendo información de cuenta:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// Historial de compras de la cuenta: objetos y servicios, de la más reciente a la más antigua
router.get('/purchases', async (req, res) => {
    try {
        res.json({ success: true, ...(await listPurchases(req.session.user.accountId)) });
    } catch (error) {
        console.error('Error obteniendo historial de compras:', error);
        res.status(500).json({ success: false, error: 'Error del servidor' });
    }
});

// Cambiar contraseña del usuario (la del juego, que es la misma de la tienda)
router.post('/change-password', async (req, res) => {
    let connection;
    
    try {
        const { currentPassword, newPassword, confirmPassword } = req.body;
        const accountId = req.session.user.accountId;

        // 1. Validaciones básicas
        if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || typeof confirmPassword !== 'string' ||
            !currentPassword || !newPassword || !confirmPassword) {
            return res.status(400).json({
                success: false,
                error: 'Todos los campos son obligatorios'
            });
        }

        if (newPassword !== confirmPassword) {
            return res.status(400).json({
                success: false,
                error: 'Las nuevas contraseñas no coinciden'
            });
        }

        if (newPassword.length < 8 || newPassword.length > 16) {
            return res.status(400).json({
                success: false,
                error: 'La nueva contraseña debe tener entre 8 y 16 caracteres'
            });
        }

        if (!PASSWORD_RE.test(newPassword)) {
            return res.status(400).json({
                success: false,
                error: 'La nueva contraseña solo puede tener letras sin acentos, números y símbolos comunes (sin ñ ni acentos)'
            });
        }

        // El juego no distingue mayúsculas: "Clave123" y "CLAVE123" son la misma
        if (newPassword.toUpperCase() === currentPassword.toUpperCase()) {
            return res.status(400).json({
                success: false,
                error: 'La nueva contraseña debe ser distinta de la actual'
            });
        }

        // Límite de intentos con la contraseña actual incorrecta (como en el login).
        // Se cuenta antes de revisarla; si es correcta, el contador se borra al terminar.
        const bloqueo = reservePasswordChange(accountId);
        if (bloqueo.blocked) {
            return res.status(429).json({
                success: false,
                error: `Demasiados intentos fallidos. Intenta de nuevo en ${bloqueo.retryInMin} minuto(s).`
            });
        }

        // 2. Obtener conexión para transacción
        connection = await authPool.getConnection();
        await connection.beginTransaction();

        // 3. Verificar contraseña actual en account (SRP6)
        const [accountRows] = await connection.execute(
            'SELECT username, salt, verifier FROM account WHERE id = ? FOR UPDATE',
            [accountId]
        );

        if (accountRows.length === 0) {
            await connection.rollback();
            return res.status(404).json({
                success: false,
                error: 'Cuenta no encontrada'
            });
        }

        const account = accountRows[0];
        const isCurrentPasswordValid = isGamePasswordValid(account, currentPassword);

        if (!isCurrentPasswordValid) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                error: 'La contraseña actual es incorrecta'
            });
        }

        // 4. Actualizar account (SRP6)
        // Generar nuevo salt
        const newSalt = crypto.randomBytes(32);
        
        // Calcular nuevo verifier (SRP6)
        const usernameUpper = account.username.toUpperCase();
        const passwordUpper = newPassword.toUpperCase();
        const newVerifier = calculateVerifier(usernameUpper, passwordUpper, newSalt);

        // Actualizar tabla account
        await connection.execute(
            'UPDATE account SET salt = ?, verifier = ? WHERE id = ?',
            [newSalt, newVerifier, accountId]
        );

        // 5. Confirmar transacción
        await connection.commit();

        // Las demás sesiones de esta cuenta dejan de valer (por si alguien tenía una robada).
        // La sesión actual sigue: el navegador cierra sesión por su cuenta tras el cambio.
        clearPasswordChangeFailures(accountId);
        markPasswordChanged(accountId);
        req.session.user.loginAt = Date.now() + 1;

        // Si era una clave temporal puesta por un GM: se borra y se levanta el cambio obligatorio
        await clearTemporaryPasswords(accountId);
        req.session.user.mustChangePassword = false;

        // 6. Registrar el cambio (opcional)
        // console.log(`Contraseña cambiada para cuenta ID: ${accountId}, Usuario: ${account.username}`);

        res.json({
            success: true,
            message: 'Contraseña cambiada exitosamente. Tu nueva contraseña funciona tanto en la tienda como en el juego.'
        });

    } catch (error) {
        // 7. Rollback en caso de error
        if (connection) {
            await connection.rollback();
        }
        
        console.error('Error cambiando contraseña:', error);
        
        let errorMessage = 'Error interno del servidor';
        if (error.code === 'ER_DUP_ENTRY') {
            errorMessage = 'Error de duplicación en base de datos';
        }

        res.status(500).json({
            success: false,
            error: errorMessage
        });
    } finally {
        // 8. Liberar conexión
        if (connection) {
            connection.release();
        }
    }
});

// Guardar el correo de la cuenta. Pide la contraseña: con este correo se comprueba al dueño
// cuando alguien solicita recuperar la cuenta.
router.post('/email', async (req, res) => {
    try {
        const { currentPassword, email } = req.body || {};
        const accountId = req.session.user.accountId;
        const correo = cleanEmail(email);

        if (!correo) {
            return res.status(400).json({ success: false, error: 'Escribe un correo electrónico válido.' });
        }
        if (typeof currentPassword !== 'string' || !currentPassword) {
            return res.status(400).json({ success: false, error: 'Escribe tu contraseña actual.' });
        }

        // Mismo límite que el cambio de contraseña: 5 fallos en 15 minutos
        const bloqueo = reservePasswordChange(accountId);
        if (bloqueo.blocked) {
            return res.status(429).json({
                success: false,
                error: `Demasiados intentos fallidos. Intenta de nuevo en ${bloqueo.retryInMin} minuto(s).`
            });
        }

        const [rows] = await authPool.execute('SELECT username, salt, verifier FROM account WHERE id = ?', [accountId]);
        if (rows.length === 0) {
            return res.status(404).json({ success: false, error: 'Cuenta no encontrada' });
        }
        if (!isGamePasswordValid(rows[0], currentPassword)) {
            return res.status(400).json({ success: false, error: 'La contraseña actual es incorrecta' });
        }
        clearPasswordChangeFailures(accountId);

        await authPool.execute('UPDATE account SET email = ? WHERE id = ?', [correo, accountId]);
        res.json({ success: true, email: correo, message: 'Correo guardado' });
    } catch (error) {
        console.error('Error guardando correo:', error);
        res.status(500).json({ success: false, error: 'Error interno del servidor' });
    }
});

// Funciones auxiliares para formatear datos
function getExpansionName(expansionId) {
    const expansions = {
        0: 'Vanilla',
        1: 'The Burning Crusade',
        2: 'Wrath of the Lich King',
        3: 'Cataclysm',
        4: 'Mists of Pandaria',
        5: 'Warlords of Draenor',
        6: 'Legion',
        7: 'Battle for Azeroth',
        8: 'Shadowlands',
        9: 'Dragonflight',
        10: 'The War Within',
        11: 'Midnight',
        12: 'The Last Titan'
    };
    return expansions[expansionId] || `Expansión ${expansionId}`;
}

function getOSName(osCode) {
    const osNames = {
        'Win': 'Windows',
        'Mac': 'Mac OS',
        'Lin': 'Linux',
        '': 'No registrado'
    };
    return osNames[osCode] || osCode;
}

function formatMuteTime(mutetime) {
    const muteTime = Number(mutetime);
    
    // No silenciado
    if (!muteTime || muteTime <= 0) {
        return 'No silenciado';
    }
    
    // Silencio permanente
    if (muteTime === 1) {
        return 'Silenciado permanentemente';
    }
    
    const now = Math.floor(Date.now() / 1000);
    
    // Si es timestamp futuro, muestra tiempo restante
    if (muteTime > now) {
        const remaining = muteTime - now;
        const days = Math.floor(remaining / 86400);
        const hours = Math.floor((remaining % 86400) / 3600);
        const minutes = Math.floor((remaining % 3600) / 60);
        
        if (days > 0) {
            return `${days}d ${hours}h ${minutes}m restantes`;
        } else if (hours > 0) {
            return `${hours}h ${minutes}m restantes`;
        } else {
            return `${minutes}m restantes`;
        }
    }
    
    // Para cualquier otro caso (pasado o valor extraño)
    return 'Silencio expirado';
}

function formatPlayTime(seconds) {
    if (!seconds || seconds <= 0) {
        return '0 horas';
    }
    
    const hours = Math.floor(seconds / 3600);
    const days = Math.floor(hours / 24);
    const remainingHours = hours % 24;
    
    if (days > 0) {
        return `${days} días, ${remainingHours} horas`;
    } else {
        return `${hours} horas`;
    }
}

export default router;