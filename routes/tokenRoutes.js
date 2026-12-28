// tokenRoutes.js - Administración > Tokens (solo la cuenta ID 1).

import express from 'express';
import { TokenError, adjustTokens, leerCuentaId, listTokenLog, searchAccounts } from '../models/tokenModel.js';

const router = express.Router();

function fallo(res, error, contexto) {
    if (error instanceof TokenError) {
        return res.status(error.status).json({ success: false, error: error.message });
    }
    console.error(`Error ${contexto}:`, error);
    const mensaje = error.code === 'ER_NO_SUCH_TABLE'
        ? 'Falta crear la tabla: ejecuta "Crear tablas Tokens e Historial.SQL" en la DB characters.'
        : 'Error del servidor';
    res.status(500).json({ success: false, error: mensaje });
}

// ?q=nombre de la cuenta (o parte) o su ID
router.get('/accounts', async (req, res) => {
    try {
        res.json({ success: true, accounts: await searchAccounts(req.query.q) });
    } catch (error) {
        fallo(res, error, 'buscando cuentas');
    }
});

// ?account=ID para ver solo los movimientos de esa cuenta
router.get('/log', async (req, res) => {
    try {
        const cuenta = req.query.account ? leerCuentaId(req.query.account) : null;
        res.json({ success: true, entries: await listTokenLog(cuenta) });
    } catch (error) {
        fallo(res, error, 'obteniendo el registro de tokens');
    }
});

router.post('/adjust', async (req, res) => {
    try {
        const r = await adjustTokens(req.body ?? {}, req.adminUsername);
        const cantidad = Math.abs(r.amount);
        const tokens = cantidad === 1 ? '1 token' : `${cantidad} tokens`;
        console.log(`[Tokens] ${req.adminUsername} ${r.amount > 0 ? 'dio' : 'quitó'} ${cantidad} a ${r.username} (cuenta ${r.accountId}). Saldo: ${r.tokens}`);
        res.json({
            success: true,
            tokens: r.tokens,
            message: r.amount > 0 ? `${r.username} recibió ${tokens}` : `Se quitaron ${tokens} a ${r.username}`
        });
    } catch (error) {
        fallo(res, error, 'cambiando los tokens de una cuenta');
    }
});

export default router;
