// gamePassword.js - Comprueba una contraseña contra la del juego (tabla account de la DB auth).

import crypto from 'crypto';
import { calculateVerifier } from './srp6Util.js';

// El cliente 3.3.5a y AzerothCore admiten contraseñas de hasta 16 caracteres
const MAX_GAME_PASSWORD = 16;

// Igual que AzerothCore: solo pasa a mayúsculas las letras de la "a" a la "z"
const upperLatin = (text) => text.replace(/[a-z]/g, (letra) => letra.toUpperCase());

/**
 * ¿La contraseña es la del juego? Se calcula el verifier SRP6 con el salt de la cuenta
 * y se compara con el guardado en la tabla account de la DB auth.
 * @param {{ username: string, salt: Buffer, verifier: Buffer }} account - Fila de la tabla account
 * @param {string} password - Contraseña escrita por el jugador
 */
export function isGamePasswordValid(account, password) {
    if (password.length > MAX_GAME_PASSWORD) return false;
    const calculado = calculateVerifier(upperLatin(account.username), upperLatin(password), account.salt);
    return crypto.timingSafeEqual(calculado, account.verifier);
}
