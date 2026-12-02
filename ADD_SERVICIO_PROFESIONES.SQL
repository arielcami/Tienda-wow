-- Servicio "Comprar profesión" (service_type = 'spell').
-- Por ahora la entrega la hace un GM en persona: la compra queda 'pending' en
-- one_wow_characters.aa_tienda_service_purchases hasta que se marca como entregada en /admin.
-- Las profesiones que se pueden elegir están en util/professions.js.
--
-- Se puede ejecutar más de una vez: si ya existe un servicio 'spell', no inserta otro.

USE one_wow_world;

INSERT INTO aa_tienda_services
    (`name`, `description`, token_cost, service_type, category, at_login_flag, gold_amount, level_amount, required_level, max_level, is_active, `times`)
SELECT
    'Comprar profesión',
    'Adquiere una profesión al máximo (no incluye recetas especiales o únicas)',
    15, 'spell', 'Profesiones', 0, 0, 0, 71, 80, 1, 0
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM aa_tienda_services WHERE service_type = 'spell');
