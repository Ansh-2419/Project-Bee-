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
import { BLANK, status, section, row, hint, writeLabel } from "../../core/labels.js";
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

    const feederOk = allowedBees?.length > 0;
    const lines = [
        status(outputFull ? "§cOutput full" : beeCount === 0 ? "§7No bees" : "§aProducing"),
        BLANK,
        section("Hive Information"),
        row("Bees", `${beeCount}/${maxBees}`),
        row("Cycle", `${interval}t`),
        row("Mode", isSim ? (feederOk ? "Simulator" : "§cSimulator (no feeder)") : "Natural"),
        ...getUpgradeSummaryLines(upgradeItems),
    ];

    if (beeCount > 0) {
        lines.push(BLANK, section("Bees"), hint("Level / combs per min"));
        for (const slot of layout.beeSlots) {
            const bee = inv.getItem(slot);
            if (!bee) continue;
            const beeId = toBeeId(bee.typeId);
            const genes = state.getGenes(slot);
            const active = isSim
                ? !!allowedBees?.includes(beeId)
                : !FLOWER_REQUIRING_BEES.has(beeId) || hasNearbyFlower(block, state, now);
            const rate = active
                ? `${combsPerMinute(cycleTicks(beeId, genes, interval, MIN_RECIPE_TICKS), 3 * multiplier).toFixed(1)}/m`
                : "§7idle";
            const name = prettyName(beeId).replace(/ Bee$/, "");
            lines.push(`§r§a${name} ${levelLabel(decodeGenes(beeId, genes).level)} §f${rate}`);
        }
    }

    try { writeLabel(inv, layout.labelSlot, lines); } catch { }
}
