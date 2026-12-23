import database from '../config/database.js';

// Consultas compartidas por los rankings de Duelos y Muertes totales.
// Un mismo ranking puede salir de tres fuentes:
//   historico -> los totales de siempre (aa_duel_ranks / aa_kill_ranks), como hasta ahora
//   viva      -> una temporada en curso: se cuentan los eventos de las tablas de detalle entre su inicio y su fin
//   cerrada   -> una temporada terminada: la foto del top 50 guardada al cerrarla (aa_season_results)
// Encima de la fuente se aplican los filtros (facción, clase, raza) y el puesto se numera DESPUÉS de filtrar,
// así "#1" con el filtro Paladín significa "el mejor Paladín".

export const TIPOS = {
    duelos: {
        ranks: 'aa_duel_ranks', a: 'valid_duels_won', b: 'duels_lost',
        detalle: 'aa_valid_duel_detail', guidA: 'guid_winner', guidB: 'guid_loser', fecha: 'duel_date'
    },
    muertes: {
        ranks: 'aa_kill_ranks', a: 'kills', b: 'deaths',
        detalle: 'aa_kill_detail', guidA: 'guid_killer', guidB: 'guid_victim', fecha: 'kill_date'
    }
};

const ALIANZA = [1, 3, 4, 7, 11];
const HORDA = [2, 5, 6, 8, 10];
const CLASES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11];

// El script del juego guarda clase y raza como texto en español (con género). Si el personaje ya no existe
// en la tabla characters (o son datos de prueba), el id se deduce de ese texto. La comparación de MySQL
// (utf8mb4, sin distinguir mayúsculas ni tildes) acepta "Paladin" y "Paladín" por igual.
const NOMBRES_CLASE = {
    1: ['Guerrero', 'Guerrera'], 2: ['Paladín'], 3: ['Cazador', 'Cazadora'], 4: ['Pícaro', 'Pícara'],
    5: ['Sacerdote', 'Sacerdotisa'], 6: ['Caballero de la Muerte'], 7: ['Chamán'], 8: ['Mago', 'Maga'],
    9: ['Brujo', 'Bruja'], 11: ['Druida']
};
const NOMBRES_RAZA = {
    1: ['Humano', 'Humana'], 2: ['Orco'], 3: ['Enano', 'Enana'], 4: ['Elfo de la noche', 'Elfa de la noche'],
    5: ['No-muerto', 'No-muerta'], 6: ['Tauren'], 7: ['Gnomo', 'Gnoma'], 8: ['Trol'],
    10: ['Elfo de sangre', 'Elfa de sangre'], 11: ['Draenei']
};
function casoTexto(columna, nombres) {
    const ramas = Object.entries(nombres)
        .map(([id, formas]) => `WHEN ${columna} IN (${formas.map((f) => `'${f}'`).join(', ')}) THEN ${id}`)
        .join(' ');
    return `CASE ${ramas} ELSE 0 END`;
}
const CLASE_ID = `COALESCE(c.class, ${casoTexto('r.player_class', NOMBRES_CLASE)})`;
const RAZA_ID = `COALESCE(c.race, ${casoTexto('r.player_race', NOMBRES_RAZA)})`;

const DATOS_JUGADOR = 'r.player_guid, r.player_name, r.player_level, r.player_class, r.player_race, r.player_gender';

/** Lee ?faction=alianza|horda&class=<id>&race=<id>. Lo que no sea válido se ignora. */
export function leerFiltros(query) {
    const faccion = query.faction === 'alianza' || query.faction === 'horda' ? query.faction : null;
    const clase = CLASES.includes(Number(query.class)) ? Number(query.class) : null;
    const raza = [...ALIANZA, ...HORDA].includes(Number(query.race)) ? Number(query.race) : null;
    return { faccion, clase, raza };
}

/** Texto corto para usar como parte de la clave de la caché. */
export function claveFiltros(f) {
    return `${f.faccion || '-'}:${f.clase || '-'}:${f.raza || '-'}`;
}

