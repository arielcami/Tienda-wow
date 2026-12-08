import express from 'express';
import AuthModel from '../models/authModel.js';
import database from '../config/database.js';
import path from 'path';
import { fileURLToPath } from 'url';
import { calculateVerifier } from '../util/srp6Util.js';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { registrationBlocked, noteRegistration } from '../util/registerLimiter.js';

// Usuario: solo letras y números (el juego y otras herramientas no siempre aceptan símbolos).
const USERNAME_RE = /^[A-Za-z0-9]{3,16}$/;
// Contraseña: el cliente 3.3.5a admite hasta 16 caracteres, y solo caracteres simples
// (con acentos u otros símbolos la contraseña del juego no coincide al pasarla a mayúsculas).
const PASSWORD_RE = /^[\x20-\x7E]{8,16}$/;

const router = express.Router();

const { authPool, charactersPool } = database; // Añadir authPool

// Para manejar __dirname en ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Página de registro
router.get('/register', (req, res) => {
    if (req.session.user) {
        return res.redirect('/tienda');
    }

    // Enviar el archivo HTML de registro
    res.sendFile(path.join(__dirname, '../views/registro.html'));
});

// Procesar login
router.post('/login', async (req, res) => {
    const { username, password } = req.body;

    const result = await AuthModel.loginTienda(username, password, req.ip);

    if (result.success) {
        req.session.regenerate((err) => {
            if (err) {
                console.error('Error regenerando sesión:', err);
                return res.redirect(`/auth/login?error=${encodeURIComponent('Error del servidor')}`);
            }
            // loginAt: permite anular esta sesión si después se cambia la contraseña
            req.session.user = { ...result.user, loginAt: Date.now() };
            req.session.save(() => res.redirect('/tienda'));
        });
    } else {
        res.redirect(`/auth/login?error=${encodeURIComponent(result.message)}`);
    }
});

