// passwordRequestRoutes.js - Administración > Solicitudes de contraseña (solo la cuenta ID 1).

import express from 'express';
import { RequestError, REQUEST_STATUSES, countPending, listRequests, resetRequest, discardRequest } from '../models/passwordRequestModel.js';

const router = express.Router();

// Las respuestas llevan claves temporales: que el navegador no las guarde en caché
router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
});

function fallo(res, error, contexto) {
    if (error instanceof RequestError) {
        return res.status(error.status).json({ success: false, error: error.message });
    }
    console.error(`Error ${contexto}:`, error);
    const mensaje = error.code === 'ER_NO_SUCH_TABLE'
        ? 'Falta crear la tabla: ejecuta "Crear tabla Solicitudes de clave.SQL" en la DB characters.'
        : 'Error del servidor';
    res.status(500).json({ success: false, error: mensaje });
}

function leerId(req) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new RequestError('Solicitud no válida');
    return id;
}

router.get('/count', async (req, res) => {
    try {
        res.json({ success: true, pending: await countPending() });
    } catch (error) {
        fallo(res, error, 'contando solicitudes de contraseña');
    }
});

// ?status=pending (por defecto) | reset | discarded
router.get('/', async (req, res) => {
    try {
        const status = REQUEST_STATUSES.includes(req.query.status) ? req.query.status : 'pending';
        res.json({ success: true, requests: await listRequests(status) });
    } catch (error) {
        fallo(res, error, 'obteniendo solicitudes de contraseña');
    }
});

router.post('/:id/reset', async (req, res) => {
    try {
        const id = leerId(req);
        const username = await resetRequest(id, req.adminUsername);
        console.log(`[Solicitudes] ${req.adminUsername} reinició la contraseña de ${username} (solicitud ${id})`);
        res.json({ success: true, message: `Contraseña de ${username} reiniciada` });
    } catch (error) {
        fallo(res, error, 'reiniciando contraseña');
    }
});

router.post('/:id/discard', async (req, res) => {
    try {
        await discardRequest(leerId(req), req.adminUsername);
        res.json({ success: true, message: 'Solicitud descartada' });
    } catch (error) {
        fallo(res, error, 'descartando solicitud');
    }
});

export default router;
