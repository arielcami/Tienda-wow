-- EJECUTAR EN DB CHARACTERS
 
-- ============================================================
-- Tabla de ranking de muertes totales (agregado: 1 fila por jugador)
-- ============================================================
CREATE TABLE IF NOT EXISTS aa_kill_ranks (
    player_guid   INT UNSIGNED     NOT NULL,
    player_name   VARCHAR(30)      NOT NULL DEFAULT '-Sin nombre-',
    player_level  TINYINT UNSIGNED NOT NULL DEFAULT 80,
    player_class  VARCHAR(50)      NOT NULL DEFAULT '-Sin clase-',
    player_race   VARCHAR(35)      NOT NULL DEFAULT '-Sin raza-',
    player_gender TINYINT UNSIGNED NOT NULL,
    kills         INT UNSIGNED     NOT NULL DEFAULT 0,
    deaths        INT UNSIGNED     NOT NULL DEFAULT 0,
    active        TINYINT UNSIGNED NOT NULL DEFAULT 1,
    updated_at    DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (player_guid),
    KEY idx_rank_kills (active, kills DESC, deaths ASC),
    KEY idx_rank_name  (player_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
 
-- ============================================================
-- Tabla de detalle (evento: 1 fila por muerte válida)
-- ============================================================
CREATE TABLE IF NOT EXISTS aa_kill_detail (
    id           INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    guid_killer  INT UNSIGNED     NOT NULL,
    name_killer  VARCHAR(30)      NOT NULL DEFAULT '-Sin nombre-',
    guid_victim  INT UNSIGNED     NOT NULL,
    name_victim  VARCHAR(30)      NOT NULL DEFAULT '-Sin nombre-',
    kill_date    DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    active       TINYINT UNSIGNED NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    KEY idx_detail_killer (guid_killer, active, kill_date DESC),
    KEY idx_detail_victim (guid_victim, active, kill_date DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
 