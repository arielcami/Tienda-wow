-- EJECUTAR EN DB CHARACTERS (una sola vez)
-- No borra ni cambia tokens ni compras.

-- 1) Registro de los tokens que se dan o quitan en Administración > Tokens.
--    amount: positivo = se dieron; negativo = se quitaron. balance: saldo que quedó.
CREATE TABLE IF NOT EXISTS aa_tienda_token_log (
    id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
    accountId  INT UNSIGNED NOT NULL,
    amount     INT          NOT NULL,
    balance    INT UNSIGNED NOT NULL,
    reason     VARCHAR(200) NOT NULL,
    handled_by VARCHAR(32)  NOT NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_token_log_account (accountId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2) Historial de compras: cada compra de objetos guarda también la cuenta y el precio pagado.
--    Si sale "Duplicate column name", este archivo ya se había ejecutado: no hay nada más que hacer.
ALTER TABLE aa_tienda_purchases
    ADD COLUMN accountId  INT UNSIGNED NULL DEFAULT NULL,
    ADD COLUMN price_paid INT UNSIGNED NULL DEFAULT NULL,
    ADD KEY idx_purchase_account (accountId, created_at);

-- 3) Compras anteriores: se les pone su cuenta para que aparezcan en el historial.
--    Su precio no se guardaba, así que queda vacío y la tienda lo muestra como "Precio no guardado".
UPDATE aa_tienda_purchases p
JOIN aa_store_item_ratings r ON r.character_guid = p.playerId AND r.item_entry = p.purchase
SET p.accountId = r.account_id
WHERE p.accountId IS NULL;

UPDATE aa_tienda_purchases p
JOIN characters c ON c.guid = p.playerId AND c.name = p.playerName
SET p.accountId = c.account
WHERE p.accountId IS NULL;
