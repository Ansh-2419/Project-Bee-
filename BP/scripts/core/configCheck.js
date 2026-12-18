// ============================================================
// Project Bee — core/configCheck.js
//
// Small validators for tuning data in config/. A typo in a config
// file must never break a machine: bad numbers are clamped into a
// safe range and bad IDs are dropped, each with one console warning.
// ============================================================

const warned = new Set();

function warn(path, message) {
    if (warned.has(path)) return;
    warned.add(path);
    console.warn(`[Project Bee] config ${path}: ${message}`);
}

/**
 * Integer within [min, max]. Non-numbers fall back to `min`.
 * @param {string} path  config path, used in warnings
 */
export function int(path, value, { min, max = Number.MAX_SAFE_INTEGER }) {
    const n = Number(value);
    if (!Number.isFinite(n)) {
        warn(path, `expected a number, got ${JSON.stringify(value)}; using ${min}`);
        return min;
    }
    const rounded = Math.round(n);
    const clamped = Math.min(max, Math.max(min, rounded));
    if (clamped !== n) warn(path, `${n} is outside ${min}..${max}; using ${clamped}`);
    return clamped;
}

const ID_PATTERN = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;

/**
 * Keeps only well-formed `namespace:name` IDs; duplicates are merged.
 * @returns {Set<string>}
 */
export function idSet(path, values) {
    const out = new Set();
    if (!Array.isArray(values)) {
        warn(path, "expected an array of IDs");
        return out;
    }
    for (const id of values) {
        if (typeof id === "string" && ID_PATTERN.test(id)) out.add(id);
        else warn(`${path}[${JSON.stringify(id)}]`, "not a valid namespace:name ID, ignored");
    }
    return out;
}

/** {x,y,z} scan radius, each axis 0..max. */
export function radius3(path, value, max = 16) {
    return Object.freeze({
        x: int(`${path}.x`, value?.x, { min: 0, max }),
        y: int(`${path}.y`, value?.y, { min: 0, max }),
        z: int(`${path}.z`, value?.z, { min: 0, max }),
    });
}
