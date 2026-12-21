// ============================================================
// Project Bee — Advanced Beehive / bee handling
//
// Moving bees in and out of the hive: the bee input slot
// (cages and raw bee items) and collecting free-flying bees.
//
// Every function takes the AdvancedBeehive instance (`hive`).
// ============================================================

import { canFitAllOutputs, insertOutputs } from "../../core/recipes.js";
import { canFitItemStack, insertItemStack, consumeOne } from "../../core/inventory.js";
import { toStorageId, toBeeId, readFilledCage, createFilledCage } from "../../core/bee.js";
import { beesSet, beeCageType } from "../../data/data.js";
import { readGenes, rollGenes } from "../../core/genetics.js";
import { makeBeeItem } from "./inventory.js";

/**
 * Places a bee into the first free bee slot.
 * @returns {boolean} false when every bee slot is taken
 */
export function addBeeToSlot(hive, storageId, genes) {
    const { inv, layout, state } = hive;
    const target = layout.beeSlots.find(i => !inv.getItem(i));
    if (target === undefined) return false;
    const beeGenes = genes ?? rollGenes();
    state.setGenes(target, beeGenes);
    inv.getSlot(target).setItem(makeBeeItem(storageId, beeGenes));
    return true;
}

/**
 * Processes whatever sits in the bee input slot:
 *   • filled cage  → bee moves into storage, empty cage goes to output
 *                    (baby cages are passed straight to output)
 *   • empty cage   → captures the first stored bee into a filled cage
 *   • raw bee item → moves into storage
 */
export function drainBeeInputSlot(hive) {
    const { inv, layout, state } = hive;
    const inputItem = inv.getItem(layout.beeInputSlot);
    if (!inputItem) return;

    // ── Filled cage ───────────────────────────────────────────
    const filled = readFilledCage(inputItem);
    if (filled) {
        const beeId = toBeeId(filled.beeId);
        if (!beesSet.has(beeId)) return;

        if (filled.isBaby) {
            if (!insertItemStack(inv, layout.outputSlots, inputItem)) return;
            inv.getSlot(layout.beeInputSlot).setItem(undefined);
            return;
        }

        if (!layout.beeSlots.some(i => !inv.getItem(i))) return;

        // The empty cage is returned to the output grid; wait if there is no room
        // instead of silently losing it.
        const emptyCageId = beeCageType.emptyCageIds[filled.filledCageIndex];
        const cageReturn  = emptyCageId ? [{ typeId: emptyCageId, count: 1 }] : [];
        if (cageReturn.length && !canFitAllOutputs(inv, layout.outputSlots, cageReturn)) return;

        addBeeToSlot(hive, toStorageId(beeId), filled.genes);
        consumeOne(inv, layout.beeInputSlot);
        if (cageReturn.length) insertOutputs(inv, layout.outputSlots, cageReturn);
        return;
    }

    // ── Empty cage ────────────────────────────────────────────
    const emptyIndex = beeCageType.emptyCageIds.indexOf(inputItem.typeId);
    if (emptyIndex !== -1) {
        const beeSlotIdx = layout.beeSlots.find(i => !!inv.getItem(i));
        if (beeSlotIdx === undefined) return;
        const beeItem = inv.getItem(beeSlotIdx);
        if (!beeItem) return;

        const beeId = toBeeId(beeItem.typeId);
        if (!beesSet.has(beeId)) return;

        const filledCage = createFilledCage({
            filledCageId: beeCageType.filledCageIds[emptyIndex],
            beeId,
            isBaby: false,
            genes: state.getGenes(beeSlotIdx),
        });
        if (!canFitItemStack(inv, layout.outputSlots, filledCage)) return;

        state.clearProgress(beeSlotIdx);
        state.setGenes(beeSlotIdx, undefined);
        inv.getSlot(beeSlotIdx).setItem(undefined);
        insertItemStack(inv, layout.outputSlots, filledCage);
        consumeOne(inv, layout.beeInputSlot);
        return;
    }

    // ── Raw bee item ──────────────────────────────────────────
    if (!beesSet.has(inputItem.typeId)) return;
    if (addBeeToSlot(hive, toStorageId(inputItem.typeId))) {
        consumeOne(inv, layout.beeInputSlot);
    }
}

/**
 * Pulls free-flying adult bees within 2 blocks into empty bee slots.
 */
export function collectNearbyBees(hive) {
    const { inv, layout, dimension, block } = hive;
    if (!layout.beeSlots.some(i => !inv.getItem(i))) return;

    const nearby = dimension
        .getEntities({ maxDistance: 2, location: block.location })
        .filter(e => beesSet.has(e.typeId));

    for (const bee of nearby) {
        if (bee.getComponent("minecraft:is_baby")) continue;
        if (!addBeeToSlot(hive, toStorageId(bee.typeId), readGenes(bee))) break;
        bee.remove();
    }
}
