import database from '../config/database.js';
import { executeCommand, sanitizeCommandText, safeCharacterName } from '../util/soapClient.js';
import { PROFESSIONS, MAX_PRIMARY_PROFESSIONS, getProfession, isAutomatic, isPrimary, professionFromDetails } from '../util/professions.js';

const { charactersPool, worldPool } = database;

// Servicios que se aplican con comandos de GM vía SOAP: el worldserver los ejecuta
// al instante, así que funcionan aunque el personaje esté conectado.
const SOAP_SERVICE_TYPES = ['level_up', 'gold', 'rename', 'customize', 'faction_change', 'race_change', 'unstuck'];

// Servicios que por ahora entrega un GM en persona: se cobran y la compra queda 'pending'.
// No tocan al personaje al comprar, así que también se pueden comprar con el personaje conectado.
const MANUAL_SERVICE_TYPES = ['spell'];

// Servicios que se activan al volver a entrar con el personaje (flag at_login)
const AT_LOGIN_SERVICE_TYPES = ['rename', 'customize', 'faction_change', 'race_change'];

// Servicios que no sirve comprar otra vez mientras el anterior no se haya usado o reflejado en la BD
const NO_REPEAT_SERVICE_TYPES = [...AT_LOGIN_SERVICE_TYPES, 'level_up'];

// Tras el comando, el worldserver tarda un instante en escribir el cambio en la BD.
// Durante estos segundos la compra recién hecha cuenta como pendiente.
const RECENT_PURCHASE_SECONDS = 15;

// Tope de "Aumentar XP Rate": un personaje no puede pasar de este rate
const MAX_XP_RATE = 20;

// Razas de la Horda: orco, no-muerto, tauren, trol, elfo de sangre
const HORDE_RACES = [2, 5, 6, 8, 10];

// Máximo de dinero en 3.3.5a: 2,147,483,647 de cobre (≈ 214,748 de oro)
const MAX_MONEY_COPPER = 2147483647;

class ServiceModel {

    static async getCharacters(accountId) {
        try {
            const [characters] = await charactersPool.execute(
                `SELECT guid, name, race, gender, class, level, online, money FROM characters WHERE account = ?  ORDER BY name`,
                [accountId]
            );
            return characters;
        } catch (error) {
            console.error('Error obteniendo personajes:', error);
            return [];
        }
    }

    static async getAllServices() {
        try {
            const [services] = await worldPool.execute(`
                SELECT id, name, description, token_cost, service_type, category,
                       at_login_flag, gold_amount, level_amount, required_level,
                       max_level, is_active, times
                FROM aa_tienda_services 
                WHERE is_active = 1
                ORDER BY category, name
            `);
            return services;
        } catch (error) {
            console.error('Error obteniendo todos los servicios:', error);
            return [];
        }
    }

    static async getServiceDetails(serviceId) {
        try {
            const [services] = await worldPool.execute(
                `SELECT id, name, description, token_cost, service_type, category,
                        at_login_flag, gold_amount, level_amount, required_level,
                        max_level, is_active, times
                 FROM aa_tienda_services WHERE id = ? AND is_active = 1`,
                [serviceId]
            );

            return services.length > 0 ? services[0] : null;
        } catch (error) {
            console.error('Error obteniendo detalles del servicio:', error);
            throw error;
        }
    }

    // db: dentro de una transacción hay que pasar su conexión. Pedir otra al pool desde ahí puede dejar
    // a todas las compras esperándose entre sí (y la tienda colgada) si llegan muchas a la vez.
    static async verifyCharacterOwnership(accountId, characterGuid, db = charactersPool) {
        try {
            const [characters] = await db.execute(
                'SELECT guid, name, race, class, level, online, money FROM characters WHERE account = ? AND guid = ?',
                [accountId, characterGuid]
            );

            return characters.length > 0 ? characters[0] : null;
        } catch (error) {
            console.error('Error verificando propiedad del personaje:', error);
            return null;
        }
    }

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

    // ¿Este servicio exige que el personaje esté desconectado?
    // Los que van por SOAP los aplica el propio worldserver, así que funcionan online.
    static requiresOffline(serviceType) {
        return !SOAP_SERVICE_TYPES.includes(serviceType) && !MANUAL_SERVICE_TYPES.includes(serviceType);
    }

