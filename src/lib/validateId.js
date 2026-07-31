// src/lib/validateId.js
/**
 * Validación GENERAL de documento de identidad (internacional).
 *
 * Filosofía: PERMISIVA pero útil.
 *   - Acepta pasaportes y documentos extranjeros (mucha gente de fuera de España).
 *   - Solo si el texto "parece" un DNI/NIE español, comprueba la letra de control
 *     y avisa (no bloquea de forma agresiva) si parece mal escrito.
 *   - Rechaza únicamente lo claramente inválido: vacío, demasiado corto o caracteres no válidos.
 *
 * Devuelve un objeto:
 *   { valid: boolean, level: 'ok'|'warn'|'error', kind: 'dni'|'nie'|'passport'|'generic'|'unknown', message?: string }
 *
 * - valid=true  -> se puede continuar (aunque level pueda ser 'warn').
 * - valid=false -> hay que corregir (level='error').
 */

const DNI_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';

function normalize(raw) {
    return String(raw ?? '')
        .trim()
        .toUpperCase()
        .replace(/[\s-]/g, ''); // quita espacios y guiones
}

/** Comprueba la letra de control de un DNI español (8 dígitos + letra) */
function isValidDni(doc) {
    const m = /^(\d{8})([A-Z])$/.exec(doc);
    if (!m) return false;
    const number = parseInt(m[1], 10);
    const expected = DNI_LETTERS[number % 23];
    return expected === m[2];
}

/** Comprueba un NIE español (X/Y/Z + 7 dígitos + letra) */
function isValidNie(doc) {
    const m = /^([XYZ])(\d{7})([A-Z])$/.exec(doc);
    if (!m) return false;
    const prefixMap = { X: '0', Y: '1', Z: '2' };
    const number = parseInt(prefixMap[m[1]] + m[2], 10);
    const expected = DNI_LETTERS[number % 23];
    return expected === m[3];
}

export function validateIdDocument(raw, lang = 'es') {
    const doc = normalize(raw);
    const es = lang === 'es';

    // 1) Vacío
    if (!doc) {
        return {
            valid: false, level: 'error', kind: 'unknown',
            message: es ? 'Este campo es obligatorio.' : 'This field is required.'
        };
    }

    // 2) Longitud mínima razonable / caracteres permitidos (letras y números)
    if (doc.length < 4) {
        return {
            valid: false, level: 'error', kind: 'unknown',
            message: es ? 'El documento es demasiado corto.' : 'The ID is too short.'
        };
    }
    if (!/^[A-Z0-9]+$/.test(doc)) {
        return {
            valid: false, level: 'error', kind: 'unknown',
            message: es
                ? 'El documento solo puede contener letras y números.'
                : 'The ID may only contain letters and numbers.'
        };
    }

    // 3) ¿Parece un DNI español? (8 dígitos + letra)
    if (/^\d{8}[A-Z]$/.test(doc)) {
        if (isValidDni(doc)) {
            return { valid: true, level: 'ok', kind: 'dni' };
        }
        // Parece DNI pero la letra no cuadra -> avisamos, pero NO bloqueamos del todo
        return {
            valid: true, level: 'warn', kind: 'dni',
            message: es
                ? 'La letra del DNI no parece correcta. Revísala por si hay una errata.'
                : 'The DNI control letter looks incorrect. Please double-check for typos.'
        };
    }

    // 4) ¿Parece un NIE español? (X/Y/Z + 7 dígitos + letra)
    if (/^[XYZ]\d{7}[A-Z]$/.test(doc)) {
        if (isValidNie(doc)) {
            return { valid: true, level: 'ok', kind: 'nie' };
        }
        return {
            valid: true, level: 'warn', kind: 'nie',
            message: es
                ? 'La letra del NIE no parece correcta. Revísala por si hay una errata.'
                : 'The NIE control letter looks incorrect. Please double-check for typos.'
        };
    }

    // 5) ¿Parece un pasaporte? (típico: 1-2 letras + 6-9 dígitos, o alfanumérico 6-9)
    if (/^[A-Z]{1,2}\d{6,9}$/.test(doc) || /^[A-Z0-9]{6,9}$/.test(doc)) {
        return { valid: true, level: 'ok', kind: 'passport' };
    }

    // 6) Cualquier otro documento alfanumérico razonable -> lo aceptamos (genérico)
    return { valid: true, level: 'ok', kind: 'generic' };
}
