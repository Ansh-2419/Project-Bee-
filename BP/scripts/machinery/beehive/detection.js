// ============================================================
// Project Bee — Advanced Beehive / environment detection
//
// Flowers (natural mode), feeders (simulator mode) and the
// extension box. Scan results are cached on the hive's HiveState.
// ============================================================

import { hasBlockNearby } from "../../core/world.js";
import { getBlockEntity } from "../containerEntity.js";
import { feederBlocks } from "../../config/recipes/feeder_recipe.js";
import {
    EXTENSION_BOX_ID,
    FEEDING_SLAB_ID,
    CARDINAL_OFFSETS,
    FLOWER_BLOCKS,
    FLOWER_SCAN_RADIUS,
    FLOWER_TTL,
    FEEDER_TTL,
} from "./constants.js";
import { getInventory } from "./inventory.js";

// ── Extension box ─────────────────────────────────────────────

/**
 * True when an extension box sits directly above or below the hive.
 * @param {import("@minecraft/server").Block} block
 */
export function hasExtensionBox(block) {
    if (!block?.isValid) return false;
    try {
        const { x, y, z } = block.location;
        const dim   = block.dimension;
        const above = dim.getBlock({ x, y: y + 1, z });
        const below = dim.getBlock({ x, y: y - 1, z });
        return above?.typeId === EXTENSION_BOX_ID || below?.typeId === EXTENSION_BOX_ID;
    } catch { return false; }
}

// ── Flowers (natural mode) ────────────────────────────────────

/**
 * Cached flower check (result lives FLOWER_TTL ticks on the hive state).
 *
 * @param {import("@minecraft/server").Block} block
 * @param {import("./state.js").HiveState} state
 * @param {number} now
 * @returns {boolean}
 */
export function hasNearbyFlower(block, state, now) {
    if (now - state.flowerAt < FLOWER_TTL) return state.flowerResult;
    state.flowerResult = hasBlockNearby(
        block.dimension, block.location, FLOWER_SCAN_RADIUS, FLOWER_BLOCKS,
    );
    state.flowerAt = now;
    return state.flowerResult;
}

// ── Feeders (simulator mode) ──────────────────────────────────

/**
 * Looks at the three feeder positions next to the hive and returns the
 * bee IDs the first valid feeder allows, or null when none.
 * @param {import("@minecraft/server").Block} block
 * @returns {string[] | null}
 */
export function getFeederAllowedBees(block) {
    try {
        const { x, y, z } = block.location;
        const dim      = block.dimension;
        const cardinal = block.permutation.getState("minecraft:cardinal_direction") ?? "north";
        const { dx, dz } = CARDINAL_OFFSETS[cardinal] ?? CARDINAL_OFFSETS.north;

        const candidates = [
            dim.getBlock({ x: x + dx, y,         z: z + dz }),
            dim.getBlock({ x: x + dx, y: y - 1,  z: z + dz }),
            dim.getBlock({ x,         y: y - 1,  z         }),
        ];

        for (const feederBlock of candidates) {
            if (!feederBlock || feederBlock.typeId === "minecraft:air") continue;
            const allowed = [];

            if (feederBlock.typeId === FEEDING_SLAB_ID) {
                const feederEntity = getBlockEntity(feederBlock);
                if (!feederEntity?.isValid) continue;
                const inv = getInventory(feederEntity);
                if (!inv) continue;
                for (let i = 0; i < inv.size; i++) {
                    const item = inv.getItem(i);
                    if (!item) continue;
                    for (const { beeId, feederBlocks: foods } of feederBlocks) {
                        if (foods.includes(item.typeId) && !allowed.includes(beeId))
                            allowed.push(beeId);
                    }
                }
            } else {
                for (const { beeId, feederBlocks: foods } of feederBlocks) {
                    if (foods.includes(feederBlock.typeId) && !allowed.includes(beeId))
                        allowed.push(beeId);
                }
            }

            if (allowed.length > 0) return allowed;
        }
        return null;
    } catch { return null; }
}

/**
 * Cached feeder lookup (result lives FEEDER_TTL ticks on the hive state).
 * @param {import("@minecraft/server").Block} block
 * @param {import("./state.js").HiveState} state
 * @param {number} now
 * @returns {string[] | null}
 */
export function getCachedFeederBees(block, state, now) {
    if (now - state.feederAt < FEEDER_TTL) return state.feederBees;
    state.feederBees = getFeederAllowedBees(block);
    state.feederAt   = now;
    return state.feederBees;
}
