// ============================================================
// Project Bee — Advanced Beehive / UI display
//
// Progress arrow and status label written into UI slots.
// Both only touch the container when the content actually changes.
// ============================================================

import { ItemStack } from "@minecraft/server";
import { PROGRESS_FRAMES, MIN_RECIPE_TICKS, FLOWER_REQUIRING_BEES } from "./constants.js";
import { toBeeId } from "../../core/bee.js";
import { decodeGenes, cycleTicks, combsPerMinute, levelLabel, prettyName } from "../../core/genetics.js";
import { hasNearbyFlower } from "./detection.js";
import { progressItemId } from "./inventory.js";
import { getUpgradeSummaryLines } from "../../config/upgrades.js";

/**
 * Updates the progress arrow from the highest bee progress.
 * Skips the container entirely when the frame has not changed.
 */
export function updateProgressArrow(hive, maxProgress, interval) {
    const { inv, layout, state } = hive;

    const frame = Math.min(22, Math.floor((maxProgress / Math.max(1, interval)) * PROGRESS_FRAMES));
    if (frame === state.lastFrame) return;

    const itemId = progressItemId(frame);
    try {
        if (inv.getItem(layout.progressSlot)?.typeId !== itemId) {
            inv.getSlot(layout.progressSlot).setItem(new ItemStack(itemId, 1));
        }
        state.lastFrame = frame;
    } catch { }
}

/**
 * Rewrites the status label lore when its text changed.
 */
export function updateStatusLabel(hive, { upgradeItems, isSim, allowedBees, interval, multiplier, now }) {
    const { inv, layout, state, block } = hive;

    const beeCount = layout.beeSlots.filter(i => !!inv.getItem(i)).length;
    const maxBees  = layout.beeSlots.length;
    const outputFull = state.outputBlocked || layout.outputSlots.every(i => {
        const item = inv.getItem(i);
        return item && item.amount >= item.maxAmount;
    });

    const lines = [
        `§7Bees: §e${beeCount}§7/§e${maxBees}`,
        `§7Interval: §a${interval}t`,
        outputFull ? "§cOutput full!" : "§aProducing",
        isSim
            ? (allowedBees?.length > 0 ? "§aSim: feeder OK" : "§cSim: no feeder")
            : "§7Natural mode",
        ...getUpgradeSummaryLines(upgradeItems),
    ];

    if (beeCount > 0) lines.push("§fLevel / combs per min");
    for (const slot of layout.beeSlots) {
        const bee = inv.getItem(slot);
        if (!bee) continue;
        const beeId = toBeeId(bee.typeId);
        const genes = state.getGenes(slot);
        const active = isSim
            ? !!allowedBees?.includes(beeId)
            : !FLOWER_REQUIRING_BEES.has(beeId) || hasNearbyFlower(block, state, now);
        const rate = active
            ? combsPerMinute(cycleTicks(beeId, genes, interval, MIN_RECIPE_TICKS), 3 * multiplier).toFixed(1)
            : "idle";
        const name = prettyName(beeId).replace(/ Bee$/, "");
        lines.push(`§e${name} ${levelLabel(decodeGenes(beeId, genes).level)} §f${rate}`);
    }

    try {
        const existing     = inv.getItem(layout.labelSlot);
        const newText      = lines.join("\n");
        const existingText = existing?.getLore?.()?.join("\n") ?? "";
        if (existingText !== newText) {
            const label = new ItemStack("utilitycraft:ui_label", 1);
            label.setLore(lines);
            inv.getSlot(layout.labelSlot).setItem(label);
        }
    } catch { }
}
