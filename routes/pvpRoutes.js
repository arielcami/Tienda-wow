import express from 'express';
import database from '../config/database.js';
import { cacheCorta } from '../util/cacheCorta.js';
import { consultarRanking } from '../services/rankingPvp.js';
import { listaTemporadas, temporadaActual, sinTablas, AVISO_SIN_TABLAS } from '../services/temporadas.js';
import { equiposDeJugador } from './arenaRoutes.js';

// PVP Rankings, piezas que juntan los tres rankings: temporadas, ficha unificada del jugador y actividad reciente.
// Solo lectura.

const router = express.Router();
const pool = database.charactersPool;
const ACTIVIDAD = 15;           // cuántos eventos muestra la actividad reciente

function guidValido(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 && n <= 4294967295 ? n : null;
}

function responderError(res, error, texto, publico) {
    if (sinTablas(error)) return res.status(503).json({ error: AVISO_SIN_TABLAS });
    console.error(texto, error);
    return res.status(500).json({ error: publico });
}

// GET /api/pvp/seasons  -> { current: { id, name }, past: [{ id, name }] }
router.get('/seasons', async (req, res) => {
    try {
        res.json(await listaTemporadas());
    } catch (error) {
        responderError(res, error, 'Error obteniendo las temporadas:', 'No se pudieron cargar las temporadas.');
    }
});

// GET /api/pvp/activity  -> últimas muertes y duelos válidos, mezclados, del más reciente al más antiguo
router.get('/activity', async (req, res) => {
    try {
        const events = await cacheCorta('actividad', async () => {
            // "ago" (segundos desde el evento) lo calcula MySQL, así no importa la zona horaria de la tienda
            const [rows] = await pool.query(
                `SELECT x.kind, x.id, x.guid_a, x.guid_b, x.ago,
                        COALESCE(ca.name, x.name_a) AS name_a, ca.class AS class_a,
                        COALESCE(cb.name, x.name_b) AS name_b, cb.class AS class_b,
                        COALESCE(ka.player_class, da.player_class) AS clase_a,
                        COALESCE(kb.player_class, db.player_class) AS clase_b
                 FROM (
                     (SELECT 'muerte' AS kind, d.id, d.guid_killer AS guid_a, d.name_killer AS name_a,
                             d.guid_victim AS guid_b, d.name_victim AS name_b, d.kill_date AS fecha,
                             TIMESTAMPDIFF(SECOND, d.kill_date, NOW()) AS ago
                      FROM aa_kill_detail d WHERE d.active = 1
                      ORDER BY d.kill_date DESC, d.id DESC LIMIT ?)
                     UNION ALL
                     (SELECT 'duelo' AS kind, d.id, d.guid_winner, d.name_winner,
                             d.guid_loser, d.name_loser, d.duel_date,
                             TIMESTAMPDIFF(SECOND, d.duel_date, NOW())
                      FROM aa_valid_duel_detail d WHERE d.active = 1
                      ORDER BY d.duel_date DESC, d.id DESC LIMIT ?)
                 ) x
                 LEFT JOIN characters ca ON ca.guid = x.guid_a
                 LEFT JOIN characters cb ON cb.guid = x.guid_b
                 -- Si el personaje ya no existe, la clase como texto guardada por los rankings (para el color)
                 LEFT JOIN aa_kill_ranks ka ON ka.player_guid = x.guid_a
                 LEFT JOIN aa_kill_ranks kb ON kb.player_guid = x.guid_b
                 LEFT JOIN aa_duel_ranks da ON da.player_guid = x.guid_a
                 LEFT JOIN aa_duel_ranks db ON db.player_guid = x.guid_b
                 ORDER BY x.fecha DESC, x.id DESC
                 LIMIT ?`,
                [ACTIVIDAD, ACTIVIDAD, ACTIVIDAD]
            );
            return rows.map((r) => ({
                kind: r.kind,
                id: `${r.kind}-${r.id}`,
                ago: Math.max(0, Number(r.ago) || 0),
                a: { guid: Number(r.guid_a), name: r.name_a, classId: Number(r.class_a) || 0, className: r.clase_a || null },
                b: { guid: Number(r.guid_b), name: r.name_b, classId: Number(r.class_b) || 0, className: r.clase_b || null }
            }));
        });
        res.json({ events });
    } catch (error) {
        responderError(res, error, 'Error obteniendo la actividad reciente:', 'No se pudo cargar la actividad reciente.');
    }
});