    // Reglas de "Comprar profesión" (service_type = 'spell'):
    // - la profesión debe estar en el catálogo (util/professions.js);
    // - el personaje no puede tenerla ya, ni tenerla comprada y pendiente de entrega;
    // - si es principal: principales que ya tiene + principales pendientes no pueden llegar a más de 2
    //   (las secundarias, como Cocina, Primeros auxilios y Pesca, no cuentan para ese límite).
    // Devuelve la profesión elegida ({ key, name, skill }).
    static async checkProfessionPurchase(db, service, character, professionKey) {
        const profession = getProfession(professionKey);
        if (!profession) {
            throw new Error('Elige una profesión válida');
        }

        const skillIds = Object.values(PROFESSIONS).map((p) => p.skill);
        const [skillRows] = await db.query(
            'SELECT skill FROM character_skills WHERE guid = ? AND skill IN (?)',
            [character.guid, skillIds]
        );
        const known = new Set(skillRows.map((r) => Number(r.skill)));

        const [pendingRows] = await db.execute(
            `SELECT details FROM aa_tienda_service_purchases
             WHERE character_guid = ? AND service_id = ? AND status = 'pending'`,
            [character.guid, service.id]
        );
        const pending = pendingRows.map((r) => professionFromDetails(r.details)).filter(Boolean);

        if (known.has(profession.skill)) {
            throw new Error(`${character.name} ya tiene ${profession.name}`);
        }
        if (pending.some((p) => p.key === professionKey)) {
            throw new Error(`${character.name} ya compró ${profession.name} y está pendiente de entrega`);
        }
        if (isPrimary(profession)) {
            const primarySkills = new Set(Object.values(PROFESSIONS).filter(isPrimary).map((p) => p.skill));
            const knownPrimary = [...known].filter((skill) => primarySkills.has(skill)).length;
            const pendingPrimary = pending.filter((p) => isPrimary(getProfession(p.key))).length;

            if (knownPrimary + pendingPrimary >= MAX_PRIMARY_PROFESSIONS) {
                throw new Error(pendingPrimary > 0
                    ? `${character.name} ya tiene ${MAX_PRIMARY_PROFESSIONS} profesiones principales, contando las compras pendientes de entrega`
                    : `${character.name} ya tiene ${MAX_PRIMARY_PROFESSIONS} profesiones principales`);
            }
        }

        // Entrega automática: se escribe en la base de datos, así que el personaje no puede estar conectado
        if (isAutomatic(profession) && Number(character.online) === 1) {
            throw new Error(`Para recibir ${profession.name} al instante, ${character.name} debe estar desconectado del juego`);
        }

        return { key: professionKey, ...profession };
    }

    // Entrega automática de una profesión (dentro de la transacción de la compra).
    // Bloquea la fila del personaje hasta el commit y vuelve a comprobar que esté desconectado.
    // Nota: el bloqueo frena que el worldserver marque al personaje como conectado, pero no su lectura
    // al cargarlo; queda una ventana de milisegundos si el jugador entra justo durante la entrega.
    // En ese caso verá la profesión al volver a entrar (el worldserver no borra filas que no conoce).
    static async deliverProfession(connection, character, profession) {
        const { spells, specMask, value, max } = profession.delivery;

        const [rows] = await connection.execute(
            'SELECT online FROM characters WHERE guid = ? FOR UPDATE',
            [character.guid]
        );
        if (rows.length === 0 || Number(rows[0].online) === 1) {
            throw new Error(`${character.name} está conectado. Desconéctalo del juego para recibir ${profession.name}.`);
        }

        const placeholders = spells.map(() => '(?, ?, ?)').join(', ');
        const params = spells.flatMap((spell) => [character.guid, spell, specMask]);
        await connection.execute(
            `INSERT INTO character_spell (guid, spell, specMask) VALUES ${placeholders}
             ON DUPLICATE KEY UPDATE specMask = VALUES(specMask)`,
            params
        );

        // INSERT simple: si ya existiera la fila del skill, falla, se hace rollback y los tokens vuelven
        await connection.execute(
            'INSERT INTO character_skills (guid, skill, value, max) VALUES (?, ?, ?, ?)',
            [character.guid, profession.skill, value, max]
        );
    }

