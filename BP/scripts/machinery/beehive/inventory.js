// ============================================================
// Project Bee — Advanced Beehive / inventory helpers
//
// Small container utilities specific to the hive UI.
// Generic ItemStack helpers live in core/inventory.js.
// ============================================================

import { ItemLockMode, ItemStack } from "@minecraft/server";
import { PROGRESS_PREFIX } from "./constants.js";
import { writeGenes } from "../../core/genetics.js";

/**
 * @param {import("@minecraft/server").Entity | undefined} entity
 * @returns {import("@minecraft/server").Container | undefined}
 */
export { getInventory } from "../containerEntity.js";

/**
 * Creates the item stored in a bee slot.
 * ItemLockMode.slot stops players dragging bees out of the UI; script code
 * can still replace the item with setItem().
 * @param {string} storageId
 * @param {string} [genes] encoded genes stored on the item
 */
export function makeBeeItem(storageId, genes) {
    const item = new ItemStack(storageId, 1);
    item.lockMode = ItemLockMode.slot;
    writeGenes(item, genes); // lets a stray bee be turned back into a cage without losing genes
    return item;
}

/**
 * Item ID of the progress arrow for a frame (clamped to 0-22).
 * @param {number} frame
 */
export function progressItemId(frame) {
    return PROGRESS_PREFIX + String(Math.max(0, Math.min(22, frame))).padStart(2, "0");
}

/**
 * True for UI-only filler items that must never be dropped or exported.
 * @param {import("@minecraft/server").ItemStack} item
 */
export function isUiItem(item) {
    return item.hasTag?.("utilitycraft:ui_element") ||
           item.hasTag?.("utilitycraft:ui.element") ||
           item.typeId.startsWith(PROGRESS_PREFIX);
}

/**
 * Spawns real (non-UI) items into the world.
 * @param {(import("@minecraft/server").ItemStack | undefined)[]} items
 * @param {import("@minecraft/server").Vector3} location
 * @param {import("@minecraft/server").Dimension} dimension
 */
export function dropItems(items, location, dimension) {
    for (const item of items) {
        if (!item || isUiItem(item)) continue;
        try { dimension.spawnItem(item, location); } catch { }
    }
}