/** Rivales distintos de un jugador en una tabla de detalle (a cuántos jugadores diferentes enfrentó). */
async function rivalesDistintos(tabla, colA, colB, guid) {
    const [[fila]] = await pool.query(
        `SELECT COUNT(DISTINCT rival) AS total FROM (
            SELECT ${colB} AS rival FROM ${tabla} WHERE ${colA} = ? AND active = 1
            UNION ALL
            SELECT ${colA} AS rival FROM ${tabla} WHERE ${colB} = ? AND active = 1
        ) t`,
        [guid, guid]
    );
    return Number(fila.total);
}

/** Cifras de un jugador en un ranking: temporada en curso e histórico (null si no figura). */
async function cifras(tipo, guid, temporada) {
    const [historico] = await consultarRanking(tipo, { fuente: { tipo: 'historico' }, guid });
    const [actual] = temporada ? await consultarRanking(tipo, { fuente: { tipo: 'viva', id: temporada.id }, guid }) : [];
    const corto = (p) => (p ? { position: p.position, a: p.a, b: p.b } : null);
    return { historic: corto(historico), season: corto(actual), datos: historico || actual || null };
}

// GET /api/pvp/player/:guid  -> ficha unificada: Duelos, Muertes totales y Arenas del mismo personaje
router.get('/player/:guid', async (req, res) => {
    try {
        const guid = guidValido(req.params.guid);
        if (!guid) return res.status(400).json({ error: 'Jugador no válido.' });

        let temporada = null;
        try {
            temporada = await temporadaActual();
        } catch (error) {
            if (!sinTablas(error)) throw error;   // sin tablas de temporadas la ficha sigue, solo con el histórico
        }

        const [duelos, muertes, arenas, [personajes]] = await Promise.all([
            cifras('duelos', guid, temporada),
            cifras('muertes', guid, temporada),
            equiposDeJugador(guid),
            pool.query('SELECT guid, name, level, race, class, gender FROM characters WHERE guid = ?', [guid])
        ]);

        // Datos del personaje: de la tabla characters; si ya no existe, de lo que guardó el ranking
        const c = personajes[0];
        const r = duelos.datos || muertes.datos;
        if (!c && !r && arenas.length === 0) {
            return res.status(404).json({ error: 'Este jugador no figura en ningún ranking.' });
        }
        const player = c
            ? { guid, name: c.name, level: Number(c.level), gender: Number(c.gender) === 1 ? 1 : 0,
                classId: Number(c.class), raceId: Number(c.race), className: null, raceName: null }
            : { guid, name: r ? r.name : '-Sin nombre-', level: r ? r.level : 0, gender: r ? r.gender : 0,
                classId: r ? r.classId : 0, raceId: r ? r.raceId : 0, className: r ? r.className : null, raceName: r ? r.raceName : null };

        const [rivalesDuelos, rivalesMuertes] = await Promise.all([
            duelos.historic ? rivalesDistintos('aa_valid_duel_detail', 'guid_winner', 'guid_loser', guid) : 0,
            muertes.historic ? rivalesDistintos('aa_kill_detail', 'guid_killer', 'guid_victim', guid) : 0
        ]);

        res.json({
            player,
            season: temporada,
            duels: { historic: duelos.historic, season: duelos.season, rivals: rivalesDuelos },
            kills: { historic: muertes.historic, season: muertes.season, rivals: rivalesMuertes },
            arenas
        });
    } catch (error) {
        responderError(res, error, 'Error obteniendo la ficha del jugador:', 'No se pudo cargar el jugador.');
    }
});

export default router;