    // ¿El personaje ya tiene pendiente este servicio (nombre, apariencia, facción, raza o nivel 80)?
    // - Desconectado: se mira el flag at_login en la BD y si se compró hace unos segundos.
    // - Conectado: el worldserver guarda el cambio en memoria y lo escribe en la BD más tarde,
    //   así que se revisa si ya se compró este servicio durante la sesión actual.
    static async hasPendingService(db, characterGuid, service) {
        const flag = Number(service.at_login_flag) || 0;

        const [rows] = await db.execute(
            'SELECT at_login, online, logout_time FROM characters WHERE guid = ?',
            [characterGuid]
        );
        if (rows.length === 0) {
            throw new Error('Personaje no encontrado');
        }

        const row = rows[0];
        if ((row.at_login & flag) !== 0) {
            return true;
        }

        const [purchases] = await db.execute(
            `SELECT 1 FROM aa_tienda_service_purchases
             WHERE character_guid = ? AND service_id = ? AND status = 'completed'
               AND (completed_at > NOW() - INTERVAL ${RECENT_PURCHASE_SECONDS} SECOND
                    OR (? = 1 AND completed_at > FROM_UNIXTIME(?)))
             LIMIT 1`,
            [characterGuid, service.id, row.online === 1 ? 1 : 0, row.logout_time || 0]
        );
        return purchases.length > 0;
    }

    // Busca en game_tele la ciudad de destino para "Desatascar".
    // Nombres configurables en .env: UNSTUCK_TELE_HORDE / UNSTUCK_TELE_ALLIANCE.
    static async resolveUnstuckLocation(race) {
        const isHorde = HORDE_RACES.includes(race);
        const preferred = isHorde
            ? (process.env.UNSTUCK_TELE_HORDE || 'Orgrimmar')
            : (process.env.UNSTUCK_TELE_ALLIANCE || 'Stormwind');
        const cityName = isHorde ? 'Orgrimmar' : 'Ventormenta';

        let [rows] = await worldPool.execute(
            'SELECT name FROM game_tele WHERE name = ? LIMIT 1',
            [preferred]
        );
        if (rows.length === 0) {
            [rows] = await worldPool.execute(
                'SELECT name FROM game_tele WHERE name LIKE ? ORDER BY CHAR_LENGTH(name) LIMIT 1',
                [`${preferred}%`]
            );
        }
        if (rows.length === 0 || !/^[A-Za-z0-9_]+$/.test(rows[0].name)) {
            console.error(`[Servicios] No existe la ubicación "${preferred}" en world.game_tele`);
            throw new Error('El servicio Desatascar no está disponible en este momento. Contacta a un administrador.');
        }

        return { location: rows[0].name, cityName };
    }

    // Reglas comunes de validación (se usan al validar y otra vez al cobrar)
    // options: datos extra que elige el jugador. Hoy solo { profession } para el servicio 'spell'.
    // Devuelve la profesión elegida si el servicio es 'spell'; en los demás casos, null.
    static async checkServicePreconditions(db, service, character, options = {}) {
        if (character.online === 1 && this.requiresOffline(service.service_type)) {
            throw new Error('Este servicio requiere que el personaje esté OFFLINE');
        }

        if (character.level < service.required_level) {
            throw new Error(`Nivel mínimo requerido: ${service.required_level}. Tu personaje es nivel ${character.level}`);
        }

        if (character.level > service.max_level) {
            throw new Error(`Este servicio es para personajes hasta nivel ${service.max_level}. Tu personaje es nivel ${character.level}`);
        }

        if (service.service_type === 'level_up' && character.level >= 80) {
            throw new Error('Tu personaje ya es nivel 80');
        }

        if (service.service_type === 'gold') {
            if (service.gold_amount <= 0) {
                throw new Error('Cantidad de oro no válida para este servicio');
            }
            const copper = service.gold_amount * 10000;
            if (Number(character.money) + copper > MAX_MONEY_COPPER) {
                throw new Error('Con este oro tu personaje superaría el límite del juego (214,748 de oro).');
            }
        }

        if (NO_REPEAT_SERVICE_TYPES.includes(service.service_type)) {
            if (await this.hasPendingService(db, character.guid, service)) {
                throw new Error(service.service_type === 'level_up'
                    ? 'Ya compraste este servicio para este personaje. Sal del juego y vuelve a entrar para ver el cambio.'
                    : 'Este personaje ya tiene este servicio pendiente. Úsalo al entrar al juego antes de volver a comprarlo.');
            }
        }

        if (service.service_type === 'xp_boost') {
            const [xpRows] = await db.execute(
                'SELECT xp_rate FROM aa_tienda_xp_ratings WHERE player_guid = ?',
                [character.guid]
            );
            if (xpRows.length > 0 && Number(xpRows[0].xp_rate) >= MAX_XP_RATE) {
                throw new Error(`${character.name} ya tiene el XP Rate máximo (${MAX_XP_RATE}x)`);
            }
        }

        if (service.service_type === 'unstuck') {
            await this.resolveUnstuckLocation(character.race);
        }

        if (service.service_type === 'spell') {
            return this.checkProfessionPurchase(db, service, character, options.profession);
        }

        return null;
    }

