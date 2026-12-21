// ============================================================
// Project Bee — Advanced Beehive / runtime state
//
// One HiveState per hive block, built on core/machineState.js:
//   • the container entity handle (no entity search every tick)
//   • the slot layout (normal / expanded)
//   • per-bee progress and honey counters (cached; written to the
//     entity's dynamic properties every FLUSH_INTERVAL ticks and
//     only when something changed)
//   • throttle stamps and scan results
//
// Persisted keys are unchanged (pb:prog:<slot>, pb:honey_*). Schema 2
// switched bee progress from block ticks to game ticks; hives saved by
// older versions are converted the first time they are loaded.
//
// Cleanup: states are evicted after STATE_IDLE_TTL ticks without a
// tick (chunk unloaded / hive removed). Eviction flushes pending data.
// ============================================================

import { MachineState, createStateRegistry, writeEntityNumbers } from "../../core/machineState.js";
import { getBlockEntity } from "../containerEntity.js";
import {
    LAYOUTS,
    EXPANDED_TAG,
    FLUSH_INTERVAL,
    STATE_IDLE_TTL,
    BLOCK_TICK_INTERVAL,
    HIVE_SCHEMA_VERSION,
    PROP_HONEY_PARTIAL,
    PROP_HONEY_CHARGES,
    beeProgressProp,
    beeGenesProp,
} from "./constants.js";

export class HiveState extends MachineState {
    static schemaVersion = HIVE_SCHEMA_VERSION;

    constructor() {
        super();
        this.layout = LAYOUTS.normal;

        // Scan caches
        this.flowerAt     = -Infinity;
        this.flowerResult = false;
        this.feederAt     = -Infinity;
        this.feederBees   = null;

        // Set by production when finished work could not be stored
        this.outputBlocked = false;

        // Last progress-arrow frame written to the UI (-1 = unknown)
        this.lastFrame = -1;
        this._genes = new Map();
    }

    onBind(entity) {
        this.layout = entity.hasTag(EXPANDED_TAG) ? LAYOUTS.expanded : LAYOUTS.normal;
        this.flowerAt = this.feederAt = -Infinity;
        this.feederBees = null;
        this.outputBlocked = false;
        this.lastFrame = -1;
        this._genes.clear();
    }

    migrate(from) {
        if (from >= 2) return;
        // v1 stored progress in block ticks; one unit is BLOCK_TICK_INTERVAL game ticks.
        for (const slot of LAYOUTS.expanded.beeSlots) {
            const prop  = beeProgressProp(slot);
            const value = this.read(prop);
            if (value > 0) this.write(prop, value * BLOCK_TICK_INTERVAL);
        }
    }

    // ── Per-bee progress (game ticks) ─────────────────────────

    getProgress(slot) {
        return this.read(beeProgressProp(slot));
    }

    setProgress(slot, value) {
        this.write(beeProgressProp(slot), value);
    }

    clearProgress(slot) {
        this.setProgress(slot, 0);
    }

    getGenes(slot) {
        if (this._genes.has(slot)) return this._genes.get(slot);
        const value = this.entity?.getDynamicProperty(beeGenesProp(slot));
        const genes = typeof value === "string" ? value : undefined;
        this._genes.set(slot, genes);
        return genes;
    }

    setGenes(slot, genes) {
        this._genes.set(slot, genes);
        this.entity?.setDynamicProperty(beeGenesProp(slot), genes);
    }

    // ── Honey counters ────────────────────────────────────────

    getHoneyPartial() { return this.read(PROP_HONEY_PARTIAL); }
    getHoneyCharges() { return this.read(PROP_HONEY_CHARGES); }

    setHoney(partial, charges) {
        this.write(PROP_HONEY_PARTIAL, partial);
        this.write(PROP_HONEY_CHARGES, charges);
    }
}

// ── Registry of live hive states ──────────────────────────────

const hiveStates = createStateRegistry({
    create: () => new HiveState(),
    resolveEntity: getBlockEntity,
    ttl: STATE_IDLE_TTL,
    flushInterval: FLUSH_INTERVAL,
});

/**
 * @param {import("@minecraft/server").Block} block
 * @returns {HiveState}
 */
export function getHiveState(block) {
    return hiveStates.get(block);
}

/**
 * Forgets a hive's runtime state WITHOUT flushing (hive broken or entity
 * about to be replaced). Accepts a Block or `{ location, dimension }`.
 */
export function dropHiveState(target) {
    hiveStates.drop(target);
}

/**
 * Writes persisted hive data directly onto an entity (used when a rebuilt
 * entity is created, before any HiveState has seen it). `progress` is in
 * game ticks. The schema version is stamped so the data is not converted
 * again when the entity is first bound.
 *
 * @param {import("@minecraft/server").Entity} entity
 * @param {{ progress?: Map<number, number>, honeyPartial?: number, honeyCharges?: number }} data
 */
export function writeHiveData(entity, { progress, honeyPartial = 0, honeyCharges = 0 }) {
    const values = {
        [PROP_HONEY_PARTIAL]: honeyPartial,
        [PROP_HONEY_CHARGES]: honeyCharges,
    };
    if (progress) {
        for (const [slot, value] of progress) values[beeProgressProp(slot)] = value;
    }
    writeEntityNumbers(entity, values, HIVE_SCHEMA_VERSION);
}
