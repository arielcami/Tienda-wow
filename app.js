import express from 'express';
import session from 'express-session';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { sessionGuard } from './util/accountGuard.js';


// Para manejar __dirname en ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Importar rutas
import authRoutes from './routes/authRoutes.js';
import itemRoutes from './routes/itemRoutes.js';
import purchaseRoutes from './routes/purchaseRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import servicesRoutes from './routes/servicesRoutes.js';
import accountRoutes from './routes/accountRoutes.js';
import rankingRoutes from './routes/rankingRoutes.js';
import arenaRoutes from './routes/arenaRoutes.js';
import killRoutes from './routes/killRoutes.js';
import pvpRoutes from './routes/pvpRoutes.js';
import passwordRequestRoutes from './routes/passwordRequestRoutes.js';
import tokenRoutes from './routes/tokenRoutes.js';
import { iniciarTemporadas } from './services/temporadas.js';
import { serverStatus } from './services/serverStatus.js';
import { realmlistAddress } from './services/realmlist.js';

const app = express();
const PORT = process.env.PORT || 3000;

// No anunciar que el servidor usa Express
app.disable('x-powered-by');

// Si el portal está detrás de un proxy (Nginx, Cloudflare, etc.) pon TRUST_PROXY=1 en .env
// para que req.ip sea la IP real del jugador y no la del proxy.
if (process.env.TRUST_PROXY) {
    app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
}

// Cabeceras básicas de seguridad
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
});

// Secreto de sesión: debe venir de .env (SESSION_SECRET). Si falta, se genera uno al azar
// (funciona, pero todos los jugadores pierden la sesión cada vez que reinicias el portal).
let sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret) {
    sessionSecret = crypto.randomBytes(32).toString('hex');
    console.warn('[AVISO] SESSION_SECRET no está en .env: se usó uno temporal. Las sesiones se perderán al reiniciar.');
}

// Configuración
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(session({
    name: 'wowstore.sid',
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,                                  // JavaScript del navegador no puede leer la cookie
        sameSite: 'lax',                                 // otros sitios no pueden enviar peticiones con tu sesión
        secure: process.env.COOKIE_SECURE === 'true',    // pon COOKIE_SECURE=true cuando uses HTTPS
        maxAge: 12 * 60 * 60 * 1000                      // la sesión dura 12 horas
    }
}));

// Sesiones anuladas: si la contraseña de la cuenta cambió después de iniciar esta sesión, deja de valer
app.use(sessionGuard);

// Quien entró con la clave temporal que le puso un GM solo puede cambiarla (o cerrar sesión)
app.use((req, res, next) => {
    if (!req.session.user || !req.session.user.mustChangePassword) return next();
    const ruta = req.path.toLowerCase();
    if (ruta.startsWith('/auth/') || ruta === '/cambiar-clave' || ruta === '/api/account/change-password') return next();
    if (ruta.startsWith('/api/')) {
        return res.status(403).json({ success: false, error: 'Primero cambia tu contraseña temporal.' });
    }
    res.redirect('/cambiar-clave');
});

// Middleware para verificar autenticación
const requireAuth = (req, res, next) => {
    if (req.session.user) {
        next();
    } else {
        res.redirect('/auth/login');
    }
};

// ¿La sesión es de la cuenta de administrador? (ID 1)
// Se usa el ID guardado en la sesión al iniciar sesión, no el nombre de usuario:
// así ningún nombre parecido (mayúsculas, acentos) puede confundirse con el del admin.
function esAdmin(user) {
    return Boolean(user) && Number(user.accountId) === 1;
}

// Middleware para verificar admin
const requireAdmin = (req, res, next) => {
    if (!req.session.user) {
        return res.status(401).json({
            error: 'Acceso denegado: No autenticado'
        });
    }

    if (!esAdmin(req.session.user)) {
        return res.status(403).json({
            error: 'Acceso denegado: No tiene permisos de administrador'
        });
    }

    req.adminAccountId = 1;
    req.adminUsername = req.session.user.username;
    next();
};

// Va antes de las rutas de /api/admin: cualquier jugador con sesión puede preguntar si es admin.
app.get('/api/admin/check', requireAuth, (req, res) => {
    res.json({ isAdmin: esAdmin(req.session.user) });
});