    // Precio que se cobra: el de la profesión si tiene uno propio (secundarias), si no el del servicio
    static effectiveCost(service, profession) {
        return profession && Number.isInteger(profession.tokenCost) ? profession.tokenCost : service.token_cost;
    }

    static async validateServicePurchase(accountId, characterGuid, serviceId, options = {}) {
        try {
            const userTokens = await this.getUserTokens(accountId);
            const service = await this.getServiceDetails(serviceId);
            const character = await this.verifyCharacterOwnership(accountId, characterGuid);

            if (!service) {
                throw new Error('Servicio no encontrado o no disponible');
            }

            if (!character) {
                throw new Error('Personaje no encontrado o no pertenece a tu cuenta');
            }

            const profession = await this.checkServicePreconditions(charactersPool, service, character, options);
            const cost = this.effectiveCost(service, profession);

            if (userTokens < cost) {
                throw new Error(`Tokens insuficientes. Necesitas ${cost} tokens, tienes ${userTokens}`);
            }

            return {
                success: true,
                service: service,
                character: character,
                currentTokens: userTokens,
                valid: true,
                message: 'Validación exitosa'
            };

        } catch (error) {
            console.error('Error validando compra de servicio:', error);
            throw error;
        }
    }

    // IMPLEMENTAR ESTO
    static async updatePlayerXpRate(characterGuid, connection = null) {
        // Usamos la conexión de la transacción si viene, si no, usamos el pool normal
        const db = connection || charactersPool;
        
        // La consulta usa ON DUPLICATE KEY para manejar el primer boost
        const sql = `INSERT INTO aa_tienda_xp_ratings (player_guid, xp_rate) 
            VALUES (?, 2) ON DUPLICATE KEY UPDATE xp_rate = xp_rate + 1`;

        try {
            const [result] = await db.execute(sql, [characterGuid]);
            return result.affectedRows > 0;
        } catch (error) {
            console.error('Error actualizando XP Rate:', error);
            throw new Error('Error en la base de datos al modificar el XP Rate');
        }
    }

    // Arma el comando de GM que aplica el servicio. Devuelve null para servicios que no usan SOAP.
    static async buildServiceCommand(service, character) {
        const name = safeCharacterName(character.name);

        switch (service.service_type) {
            case 'level_up':
                return { command: `.character level ${name} 80`, message: `${character.name} ahora es nivel 80.` };

            case 'gold': {
                const gold = Number(service.gold_amount);
                const copper = gold * 10000;
                const subject = sanitizeCommandText(`Tienda: ${service.name}`);
                const body = sanitizeCommandText(`Has recibido ${String(gold).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} de oro de la tienda. Gracias por tu compra.`);
                return {
                    command: `.send money ${name} "${subject}" "${body}" ${copper}`,
                    message: 'El oro llegó al buzón de tu personaje.'
                };
            }

            case 'rename':
                return { command: `.character rename ${name}`, atLogin: true };
            case 'customize':
                return { command: `.character customize ${name}`, atLogin: true };
            case 'faction_change':
                return { command: `.character changefaction ${name}`, atLogin: true };
            case 'race_change':
                return { command: `.character changerace ${name}`, atLogin: true };

            case 'unstuck': {
                const { location, cityName } = await this.resolveUnstuckLocation(character.race);
                return {
                    command: `.teleport name ${name} ${location}`,
                    message: `${character.name} fue teletransportado a ${cityName}.`
                };
            }

            case 'spell':
                // Por ahora la profesión la entrega un GM en persona (la compra queda 'pending').
                // Aquí irán los comandos SOAP de cada profesión (spells y skill) cuando estén definidos.
                return null;

            default:
                return null;
        }
    }

