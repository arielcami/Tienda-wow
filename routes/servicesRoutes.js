import express from 'express';
import ServiceModel from '../models/serviceModel.js';
import database from '../config/database.js';
import { listProfessions, professionFromDetails } from '../util/professions.js';
import { rejectBanned, publicMessage } from '../util/accountGuard.js';

const router = express.Router();

const requireAuth = (req, res, next) => {
    if (req.session.user) {
        next();
    } else {
        res.status(401).json({ error: 'No autenticado' });
    }
};

router.get('/all', requireAuth, async (req, res) => {
    try {
        const services = await ServiceModel.getAllServices();
        res.json({ services });
    } catch (error) {
        console.error('Error obteniendo servicios:', error);
        res.status(500).json({ error: 'Error del servidor' });
    }
});

// Profesiones que se pueden elegir en "Comprar profesión"
router.get('/professions', requireAuth, (req, res) => {
    res.json({ professions: listProfessions() });
});

router.get('/characters', requireAuth, async (req, res) => {
    try {
        const characters = await ServiceModel.getCharacters(req.session.user.accountId);
        res.json({ characters });
    } catch (error) {
        console.error('Error obteniendo personajes:', error);
        res.status(500).json({ error: 'Error del servidor' });
    }
});

router.post('/validate', requireAuth, rejectBanned, async (req, res) => {
    try {
        const { characterGuid, serviceId, profession } = req.body;
        const accountId = req.session.user.accountId;

        const validation = await ServiceModel.validateServicePurchase(
            accountId,
            characterGuid,
            serviceId,
            { profession }
        );

        res.json(validation);

    } catch (error) {
        console.error('Error validando servicio:', error);
        res.status(400).json({
            success: false,
            error: publicMessage(error)
        });
    }
});

router.post('/purchase', requireAuth, rejectBanned, async (req, res) => {
    try {
        const { characterGuid, serviceId, profession } = req.body;
        const accountId = req.session.user.accountId;

        const character = await ServiceModel.verifyCharacterOwnership(accountId, characterGuid);
        if (!character) {
            return res.status(400).json({ error: 'Personaje no válido' });
        }

        // El nombre del personaje se toma de la BD, no del navegador
        const result = await ServiceModel.completeServicePurchase(
            accountId,
            characterGuid,
            serviceId,
            { profession }
        );

        res.json(result);

    } catch (error) {
        console.error('Error en compra de servicio:', error);
        res.status(400).json({
            success: false,
            error: publicMessage(error)
        });
    }
});

router.get('/purchases', requireAuth, async (req, res) => {
    try {
        const accountId = req.session.user.accountId;

        // Las compras se guardan en la base de personajes, pero el catálogo de
        // servicios (aa_tienda_services) vive en world: se consultan por separado.
        const [purchases] = await database.charactersPool.execute(
            `SELECT id, service_id, character_guid, character_name, price_paid, status, details, completed_at, created_at
             FROM aa_tienda_service_purchases
             WHERE accountId = ?
             ORDER BY created_at DESC
             LIMIT 50`,
            [accountId]
        );

        if (purchases.length === 0) {
            return res.json({ purchases: [] });
        }

        const serviceIds = [...new Set(purchases.map((p) => p.service_id))];
        const [services] = await database.worldPool.query(
            'SELECT id, name, service_type FROM aa_tienda_services WHERE id IN (?)',
            [serviceIds]
        );
        const servicesById = new Map(services.map((s) => [s.id, s]));

        // details es interno: al navegador solo se le manda la profesión (si la compra es de profesión)
        res.json({
            purchases: purchases.map(({ details, ...p }) => ({
                ...p,
                service_name: servicesById.get(p.service_id)?.name ?? 'Servicio retirado',
                service_type: servicesById.get(p.service_id)?.service_type ?? null,
                profession_name: professionFromDetails(details)?.name ?? null
            }))
        });

    } catch (error) {
        console.error('Error obteniendo compras:', error);
        res.status(500).json({ error: 'Error del servidor' });
    }
});

export default router;