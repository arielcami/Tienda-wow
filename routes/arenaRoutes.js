import express from 'express';
import database from '../config/database.js';
import { cacheCorta } from '../util/cacheCorta.js';

// Arenas (PVP Rankings): solo lectura. Tablas oficiales de AzerothCore en la base de personajes:
//   arena_team              -> 1 fila por equipo (rating, partidos y victorias de semana y temporada, colores del estandarte)
//   arena_team_member       -> 1 fila por integrante (rating personal y sus partidos)
//   character_arena_stats   -> MMR de cada personaje por modalidad (slot 0 = 2v2, 1 = 3v3, 2 = 5v5)
//   characters              -> nombre, raza, clase, género y nivel
// El MMR se muestra a todos los jugadores con sesión (decisión del servidor: es motivo de orgullo).

const router = express.Router();

const TIPOS = [2, 3, 5];                    // 2v2, 3v3, 5v5
const TOPS = [10, 30];                      // cuántos equipos puede pedir la clasificación

// Orden de la clasificación: más rating; en empate, más victorias de temporada; luego por nombre.
// Solo cuentan los equipos con al menos un partido esta temporada.
const ORDEN = 't.rating DESC, t.seasonWins DESC, t.name ASC';

// Puesto en vivo (el campo rank del juego solo se actualiza una vez por semana). Sigue el mismo ORDEN.
// Un equipo sin partidos no tiene puesto (NULL).
const PUESTO = `CASE WHEN t.seasonGames = 0 THEN NULL ELSE 1 + (
    SELECT COUNT(*) FROM arena_team o
    WHERE o.type = t.type AND o.seasonGames > 0 AND (
        o.rating > t.rating
        OR (o.rating = t.rating AND o.seasonWins > t.seasonWins)
        OR (o.rating = t.rating AND o.seasonWins = t.seasonWins AND o.name < t.name)
    )
) END`;

const COLUMNAS = `t.arenaTeamId, t.name, t.captainGuid, t.type, t.rating, t.seasonGames, t.seasonWins,
    t.weekGames, t.weekWins, t.backgroundColor, t.emblemColor, t.borderColor`;

/** El juego guarda los colores como ARGB en un entero: se pasa a #rrggbb para la página. */
function color(valor) {
    return '#' + ((Number(valor) >>> 0) & 0xffffff).toString(16).padStart(6, '0');
}

function equipo(row) {
    return {
        id: Number(row.arenaTeamId),
        name: row.name,
        type: Number(row.type),
        rating: Number(row.rating),
        captainGuid: Number(row.captainGuid),
        season: { games: Number(row.seasonGames), wins: Number(row.seasonWins) },
        week: { games: Number(row.weekGames), wins: Number(row.weekWins) },
        colors: { background: color(row.backgroundColor), emblem: color(row.emblemColor), border: color(row.borderColor) },
        position: row.position === null || row.position === undefined ? null : Number(row.position)
    };
}

function tipoValido(valor) {
    const n = Number(valor);
    return TIPOS.includes(n) ? n : null;
}

function idValido(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 && n <= 4294967295 ? n : null;
}

/**
 * Integrantes de varios equipos a la vez, con raza, clase, género, nivel y MMR de su modalidad.
 * Devuelve un Map: id del equipo -> lista de integrantes (el capitán primero, luego por rating personal).
 */
async function integrantes(equipos) {
    const porEquipo = new Map(equipos.map((e) => [e.id, []]));
    if (equipos.length === 0) return porEquipo;

    const [rows] = await database.charactersPool.query(
        `SELECT m.arenaTeamId, m.guid, m.personalRating, m.weekGames, m.weekWins, m.seasonGames, m.seasonWins,
                c.name, c.race, c.class, c.gender, c.level,
                s.matchMakerRating, s.maxMMR
         FROM arena_team_member m
         JOIN arena_team t ON t.arenaTeamId = m.arenaTeamId
         LEFT JOIN characters c ON c.guid = m.guid
         LEFT JOIN character_arena_stats s ON s.guid = m.guid
              AND s.slot = CASE t.type WHEN 2 THEN 0 WHEN 3 THEN 1 WHEN 5 THEN 2 END
         WHERE m.arenaTeamId IN (?)`,
        [equipos.map((e) => e.id)]
    );

    const capitanes = new Map(equipos.map((e) => [e.id, e.captainGuid]));
    for (const row of rows) {
        const id = Number(row.arenaTeamId);
        porEquipo.get(id)?.push({
            guid: Number(row.guid),
            name: row.name || '-Sin nombre-',
            race: Number(row.race) || 0,
            class: Number(row.class) || 0,
            gender: Number(row.gender) === 1 ? 1 : 0,
            level: Number(row.level) || 0,
            captain: Number(row.guid) === capitanes.get(id),
            personalRating: Number(row.personalRating),
            mmr: row.matchMakerRating === null ? null : Number(row.matchMakerRating),
            maxMmr: row.maxMMR === null ? null : Number(row.maxMMR),
            season: { games: Number(row.seasonGames), wins: Number(row.seasonWins) },
            week: { games: Number(row.weekGames), wins: Number(row.weekWins) }
        });
    }
    for (const lista of porEquipo.values()) {
        lista.sort((a, b) => Number(b.captain) - Number(a.captain) || b.personalRating - a.personalRating || a.name.localeCompare(b.name));
    }
    return porEquipo;
}

/** MMR del equipo: promedio del MMR de sus integrantes (los que lo tienen registrado). */
function mmrPromedio(lista) {
    const valores = lista.map((p) => p.mmr).filter((v) => v !== null);
    return valores.length ? Math.round(valores.reduce((a, b) => a + b, 0) / valores.length) : null;
}

