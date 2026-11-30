import express from 'express';
import ItemModel from '../models/itemModel.js';

const router = express.Router();

// Middleware para verificar autenticación
const requireAuth = (req, res, next) => {
    if (req.session.user) {
        next();
    } else {
        res.status(401).json({ error: 'No autenticado' });
    }
};

// Obtener tokens del usuario
router.get('/user/tokens', requireAuth, async (req, res) => {
    try {
        const tokens = await ItemModel.getUserTokens(req.session.user.accountId);
        res.json({
            success: true,
            tokens
        });
    } catch (error) {
        console.error('Error obteniendo tokens:', error);
        res.json({
            success: true,
            tokens: 0
        });
    }
});

// Obtener TODOS los items activos
router.get('/all', requireAuth, async (req, res) => {
    try {
        const { limit = 100 } = req.query;

        const items = await ItemModel.getAllItems(parseInt(limit));

        res.json({
            success: true,
            category: 'Todos',
            items: items,
            count: items.length
        });

    } catch (error) {
        console.error('Error obteniendo todos los items:', error);
        res.status(500).json({
            success: false,
            error: 'Error interno del servidor'
        });
    }
});

export default router;