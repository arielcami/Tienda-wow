-- EJECUTAR EN DB CHARACTERS

-- ============================================================
-- Tabla de ranking (agregado: 1 fila por jugador)
-- ============================================================
CREATE TABLE IF NOT EXISTS aa_duel_ranks (
    player_guid   INT UNSIGNED     NOT NULL,
    player_name   VARCHAR(30)      NOT NULL DEFAULT '-Sin nombre-',
    player_level  TINYINT UNSIGNED NOT NULL DEFAULT 80,
    player_class  VARCHAR(50)      NOT NULL DEFAULT '-Sin clase-',
    player_race   VARCHAR(35)      NOT NULL DEFAULT '-Sin raza-',
    player_gender TINYINT UNSIGNED NOT NULL,
    valid_duels_won INT UNSIGNED   NOT NULL DEFAULT 0,
    duels_lost      INT UNSIGNED   NOT NULL DEFAULT 0,
    active          TINYINT UNSIGNED NOT NULL DEFAULT 1,
    updated_at      DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (player_guid),
    KEY idx_rank_won   (active, valid_duels_won DESC, duels_lost ASC),
    KEY idx_rank_name  (player_name)
) ENGINE=INNODB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- Tabla de detalle (evento: 1 fila por duelo válido ganado)
-- ============================================================
CREATE TABLE IF NOT EXISTS aa_valid_duel_detail (
    id           INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    guid_winner  INT UNSIGNED     NOT NULL,
    name_winner  VARCHAR(30)      NOT NULL DEFAULT '-Sin nombre-',
    guid_loser   INT UNSIGNED     NOT NULL,
    name_loser   VARCHAR(30)      NOT NULL DEFAULT '-Sin nombre-',
    duel_date    DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    active       TINYINT UNSIGNED NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    KEY idx_detail_winner (guid_winner, active, duel_date DESC),
    KEY idx_detail_loser  (guid_loser,  active, duel_date DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;