-- EJECUTAR EN DB CHARACTERS (una sola vez)
-- Solicitudes de "Olvidé mi contraseña" que el GM atiende en Administración > Solicitudes.
-- new_password guarda la clave temporal en texto plano SOLO hasta que el jugador la cambia;
-- después queda en NULL y el panel muestra "Cambiada".

CREATE TABLE IF NOT EXISTS aa_tienda_password_requests (
    id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
    accountId    INT UNSIGNED NOT NULL,
    email        VARCHAR(255) NOT NULL,
    status       ENUM('pending','reset','discarded') NOT NULL DEFAULT 'pending',
    new_password VARCHAR(16)  NULL DEFAULT NULL,
    handled_by   VARCHAR(32)  NULL DEFAULT NULL,
    handled_at   DATETIME     NULL DEFAULT NULL,
    changed_at   DATETIME     NULL DEFAULT NULL,
    created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_request_status (status, created_at),
    KEY idx_request_account (accountId, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
