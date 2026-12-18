// ============================================================
// Project Bee — core/ttlCache.js
//
// Small tick-based cache with automatic expiry.
//
// WHY: Machine modules kept module-level Maps keyed by block
// location (flower scans, throttles). Entries were never removed
// when a machine was broken or its chunk unloaded, so those Maps
// grew for the whole session. TtlCache drops stale entries lazily,
// with no extra timers or intervals.
//
// Two modes:
//   refreshOnGet = false → entry expires `ttl` ticks after it was SET
//                          (use for "recompute every N ticks" values)
//   refreshOnGet = true  → entry expires after `ttl` ticks of NO ACCESS
//                          (use for per-machine runtime state)
// ============================================================

import { system } from "@minecraft/server";

export class TtlCache {
    /**
     * @param {{
     *   ttl: number,
     *   sweepInterval?: number,
     *   refreshOnGet?: boolean,
     *   onEvict?: (key: string, value: any) => void
     * }} options
     */
    constructor({ ttl, sweepInterval = 200, refreshOnGet = false, onEvict } = {}) {
        this.ttl = ttl;
        this.sweepInterval = sweepInterval;
        this.refreshOnGet = refreshOnGet;
        this.onEvict = onEvict;
        /** @type {Map<string, { value: any, at: number }>} */
        this.entries = new Map();
        this.lastSweep = 0;
    }

    /** Number of live (not yet swept) entries. */
    get size() {
        return this.entries.size;
    }

    /**
     * Returns the cached value, or undefined when missing or expired.
     * @param {string} key
     * @param {number} [now]
     */
    get(key, now = system.currentTick) {
        const entry = this.entries.get(key);
        if (!entry) return undefined;
        if (now - entry.at >= this.ttl) {
            this._evict(key, entry);
            return undefined;
        }
        if (this.refreshOnGet) entry.at = now;
        return entry.value;
    }

    /**
     * Stores a value and returns it. Also runs a lazy sweep when due.
     * @template T
     * @param {string} key
     * @param {T} value
     * @param {number} [now]
     * @returns {T}
     */
    set(key, value, now = system.currentTick) {
        this.sweep(now);
        this.entries.set(key, { value, at: now });
        return value;
    }

    /**
     * Removes an entry WITHOUT calling onEvict (explicit removal).
     * @param {string} key
     */
    delete(key) {
        this.entries.delete(key);
    }

    /**
     * Evicts every expired entry. Throttled by sweepInterval unless forced.
     * @param {number} [now]
     * @param {boolean} [force]
     */
    sweep(now = system.currentTick, force = false) {
        if (!force && now - this.lastSweep < this.sweepInterval) return;
        this.lastSweep = now;
        for (const [key, entry] of this.entries) {
            if (now - entry.at >= this.ttl) this._evict(key, entry);
        }
    }

    /** Calls fn(value, key) for every live entry (does not refresh them). */
    forEach(fn) {
        for (const [key, entry] of this.entries) fn(entry.value, key);
    }

    _evict(key, entry) {
        this.entries.delete(key);
        try { this.onEvict?.(key, entry.value); } catch { }
    }
}