/** Junta equipos con sus integrantes y su MMR promedio. */
async function conIntegrantes(equipos) {
    const porEquipo = await integrantes(equipos);
    return equipos.map((e) => {
        const members = porEquipo.get(e.id) || [];
        return { ...e, mmr: mmrPromedio(members), members };
    });
}

// Facción de un equipo: la de la raza de su capitán (en 3.3.5a un equipo no mezcla facciones)
const RAZAS_FACCION = { alianza: [1, 3, 4, 7, 11], horda: [2, 5, 6, 8, 10] };

// GET /api/arena?type=2|3|5&top=10|30&faction=alianza|horda  -> clasificación de una modalidad (solo equipos con partidos)
// Con facción, el puesto es dentro de esa facción.
router.get('/', async (req, res) => {
    try {
        const type = tipoValido(req.query.type) ?? TIPOS[0];
        const top = TOPS.includes(Number(req.query.top)) ? Number(req.query.top) : TOPS[0];
        const faccion = RAZAS_FACCION[req.query.faction] ? req.query.faction : null;
        // Lista fija según la facción (no viene del navegador)
        const filtroFaccion = faccion
            ? `AND EXISTS (SELECT 1 FROM characters cap WHERE cap.guid = t.captainGuid AND cap.race IN (${RAZAS_FACCION[faccion].join(', ')}))`
            : '';
        // Caché corta: la clasificación se reutiliza unos segundos entre visitas (ver util/cacheCorta.js)
        const teams = await cacheCorta(`arenas:${type}:${faccion || '-'}:${top}`, async () => {
            const [rows] = await database.charactersPool.query(
                `SELECT ${COLUMNAS} FROM arena_team t
                 WHERE t.type = ? AND t.seasonGames > 0 ${filtroFaccion}
                 ORDER BY ${ORDEN}
                 LIMIT ?`,
                [type, top]
            );
            const equipos = rows.map((row, i) => ({ ...equipo(row), position: i + 1 }));
            return conIntegrantes(equipos);
        });
        res.json({ teams });
    } catch (error) {
        console.error('Error obteniendo la clasificación de arenas:', error);
        res.status(500).json({ error: 'No se pudo cargar la clasificación de arenas.' });
    }
});

// GET /api/arena/search?q=texto  -> equipos de cualquier modalidad cuyo nombre, o el de un integrante, contiene el texto.
// Incluye equipos sin partidos (no tienen puesto).
router.get('/search', async (req, res) => {
    try {
        const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
        if (q.length < 2 || q.length > 30) {
            return res.json({ teams: [] });
        }
        // % y _ son comodines en LIKE: se escapan para buscar el texto tal cual
        const patron = '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
        const [rows] = await database.charactersPool.query(
            `SELECT ${COLUMNAS}, ${PUESTO} AS position
             FROM arena_team t
             WHERE t.name LIKE ?
                OR t.arenaTeamId IN (
                    SELECT m.arenaTeamId FROM arena_team_member m
                    JOIN characters c ON c.guid = m.guid
                    WHERE c.name LIKE ?
                )
             ORDER BY t.type ASC, position IS NULL, position ASC, t.name ASC
             LIMIT 20`,
            [patron, patron]
        );
        res.json({ teams: await conIntegrantes(rows.map(equipo)) });
    } catch (error) {
        console.error('Error buscando equipos de arena:', error);
        res.status(500).json({ error: 'No se pudo hacer la búsqueda.' });
    }
});

// GET /api/arena/mine  -> equipos de arena de los personajes de la cuenta con sesión
router.get('/mine', async (req, res) => {
    try {
        const [rows] = await database.charactersPool.query(
            `SELECT ${COLUMNAS}, ${PUESTO} AS position
             FROM arena_team t
             WHERE t.arenaTeamId IN (
                 SELECT m.arenaTeamId FROM arena_team_member m
                 JOIN characters c ON c.guid = m.guid
                 WHERE c.account = ?
             )
             ORDER BY t.type ASC, t.rating DESC`,
            [req.session.user.accountId]
        );
        res.json({ teams: await conIntegrantes(rows.map(equipo)) });
    } catch (error) {
        console.error('Error obteniendo los equipos de arena de la cuenta:', error);
        res.status(500).json({ error: 'No se pudieron cargar tus equipos.' });
    }
});

// GET /api/arena/team/:id  -> ficha completa de un equipo
router.get('/team/:id', async (req, res) => {
    try {
        const id = idValido(req.params.id);
        if (!id) {
            return res.status(400).json({ error: 'Equipo no válido.' });
        }
        const [rows] = await database.charactersPool.query(
            `SELECT ${COLUMNAS}, ${PUESTO} AS position FROM arena_team t WHERE t.arenaTeamId = ?`,
            [id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Este equipo ya no existe.' });
        }
        const [team] = await conIntegrantes([equipo(rows[0])]);
        res.json({ team });
    } catch (error) {
        console.error('Error obteniendo el equipo de arena:', error);
        res.status(500).json({ error: 'No se pudo cargar el equipo.' });
    }
});

/** Equipos de arena de un personaje (para su ficha unificada en PVP Rankings). */
export async function equiposDeJugador(guid) {
    const [rows] = await database.charactersPool.query(
        `SELECT ${COLUMNAS}, ${PUESTO} AS position
         FROM arena_team t
         WHERE t.arenaTeamId IN (SELECT arenaTeamId FROM arena_team_member WHERE guid = ?)
         ORDER BY t.type ASC`,
        [guid]
    );
    return conIntegrantes(rows.map(equipo));
}

export default router;
