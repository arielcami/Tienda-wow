import express from 'express';
import database from '../config/database.js';

import uploadTooltip from '../middleware/uploadTooltip.js';
import iconService from '../services/iconService.js';
import { professionFromDetails } from '../util/professions.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();
const { worldPool, charactersPool, authPool } = database;

// Ruta para crear/actualizar item CON upload de imagen
router.post('/items/with-image', uploadTooltip.single('tooltipImage'), async (req, res) => {
	let connection;

	try {
		const {
			entry,
			name,
			category,
			token_cost,
			estado = '1',
			original_entry // Solo para edición
		} = req.body;

		const isEdit = !!original_entry;

		// Validaciones básicas
		if (!entry || !name || !token_cost) {
			return res.status(400).json({
				success: false,
				error: 'Entry, nombre y costo son requeridos'
			});
		}

		// Obtener conexión para transacción
		connection = await worldPool.getConnection();
		await connection.beginTransaction();

		let tooltipImage = null;

		// Si hay archivo subido, procesarlo
		if (req.file) {
			tooltipImage = req.file.filename; // Ej: 50730.png

			// Si es edición y ya existe imagen, eliminar la anterior
			if (isEdit) {
				const [existingRows] = await connection.execute(
					'SELECT tooltip_image FROM aa_store_items WHERE entry = ?',
					[original_entry]
				);

				const existingImage = existingRows[0]?.tooltip_image;

				if (existingImage && existingImage !== tooltipImage) {
					const oldPath = path.join(__dirname, '../public/tooltips', existingImage);
					if (fs.existsSync(oldPath)) {
						fs.unlinkSync(oldPath);
					}
				}
			}
		} else if (isEdit) {
			// Si es edición y no hay archivo nuevo, mantener el existente
			const [existingRows] = await connection.execute(
				'SELECT tooltip_image FROM aa_store_items WHERE entry = ?',
				[original_entry]
			);
			tooltipImage = existingRows[0]?.tooltip_image;
		}

		const itemData = {
			entry: parseInt(entry),
			name: name,
			category: category || 'Armadura de placas',
			tooltip_image: tooltipImage,
			token_cost: parseInt(token_cost),
			estado: String(estado) === '0' ? 0 : 1 // '0' es inactivo; cualquier otro valor, activo
		};

		let result;

		if (isEdit) {
			// ACTUALIZAR item existente
			// Si cambió el entry, necesitamos renombrar el archivo
			if (original_entry !== entry && tooltipImage) {
				const oldFilename = tooltipImage;
				const extension = path.extname(oldFilename);
				const newFilename = `${entry}${extension}`;
				const oldPath = path.join(__dirname, '../public/tooltips', oldFilename);
				const newPath = path.join(__dirname, '../public/tooltips', newFilename);

				if (fs.existsSync(oldPath)) {
					fs.renameSync(oldPath, newPath);
					itemData.tooltip_image = newFilename;
				}
			}

			result = await connection.execute(
				`UPDATE aa_store_items 
                 SET entry = ?, name = ?, category = ?, tooltip_image = ?, 
                     token_cost = ?, estado = ?
                 WHERE entry = ?`,
				[
					itemData.entry,
					itemData.name,
					itemData.category,
					itemData.tooltip_image,
					itemData.token_cost,
					itemData.estado,
					original_entry
				]
			);

		} else {
			// CREAR nuevo item
			result = await connection.execute(
				`INSERT INTO aa_store_items 
                 (entry, name, category, tooltip_image, token_cost, estado, times, stars, total_ratings) 
                 VALUES (?, ?, ?, ?, ?, ?, 0, 0.00, 0)`,
				[
					itemData.entry,
					itemData.name,
					itemData.category,
					itemData.tooltip_image,
					itemData.token_cost,
					itemData.estado
				]
			);
		}

		// Confirmar transacción
		await connection.commit();

		res.json({
			success: true,
			message: isEdit ? 'Item actualizado correctamente' : 'Item creado correctamente',
			item: itemData
		});

	} catch (error) {
		// Rollback en caso de error
		if (connection) {
			await connection.rollback();
		}

		// Eliminar archivo subido si hubo error
		if (req.file && req.file.path) {
			fs.unlinkSync(req.file.path);
		}

		console.error('Error guardando item con imagen:', error);

		let errorMessage = 'Error interno del servidor';
		if (error.code === 'ER_DUP_ENTRY') {
			errorMessage = 'El ID del item ya existe';
		} else if (error.message.includes('File too large')) {
			errorMessage = 'La imagen es muy grande (máx. 5MB)';
		}

		res.status(500).json({
			success: false,
			error: errorMessage
		});
	} finally {
		if (connection) {
			connection.release();
		}
	}
});