/** SQL de la fuente. Todas devuelven las mismas columnas: datos del jugador, a, b, class_id, race_id. */
function fuenteSql(t, fuente) {
    if (fuente.tipo === 'cerrada') {
        return {
            sql: `SELECT player_guid, player_name, player_level, player_class, player_race, player_gender,
                         wins AS a, losses AS b, class_id, race_id
                  FROM aa_season_results WHERE season_id = ? AND kind = ?`,
            params: [fuente.id, fuente.kind]
        };
    }
    if (fuente.tipo === 'viva') {
        return {
            sql: `SELECT ${DATOS_JUGADOR}, s.a, s.b, ${CLASE_ID} AS class_id, ${RAZA_ID} AS race_id
                  FROM (
                      SELECT guid, SUM(a) AS a, SUM(b) AS b FROM (
                          SELECT d.${t.guidA} AS guid, 1 AS a, 0 AS b
                          FROM ${t.detalle} d JOIN aa_seasons ts ON ts.id = ?
                          WHERE d.active = 1 AND d.${t.fecha} >= ts.starts_at AND d.${t.fecha} < ts.ends_at
                          UNION ALL
                          SELECT d.${t.guidB} AS guid, 0 AS a, 1 AS b
                          FROM ${t.detalle} d JOIN aa_seasons ts ON ts.id = ?
                          WHERE d.active = 1 AND d.${t.fecha} >= ts.starts_at AND d.${t.fecha} < ts.ends_at
                      ) ev GROUP BY guid
                  ) s
                  JOIN ${t.ranks} r ON r.player_guid = s.guid AND r.active = 1
                  LEFT JOIN characters c ON c.guid = r.player_guid`,
            params: [fuente.id, fuente.id]
        };
    }
    return {
        sql: `SELECT ${DATOS_JUGADOR}, r.${t.a} AS a, r.${t.b} AS b, ${CLASE_ID} AS class_id, ${RAZA_ID} AS race_id
              FROM ${t.ranks} r
              LEFT JOIN characters c ON c.guid = r.player_guid
              WHERE r.active = 1`,
        params: []
    };
}

/**
 * Ranking de Duelos o Muertes.
 *   tipo:    'duelos' | 'muertes'
 *   fuente:  { tipo: 'historico' } | { tipo: 'viva', id } | { tipo: 'cerrada', id }
 *   filtros: { faccion, clase, raza }
 *   top:     cuántos devolver (lista principal)
 *   q:       texto de búsqueda por nombre (devuelve hasta 20, con su puesto)
 *   guid:    un solo jugador (devuelve 0 o 1 fila, con su puesto)
 * Devuelve filas { guid, name, level, className, raceName, gender, classId, raceId, a, b, position }.
 */
export async function consultarRanking(tipo, { fuente = { tipo: 'historico' }, filtros = {}, top = 10, q = null, guid = null } = {}, conexion = database.charactersPool) {
    const t = TIPOS[tipo];
    const base = fuenteSql(t, fuente.tipo === 'cerrada' ? { ...fuente, kind: tipo } : fuente);
    const params = [...base.params];

    const condiciones = [];
    if (filtros.faccion) condiciones.push(`f.race_id IN (${(filtros.faccion === 'alianza' ? ALIANZA : HORDA).join(', ')})`);
    if (filtros.clase) { condiciones.push('f.class_id = ?'); params.push(filtros.clase); }
    if (filtros.raza) { condiciones.push('f.race_id = ?'); params.push(filtros.raza); }

    let externa = '';
    let limite = top;
    if (guid) {
        externa = 'WHERE x.player_guid = ?';
        params.push(guid);
        limite = 1;
    } else if (q) {
        // % y _ son comodines en LIKE: se escapan para buscar el texto tal cual
        externa = 'WHERE x.player_name LIKE ?';
        params.push('%' + q.replace(/[\\%_]/g, (ch) => '\\' + ch) + '%');
        limite = 20;
    }
    params.push(limite);

    const [rows] = await conexion.query(
        `SELECT * FROM (
             SELECT f.*, ROW_NUMBER() OVER (ORDER BY f.a DESC, f.b ASC, f.player_name ASC) AS position
             FROM (${base.sql}) f
             ${condiciones.length ? 'WHERE ' + condiciones.join(' AND ') : ''}
         ) x
         ${externa}
         ORDER BY x.position ASC
         LIMIT ?`,
        params
    );
    return rows.map((row) => ({
        guid: Number(row.player_guid),
        name: row.player_name,
        level: Number(row.player_level),
        className: row.player_class,
        raceName: row.player_race,
        gender: Number(row.player_gender) === 1 ? 1 : 0,
        classId: Number(row.class_id) || 0,
        raceId: Number(row.race_id) || 0,
        a: Number(row.a),
        b: Number(row.b),
        position: Number(row.position)
    }));
}
