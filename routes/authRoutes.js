import express from 'express';
import AuthModel from '../models/authModel.js';
import database from '../config/database.js';
import path from 'path';
import { fileURLToPath } from 'url';
import { calculateVerifier } from '../util/srp6Util.js';
import crypto from 'crypto';
import { reserveRegistration, releaseRegistration } from '../util/registerLimiter.js';
import { reserveRecovery } from '../util/recoveryLimiter.js';
import { cleanEmail } from '../util/email.js';
import { createRequest } from '../models/passwordRequestModel.js';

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
            req.session.save(() => res.redirect(result.user.mustChangePassword ? '/cambiar-clave' : '/tienda'));
        });
    } else {
        // El error se muestra en el paso 2 (contraseña); la cuenta ya está escrita
        res.redirect(`/auth/clave?error=${encodeURIComponent(result.message)}`);
    }
});

// "Olvidé mi contraseña": deja una solicitud para que un GM la atienda.
// Responde lo mismo exista o no la cuenta.
router.post('/forgot-password', async (req, res) => {
    try {
        const { username, email } = req.body || {};
        const correo = cleanEmail(email);

        if (typeof username !== 'string' || !username.trim() || username.length > 32) {
            return res.status(400).json({ success: false, message: 'Escribe el nombre de tu cuenta.' });
        }
        if (!correo) {
            return res.status(400).json({ success: false, message: 'Escribe un correo electrónico válido.' });
        }
        if (!reserveRecovery(req.ip)) {
            return res.status(429).json({ success: false, message: 'Enviaste demasiadas solicitudes. Intenta de nuevo en una hora.' });
        }

        await createRequest(username.trim(), correo);
        res.json({ success: true, message: 'Solicitud enviada' });
    } catch (error) {
        console.error('Error creando solicitud de contraseña:', error);
        res.status(500).json({ success: false, message: 'No se pudo enviar la solicitud. Intenta de nuevo en unos minutos.' });
    }
});

// Procesar registro de cuenta
router.post('/register', async (req, res) => {
    let accountId = null;
    let cupoReservado = false;

    try {
        const { username, email, password, confirmPassword } = req.body;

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

        // Correo: con él se comprueba al dueño si después olvida su contraseña
        const correo = cleanEmail(email);
        if (!correo) {
            return res.status(400).json({
                success: false,
                message: 'Escribe un correo electrónico válido.'
            });
        }

        // Límite de cuentas nuevas por IP (frena la creación masiva de cuentas).
        // El cupo se aparta aquí y se devuelve más abajo si la cuenta no llega a crearse.
        cupoReservado = reserveRegistration(req.ip);
        if (!cupoReservado) {
            return res.status(429).json({
                success: false,
                message: 'Se crearon demasiadas cuentas desde tu conexión. Intenta de nuevo más tarde.'
            });
        }

        const usernameLower = username.toLowerCase();
        const usernameUpper = username.toUpperCase();
        const passwordUpper = password.toUpperCase();

        // 2. Verificar si usuario ya existe
        const [existingCoreAccounts] = await authPool.execute(
            'SELECT id FROM account WHERE username = ?',
            [usernameLower]
        );

        if (existingCoreAccounts.length > 0) {
            releaseRegistration(req.ip);
            return res.status(400).json({
                success: false,
                message: 'El nombre de usuario ya está en uso. Por favor, elija otro.'
            });
        }

        // 3. Generar salt aleatorio de 32 bytes para SRP6 (Core)
        const salt = crypto.randomBytes(32);

        // 4. Calcular verifier SRP6 para el core
        const verifier = calculateVerifier(usernameUpper, passwordUpper, salt);

        // 5. Insertar en la BD del core (acore_auth.account).
        // Es la única contraseña: sirve para el juego y para la tienda.
        const [coreResult] = await authPool.execute(
            `INSERT INTO account (username, salt, verifier, session_key, email, reg_mail, expansion, last_ip, last_attempt_ip, failed_logins, locked, lock_country, online, 
              mutetime, mutereason, muteby, locale, os, recruiter, totaltime) VALUES (?, ?, ?, NULL, ?, ?, 2, '127.0.0.1', '127.0.0.1', 0, 0, '00', 0, 0, '', '', 0, '', 0, 0)`,
            [usernameLower, salt, verifier, correo, correo]
        );

        accountId = coreResult.insertId;

        // 6. Crear entrada en la tabla de tokens (si existe en characters DB)
        try {
            await charactersPool.execute(
                'INSERT INTO aa_tienda_tokens (accountId, tokens) VALUES (?, 0)',
                [accountId]
            );
        } catch (tokenError) {
            // Ignorar si la tabla no existe o hay error
            // console.log('Nota: No se pudo crear entrada de tokens:', tokenError.message);
        }

        // 7. Log de éxito
        //(`Cuenta creada: ${usernameLower} (ID: ${accountId})`);
        //console.log(`   - Core: account table (SRP6)`);
        //console.log(`   - Tokens: aa_tienda_tokens creada`);

        return res.json({
            success: true,
            message: '¡Cuenta creada exitosamente! Ya puedes iniciar sesión.',
            accountId: accountId
        });

    } catch (error) {
        console.error('Error en registro:', error);

        if (cupoReservado) releaseRegistration(req.ip);

        // Rollback en caso de error
        if (accountId) {
            try {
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