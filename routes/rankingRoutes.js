import express from 'express';
import database from '../config/database.js';
import { cacheCorta } from '../util/cacheCorta.js';
import { consultarRanking, leerFiltros, claveFiltros } from '../services/rankingPvp.js';
import { resolverPeriodo, sinTablas, AVISO_SIN_TABLAS } from '../services/temporadas.js';

// PVP Rankings: solo lectura. Las dos tablas viven en la base de personajes y las llena el script del juego.
//   aa_duel_ranks          -> 1 fila por jugador (victorias y derrotas en duelos válidos)
//   aa_valid_duel_detail   -> 1 fila por duelo válido (ganador y perdedor)
// active = 0 retira al jugador (o el duelo) de la página sin borrarlo.

const router = express.Router();

const TOPS = [10, 50];          // cuántos jugadores puede pedir la tabla principal
const POR_PAGINA = 10;          // filas por página en el detalle de un jugador
const MAX_PAGINA = 1000;

// Orden del ranking: más victorias; en empate, menos derrotas; si siguen empatados, por nombre.
const ORDEN = 'valid_duels_won DESC, duels_lost ASC, player_name ASC';

// Cuántos jugadores activos van por delante de r (su puesto es ese número + 1). Sigue el mismo ORDEN.
const PUESTO = `1 + (
    SELECT COUNT(*) FROM aa_duel_ranks o
    WHERE o.active = 1 AND (
        o.valid_duels_won > r.valid_duels_won
        OR (o.valid_duels_won = r.valid_duels_won AND o.duels_lost < r.duels_lost)
        OR (o.valid_duels_won = r.valid_duels_won AND o.duels_lost = r.duels_lost AND o.player_name < r.player_name)
    )
)`;

// player_gender: 0 masculino, 1 femenino (convención de AzerothCore). Se usará para los íconos de raza.
const COLUMNAS = 'r.player_guid, r.player_name, r.player_level, r.player_class, r.player_race, r.player_gender, r.valid_duels_won, r.duels_lost';

function jugador(row) {
    return {
        guid: Number(row.player_guid),
        name: row.player_name,
        level: Number(row.player_level),
        className: row.player_class,
        raceName: row.player_race,
        gender: Number(row.player_gender) === 1 ? 1 : 0,
        won: Number(row.valid_duels_won),
        lost: Number(row.duels_lost),
        position: row.position === undefined ? undefined : Number(row.position)
    };
}

function guidValido(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 && n <= 4294967295 ? n : null;
}

/** Fila de consultarRanking -> forma que espera la página (won/lost). */
function deRanking(p) {
    return {
        guid: p.guid, name: p.name, level: p.level, className: p.className, raceName: p.raceName,
        gender: p.gender, won: p.a, lost: p.b, position: p.position
    };
}

/** Error al leer el ranking: si faltan las tablas de temporadas, se dice cuál SQL ejecutar. */
function responderError(res, error, texto) {
    if (sinTablas(error)) return res.status(503).json({ error: AVISO_SIN_TABLAS });
    console.error(texto, error);
    return res.status(500).json({ error: 'No se pudo cargar el ranking.' });
}

// GET /api/rankings?top=10|50&period=actual|historico|<id temporada>&faction=alianza|horda&class=<id>&race=<id>
// Sin period se usa la temporada en curso. Con filtros, el puesto es dentro del filtro.
router.get('/', async (req, res) => {
    try {
        const top = TOPS.includes(Number(req.query.top)) ? Number(req.query.top) : TOPS[0];
        const fuente = await resolverPeriodo(req.query.period);
        if (!fuente) return res.status(404).json({ error: 'Esa temporada no existe.' });
        const filtros = leerFiltros(req.query);
        // Caché corta: la lista se reutiliza unos segundos entre visitas (ver util/cacheCorta.js)
        const players = await cacheCorta(`duelos:${fuente.clave}:${claveFiltros(filtros)}:${top}`, async () =>
            (await consultarRanking('duelos', { fuente, filtros, top })).map(deRanking)
        );
        res.json({ players });
    } catch (error) {
        responderError(res, error, 'Error obteniendo el ranking PVP:');
    }
});