    // Aplica el servicio dentro de la transacción de quien lo llama (completeServicePurchase).
    // Orden: primero todo lo que es base de datos (se puede revertir) y al final el comando SOAP.
    // Si el worldserver rechaza el comando, se lanza un error, el llamador hace rollback y los tokens vuelven.
    // profession: solo para 'spell', la profesión ya validada en checkServicePreconditions.
    static async applyService(connection, character, service, profession = null) {
        try {
            const characterGuid = character.guid;

            if (this.requiresOffline(service.service_type)) {
                const [onlineRows] = await connection.execute(
                    'SELECT online FROM characters WHERE guid = ?',
                    [characterGuid]
                );
                if (onlineRows.length === 0 || onlineRows[0].online === 1) {
                    throw new Error('El personaje está online. No se puede aplicar el servicio.');
                }
            }

            const soap = await this.buildServiceCommand(service, character);

            // Profesión con entrega automática: se escribe en la base de datos dentro de esta transacción
            const automatic = !soap && service.service_type === 'spell' && isAutomatic(profession);

            // Entrega manual: se cobra y la compra queda pendiente hasta que un GM la entregue
            const manual = !soap && !automatic && MANUAL_SERVICE_TYPES.includes(service.service_type);

            if (automatic) {
                await this.deliverProfession(connection, character, profession);
            }

            if (!soap && !manual && !automatic) {
                switch (service.service_type) {
                    case 'xp_boost': // NOT TESTED
                        await this.updatePlayerXpRate(characterGuid, connection);
                        break;
                    default:
                        throw new Error(`Tipo de servicio no soportado: ${service.service_type}`);
                }
            }

            const details = {
                service_type: service.service_type,
                applied_at: new Date().toISOString(),
                character_name: character.name,
                via: soap ? 'soap' : manual ? 'gm' : automatic ? 'auto' : 'db'
            };
            if (profession) {
                details.profession_key = profession.key;
                details.profession_name = profession.name;
            }
            if (automatic) {
                // Se ve en el panel de admin, columna "Por", en las entregadas
                details.handled_by = 'Entrega automática';
                details.handled_at = details.applied_at;
                details.delivered_spells = profession.delivery.spells;
            }
            const purchaseDetails = JSON.stringify(details);

            const [compra] = await connection.execute(`INSERT INTO aa_tienda_service_purchases (accountId, service_id, character_guid, character_name, price_paid, status, details, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ${manual ? 'NULL' : 'NOW()'})`,
                [
                    service.accountId,
                    service.id,
                    characterGuid,
                    character.name,
                    service.token_cost,
                    manual ? 'pending' : 'completed',
                    purchaseDetails
                ]
            );

            let message = 'Servicio aplicado exitosamente';

            if (manual) {
                message = profession
                    ? `Compra registrada. Un GM te entregará ${profession.name} en el juego con ${character.name}.`
                    : 'Compra registrada. Un GM te la entregará en el juego.';
            }

            if (automatic) {
                message = `${character.name} ya tiene ${profession.name} al máximo (${profession.delivery.max}). La verás al entrar al juego.`;
            }

            if (soap) {
                let result;
                try {
                    result = await executeCommand(soap.command);
                } catch (soapError) {
                    // El worldserver RECHAZÓ el comando: el llamador hace rollback y los tokens vuelven.
                    if (!soapError.uncertain) {
                        throw soapError;
                    }
                    // NO RESPONDIÓ a tiempo: el servicio pudo aplicarse igual. No se devuelven los tokens
                    // (antes eso permitía obtener servicios gratis en momentos de lag); la compra queda
                    // como 'failed' para que un GM la revise.
                    details.soap_uncertain = true;
                    await connection.execute(
                        "UPDATE aa_tienda_service_purchases SET status = 'failed', completed_at = NULL, details = ? WHERE id = ?",
                        [JSON.stringify(details), compra.insertId]
                    );
                    console.error(`[REVISAR] Compra de servicio #${compra.insertId}: ${service.name} para ${character.name} ` +
                        `(cuenta ${service.accountId}). El worldserver no respondió a tiempo; comprobar si se aplicó.`);
                    return {
                        success: true,
                        uncertain: true,
                        pending: false,
                        message: `El servidor del juego tardó en responder y no pudimos confirmar el servicio. ` +
                            `Revisa a ${character.name} en unos minutos; si no se aplicó, avisa a un GM con el número de compra #${compra.insertId}.`
                    };
                }
                console.log(`[SOAP] ${soap.command.split(' "')[0]} -> ${result}`);

                if (soap.atLogin) {
                    message = character.online === 1
                        ? 'Listo. Sal a la pantalla de selección de personajes y vuelve a entrar para hacer el cambio.'
                        : 'Listo. El cambio se hará la próxima vez que entres con este personaje.';
                } else if (soap.message) {
                    message = soap.message;
                }
            }

            return { success: true, message, pending: manual };

        } catch (error) {
            console.error('Error aplicando servicio:', error);
            throw error;
        }
    }

