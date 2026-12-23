import database from '../config/database.js';
import { consultarRanking } from './rankingPvp.js';

// Temporadas de PVP Rankings (Duelos y Muertes totales): una por mes calendario.
//   aa_seasons         -> 1 fila por temporada (nombre, inicio, fin, cerrada)
//   aa_season_results  -> foto del top 50 de cada tipo al cerrar la temporada
// No se borra nada: la temporada en curso se calcula contando los eventos de las tablas de detalle
// entre su inicio y su fin. Las fechas las pone MySQL (NOW()), igual que el script del juego.
// La tienda revisa cada hora: si el mes terminó, guarda la foto y abre la temporada del mes nuevo.
// Las arenas no usan esto: tienen su propia temporada del juego.

const pool = database.charactersPool;
const TOP_GUARDADO = 50;
const CADA = 60 * 60 * 1000;          // revisar cada hora
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
    'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export const AVISO_SIN_TABLAS = 'Faltan las tablas de temporadas: ejecuta "Crear tablas Temporadas.SQL" en la base de personajes.';
export const sinTablas = (error) => error && error.code === 'ER_NO_SUCH_TABLE';

let actual = { valor: undefined, vence: 0 };

/** Crea la temporada del mes en curso si todavía no existe. */
async function asegurarMesActual() {
    const [[hoy]] = await pool.query('SELECT YEAR(NOW()) AS y, MONTH(NOW()) AS m');
    const nombre = `${MESES[Number(hoy.m) - 1]} ${hoy.y}`;
    await pool.query(
        `INSERT IGNORE INTO aa_seasons (name, starts_at, ends_at)
         VALUES (?, CAST(DATE_FORMAT(NOW(), '%Y-%m-01') AS DATETIME),
                    CAST(DATE_FORMAT(NOW(), '%Y-%m-01') AS DATETIME) + INTERVAL 1 MONTH)`,
        [nombre]
    );
}

/** Temporada en curso { id, name }. Se recuerda 1 minuto para no consultarla en cada visita. */
export async function temporadaActual() {
    if (actual.vence > Date.now() && actual.valor) return actual.valor;
    const leer = async () => {
        const [rows] = await pool.query(
            `SELECT id, name FROM aa_seasons
             WHERE starts_at <= NOW() AND ends_at > NOW()
             ORDER BY starts_at DESC LIMIT 1`
        );
        return rows[0] ? { id: Number(rows[0].id), name: rows[0].name } : null;
    };
    let valor = await leer();
    if (!valor) {
        await asegurarMesActual();
        valor = await leer();
    }
    actual = { valor, vence: Date.now() + 60 * 1000 };
    return valor;
}

/** Temporada en curso y las ya cerradas (la más reciente primero). */
export async function listaTemporadas() {
    const current = await temporadaActual();
    const [rows] = await pool.query('SELECT id, name FROM aa_seasons WHERE closed = 1 ORDER BY starts_at DESC');
    return { current, past: rows.map((r) => ({ id: Number(r.id), name: r.name })) };
}

/**
 * Convierte ?period=actual|historico|<id> en la fuente que entiende consultarRanking.
 * Devuelve null si la temporada pedida no existe.
 */
export async function resolverPeriodo(valor) {
    if (valor === 'historico') return { tipo: 'historico', clave: 'historico' };
    if (valor === undefined || valor === '' || valor === 'actual') {
        const t = await temporadaActual();
        return t ? { tipo: 'viva', id: t.id, clave: `t${t.id}` } : null;
    }
    const id = Number(valor);
    if (!Number.isInteger(id) || id <= 0) return null;
    const [rows] = await pool.query('SELECT id, closed FROM aa_seasons WHERE id = ?', [id]);
    if (rows.length === 0) return null;
    return { tipo: Number(rows[0].closed) === 1 ? 'cerrada' : 'viva', id, clave: `t${id}` };
}

/** Cierra las temporadas vencidas: guarda el top 50 de Duelos y de Muertes y las marca como cerradas. */
async function cerrarVencidas() {
    const [vencidas] = await pool.query('SELECT id, name FROM aa_seasons WHERE closed = 0 AND ends_at <= NOW() ORDER BY starts_at');
    for (const t of vencidas) {
        const conexion = await pool.getConnection();
        try {
            await conexion.beginTransaction();
            await conexion.query('DELETE FROM aa_season_results WHERE season_id = ?', [t.id]);
            for (const tipo of ['duelos', 'muertes']) {
                const filas = await consultarRanking(tipo, { fuente: { tipo: 'viva', id: t.id }, top: TOP_GUARDADO }, conexion);
                if (filas.length === 0) continue;
                await conexion.query(
                    `INSERT INTO aa_season_results
                        (season_id, kind, position, player_guid, player_name, player_level, player_class,
                         player_race, player_gender, class_id, race_id, wins, losses)
                     VALUES ?`,
                    [filas.map((p) => [t.id, tipo, p.position, p.guid, p.name, p.level, p.className,
                        p.raceName, p.gender, p.classId, p.raceId, p.a, p.b])]
                );
            }
            await conexion.query('UPDATE aa_seasons SET closed = 1 WHERE id = ?', [t.id]);
            await conexion.commit();
            console.log(`[Temporadas] Temporada "${t.name}" cerrada y guardada.`);
        } catch (error) {
            await conexion.rollback().catch(() => {});
            throw error;
        } finally {
            conexion.release();
        }
    }
    if (vencidas.length > 0) actual = { valor: undefined, vence: 0 };
}

let revisando = false;
let avisado = false;

async function revisar() {
    if (revisando) return;
    revisando = true;
    try {
        await cerrarVencidas();
        await asegurarMesActual();
        actual = { valor: undefined, vence: 0 };
        avisado = false;
    } catch (error) {
        if (sinTablas(error)) {
            if (!avisado) console.warn('[Temporadas] ' + AVISO_SIN_TABLAS);
            avisado = true;
        } else {
            console.error('[Temporadas] Error revisando las temporadas:', error);
        }
    } finally {
        revisando = false;
    }
}

/** Se llama una vez al arrancar la tienda. */
export function iniciarTemporadas() {
    revisar();
    setInterval(revisar, CADA).unref();
}
