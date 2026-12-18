// ============================================================
// Project Bee — core/log.js
//
// Throttled warnings. A tick handler that throws would otherwise
// print the same error every few ticks for every machine, which
// floods the content log and costs real performance.
// ============================================================

import { system } from "@minecraft/server";

/** @type {Map<string, number>} key → tick of last printed warning */
const lastWarned = new Map();

/**
 * Prints `message` at most once per `cooldown` ticks per `key`.
 * Use a stable key per call site (NOT per location) to keep the map tiny.
 *
 * @param {string} key
 * @param {string} message
 * @param {number} [cooldown=600]  ticks (default 30 seconds)
 */
export function warnThrottled(key, message, cooldown = 600) {
    const now  = system.currentTick;
    const last = lastWarned.get(key);
    if (last !== undefined && now - last < cooldown) return;
    lastWarned.set(key, now);
    console.warn(message);
}