// Ruta para eliminar imagen de tooltip
router.delete('/items/:entry/remove-tooltip', async (req, res) => {
	try {
		const entry = req.params.entry;

		// Obtener nombre actual de la imagen
		const [rows] = await worldPool.execute(
			'SELECT tooltip_image FROM aa_store_items WHERE entry = ?',
			[entry]
		);

		if (rows.length === 0) {
			return res.status(404).json({
				success: false,
				error: 'Item no encontrado'
			});
		}

		const currentImage = rows[0].tooltip_image;

		if (!currentImage) {
			return res.json({
				success: true,
				message: 'No hay imagen para eliminar'
			});
		}

		// Eliminar archivo físico
		const filePath = path.join(__dirname, '../public/tooltips', path.basename(currentImage));
		if (fs.existsSync(filePath)) {
			fs.unlinkSync(filePath);
		}

		// Actualizar base de datos (poner NULL)
		await worldPool.execute(
			'UPDATE aa_store_items SET tooltip_image = NULL WHERE entry = ?',
			[entry]
		);

		res.json({
			success: true,
			message: 'Imagen eliminada correctamente'
		});

	} catch (error) {
		console.error('Error eliminando imagen:', error);
		res.status(500).json({
			success: false,
			error: 'Error al eliminar la imagen'
		});
	}
});


// Obtener todos los items de la tienda
router.get('/items', async (req, res) => {
	try {
		const [items] = await worldPool.execute(`
            SELECT 
                entry, 
                name, 
                icon_name,
                category,
                tooltip_image,
                token_cost, 
                estado,
                times,
                stars,
                total_ratings
            FROM aa_store_items 
            ORDER BY entry
        `);

		// Igual que en la tienda: cada objeto lleva la dirección de su ícono (icon_url).
		// Solo se busca el ícono ya descargado en el disco; el panel no descarga nada.
		const itemsConIcono = items.map((item) => ({
			...item,
			icon_url: iconService.getIconUrl(item.entry, item.icon_name)
		}));

		res.json({ success: true, items: itemsConIcono });

	} catch (error) {
		console.error('Error obteniendo items admin:', error);
		res.status(500).json({ success: false, error: 'Error obteniendo items' });
	}
});

// Eliminar/desactivar un item
router.delete('/items/:entry', async (req, res) => {
	try {
		const entry = req.params.entry;

		const [existing] = await worldPool.execute(
			'SELECT entry FROM aa_store_items WHERE entry = ?',
			[entry]
		);

		if (existing.length === 0) {
			return res.status(404).json({
				success: false,
				error: 'Item no encontrado'
			});
		}

		await worldPool.execute(
			'UPDATE aa_store_items SET estado = 0 WHERE entry = ?',
			[entry]
		);

		res.json({
			success: true,
			message: 'Item desactivado exitosamente'
		});

	} catch (error) {
		console.error('Error eliminando item admin:', error);
		res.status(500).json({ success: false, error: 'Error eliminando item' });
	}
});

// Reactivar un item
router.put('/items/:entry/reactivate', async (req, res) => {
	try {
		const entry = req.params.entry;

		const [existing] = await worldPool.execute(
			'SELECT entry FROM aa_store_items WHERE entry = ?',
			[entry]
		);

		if (existing.length === 0) {
			return res.status(404).json({
				success: false,
				error: 'Item no encontrado'
			});
		}

		await worldPool.execute(
			'UPDATE aa_store_items SET estado = 1 WHERE entry = ?',
			[entry]
		);

		res.json({
			success: true,
			message: 'Item reactivado exitosamente'
		});

	} catch (error) {
		console.error('Error reactivando item admin:', error);
		res.status(500).json({ success: false, error: 'Error reactivando item' });
	}
});

/* -------------------- Compras de profesiones (entrega manual) -------------------- */

const ESTADOS_PROFESION = ['pending', 'completed', 'cancelled'];

// IDs de los servicios de tipo 'spell' (el catálogo vive en world; las compras, en characters)
async function idsServiciosProfesion() {
	const [rows] = await worldPool.execute("SELECT id FROM aa_tienda_services WHERE service_type = 'spell'");
	return rows.map((r) => r.id);
}