// GET /api/rankings/search?q=texto (&period, &faction, &class, &race igual que arriba)
//   -> jugadores cuyo nombre contiene el texto, con su puesto en ese ranking
router.get('/search', async (req, res) => {
    try {
        const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
        if (q.length < 2 || q.length > 30) {
            return res.json({ players: [] });
        }
        const fuente = await resolverPeriodo(req.query.period);
        if (!fuente) return res.status(404).json({ error: 'Esa temporada no existe.' });
        const filas = await consultarRanking('duelos', { fuente, filtros: leerFiltros(req.query), q });
        res.json({ players: filas.map(deRanking) });
    } catch (error) {
        responderError(res, error, 'Error buscando en el ranking PVP:');
    }
});

// GET /api/rankings/player/:guid  -> resumen de un jugador activo
router.get('/player/:guid', async (req, res) => {
    try {
        const guid = guidValido(req.params.guid);
        if (!guid) {
            return res.status(400).json({ error: 'Jugador no válido.' });
        }
        const [rows] = await database.charactersPool.query(
            `SELECT ${COLUMNAS}, ${PUESTO} AS position
             FROM aa_duel_ranks r
             WHERE r.player_guid = ? AND r.active = 1`,
            [guid]
        );
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Este jugador no figura en el ranking.' });
        }
        // Rivales distintos: contra cuántos jugadores diferentes ha tenido duelos válidos (ganados o perdidos)
        const [[rivales]] = await database.charactersPool.query(
            `SELECT COUNT(DISTINCT rival) AS total FROM (
                SELECT guid_loser AS rival FROM aa_valid_duel_detail WHERE guid_winner = ? AND active = 1
                UNION ALL
                SELECT guid_winner AS rival FROM aa_valid_duel_detail WHERE guid_loser = ? AND active = 1
            ) t`,
            [guid, guid]
        );
        res.json({ player: { ...jugador(rows[0]), rivals: Number(rivales.total) } });
    } catch (error) {
        console.error('Error obteniendo jugador del ranking PVP:', error);
        res.status(500).json({ error: 'No se pudo cargar el jugador.' });
    }
});

// GET /api/rankings/player/:guid/rivals?side=won|lost&page=1
//   side=won  -> a quién ha derrotado más veces
//   side=lost -> quién lo ha derrotado más veces
router.get('/player/:guid/rivals', async (req, res) => {
    try {
        const guid = guidValido(req.params.guid);
        if (!guid) {
            return res.status(400).json({ error: 'Jugador no válido.' });
        }
        const gano = req.query.side !== 'lost';
        const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), MAX_PAGINA);

        // Columnas fijas según el lado (no vienen del navegador)
        const yo = gano ? 'guid_winner' : 'guid_loser';
        const rivalGuid = gano ? 'guid_loser' : 'guid_winner';
        const rivalNombre = gano ? 'name_loser' : 'name_winner';

        const [[conteo]] = await database.charactersPool.query(
            `SELECT COUNT(DISTINCT ${rivalGuid}) AS total
             FROM aa_valid_duel_detail
             WHERE ${yo} = ? AND active = 1`,
            [guid]
        );
        const total = Number(conteo.total);

        // Nombre del rival: el actual del ranking si lo tiene; si no, el que tenía en su duelo más reciente.
        const [rows] = await database.charactersPool.query(
            `SELECT d.${rivalGuid} AS guid,
                    COUNT(*) AS times,
                    MAX(d.duel_date) AS last_duel,
                    MAX(r.player_name) AS ranked_name,
                    SUBSTRING_INDEX(GROUP_CONCAT(d.${rivalNombre} ORDER BY d.duel_date DESC SEPARATOR '\\n'), '\\n', 1) AS duel_name,
                    MAX(r.player_class) AS player_class
             FROM aa_valid_duel_detail d
             LEFT JOIN aa_duel_ranks r ON r.player_guid = d.${rivalGuid}
             WHERE d.${yo} = ? AND d.active = 1
             GROUP BY d.${rivalGuid}
             ORDER BY times DESC, last_duel DESC
             LIMIT ? OFFSET ?`,
            [guid, POR_PAGINA, (page - 1) * POR_PAGINA]
        );

        res.json({
            page,
            pages: Math.max(1, Math.ceil(total / POR_PAGINA)),
            total,
            rivals: rows.map((row) => ({
                guid: Number(row.guid),
                name: row.ranked_name || row.duel_name || '-Sin nombre-',
                className: row.player_class || null,
                times: Number(row.times)
            }))
        });
    } catch (error) {
        console.error('Error obteniendo rivales del ranking PVP:', error);
        res.status(500).json({ error: 'No se pudieron cargar los rivales.' });
    }
});

export default router;