// Estado del servidor del juego para la página principal (pública, sin sesión)
app.get('/api/status', async (req, res) => {
    try {
        res.json({ success: true, ...(await serverStatus()) });
    } catch (error) {
        console.error('Error consultando el estado del servidor:', error);
        res.status(500).json({ success: false, error: 'Error del servidor' });
    }
});

// Dirección para realmlist.wtf, en el login y en la portada (pública, sin sesión)
app.get('/api/realmlist', async (req, res) => {
    try {
        res.json({ success: true, address: await realmlistAddress() });
    } catch (error) {
        console.error('Error consultando el realmlist:', error);
        res.status(500).json({ success: false, error: 'Error del servidor' });
    }
});

// Usar rutas
app.use('/auth', authRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/purchase', purchaseRoutes);
app.use('/api/admin/password-requests', requireAdmin, passwordRequestRoutes);
app.use('/api/admin/tokens', requireAdmin, tokenRoutes);
app.use('/api/admin', requireAdmin, adminRoutes);
app.use('/api/services', requireAuth, servicesRoutes);
app.use('/api/account', requireAuth, accountRoutes);
app.use('/api/rankings', requireAuth, rankingRoutes);
app.use('/api/arena', requireAuth, arenaRoutes);
app.use('/api/kills', requireAuth, killRoutes);
app.use('/api/pvp', requireAuth, pvpRoutes);

// Servir archivos estáticos
app.use('/icons', express.static(path.join(__dirname, 'public/icon_images')));
app.use('/tooltips', express.static(path.join(__dirname, 'public/tooltips')));
app.get('/favicon.ico', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'favicon.ico'));
});
app.get('/servicios', requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'views/services.html'));
});

app.get('/api/user', requireAuth, (req, res) => {
    res.json({
        username: req.session.user.username,
    });
});

// Ruta de la tienda (protegida)
app.get('/tienda', requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'views/tienda.html'));
});

// PVP Rankings (protegida): cualquier jugador con sesión
app.get('/rankings', requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'views/rankings.html'));
});

// Ruta del panel admin (protegida): sin sesión lleva al login; sin permisos, a la tienda
app.get('/admin', requireAuth, (req, res) => {
    if (!esAdmin(req.session.user)) {
        return res.redirect('/tienda');
    }
    res.sendFile(path.join(__dirname, 'views/admin.html'));
});

// Solicitudes de contraseña (protegida): mismas reglas que el panel admin
app.get('/admin/solicitudes', requireAuth, (req, res) => {
    if (!esAdmin(req.session.user)) {
        return res.redirect('/tienda');
    }
    res.sendFile(path.join(__dirname, 'views/solicitudes.html'));
});

// Cambio obligatorio de la clave temporal; sin nada que cambiar, lleva a la tienda
app.get('/cambiar-clave', requireAuth, (req, res) => {
    if (!req.session.user.mustChangePassword) {
        return res.redirect('/tienda');
    }
    res.sendFile(path.join(__dirname, 'views/cambiar-clave.html'));
});

// Temporadas mensuales de PVP Rankings: cierra la del mes anterior y abre la nueva (revisa cada hora)
iniciarTemporadas();

app.listen(PORT, '0.0.0.0', () => {
    console.log('Servidor de tienda WoW ejecutándose en http://localhost:' + PORT);
    console.log('Rutas disponibles:');
    console.log('  • Login: http://localhost:' + PORT + '/auth/login');
    console.log('  • Registro: http://localhost:' + PORT + '/auth/register');
    console.log('  • Tienda: http://localhost:' + PORT + '/tienda (requiere login)');
    console.log('  • Servicios: http://localhost:' + PORT + '/servicios (requiere login)');
    console.log('  • PVP Rankings: http://localhost:' + PORT + '/rankings (requiere login)');
    console.log('  • Admin: http://localhost:' + PORT + '/admin (solo ID 1)');
    console.log('  • Solicitudes: http://localhost:' + PORT + '/admin/solicitudes (solo ID 1)');
    console.log('  • Tooltips: http://localhost:' + PORT + '/tooltips/ (imágenes estáticas)');
});