// Lista de compras de profesiones. ?status=pending (por defecto) | completed | cancelled
router.get('/profession-purchases', async (req, res) => {
	try {
		const status = ESTADOS_PROFESION.includes(req.query.status) ? req.query.status : 'pending';
		const serviceIds = await idsServiciosProfesion();
		if (serviceIds.length === 0) {
			return res.json({ success: true, purchases: [] });
		}

		const [rows] = await charactersPool.query(
			`SELECT id, accountId, character_guid, character_name, price_paid, status, details, completed_at, created_at
			 FROM aa_tienda_service_purchases
			 WHERE service_id IN (?) AND status = ?
			 ORDER BY created_at ${status === 'pending' ? 'ASC' : 'DESC'}
			 LIMIT 200`,
			[serviceIds, status]
		);

		const accountIds = [...new Set(rows.map((r) => r.accountId))];
		const usernames = new Map();
		if (accountIds.length > 0) {
			const [accounts] = await authPool.query('SELECT id, username FROM account WHERE id IN (?)', [accountIds]);
			accounts.forEach((a) => usernames.set(a.id, a.username));
		}

		res.json({
			success: true,
			purchases: rows.map(({ details, ...r }) => {
				let d = {};
				try { d = JSON.parse(details) || {}; } catch { /* details vacío */ }
				return {
					...r,
					account_name: usernames.get(r.accountId) ?? `Cuenta ${r.accountId}`,
					profession_name: professionFromDetails(details)?.name ?? 'Sin profesión',
					handled_by: d.handled_by ?? null
				};
			})
		});

	} catch (error) {
		console.error('Error obteniendo compras de profesiones:', error);
		res.status(500).json({ success: false, error: 'Error obteniendo compras de profesiones' });
	}
});

// Cierra una compra pendiente: 'deliver' la marca entregada; 'cancel' la cancela y devuelve los tokens.
// Todo en una transacción y solo si sigue 'pending', así un doble clic no devuelve los tokens dos veces.
async function cerrarCompraProfesion(req, res, accion) {
	const id = Number(req.params.id);
	if (!Number.isInteger(id) || id <= 0) {
		return res.status(400).json({ success: false, error: 'Compra no válida' });
	}

	let connection;
	try {
		const serviceIds = await idsServiciosProfesion();
		if (serviceIds.length === 0) {
			return res.status(404).json({ success: false, error: 'Compra no encontrada' });
		}

		connection = await charactersPool.getConnection();
		await connection.beginTransaction();

		const [rows] = await connection.query(
			`SELECT id, accountId, service_id, character_name, price_paid, status, details
			 FROM aa_tienda_service_purchases
			 WHERE id = ? AND service_id IN (?)
			 FOR UPDATE`,
			[id, serviceIds]
		);

		if (rows.length === 0) {
			await connection.rollback();
			return res.status(404).json({ success: false, error: 'Compra no encontrada' });
		}

		const compra = rows[0];
		if (compra.status !== 'pending') {
			await connection.rollback();
			return res.status(409).json({ success: false, error: 'Esta compra ya no está pendiente. Recarga la lista.' });
		}

		let details = {};
		try { details = JSON.parse(compra.details) || {}; } catch { /* details vacío */ }
		details.handled_by = req.adminUsername;
		details.handled_at = new Date().toISOString();

		const profesion = professionFromDetails(compra.details)?.name ?? 'la profesión';

		if (accion === 'deliver') {
			await connection.execute(
				"UPDATE aa_tienda_service_purchases SET status = 'completed', completed_at = NOW(), details = ? WHERE id = ?",
				[JSON.stringify(details), id]
			);
		} else {
			details.refunded_tokens = compra.price_paid;
			await connection.execute(
				"UPDATE aa_tienda_service_purchases SET status = 'cancelled', completed_at = NOW(), details = ? WHERE id = ?",
				[JSON.stringify(details), id]
			);
			const [refund] = await connection.execute(
				'UPDATE aa_tienda_tokens SET tokens = tokens + ? WHERE accountId = ?',
				[compra.price_paid, compra.accountId]
			);
			if (refund.affectedRows === 0) {
				throw new Error(`La cuenta ${compra.accountId} no tiene fila en aa_tienda_tokens`);
			}
		}

		await connection.commit();

		if (accion === 'cancel') {
			// Contador de ventas del servicio (otra base de datos): la venta cancelada deja de contar
			try {
				await worldPool.execute('UPDATE aa_tienda_services SET times = times - 1 WHERE id = ? AND times > 0', [compra.service_id]);
			} catch (statsError) {
				console.error('Error actualizando contador del servicio:', statsError);
			}
		}

		console.log(`[Profesiones] ${req.adminUsername} ${accion === 'deliver' ? 'entregó' : 'canceló y devolvió'} ${profesion} a ${compra.character_name} (compra ${id})`);

		res.json({
			success: true,
			message: accion === 'deliver'
				? `${profesion} marcada como entregada a ${compra.character_name}`
				: `Compra cancelada. Se devolvieron ${compra.price_paid} tokens a la cuenta`
		});

	} catch (error) {
		if (connection) {
			await connection.rollback().catch(() => {});
		}
		console.error('Error cerrando compra de profesión:', error);
		res.status(500).json({ success: false, error: 'No se pudo actualizar la compra' });
	} finally {
		if (connection) {
			connection.release();
		}
	}
}

router.post('/profession-purchases/:id/deliver', (req, res) => cerrarCompraProfesion(req, res, 'deliver'));
router.post('/profession-purchases/:id/cancel', (req, res) => cerrarCompraProfesion(req, res, 'cancel'));

export default router;