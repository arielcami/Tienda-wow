import { createPool } from 'mysql2/promise';
import dotenv from 'dotenv';

// Cargar variables de entorno
dotenv.config();

// Usuario y contraseña de MySQL: obligatorios en .env. Antes había valores por defecto escritos aquí,
// y quedaban públicos en el repositorio. Si falta alguno, el portal no arranca y dice cuál falta.
// (Una contraseña vacía se acepta si está escrita en .env como DB_..._PASSWORD= )
const REQUIRED = [
    'DB_AUTH_USER', 'DB_AUTH_PASSWORD',
    'DB_CHARACTERS_USER', 'DB_CHARACTERS_PASSWORD',
    'DB_WORLD_USER', 'DB_WORLD_PASSWORD'
];
const missing = REQUIRED.filter((name) => process.env[name] === undefined);
if (missing.length > 0) {
    console.error(`[ERROR] Faltan estas variables en .env: ${missing.join(', ')}`);
    console.error('        Agrégalas con el usuario y la contraseña de MySQL y vuelve a iniciar el portal.');
    process.exit(1);
}

const dbConfig = {
    auth: {
        host: process.env.DB_AUTH_HOST || 'localhost',
        user: process.env.DB_AUTH_USER,
        password: process.env.DB_AUTH_PASSWORD,
        database: process.env.DB_AUTH_DATABASE || 'one_wow_authentication',
        port: process.env.DB_AUTH_PORT || 3306
    },
    characters: {
        host: process.env.DB_CHARACTERS_HOST || 'localhost',
        user: process.env.DB_CHARACTERS_USER,
        password: process.env.DB_CHARACTERS_PASSWORD,
        database: process.env.DB_CHARACTERS_DATABASE || 'one_wow_characters',
        port: process.env.DB_CHARACTERS_PORT || 3306
    },
    world: {
        host: process.env.DB_WORLD_HOST || 'localhost',
        user: process.env.DB_WORLD_USER,
        password: process.env.DB_WORLD_PASSWORD,
        database: process.env.DB_WORLD_DATABASE || 'one_wow_world',
        port: process.env.DB_WORLD_PORT || 3306
    }
};

// Crear pools de conexión
const authPool = createPool(dbConfig.auth);
const charactersPool = createPool(dbConfig.characters);
const worldPool = createPool(dbConfig.world);

export default {
    authPool,
    charactersPool,
    worldPool
};