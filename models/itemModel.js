import database from '../config/database.js';
import iconService from '../services/iconService.js';
import { sendItemsByMail } from '../util/soapClient.js';

const { worldPool, charactersPool } = database;

// El ID del ítem llega del navegador: solo se acepta un entero positivo escrito con dígitos.
// Formas como "2.3162e4" las entendían distinto MySQL y JavaScript: se cobraba un ítem y se enviaba otro.
function entryValido(valor) {
    if (!/^[1-9]\d{0,9}$/.test(String(valor))) {
        throw new Error('Item no encontrado o no disponible');
    }
    return Number(valor);
}

// Guarda la compra con la cuenta y el precio pagado (los usa el historial de Mi cuenta).
// Si aún no se ejecutó "Crear tablas Tokens e Historial.SQL", esas columnas no existen:
// se guarda como antes, para que la tienda siga vendiendo, y se avisa en el log.
async function guardarCompra(connection, { accountId, characterGuid, characterName, itemEntry, itemCost }) {
    try {
        const [compra] = await connection.execute(
            `INSERT INTO aa_tienda_purchases (playerId, playerName, purchase, amount, estado, rated, accountId, price_paid)
             VALUES (?, ?, ?, 1, 1, 1, ?, ?)`,
            [characterGuid, characterName, itemEntry, accountId, itemCost]
        );
        return compra;
    } catch (error) {
        if (error.code !== 'ER_BAD_FIELD_ERROR') throw error;
        console.error('[AVISO] Compra guardada sin precio: ejecuta "Crear tablas Tokens e Historial.SQL" en la DB characters.');
        const [compra] = await connection.execute(
            'INSERT INTO aa_tienda_purchases (playerId, playerName, purchase, amount, estado, rated) VALUES (?, ?, ?, 1, 1, 1)',
            [characterGuid, characterName, itemEntry]
        );
        return compra;
    }
}

class ItemModel {

