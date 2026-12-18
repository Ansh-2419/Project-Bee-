// ============================================================
// Project Bee — Orphaned machine cleanup
//
// Every Bee machine is a block plus a hidden container entity that
// holds its inventory. Breaking the block as a player cleans the
// entity up (each machine's playerBreakBlock handler). When something
// ELSE removes the block — a piston, an explosion, /setblock, /fill,
// another add-on — nothing does, and the entity (with its bees and
// items) would be stranded.
//
// This module closes that gap with two cheap mechanisms:
//   • a periodic sweep over loaded machine entities: if the block at
//     an entity's position is no longer its machine block for
//     `confirmTicks`, the contents are released and the entity removed;
//   • an immediate check after explosions.
//
// Safety: only entities whose name tag marks them as a registered Bee
// machine are touched; contents are always dropped, never destroyed;
// unloaded chunks are skipped; and a block must stay missing across
// two sweeps before anything happens.
// ============================================================

import { world, system } from "@minecraft/server";
import { DEFAULT_ENTITY_ID } from "DoriosCore/index.js";
import { TickScheduler } from "DoriosCore/machinery/tickScheduler.js";
import { orphanConfig } from "../config/machines.js";
import { int } from "../core/configCheck.js";
import { warnThrottled } from "../core/log.js";

const SWEEP_TICKS   = int("orphans.sweepTicks",   orphanConfig.sweepTicks,   { min: 20, max: 12000 });
const CONFIRM_TICKS = int("orphans.confirmTicks", orphanConfig.confirmTicks, { min: 0,  max: 12000 });
const DIMENSIONS    = ["overworld", "nether", "the_end"];

/**
 * @typedef {{
 *   blockId: string,
 *   titles: string[],
 *   release?: (entity: import("@minecraft/server").Entity,
 *              where: { dimension: import("@minecraft/server").Dimension,
 *                       location: { x: number, y: number, z: number } }) => void,
 * }} MachineSpec
 */

/** @type {Map<string, MachineSpec>} blockId → spec */
const specsByBlock = new Map();
/** @type {Map<string, MachineSpec>} entity name tag → spec */
const specsByTitle = new Map();

/** entity id → tick it was first seen without its block */
const suspects = new Map();

/**
 * Registers a machine block so its entity is cleaned up if the block
 * disappears without a player breaking it.
 *
 * @param {MachineSpec} spec
 *   `titles`  – every name tag the machine's entity can carry
 *   `release` – optional; default drops all non-UI items
 */
export function registerMachineBlock(spec) {
    specsByBlock.set(spec.blockId, spec);
    for (const title of spec.titles) specsByTitle.set(title, spec);
}

// ── Contents ──────────────────────────────────────────────────

const UI_TYPE_PREFIXES = ["utilitycraft:progress_", "projectbee:heart_bar_", "utilitycraft:ui_"];

/** True for UI-only filler items (arrows, labels, buttons) that must never be dropped. */
export function isUiFiller(item) {
    if (UI_TYPE_PREFIXES.some(prefix => item.typeId.startsWith(prefix))) return true;
    try { return item.getTags().some(tag => tag.includes("ui")); }
    catch { return false; }
}

/** Default release: every real item falls out at the entity's position. */
export function dropContents(entity, { dimension }) {
    const inv = entity.getComponent("minecraft:inventory")?.container;
    if (!inv) return;
    for (let i = 0; i < inv.size; i++) {
        const item = inv.getItem(i);
        if (!item || isUiFiller(item)) continue;
        try { dimension.spawnItem(item, entity.location); } catch { }
        inv.setItem(i, undefined);
    }
}

function releaseOrphan(entity, spec, dimension, location) {
    try {
        try { TickScheduler.releaseTickGroup(entity); } catch { }
        (spec.release ?? dropContents)(entity, { dimension, location });
    } catch (err) {
        warnThrottled("orphans:release", `[Project Bee] Orphan cleanup failed for ${spec.blockId}: ${err}`);
    }
    try { if (entity.isValid) entity.remove(); } catch { }
}

// ── Detection ─────────────────────────────────────────────────

function floorLocation(l) {
    return { x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) };
}

/** Returns the block location if this entity is a registered machine entity whose block is gone. */
function missingBlock(entity, spec, dimension) {
    const location = floorLocation(entity.location);
    if (!dimension.isChunkLoaded(location)) return undefined;
    const block = dimension.getBlock(location);
    if (!block || block.typeId === spec.blockId) return undefined;
    return location;
}

/**
 * One pass over every loaded machine entity.
 * Exported so tests (and a future command) can run it directly.
 * @param {number} [now]
 */
export function sweepOrphans(now = system.currentTick) {
    if (!globalThis.worldLoaded) return;
    const seen = new Set();

    for (const dimensionId of DIMENSIONS) {
        let dimension, entities;
        try {
            dimension = world.getDimension(dimensionId);
            entities  = dimension.getEntities({ type: DEFAULT_ENTITY_ID });
        } catch { continue; }

        for (const entity of entities) {
            if (!entity.isValid) continue;
            const spec = specsByTitle.get(entity.nameTag);
            if (!spec) continue;

            const location = missingBlock(entity, spec, dimension);
            if (!location) { suspects.delete(entity.id); continue; }

            seen.add(entity.id);
            const firstSeen = suspects.get(entity.id);
            if (firstSeen === undefined) { suspects.set(entity.id, now); continue; }
            if (now - firstSeen < CONFIRM_TICKS) continue;

            suspects.delete(entity.id);
            seen.delete(entity.id);
            releaseOrphan(entity, spec, dimension, location);
        }
    }

    // Forget suspects that recovered or disappeared on their own.
    for (const id of suspects.keys()) if (!seen.has(id)) suspects.delete(id);
}

/** Immediate cleanup at one position (the block is known to be gone). */
function cleanupAt(dimension, location) {
    for (const entity of dimension.getEntitiesAtBlockLocation(location)) {
        if (!entity.isValid || entity.typeId !== DEFAULT_ENTITY_ID) continue;
        const spec = specsByTitle.get(entity.nameTag);
        if (!spec || !missingBlock(entity, spec, dimension)) continue;
        suspects.delete(entity.id);
        releaseOrphan(entity, spec, dimension, floorLocation(entity.location));
    }
}

// ── Wiring ────────────────────────────────────────────────────

system.runInterval(() => {
    try { sweepOrphans(); }
    catch (err) { warnThrottled("orphans:sweep", `[Project Bee] Orphan sweep error: ${err}`); }
}, SWEEP_TICKS);

// Explosions: no need to wait for the sweep, the block is definitely gone.
world.afterEvents.blockExplode.subscribe(({ dimension, block, explodedBlockPermutation }) => {
    if (!specsByBlock.has(explodedBlockPermutation?.type?.id)) return;
    const location = { ...block.location };
    system.runTimeout(() => {
        try { cleanupAt(dimension, location); } catch { }
    }, 2);
});
