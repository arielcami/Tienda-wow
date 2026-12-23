import express from 'express';
import database from '../config/database.js';
import { cacheCorta } from '../util/cacheCorta.js';
import { consultarRanking, leerFiltros, claveFiltros } from '../services/rankingPvp.js';
import { resolverPeriodo, sinTablas, AVISO_SIN_TABLAS } from '../services/temporadas.js';

// PVP Rankings, vista "Muertes totales": solo lectura. Las dos tablas viven en la base de personajes
// y las llena el script del juego (muertes_totales.lua). Cuentan BG y mundo abierto; las arenas no.
//   aa_kill_ranks    -> 1 fila por jugador (muertes dadas y recibidas)
//   aa_kill_detail   -> 1 fila por muerte válida (asesino y víctima)
// active = 0 retira al jugador (o la muerte) de la página sin borrarlo.

const router = express.Router();

const TOPS = [10, 50];          // cuántos jugadores puede pedir la tabla principal
const POR_PAGINA = 10;          // filas por página en el detalle de un jugador
const MAX_PAGINA = 1000;

// Orden del ranking: más muertes dadas; en empate, menos muertes recibidas; si siguen empatados, por nombre.
const ORDEN = 'kills DESC, deaths ASC, player_name ASC';

// Cuántos jugadores activos van por delante de r (su puesto es ese número + 1). Sigue el mismo ORDEN.
const PUESTO = `1 + (
    SELECT COUNT(*) FROM aa_kill_ranks o
    WHERE o.active = 1 AND (
        o.kills > r.kills
        OR (o.kills = r.kills AND o.deaths < r.deaths)
        OR (o.kills = r.kills AND o.deaths = r.deaths AND o.player_name < r.player_name)
    )
)`;

// player_gender: 0 masculino, 1 femenino (convención de AzerothCore). Se usa para los íconos de raza.
const COLUMNAS = 'r.player_guid, r.player_name, r.player_level, r.player_class, r.player_race, r.player_gender, r.kills, r.deaths';

function jugador(row) {
    return {
        guid: Number(row.player_guid),
        name: row.player_name,
        level: Number(row.player_level),
        className: row.player_class,
        raceName: row.player_race,
        gender: Number(row.player_gender) === 1 ? 1 : 0,
        kills: Number(row.kills),
        deaths: Number(row.deaths),
        position: row.position === undefined ? undefined : Number(row.position)
    };
}

function guidValido(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 && n <= 4294967295 ? n : null;
}

/** Fila de consultarRanking -> forma que espera la página (kills/deaths). */
function deRanking(p) {
    return {
        guid: p.guid, name: p.name, level: p.level, className: p.className, raceName: p.raceName,
        gender: p.gender, kills: p.a, deaths: p.b, position: p.position
    };
}

/** Error al leer el ranking: si faltan las tablas de temporadas, se dice cuál SQL ejecutar. */
function responderError(res, error, texto) {
    if (sinTablas(error)) return res.status(503).json({ error: AVISO_SIN_TABLAS });
    console.error(texto, error);
    return res.status(500).json({ error: 'No se pudo cargar el ranking.' });
}

// GET /api/kills?top=10|50&period=actual|historico|<id temporada>&faction=alianza|horda&class=<id>&race=<id>
// Sin period se usa la temporada en curso. Con filtros, el puesto es dentro del filtro.
router.get('/', async (req, res) => {
    try {
        const top = TOPS.includes(Number(req.query.top)) ? Number(req.query.top) : TOPS[0];
        const fuente = await resolverPeriodo(req.query.period);
        if (!fuente) return res.status(404).json({ error: 'Esa temporada no existe.' });
        const filtros = leerFiltros(req.query);
        // Caché corta: la lista se reutiliza unos segundos entre visitas (ver util/cacheCorta.js)
        const players = await cacheCorta(`muertes:${fuente.clave}:${claveFiltros(filtros)}:${top}`, async () =>
            (await consultarRanking('muertes', { fuente, filtros, top })).map(deRanking)
        );
        res.json({ players });
    } catch (error) {
        responderError(res, error, 'Error obteniendo el ranking de muertes:');
    }
});

