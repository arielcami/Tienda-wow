// Caché corta en memoria para los rankings públicos (Duelos, Muertes totales y Arenas).
// Guarda la respuesta unos segundos: si muchos jugadores abren el ranking a la vez,
// la base de datos se consulta una sola vez por ventana en lugar de una vez por visita.
//
// Costo en RAM: solo se guardan las listas principales (top 10/50 y top 10/30 por modalidad),
// así que hay como máximo unas 10 entradas de pocos KB cada una (menos de 1 MB en total).
// Las búsquedas y las fichas de jugador NO pasan por aquí: siempre van a la base de datos.

const SEGUNDOS = 15;                 // cuánto vive cada entrada
const MAX_ENTRADAS = 50;             // tope de seguridad por si en el futuro hay más combinaciones

const entradas = new Map();          // clave -> { vence, promesa }

/**
 * Devuelve el valor guardado para `clave` si sigue vigente; si no, ejecuta `cargar()` y lo guarda.
 * Si varias visitas llegan a la vez sin caché, comparten la misma consulta.
 * Si la consulta falla, no se guarda nada (la próxima visita vuelve a intentar).
 */
export async function cacheCorta(clave, cargar, segundos = SEGUNDOS) {
    const ahora = Date.now();
    const guardada = entradas.get(clave);
    if (guardada && guardada.vence > ahora) {
        return guardada.promesa;
    }

    const promesa = Promise.resolve().then(cargar);
    entradas.set(clave, { vence: ahora + segundos * 1000, promesa });
    promesa.catch(() => {
        if (entradas.get(clave)?.promesa === promesa) entradas.delete(clave);
    });

    // Limpieza: quitar las vencidas y, si aun así hay demasiadas, las más antiguas
    if (entradas.size > MAX_ENTRADAS) {
        for (const [k, e] of entradas) {
            if (e.vence <= ahora) entradas.delete(k);
        }
        while (entradas.size > MAX_ENTRADAS) {
            entradas.delete(entradas.keys().next().value);
        }
    }
    return promesa;
}
