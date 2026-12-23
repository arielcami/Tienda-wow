-- EJECUTAR EN DB CHARACTERS (una sola vez)
-- Temporadas mensuales de PVP Rankings (Duelos y Muertes totales).
-- La tienda crea sola la temporada de cada mes y, al terminar el mes, guarda el top 50 y la cierra.
-- No borra nada de los rankings: la temporada se calcula con las fechas de las tablas de detalle.

-- ============================================================
-- Temporadas (1 fila por mes)
-- ============================================================
CREATE TABLE IF NOT EXISTS aa_seasons (
    id         INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    name       VARCHAR(40)      NOT NULL,
    starts_at  DATETIME         NOT NULL,
    ends_at    DATETIME         NOT NULL,
    closed     TINYINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uq_season_start (starts_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- Resultados guardados al cerrar cada temporada (top 50 de Duelos y top 50 de Muertes)
-- wins/losses = ganados/perdidos en duelos, asesinatos/muertes en muertes totales
-- ============================================================
CREATE TABLE IF NOT EXISTS aa_season_results (
    season_id     INT UNSIGNED      NOT NULL,
    kind          ENUM('duelos','muertes') NOT NULL,
    position      SMALLINT UNSIGNED NOT NULL,
    player_guid   INT UNSIGNED      NOT NULL,
    player_name   VARCHAR(30)       NOT NULL DEFAULT '-Sin nombre-',
    player_level  TINYINT UNSIGNED  NOT NULL DEFAULT 80,
    player_class  VARCHAR(50)       NOT NULL DEFAULT '-Sin clase-',
    player_race   VARCHAR(35)       NOT NULL DEFAULT '-Sin raza-',
    player_gender TINYINT UNSIGNED  NOT NULL DEFAULT 0,
    class_id      TINYINT UNSIGNED  NOT NULL DEFAULT 0,
    race_id       TINYINT UNSIGNED  NOT NULL DEFAULT 0,
    wins          INT UNSIGNED      NOT NULL DEFAULT 0,
    losses        INT UNSIGNED      NOT NULL DEFAULT 0,
    PRIMARY KEY (season_id, kind, position),
    KEY idx_result_player (player_guid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- Índices por fecha en las tablas de detalle: aceleran el ranking de la temporada
-- y la actividad reciente. Si ya existen, MySQL avisa "Duplicate key name" y no pasa nada.
-- ============================================================
ALTER TABLE aa_valid_duel_detail ADD KEY idx_detail_fecha (active, duel_date);
ALTER TABLE aa_kill_detail ADD KEY idx_detail_fecha (active, kill_date);