// Procesar registro de cuenta
router.post('/register', async (req, res) => {
    let accountId = null;

    try {
        // Límite de cuentas nuevas por IP (frena la creación masiva de cuentas)
        if (registrationBlocked(req.ip)) {
            return res.status(429).json({
                success: false,
                message: 'Se crearon demasiadas cuentas desde tu conexión. Intenta de nuevo más tarde.'
            });
        }

        const { username, password, confirmPassword } = req.body;

        // 1. Validaciones básicas (igual que en Java y frontend)
        if (typeof username !== 'string' || typeof password !== 'string' || typeof confirmPassword !== 'string' ||
            !username || !password || !confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'Por favor complete todos los campos.'
            });
        }

        if (username.length < 3 || username.length > 16) {
            return res.status(400).json({
                success: false,
                message: 'El nombre de usuario debe tener entre 3 y 16 caracteres.'
            });
        }

        if (!USERNAME_RE.test(username)) {
            return res.status(400).json({
                success: false,
                message: 'El nombre de usuario solo puede tener letras y números (sin espacios, acentos ni símbolos).'
            });
        }

        if (password.length < 8 || password.length > 16) {
            return res.status(400).json({
                success: false,
                message: 'La contraseña debe tener entre 8 y 16 caracteres.'
            });
        }

        if (!PASSWORD_RE.test(password)) {
            return res.status(400).json({
                success: false,
                message: 'La contraseña solo puede tener letras sin acentos, números y símbolos comunes (sin ñ ni acentos).'
            });
        }

        if (password !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'Las contraseñas no coinciden.'
            });
        }

        const usernameLower = username.toLowerCase();
        const usernameUpper = username.toUpperCase();
        const passwordUpper = password.toUpperCase();

        // 2. Verificar si usuario ya existe en AMBAS tablas
        const [existingCoreAccounts] = await authPool.execute(
            'SELECT id FROM account WHERE username = ?',
            [usernameLower]
        );

        const [existingTiendaAccounts] = await authPool.execute(
            'SELECT accountId FROM aa_tienda_login WHERE accountUsername = ?',
            [usernameLower]
        );

        if (existingCoreAccounts.length > 0 || existingTiendaAccounts.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'El nombre de usuario ya está en uso. Por favor, elija otro.'
            });
        }

        // 3. Generar salt aleatorio de 32 bytes para SRP6 (Core)
        const salt = crypto.randomBytes(32);

        // 4. Calcular verifier SRP6 para el core
        const verifier = calculateVerifier(usernameUpper, passwordUpper, salt);

        // 5. Insertar en la BD del core (acore_auth.account)
        const [coreResult] = await authPool.execute(
            `INSERT INTO account (username, salt, verifier, session_key, email, reg_mail, expansion, last_ip, last_attempt_ip, failed_logins, locked, lock_country, online, 
              mutetime, mutereason, muteby, locale, os, recruiter, totaltime) VALUES (?, ?, ?, NULL, '', '', 2, '127.0.0.1', '127.0.0.1', 0, 0, '00', 0, 0, '', '', 0, '', 0, 0)`,
            [usernameLower, salt, verifier]
        );

        accountId = coreResult.insertId;

        // 6. Cifrar contraseña para la tienda con bcrypt (mismo método que AuthModel usa)
        const tiendaPasswordHash = await bcrypt.hash(password, 10);

        // 7. Insertar en la tabla de login de la tienda (aa_tienda_login)
        // Nota: try = 1 (intentos), como en tu script original
        await authPool.execute(
            'INSERT INTO aa_tienda_login (accountId, accountUsername, password, try) VALUES (?, ?, ?, 1)',
            [accountId, usernameLower, tiendaPasswordHash]
        );

        // 8. Crear entrada en la tabla de tokens (si existe en characters DB)
        try {
            await charactersPool.execute(
                'INSERT INTO aa_tienda_tokens (accountId, tokens) VALUES (?, 0)',
                [accountId]
            );
        } catch (tokenError) {
            // Ignorar si la tabla no existe o hay error
            // console.log('Nota: No se pudo crear entrada de tokens:', tokenError.message);
        }

        // Cuenta creada: cuenta para el límite por IP
        noteRegistration(req.ip);

        // 9. Log de éxito
        //(`Cuenta creada: ${usernameLower} (ID: ${accountId})`);
        //console.log(`   - Core: account table (SRP6)`);
        //console.log(`   - Tienda: aa_tienda_login (bcrypt)`);
        //console.log(`   - Tokens: aa_tienda_tokens creada`);

        return res.json({
            success: true,
            message: '¡Cuenta creada exitosamente! Ya puedes iniciar sesión.',
            accountId: accountId
        });

    } catch (error) {
        console.error('Error en registro:', error);

        // Rollback en caso de error
        if (accountId) {
            try {
                // Intentar eliminar de aa_tienda_login (en auth DB)
                try {
                    await authPool.execute('DELETE FROM aa_tienda_login WHERE accountId = ?', [accountId]);
                    // console.log(`Rollback: Eliminado de aa_tienda_login (ID: ${accountId})`);
                } catch (tiendaError) {
                    // console.log('No se pudo eliminar de aa_tienda_login:', tiendaError.message);
                }

                // Eliminar del core account
                await authPool.execute('DELETE FROM account WHERE id = ?', [accountId]);
                // console.log(`Rollback: Eliminado de account table (ID: ${accountId})`);

                // Intentar eliminar tokens (en characters DB)
                try {
                    await charactersPool.execute('DELETE FROM aa_tienda_tokens WHERE accountId = ?', [accountId]);
                } catch (tokenError) {
                    // Ignorar error de tokens
                }

            } catch (rollbackError) {
                console.error('Error durante rollback:', rollbackError);
            }
        }

        // Mensajes de error específicos
        let errorMessage = 'Error interno del servidor al crear la cuenta.';

        if (error.code === 'ER_DUP_ENTRY') {
            errorMessage = 'El nombre de usuario ya existe. Por favor, elija otro.';
        } else if (error.code === 'ER_NO_REFERENCED_ROW_2') {
            errorMessage = 'Error de integridad referencial en la base de datos.';
        } else if (error.message.includes('bcrypt')) {
            errorMessage = 'Error al cifrar la contraseña.';
        }

        return res.status(500).json({
            success: false,
            message: errorMessage
        });
    }
});

// Logout
router.get('/logout', (req, res) => {
    req.session.destroy(() => {
        res.clearCookie('wowstore.sid');
        res.redirect('/auth/login');
    });
});

export default router;