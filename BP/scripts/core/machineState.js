// ============================================================
// Project Bee — core/machineState.js
//
// Shared runtime-state pattern for block machines.
//
// WHY: a block's onTick runs every few game ticks. Doing an entity
// search, reading dynamic properties and writing them back on every
// call is the main cost of a machine. This module gives each machine:
//
//   • a cached entity handle   (re-resolved only when it goes invalid)
//   • cached persisted numbers (read once, written back in batches,
//                               and only the ones that changed)
//   • elapsed-time throttles   (state.due / state.elapsed — never
//                               `currentTick % N`, which only fires
//                               when the block's tick phase lines up)
//   • schema versions + migrations for the persisted format
//   • TTL eviction             (states of unloaded / removed machines
//                               are flushed and dropped automatically)
//
// Usage:
//   class ChamberState extends MachineState { ... }
//   const states = createStateRegistry({
//       create: () => new ChamberState(),
//       resolveEntity: getBlockEntity,
//       ttl: 1200, flushInterval: 20,
//   });
//   const state = states.get(block);
//   const entity = state.resolveEntity(block);
// ============================================================

import { system } from "@minecraft/server";
import { TtlCache } from "./ttlCache.js";

/** Dynamic property holding the persisted-format version of an entity. */
export const SCHEMA_PROP = "pb:schema";

/**
 * Stable key for anything that has a block-like location + dimension
 * (a Block, or `{ location, dimension }` for a block that is gone).
 * @param {{ location: {x:number,y:number,z:number}, dimension: { id: string } }} target
 */
export function locationKey(target) {
    const { x, y, z } = target.location;
    return `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)},${target.dimension.id}`;
}

export function readNumber(entity, prop) {
    try {
        const value = entity.getDynamicProperty(prop);
        return typeof value === "number" ? value : 0;
    } catch { return 0; }
}

export function writeNumber(entity, prop, value) {
    // undefined removes the property, so empty machines store nothing.
    try { entity.setDynamicProperty(prop, value ? value : undefined); }
    catch { }
}

/**
 * Writes persisted numbers straight onto an entity that no state has
 * bound yet (e.g. a freshly rebuilt entity), stamping the schema version
 * so a later bind does not migrate values that are already current.
 *
 * @param {import("@minecraft/server").Entity} entity
 * @param {Record<string, number>} values
 * @param {number} [schemaVersion]
 */
export function writeEntityNumbers(entity, values, schemaVersion = 0) {
    for (const [prop, value] of Object.entries(values)) writeNumber(entity, prop, value);
    if (schemaVersion > 0) writeNumber(entity, SCHEMA_PROP, schemaVersion);
}

export class MachineState {
    /** Raise in a subclass whenever the persisted format changes. */
    static schemaVersion = 0;

    constructor() {
        /** @type {import("@minecraft/server").Entity | undefined} */
        this.entity = undefined;
        this.entityId = undefined;
        /** @type {import("@minecraft/server").Container | undefined} */
        this.container = undefined;

        // Injected by createStateRegistry()
        this.resolver = undefined;
        this.flushInterval = 20;

        /** @type {Map<string, number>} */
        this._values = new Map();
        this._dirty  = new Set();
        /** @type {Map<string, number>} */
        this._stamps = new Map();
        this.lastFlush = 0;
    }

    // ── Entity handle ─────────────────────────────────────────

    /**
     * Returns the machine's container entity, re-resolving only when the
     * cached handle is no longer valid. A different entity (rebuild,
     * re-placement) rebinds the state and resets every cache that belonged
     * to the previous one.
     *
     * @param {import("@minecraft/server").Block} block
     * @returns {import("@minecraft/server").Entity | undefined}
     */
    resolveEntity(block) {
        if (this.entity?.isValid && this.container?.isValid) return this.entity;

        const entity = this.resolver?.(block);
        if (!entity?.isValid) {
            this.entity = undefined;
            this.container = undefined;
            return undefined;
        }

        if (entity.id !== this.entityId) this._bind(entity);
        this.entity    = entity;
        this.container = entity.getComponent("minecraft:inventory")?.container;
        return entity;
    }

