// ============================================================
// Project Bee — core/inventory.js
//
// Container helpers for ItemStack objects that carry data
// (dynamic properties, lore) — e.g. filled bee cages.
//
// core/recipes.js handles plain "typeId + count" outputs; those
// helpers rebuild items from a typeId and would drop item data.
// These helpers move the real ItemStack instead and use
// isStackableWith() so two cages with different bees never merge.
// ============================================================

/**
 * True when `existing` can take at least one more of `item`.
 * @param {import("@minecraft/server").ItemStack} existing
 * @param {import("@minecraft/server").ItemStack} item
 */
function canMerge(existing, item) {
    if (existing.amount >= existing.maxAmount) return false;
    try { return existing.isStackableWith(item); }
    catch { return false; }
}

/**
 * Checks whether the whole stack fits into `slots` without changing anything.
 *
 * @param {import("@minecraft/server").Container} container
 * @param {number[]} slots
 * @param {import("@minecraft/server").ItemStack} item
 * @returns {boolean}
 */
export function canFitItemStack(container, slots, item) {
    if (!container?.isValid || !item) return false;
    let remaining = item.amount;
    let emptySlots = 0;

    for (const i of slots) {
        const existing = container.getItem(i);
        if (!existing) { emptySlots++; continue; }
        if (canMerge(existing, item)) {
            remaining -= existing.maxAmount - existing.amount;
            if (remaining <= 0) return true;
        }
    }

    // Each empty slot can hold one full stack of this item.
    return remaining <= emptySlots * item.maxAmount;
}

/**
 * Inserts the stack into `slots`, merging into compatible stacks first.
 * Returns true only when the ENTIRE stack was placed. On false, nothing
 * is lost: the caller still owns the original item (container is left
 * untouched when the stack does not fit).
 *
 * @param {import("@minecraft/server").Container} container
 * @param {number[]} slots
 * @param {import("@minecraft/server").ItemStack} item
 * @returns {boolean}
 */
export function insertItemStack(container, slots, item) {
    if (!canFitItemStack(container, slots, item)) return false;

    let remaining = item.amount;

    for (const i of slots) {
        if (remaining <= 0) break;
        const existing = container.getItem(i);
        if (!existing || !canMerge(existing, item)) continue;
        const take = Math.min(existing.maxAmount - existing.amount, remaining);
        existing.amount += take;
        container.setItem(i, existing);
        remaining -= take;
    }

    for (const i of slots) {
        if (remaining <= 0) break;
        if (container.getItem(i)) continue;
        const place = item.clone();
        place.amount = Math.min(remaining, item.maxAmount);
        container.setItem(i, place);
        remaining -= place.amount;
    }

    return remaining <= 0;
}

/**
 * Removes one item from a slot (clears the slot when it was the last).
 *
 * @param {import("@minecraft/server").Container} container
 * @param {number} slotIndex
 * @returns {boolean} true when an item was consumed
 */
export function consumeOne(container, slotIndex) {
    const item = container?.getItem(slotIndex);
    if (!item) return false;
    if (item.amount > 1) {
        item.amount--;
        container.setItem(slotIndex, item);
    } else {
        container.setItem(slotIndex, undefined);
    }
    return true;
}

/**
 * Takes one item out of a ContainerSlot. When it was the last one the slot
 * becomes `replacement` (default: empty).
 *
 * @param {import("@minecraft/server").ContainerSlot} slot
 * @param {import("@minecraft/server").ItemStack} [item]  stack currently in the slot
 * @param {import("@minecraft/server").ItemStack} [replacement]
 * @returns {boolean} true when part of the stack remains
 */
export function shrinkSlot(slot, item = slot.getItem(), replacement) {
    if (item.amount > 1) {
        item.amount--;
        slot.setItem(item);
        return true;
    }
    slot.setItem(replacement);
    return false;
}
