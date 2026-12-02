// Catálogo de profesiones que se venden con el servicio "Comprar profesión" (service_type = 'spell').
//
// - La clave (peleteria, herreria, ...) es fija: es lo que se guarda en la compra y lo que usará
//   la entrega automática por SOAP más adelante. No la cambies aunque cambies el nombre visible.
// - skill: ID de la habilidad en SkillLine.dbc (3.3.5a). Se usa para saber, en character_skills,
//   qué profesiones tiene ya el personaje.
// - Las principales cuentan para el límite de 2 por personaje. Las marcadas con secondary: true
//   (Cocina, Primeros auxilios, Pesca) son secundarias y no cuentan para ese límite.
// - tokenCost (opcional): precio propio de la profesión. Si no está, se cobra el token_cost del
//   servicio en la base de datos (aa_tienda_services). Hoy: principales 15 (DB), secundarias 10.
// - delivery (opcional): si está, la profesión se entrega sola al comprar, escribiendo en la base
//   de datos de characters (por eso el personaje debe estar desconectado):
//     spells -> filas en character_spell (con specMask)
//     value / max -> fila en character_skills para el skill de la profesión
//   Si no está, la compra queda 'pending' y la entrega un GM en persona.

export const PROFESSIONS = {
    peleteria: {
        name: 'Peletería',
        skill: 165,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro (capturados del guid 8)
            spells: [2108, 3104, 3811, 10662, 32549, 51302],
            specMask: 255,
            value: 450,
            max: 450
        }
    },
    sastreria: {
        name: 'Sastrería',
        skill: 197,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro
            spells: [3908, 3909, 3910, 12180, 26790, 51309],
            specMask: 255,
            value: 450,
            max: 450
        }
    },
    encantamiento: {
        name: 'Encantamiento',
        skill: 333,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro + Desencantar (13262)
            spells: [7411, 7412, 7413, 13920, 28029, 51313, 13262],
            specMask: 255,
            value: 450,
            max: 450
        }
    },
    herboristeria: {
        name: 'Herboristería',
        skill: 182,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro + 3 pasivas
            spells: [2366, 2368, 3570, 11993, 28695, 50300, 2383, 32605, 55503],
            specMask: 255,
            value: 450,
            max: 450
        }
    },
    alquimia: {
        name: 'Alquimia',
        skill: 171,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro
            spells: [2259, 3101, 3464, 11611, 28596, 51304],
            specMask: 255,
            value: 450,
            max: 450
        }
    },
    ingenieria: {
        name: 'Ingeniería',
        skill: 202,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro + 5 pasivas
            spells: [4036, 4037, 4038, 12656, 30350, 51306, 49383, 13258, 13166, 19804, 12749],
            specMask: 255,
            value: 450,
            max: 450
        }
    },
    joyeria: {
        name: 'Joyería',
        skill: 755,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro
            spells: [25229, 25230, 28894, 28895, 28897, 51311],
            specMask: 255,
            value: 450,
            max: 450
        }
    },
    herreria: {
        name: 'Herrería',
        skill: 164,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro
            spells: [2018, 3100, 3538, 9785, 29844, 51300],
            specMask: 255,
            value: 450,
            max: 450
        }
    },
    inscripcion: {
        name: 'Inscripción',
        skill: 773,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro + Moler (51005)
            spells: [45357, 45358, 45359, 45360, 45361, 45363, 51005],
            specMask: 255,
            value: 450,
            max: 450
        }
    },
    mineria: {
        name: 'Minería',
        skill: 186,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro + 3 pasivas
            spells: [2575, 2576, 3564, 10248, 29354, 50310, 2580, 2656, 53040],
            specMask: 255,
            value: 450,
            max: 450
        }
    },
    desuello: {
        name: 'Desuello',
        skill: 393,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro + 1 pasiva
            spells: [8613, 8617, 8618, 10768, 32678, 50305, 53666],
            specMask: 255,
            value: 450,
            max: 450
        }
    },

    // ---- Secundarias: no cuentan para el límite de 2 profesiones principales ----
    cocina: {
        name: 'Cocina',
        skill: 185,
        secondary: true,
        tokenCost: 10,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro + 1 pasiva (818)
            spells: [2550, 3102, 3413, 18260, 33359, 51296, 818],
            specMask: 255,
            value: 450,
            max: 450
        }
    },
    auxilios: {
        name: 'Primeros auxilios',
        skill: 129,
        secondary: true,
        tokenCost: 10,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro
            spells: [3273, 3274, 7924, 10846, 27028, 45542],
            specMask: 255,
            value: 450,
            max: 450
        }
    },
    pesca: {
        name: 'Pesca',
        skill: 356,
        secondary: true,
        tokenCost: 10,
        delivery: {
            // Aprendiz, Oficial, Experto, Artesano, Maestro, Gran Maestro + 1 pasiva (7738)
            spells: [7620, 7731, 7732, 18248, 33095, 51294, 7738],
            specMask: 255,
            value: 450,
            max: 450
        }
    }
};

export const MAX_PRIMARY_PROFESSIONS = 2;

export function getProfession(key) {
    return Object.prototype.hasOwnProperty.call(PROFESSIONS, key) ? PROFESSIONS[key] : null;
}

/** ¿Cuenta para el límite de 2 profesiones principales? */
export function isPrimary(profession) {
    return Boolean(profession) && !profession.secondary;
}

/** ¿Esta profesión se entrega sola al comprar? */
export function isAutomatic(profession) {
    return Boolean(profession && profession.delivery);
}

/** Lista para el navegador, en el orden de arriba: [{ key, name, automatic, secondary, tokenCost }] */
export function listProfessions() {
    return Object.entries(PROFESSIONS).map(([key, p]) => ({
        key,
        name: p.name,
        automatic: isAutomatic(p),
        secondary: !isPrimary(p),
        tokenCost: Number.isInteger(p.tokenCost) ? p.tokenCost : null
    }));
}

/** Lee la profesión guardada en la columna details de una compra (texto JSON). */
export function professionFromDetails(details) {
    try {
        const d = typeof details === 'string' ? JSON.parse(details) : details;
        if (d && d.profession_key) {
            return { key: d.profession_key, name: d.profession_name || getProfession(d.profession_key)?.name || d.profession_key };
        }
    } catch {
        // details vacío o con otro formato: no es una compra de profesión
    }
    return null;
}