    static async completeServicePurchase(accountId, characterGuid, serviceId, options = {}) {
        const connection = await charactersPool.getConnection();

        try {
            await connection.beginTransaction();

            // Bloquea el saldo de la cuenta hasta el commit: si el jugador lanza dos compras a la vez,
            // la segunda espera aquí y luego ve la primera. Así no se cobra dos veces el mismo cambio
            // ni se pasa del límite de 2 profesiones. Debe ser la PRIMERA consulta de la transacción:
            // MySQL fija lo que esta puede ver en su primera lectura normal.
            await connection.execute(
                'SELECT tokens FROM aa_tienda_tokens WHERE accountId = ? FOR UPDATE',
                [accountId]
            );

            const service = await this.getServiceDetails(serviceId);
            const character = await this.verifyCharacterOwnership(accountId, characterGuid, connection);

            if (!service || !character) {
                throw new Error('Validación fallida');
            }

            // Mismas reglas que en la validación (por si algo cambió entre validar y comprar)
            const profession = await this.checkServicePreconditions(connection, service, character, options);
            const cost = this.effectiveCost(service, profession);

            // Descuento ATÓMICO: MySQL resta sobre el saldo real y bloquea la fila
            // hasta el commit, así dos compras simultáneas no pueden gastar el mismo saldo.
            const [debit] = await connection.execute(
                'UPDATE aa_tienda_tokens SET tokens = tokens - ? WHERE accountId = ? AND tokens >= ?',
                [cost, accountId, cost]
            );

            if (debit.affectedRows === 0) {
                throw new Error('Tokens insuficientes');
            }

            const [balanceRows] = await connection.execute(
                'SELECT tokens FROM aa_tienda_tokens WHERE accountId = ?',
                [accountId]
            );
            const newTokenBalance = balanceRows[0].tokens;

            // token_cost = lo que realmente se cobró (se guarda como price_paid y es lo que se devuelve al cancelar)
            const serviceWithAccount = {
                ...service,
                token_cost: cost,
                accountId: accountId
            };

            // Misma conexión = misma transacción: si el servicio falla, se devuelven los tokens
            const applied = await this.applyService(connection, character, serviceWithAccount, profession);

            try {
                await connection.commit();
            } catch (commitError) {
                // Caso muy raro: el comando ya se ejecutó pero el cobro no se guardó. Queda en el log para revisarlo.
                console.error(`[ALERTA] Servicio ${service.id} aplicado a ${character.name} (cuenta ${accountId}) pero falló el commit del cobro:`, commitError);
                throw commitError;
            }

            // Contador de ventas (otra base de datos): solo tras confirmar la compra
            try {
                await worldPool.execute(
                    'UPDATE aa_tienda_services SET times = times + 1 WHERE id = ?',
                    [service.id]
                );
            } catch (statsError) {
                console.error('Error actualizando contador del servicio:', statsError);
            }

            // Correo en el juego avisando la compra (solo si la compra quedó confirmada).
            // Si falla, la compra se mantiene: el GM la ve igual en el panel.
            if (service.service_type === 'spell' && profession) {
                try {
                    const name = safeCharacterName(character.name);
                    const subject = sanitizeCommandText(`Tienda: has comprado ${profession.name}`);
                    const body = sanitizeCommandText(applied.pending
                        ? `Hola ${character.name}, tu compra de la profesión ${profession.name} se registró correctamente. Un GM se pondrá en contacto contigo pronto para entregártela. Gracias por tu compra.`
                        : `Hola ${character.name}, tu compra de la profesión ${profession.name} se completó. Ya la tienes al máximo (${profession.delivery.value}/${profession.delivery.max}). Gracias por tu compra.`);
                    await executeCommand(`.send mail ${name} "${subject}" "${body}"`);
                } catch (mailError) {
                    console.error(`[Profesiones] No se pudo enviar el correo de compra a ${character.name}:`, mailError);
                }
            }

            return {
                success: true,
                newBalance: newTokenBalance,
                serviceName: service.name,
                serviceCost: cost,
                characterGuid: characterGuid,
                message: applied.message,
                pending: applied.pending,
                uncertain: Boolean(applied.uncertain)
            };

        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

}

export default ServiceModel;