// GET /api/kills/search?q=texto (&period, &faction, &class, &race igual que arriba)
//   -> jugadores cuyo nombre contiene el texto, con su puesto en ese ranking
router.get('/search', async (req, res) => {
    try {
        const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
        if (q.length < 2 || q.length > 30) {
            return res.json({ players: [] });
        }
        const fuente = await resolverPeriodo(req.query.period);
        if (!fuente) return res.status(404).json({ error: 'Esa temporada no existe.' });
        const filas = await consultarRanking('muertes', { fuente, filtros: leerFiltros(req.query), q });
        res.json({ players: filas.map(deRanking) });
    } catch (error) {
        responderError(res, error, 'Error buscando en el ranking de muertes:');
    }
});

// GET /api/kills/player/:guid  -> resumen de un jugador activo
router.get('/player/:guid', async (req, res) => {
    try {
        const guid = guidValido(req.params.guid);
        if (!guid) {
            return res.status(400).json({ error: 'Jugador no válido.' });
        }
        const [rows] = await database.charactersPool.query(
            `SELECT ${COLUMNAS}, ${PUESTO} AS position
             FROM aa_kill_ranks r
             WHERE r.player_guid = ? AND r.active = 1`,
            [guid]
        );
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Este jugador no figura en el ranking.' });
        }
        // Rivales distintos: a cuántos jugadores diferentes ha matado o lo han matado
        const [[rivales]] = await database.charactersPool.query(
            `SELECT COUNT(DISTINCT rival) AS total FROM (
                SELECT guid_victim AS rival FROM aa_kill_detail WHERE guid_killer = ? AND active = 1
                UNION ALL
                SELECT guid_killer AS rival FROM aa_kill_detail WHERE guid_victim = ? AND active = 1
            ) t`,
            [guid, guid]
        );
        res.json({ player: { ...jugador(rows[0]), rivals: Number(rivales.total) } });
    } catch (error) {
        console.error('Error obteniendo jugador del ranking de muertes:', error);
        res.status(500).json({ error: 'No se pudo cargar el jugador.' });
    }
});

// GET /api/kills/player/:guid/rivals?side=kills|deaths&page=1
//   side=kills  -> a quién ha matado más veces
//   side=deaths -> quién lo ha matado más veces
router.get('/player/:guid/rivals', async (req, res) => {
    try {
        const guid = guidValido(req.params.guid);
        if (!guid) {
            return res.status(400).json({ error: 'Jugador no válido.' });
        }
        const mato = req.query.side !== 'deaths';
        const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), MAX_PAGINA);

        // Columnas fijas según el lado (no vienen del navegador)
        const yo = mato ? 'guid_killer' : 'guid_victim';
        const rivalGuid = mato ? 'guid_victim' : 'guid_killer';
        const rivalNombre = mato ? 'name_victim' : 'name_killer';

        const [[conteo]] = await database.charactersPool.query(
            `SELECT COUNT(DISTINCT ${rivalGuid}) AS total
             FROM aa_kill_detail
             WHERE ${yo} = ? AND active = 1`,
            [guid]
        );
        const total = Number(conteo.total);

        // Nombre del rival: el actual del ranking si lo tiene; si no, el que tenía en su muerte más reciente.
        const [rows] = await database.charactersPool.query(
            `SELECT d.${rivalGuid} AS guid,
                    COUNT(*) AS times,
                    MAX(d.kill_date) AS last_kill,
                    MAX(r.player_name) AS ranked_name,
                    SUBSTRING_INDEX(GROUP_CONCAT(d.${rivalNombre} ORDER BY d.kill_date DESC SEPARATOR '\\n'), '\\n', 1) AS kill_name,
                    MAX(r.player_class) AS player_class
             FROM aa_kill_detail d
             LEFT JOIN aa_kill_ranks r ON r.player_guid = d.${rivalGuid}
             WHERE d.${yo} = ? AND d.active = 1
             GROUP BY d.${rivalGuid}
             ORDER BY times DESC, last_kill DESC
             LIMIT ? OFFSET ?`,
            [guid, POR_PAGINA, (page - 1) * POR_PAGINA]
        );

        res.json({
            page,
            pages: Math.max(1, Math.ceil(total / POR_PAGINA)),
            total,
            rivals: rows.map((row) => ({
                guid: Number(row.guid),
                name: row.ranked_name || row.kill_name || '-Sin nombre-',
                className: row.player_class || null,
                times: Number(row.times)
            }))
        });
    } catch (error) {
        console.error('Error obteniendo rivales del ranking de muertes:', error);
        res.status(500).json({ error: 'No se pudieron cargar los rivales.' });
    }
});

export default router;
