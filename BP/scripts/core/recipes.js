// ============================================================
// Project Bee — core/recipes.js
//
// Output-preflight and transactional insertion helpers for
// Centrifuge, Advance Beehive, and Bee Incubator.
// DoriosLib and DoriosCore have no equivalent helpers for
// probabilistic multi-output recipes.
// ============================================================

import { ItemStack } from "@minecraft/server";

const maxStackCache = new Map();

/** Max stack size of an item type (cached). */
function maxStack(typeId) {
    let max = maxStackCache.get(typeId);
    if (max === undefined) {
        max = new ItemStack(typeId, 1).maxAmount;
        maxStackCache.set(typeId, max);
    }
    return max;
}

/**
 * Checks whether every output fits into `outputSlots` without changing
 * anything. Simulates packing on a snapshot, honouring each item's real
 * max stack size and spilling large counts across several empty slots.
 *
 * @param {import("@minecraft/server").Container} container
 * @param {number[]} outputSlots
 * @param {Array<{ typeId: string, count: number }>} outputs
 * @returns {boolean}
 */
export function canFitAllOutputs(container, outputSlots, outputs) {
    if (!container?.isValid) return false;

    const snapshot = outputSlots.map(i => {
        const item = container.getItem(i);
        return item ? { typeId: item.typeId, amount: item.amount, max: item.maxAmount } : null;
    });

    for (const { typeId, count } of outputs) {
        const max = maxStack(typeId);
        let remaining = count;

        for (const slot of snapshot) {
            if (remaining <= 0) break;
            if (slot?.typeId !== typeId) continue;
            const take = Math.min(slot.max - slot.amount, remaining);
            slot.amount += take;
            remaining -= take;
        }

        for (let i = 0; remaining > 0 && i < snapshot.length; i++) {
            if (snapshot[i]) continue;
            const place = Math.min(max, remaining);
            snapshot[i] = { typeId, amount: place, max };
            remaining -= place;
        }

        if (remaining > 0) return false;
    }
    return true;
}

/**
 * Inserts outputs into `outputSlots`: tops up matching stacks first, then
 * fills empty slots, never exceeding an item's max stack size.
 *
 * @param {import("@minecraft/server").Container} container
 * @param {number[]} outputSlots
 * @param {Array<{ typeId: string, count: number }>} outputs
 */
export function insertOutputs(container, outputSlots, outputs) {
    if (!container?.isValid) return;

    for (const { typeId, count } of outputs) {
        const max = maxStack(typeId);
        let remaining = count;

        for (const i of outputSlots) {
            if (remaining <= 0) break;
            const item = container.getItem(i);
            if (item?.typeId !== typeId) continue;
            const take = Math.min(item.maxAmount - item.amount, remaining);
            if (take <= 0) continue;
            item.amount += take;
            container.setItem(i, item);
            remaining -= take;
        }

        for (const i of outputSlots) {
            if (remaining <= 0) break;
            if (container.getItem(i)) continue;
            const place = Math.min(max, remaining);
            container.setItem(i, new ItemStack(typeId, place));
            remaining -= place;
        }

        if (remaining > 0) console.warn(`[Project Bee] insertOutputs: could not place ${remaining}x ${typeId}`);
    }
}

/**
 * Rolls a weighted output array and returns the chosen entry's value.
 *
 * @template T
 * @param {Array<T & { weight: number }>} outputs
 * @returns {T | undefined}
 */
export function rollWeightedOutput(outputs) {
    if (!outputs?.length) return undefined;
    const total = outputs.reduce((s, o) => s + o.weight, 0);
    if (total <= 0) return outputs[0];
    let roll = Math.random() * total;
    for (const o of outputs) {
        roll -= o.weight;
        if (roll <= 0) return o;
    }
    return outputs[outputs.length - 1];
}
