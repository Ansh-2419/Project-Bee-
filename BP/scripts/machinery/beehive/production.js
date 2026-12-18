// ============================================================
// Project Bee — Advanced Beehive / production
//
// Per-bee timers, comb output, honey charges and bottling.
// ============================================================

import { canFitAllOutputs, insertOutputs } from "../../core/recipes.js";
import { consumeOne } from "../../core/inventory.js";
import { toBeeId } from "../../core/bee.js";
import { advancedBeehive as combRecipes } from "../../config/recipes/advance_beehive.js";
import {
    HONEY_FILLS_AT,
    HONEY_CHARGES_MAX,
    FLOWER_REQUIRING_BEES,
    MIN_RECIPE_TICKS,
} from "./constants.js";
import { cycleTicks, rollGenes } from "../../core/genetics.js";
import { hasNearbyFlower } from "./detection.js";

// ── Recipe index ──────────────────────────────────────────────
// beeId → output definition (first recipe wins, same as the old linear search).
// Rebuilt only if the recipe list length changes.

/** @type {Map<string, { itemId: string, count: number, chance: number }>} */
let combIndex = new Map();
let combIndexSize = -1;

function getCombOutput(beeId) {
    if (combIndexSize !== combRecipes.length) {
        combIndex = new Map();
        for (const { input, output } of combRecipes) {
            if (!combIndex.has(input.itemId)) combIndex.set(input.itemId, output);
        }
        combIndexSize = combRecipes.length;
    }
    return combIndex.get(beeId);
}

// ── Single completion ─────────────────────────────────────────

/**
 * Finishes one production cycle for a bee.
 *
 * Space is checked BEFORE the chance roll, so a full output grid pauses the
 * bee instead of losing combs, and waiting does not re-roll the chance.
 *
 * @returns {boolean} false when the output could not be stored (bee keeps waiting)
 */
function completeCycle(hive, beeId, multiplier) {
    const { inv, layout, state } = hive;

    const recipe = getCombOutput(beeId);
    if (recipe) {
        const outputs = [{ typeId: recipe.itemId, count: recipe.count * multiplier }];
        if (!canFitAllOutputs(inv, layout.outputSlots, outputs)) return false;
        if (Math.random() * 100 < recipe.chance) {
            insertOutputs(inv, layout.outputSlots, outputs);
        }
    }

    // Honey: every HONEY_FILLS_AT completed cycles add one charge.
    let partial = state.getHoneyPartial() + 1;
    let charges = state.getHoneyCharges();
    if (partial >= HONEY_FILLS_AT) {
        charges = Math.min(charges + 1, HONEY_CHARGES_MAX);
        partial = 0;
    }
    state.setHoney(partial, charges);
    return true;
}

// ── Tick loop ─────────────────────────────────────────────────

/**
 * Advances every stored bee's independent timer.
 *
 * @param {object} hive  AdvancedBeehive instance
 * @param {{
 *   isSim: boolean,
 *   allowedBees: string[] | null,
 *   interval: number,      production cycle length, game ticks
 *   multiplier: number,
 *   elapsed: number,       game ticks since the previous call (clamped)
 *   now: number
 * }} ctx
 * @returns {number} highest completion fraction among stored bees
 */
export function tickProduction(hive, ctx) {
    const { inv, layout, state, block } = hive;
    const { isSim, allowedBees, interval, multiplier, elapsed, now } = ctx;

    let maxFraction   = 0;
    let blocked       = false;
    let flowerChecked = false;
    let hasFlower     = false;

    for (const slot of layout.beeSlots) {
        const bee = inv.getItem(slot);
        if (!bee) {
            state.clearProgress(slot);
            continue;
        }

        const beeId = toBeeId(bee.typeId);

        // Can this bee work right now?
        let active = true;
        if (isSim) {
            active = !!allowedBees && allowedBees.includes(beeId);
        } else if (FLOWER_REQUIRING_BEES.has(beeId)) {
            if (!flowerChecked) {
                hasFlower     = hasNearbyFlower(block, state, now);
                flowerChecked = true;
            }
            active = hasFlower;
        }

        if (!state.getGenes(slot)) state.setGenes(slot, rollGenes());

        let progress = state.getProgress(slot);
        const cycle = cycleTicks(beeId, state.getGenes(slot), interval, MIN_RECIPE_TICKS);

        if (active) {
            if (progress < cycle) {
                progress = Math.min(cycle, progress + elapsed);
                state.setProgress(slot, progress);
            }
            if (progress >= cycle) {
                if (completeCycle(hive, beeId, multiplier)) {
                    state.clearProgress(slot);
                    progress = 0;
                } else {
                    blocked = true; // stays complete until space frees up
                }
            }
        }

        maxFraction = Math.max(maxFraction, Math.min(1, progress / cycle));
    }

    state.outputBlocked = blocked;
    return maxFraction;
}

// ── Honey bottling ────────────────────────────────────────────

/**
 * Turns a full set of honey charges plus a glass bottle into a honey bottle.
 */
export function flushHoneyBottle(hive) {
    const { inv, layout, state } = hive;
    if (state.getHoneyCharges() < HONEY_CHARGES_MAX) return;

    const bottle = inv.getItem(layout.bottleSlot);
    if (bottle?.typeId !== "minecraft:glass_bottle") return;

    const honey = [{ typeId: "minecraft:honey_bottle", count: 1 }];
    if (!canFitAllOutputs(inv, layout.outputSlots, honey)) return;

    consumeOne(inv, layout.bottleSlot);
    state.setHoney(0, 0);
    insertOutputs(inv, layout.outputSlots, honey);
}