    // Obtener TODOS los items activos
    static async getAllItems(limit = 100) {
        try {
            const limitNumber = parseInt(limit);
            const validLimit = isNaN(limitNumber) || limitNumber <= 0 ? 100 : limitNumber;

            const query = `
            SELECT entry, name, icon_name, category, tooltip_image, 
                   token_cost, times, stars, total_ratings, estado
            FROM aa_store_items 
            WHERE estado = 1
            ORDER BY name
            LIMIT ${validLimit}
        `;

            const [items] = await worldPool.execute(query);

            const itemsWithIcons = await Promise.all(
                items.map(async (item) => {
                    let iconName = item.icon_name;

                    if (!iconName || iconName.trim() === '' || iconName === 'inv_misc_questionmark.jpg') {
                        iconName = await iconService.processItemIcon(item.entry, item.name);

                        if (iconName && iconName !== 'inv_misc_questionmark.jpg') {
                            await worldPool.execute(
                                'UPDATE aa_store_items SET icon_name = ? WHERE entry = ?',
                                [iconName, item.entry]
                            );
                        }
                    }

                    const iconUrl = iconService.getIconUrl(item.entry, iconName);

                    return {
                        entry: item.entry,
                        name: item.name,
                        icon_name: iconName || null,
                        icon_url: iconUrl,
                        category: item.category,
                        tooltip_image: item.tooltip_image,
                        token_cost: item.token_cost,
                        times: item.times,
                        stars: parseFloat(item.stars) || 0,
                        total_ratings: item.total_ratings || 0,
                        estado: item.estado
                    };
                })
            );

            return itemsWithIcons;

        } catch (error) {
            console.error('Error obteniendo todos los items:', error);
            return [];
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

    // Verificar si el personaje pertenece a la cuenta
    static async verifyCharacterOwnership(accountId, characterGuid) {
        try {
            const [characters] = await charactersPool.execute(
                'SELECT guid, name FROM characters WHERE account = ? AND guid = ?',
                [accountId, characterGuid]
            );

            return characters.length > 0 ? characters[0] : null;
        } catch (error) {
            console.error('Error verificando propiedad del personaje:', error);
            return null;
        }
    }

    // Enviar item por correo
    // El worldserver crea el ítem y el correo (vía SOAP): él asigna los GUID,
    // así no hay choques con ítems creados dentro del juego.
    static async sendItemByMail(characterName, itemId, itemName) {
        try {
            const result = await sendItemsByMail(
                characterName,
                `Compra en tienda: ${itemName}`,
                `Hola ${characterName}, has comprado ${itemName} en nuestra tienda. Esperamos que lo disfrutes! Atentamente, Sistema de Tienda`,
                itemId,
                1
            );
            console.log(`[SOAP] ${result}`);
        } catch (error) {
            console.error('Error enviando item por correo:', error);
            // Resultado incierto (el worldserver no respondió a tiempo): se pasa tal cual para tratarlo aparte
            if (error.uncertain) {
                throw error;
            }
            throw new Error('Error al enviar el item por correo: ' + error.message);
        }
    }

    // Validar compra
    static async validatePurchase(accountId, characterGuid, itemEntry, characterName) {
        try {
            itemEntry = entryValido(itemEntry);

            const [tokenRows] = await charactersPool.execute(
                'SELECT tokens FROM aa_tienda_tokens WHERE accountId = ?',
                [accountId]
            );

            if (tokenRows.length === 0) {
                throw new Error('No se encontraron tokens para esta cuenta');
            }

            const userTokens = tokenRows[0].tokens;

            const [itemRows] = await worldPool.execute(
                'SELECT entry, token_cost, name FROM aa_store_items WHERE entry = ? AND estado = 1',
                [itemEntry]
            );

            if (itemRows.length === 0) {
                throw new Error('Item no encontrado o no disponible');
            }

            itemEntry = itemRows[0].entry; // desde aquí, el ID de la base de datos: se cobra y se envía el mismo
            const itemCost = itemRows[0].token_cost;
            const itemName = itemRows[0].name;

            if (userTokens < itemCost) {
                throw new Error(`Tokens insuficientes. Necesitas ${itemCost} tokens, tienes ${userTokens}`);
            }

            const [characterStatus] = await charactersPool.execute(
                'SELECT guid FROM characters WHERE guid = ?',
                [characterGuid]
            );

            if (characterStatus.length === 0) {
                throw new Error('Personaje no encontrado');
            }

            // Con SOAP el correo llega aunque el personaje esté conectado

            return {
                success: true,
                valid: true,
                itemCost: itemCost,
                itemName: itemName,
                itemEntry: itemEntry,
                characterName: characterName,
                characterGuid: characterGuid,
                currentTokens: userTokens,
                message: 'Validación exitosa. Por favor califica el item antes de confirmar la compra.'
            };

        } catch (error) {
            console.error('Error validando compra:', error);
            throw error;
        }
    }

    // Confirmar compra después de la calificación
    static async confirmPurchase(accountId, characterGuid, itemEntry, characterName, rating) {
        const connection = await charactersPool.getConnection();

        try {
            await connection.beginTransaction();

            const validRating = Math.max(1, Math.min(10, parseInt(rating)));
            if (isNaN(validRating)) {
                throw new Error('Rating inválido. Debe ser entre 1 y 10');
            }

            itemEntry = entryValido(itemEntry);

            const [itemRows] = await worldPool.execute(
                'SELECT entry, token_cost, name FROM aa_store_items WHERE entry = ? AND estado = 1',
                [itemEntry]
            );

            if (itemRows.length === 0) {
                throw new Error('Item no encontrado o no disponible');
            }

            itemEntry = itemRows[0].entry; // desde aquí, el ID de la base de datos: se cobra y se envía el mismo
            const itemCost = itemRows[0].token_cost;
            const itemName = itemRows[0].name;

            const [characterStatus] = await connection.execute(
                'SELECT name FROM characters WHERE guid = ? AND account = ?',
                [characterGuid, accountId]
            );

            if (characterStatus.length === 0) {
                throw new Error('Personaje no encontrado');
            }

            // Con SOAP el correo llega aunque el personaje esté conectado

            characterName = characterStatus[0].name;

            // Descuento ATÓMICO: MySQL resta sobre el saldo real y bloquea la fila
            // hasta el commit, así dos compras simultáneas no pueden gastar el mismo saldo.
            const [debit] = await connection.execute(
                'UPDATE aa_tienda_tokens SET tokens = tokens - ? WHERE accountId = ? AND tokens >= ?',
                [itemCost, accountId, itemCost]
            );

            if (debit.affectedRows === 0) {
                const [tokenRows] = await connection.execute(
                    'SELECT tokens FROM aa_tienda_tokens WHERE accountId = ?',
                    [accountId]
                );
                if (tokenRows.length === 0) {
                    throw new Error('No se encontraron tokens para esta cuenta');
                }
                throw new Error(`Tokens insuficientes. Necesitas ${itemCost} tokens, tienes ${tokenRows[0].tokens}`);
            }

            const [balanceRows] = await connection.execute(
                'SELECT tokens FROM aa_tienda_tokens WHERE accountId = ?',
                [accountId]
            );
            const newTokenBalance = balanceRows[0].tokens;

            const compra = await guardarCompra(connection, { accountId, characterGuid, characterName, itemEntry, itemCost });

            await connection.execute(
                `INSERT INTO aa_store_item_ratings (item_entry, account_id, character_guid, rating) 
             VALUES (?, ?, ?, ?)`,
                [itemEntry, accountId, characterGuid, validRating]
            );

            const [ratingStats] = await connection.execute(
                `SELECT AVG(rating) as avg_rating, COUNT(*) as total_ratings 
             FROM aa_store_item_ratings 
             WHERE item_entry = ?`,
                [itemEntry]
            );

            const newAverage = parseFloat(ratingStats[0].avg_rating) || 0;
            const totalRatings = ratingStats[0].total_ratings;

            // El envío va al final: si algo anterior falla, no se entrega nada y se revierte el cobro.
            // Si el worldserver RECHAZA el envío, el catch hace rollback y los tokens vuelven al jugador.
            // Si NO RESPONDE a tiempo, el ítem pudo haberse enviado igual: no se devuelven los tokens
            // (antes eso permitía recibir objetos gratis en momentos de lag) y la compra queda en revisión.
            let enRevision = false;
            try {
                await this.sendItemByMail(characterName, itemEntry, itemName);
            } catch (envioError) {
                if (!envioError.uncertain) {
                    throw envioError;
                }
                enRevision = true;
                // estado 2 = por revisar (1 = entregada)
                await connection.execute('UPDATE aa_tienda_purchases SET estado = 2 WHERE id = ?', [compra.insertId]);
                console.error(`[REVISAR] Compra de ítem #${compra.insertId}: ${itemName} (${itemEntry}) para ${characterName} ` +
                    `(cuenta ${accountId}). El worldserver no respondió a tiempo; comprobar si el correo llegó.`);
            }

            try {
                await connection.commit();
            } catch (commitError) {
                // Caso muy raro: el ítem ya se envió pero el cobro no se guardó. Queda en el log para revisarlo.
                console.error(`[ALERTA] Item ${itemEntry} enviado a ${characterName} (cuenta ${accountId}) pero falló el commit del cobro:`, commitError);
                throw commitError;
            }

            try {
                await worldPool.execute(
                    'UPDATE aa_store_items SET times = times + 1, stars = ?, total_ratings = ? WHERE entry = ?',
                    [newAverage.toFixed(2), totalRatings, itemEntry]
                );
            } catch (statsError) {
                console.error('Error actualizando estadísticas del item:', statsError);
            }

            if (enRevision) {
                return {
                    success: true,
                    uncertain: true,
                    newBalance: newTokenBalance,
                    itemName: itemName,
                    itemCost: itemCost,
                    itemEntry: itemEntry,
                    characterGuid: characterGuid,
                    message: `El servidor del juego tardó en responder y no pudimos confirmar el envío. ` +
                        `Revisa el buzón de ${characterName} en unos minutos; si ${itemName} no llega, ` +
                        `avisa a un GM con el número de compra #${compra.insertId}.`
                };
            }

            return {
                success: true,
                newBalance: newTokenBalance,
                itemName: itemName,
                itemCost: itemCost,
                itemEntry: itemEntry,
                characterGuid: characterGuid,
                rating: validRating,
                averageRating: newAverage.toFixed(2),
                message: 'Compra completada y item enviado por correo exitosamente. ¡Gracias por tu calificación!'
            };

        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

}

export default ItemModel;