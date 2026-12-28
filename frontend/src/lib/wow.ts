// Datos del juego (3.3.5a) en español, con género gramatical cuando el backend lo envía.

const clases: Record<number, [string, string]> = {
  1: ['Guerrero', 'Guerrera'], 2: ['Paladín', 'Paladín'], 3: ['Cazador', 'Cazadora'], 4: ['Pícaro', 'Pícara'],
  5: ['Sacerdote', 'Sacerdotisa'], 6: ['Caballero de la Muerte', 'Caballero de la Muerte'], 7: ['Chamán', 'Chamán'],
  8: ['Mago', 'Maga'], 9: ['Brujo', 'Bruja'], 11: ['Druida', 'Druida'],
};

const razas: Record<number, [string, string]> = {
  1: ['Humano', 'Humana'], 2: ['Orco', 'Orco'], 3: ['Enano', 'Enana'], 4: ['Elfo de la noche', 'Elfa de la noche'],
  5: ['No-muerto', 'No-muerta'], 6: ['Tauren', 'Tauren'], 7: ['Gnomo', 'Gnoma'], 8: ['Trol', 'Trol'],
  10: ['Elfo de sangre', 'Elfa de sangre'], 11: ['Draenei', 'Draenei'],
};

// Colores oficiales de clase: ayudan a reconocer al personaje de un vistazo.
const coloresClase: Record<number, string> = {
  1: '#C69B6D', 2: '#F48CBA', 3: '#AAD372', 4: '#FFF468', 5: '#FFFFFF', 6: '#C41E3A', 7: '#0070DD', 8: '#3FC7EB', 9: '#8788EE', 11: '#FF7C0A',
};

const ALIANZA = new Set([1, 3, 4, 7, 11]);

export function nombreClase(id: number, genero = 0) {
  return clases[id]?.[genero === 1 ? 1 : 0] ?? `Clase ${id}`;
}
export function nombreRaza(id: number, genero = 0) {
  return razas[id]?.[genero === 1 ? 1 : 0] ?? `Raza ${id}`;
}
export function colorClase(id: number) {
  return coloresClase[id] ?? 'var(--texto)';
}

// Algunas tablas (el ranking PVP) guardan la clase como texto en español: "Guerrero", "Cazadora"...
// Se compara sin mayúsculas ni tildes, con las dos formas de género.
const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const clasePorNombre = new Map<string, number>(
  Object.entries(clases).flatMap(([id, formas]) => formas.map((f) => [sinTildes(f), Number(id)] as [string, number])),
);
/** Color de clase a partir del nombre en español. Si el nombre no se reconoce, el color normal del texto. */
export function colorClaseNombre(nombre: string | null | undefined) {
  const id = nombre ? clasePorNombre.get(sinTildes(nombre)) : undefined;
  return id ? colorClase(id) : 'var(--texto)';
}

// Retratos de raza en /assets/race_icons_pro (versión HD): <raza>_male.png y <raza>_female.png
const archivosRaza: Record<number, string> = {
  1: 'human', 2: 'orc', 3: 'dwarf', 4: 'nightelf', 5: 'undead',
  6: 'tauren', 7: 'gnome', 8: 'troll', 10: 'bloodelf', 11: 'draenei',
};
const razaPorNombre = new Map<string, number>(
  Object.entries(razas).flatMap(([id, formas]) => formas.map((f) => [sinTildes(f), Number(id)] as [string, number])),
);
/** Retrato de la raza a partir de su id (1 humano, 2 orco...) y el género (0 hombre, 1 mujer). null si no se reconoce. */
export function retratoRaza(id: number, genero = 0) {
  return archivosRaza[id] ? `/assets/race_icons_pro/${archivosRaza[id]}_${genero === 1 ? 'female' : 'male'}.png` : null;
}
/** Igual, a partir del nombre en español (así llega en el ranking de duelos). */
export function retratoRazaNombre(nombre: string | null | undefined, genero = 0) {
  const id = nombre ? razaPorNombre.get(sinTildes(nombre)) : undefined;
  return id ? retratoRaza(id, genero) : null;
}
export function faccion(raza: number): 'Alianza' | 'Horda' {
  return ALIANZA.has(raza) ? 'Alianza' : 'Horda';
}

/** Ids de clase y raza en el orden del juego (para las listas de filtros). */
export const CLASES_IDS = Object.keys(clases).map(Number);
export const RAZAS_IDS = Object.keys(razas).map(Number);
/** Id de la raza a partir del nombre en español (0 si no se reconoce). */
export function idRazaNombre(nombre: string | null | undefined) {
  return (nombre ? razaPorNombre.get(sinTildes(nombre)) : undefined) ?? 0;
}

/** El dinero del juego se guarda en cobre: 1 oro = 10 000 cobre. */
export function oro(cobre: number) {
  return Math.floor((cobre || 0) / 10000).toLocaleString('es');
}

export const ICONO_VACIO = '/icons/inv_misc_questionmark.jpg';

export function estrellas(stars: number | string) {
  const n = Number(stars) || 0;
  return n > 0 ? n.toLocaleString('es', { maximumFractionDigits: 1 }) : null;
}

export function n(num: number) {
  return (Number(num) || 0).toLocaleString('es');
}


// Iconos de profesión en /assets/profession_icons. La clave es la de util/professions.js
const archivosProfesion: Record<string, string> = {
  peleteria: 'leatherworking', sastreria: 'tailoring', encantamiento: 'enchanting', herboristeria: 'herbalism',
  alquimia: 'alchemy', ingenieria: 'engineering', joyeria: 'jewelcrafting', herreria: 'blacksmithing',
  inscripcion: 'inscription', mineria: 'mining', desuello: 'skinning',
  cocina: 'cooking', auxilios: 'firstaid', pesca: 'fishing',
};
/** Icono de la profesión a partir de su clave (peleteria, herreria...). null si no se reconoce. */
export function iconoProfesion(clave: string) {
  return archivosProfesion[clave] ? `/assets/profession_icons/${archivosProfesion[clave]}.png` : null;
}