    _bind(entity) {
        this.entityId = entity.id;
        this.entity   = entity;
        this._values.clear();
        this._dirty.clear();
        this._stamps.clear();
        this.onBind(entity);

        const target = this.constructor.schemaVersion;
        if (target > 0) {
            const stored = readNumber(entity, SCHEMA_PROP);
            if (stored < target) {
                this.migrate(stored, target);
                this.write(SCHEMA_PROP, target);
            }
        }
    }

    /** Hook: reset subclass caches for a newly bound entity. */
    onBind(_entity) { }

    /** Hook: upgrade persisted values written by an older schema. */
    migrate(_fromVersion, _toVersion) { }

    // ── Persisted numbers ─────────────────────────────────────

    /** Cached read; hits the entity once per property per binding. */
    read(prop) {
        let value = this._values.get(prop);
        if (value === undefined) {
            value = this.entity?.isValid ? readNumber(this.entity, prop) : 0;
            this._values.set(prop, value);
        }
        return value;
    }

    /** Cached write; persisted on the next flush. No-op when unchanged. */
    write(prop, value) {
        if (this.read(prop) === value) return;
        this._values.set(prop, value);
        this._dirty.add(prop);
    }

    /** Writes pending values to the entity. Safe to call at any time. */
    flush() {
        const entity = this.entity;
        if (!entity?.isValid) return;
        for (const prop of this._dirty) writeNumber(entity, prop, this._values.get(prop) ?? 0);
        this._dirty.clear();
    }

    flushIfDue(now = system.currentTick) {
        if (now - this.lastFlush < this.flushInterval) return;
        this.lastFlush = now;
        this.flush();
    }

    // ── Elapsed-time throttles ────────────────────────────────

    /**
     * True (and re-arms) when at least `interval` ticks passed since the
     * last time this returned true for `name`. The first call is always due.
     * Unlike `tick % N`, this works for any block tick interval and phase.
     */
    due(name, interval, now = system.currentTick) {
        const last = this._stamps.get(name);
        if (last !== undefined && now - last < interval) return false;
        this._stamps.set(name, now);
        return true;
    }

    /**
     * Ticks since this was last called for `name`, clamped to `cap`.
     * The first call (or after a rebind) returns `fallback`. Used to advance
     * timers by real elapsed time, so lag or a changed block tick interval
     * cannot speed a machine up or slow it down.
     */
    elapsed(name, now, { fallback, cap }) {
        const last = this._stamps.get(name);
        this._stamps.set(name, now);
        if (last === undefined) return fallback;
        return Math.min(cap, Math.max(0, now - last));
    }
}

// ── Registry of live states ───────────────────────────────────

/**
 * @template {MachineState} S
 * @param {{
 *   create: () => S,
 *   resolveEntity: (block: import("@minecraft/server").Block) => import("@minecraft/server").Entity | undefined,
 *   ttl?: number,
 *   flushInterval?: number,
 *   sweepInterval?: number,
 * }} options
 */
export function createStateRegistry({ create, resolveEntity, ttl = 1200, flushInterval = 20, sweepInterval = 200 }) {
    const cache = new TtlCache({
        ttl,
        sweepInterval,
        refreshOnGet: true,
        onEvict: (_key, state) => state.flush(),
    });

    return {
        /** @returns {S} */
        get(block) {
            const key = locationKey(block);
            let state = cache.get(key);
            if (!state) {
                state = create();
                state.resolver = resolveEntity;
                state.flushInterval = flushInterval;
                cache.set(key, state);
            }
            return state;
        },
        /** Forgets a machine's state WITHOUT flushing (machine broken / entity replaced). */
        drop(target) { cache.delete(locationKey(target)); },
        flushAll() { cache.forEach(state => state.flush()); },
        get size() { return cache.size; },
    };
}
