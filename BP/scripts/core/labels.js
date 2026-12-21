// ============================================================
// Project Bee — core/labels.js
// Label formatting that matches DoriosCore's machine UI style:
//   Status line first, yellow section headers, green label +
//   white value rows. Keep every line under ~45 visible chars.
// ============================================================

import { ItemStack, ItemLockMode } from "@minecraft/server";

export const BLANK = "§r";

export const status  = text          => `§r§7Status: ${text}`;
export const section = title         => `§r§e${title}`;
export const row     = (label, value) => `§r§a${label} §f${value}`;
export const hint    = text          => `§r§7${text}`;

/** Pipe-style progress bar, e.g. ||||||||·· → green filled, dark-gray empty. */
export function bar(value, max, width = 10) {
    const filled = max > 0 ? Math.max(0, Math.min(width, Math.round((value / max) * width))) : 0;
    return `§a${"|".repeat(filled)}§8${"|".repeat(width - filled)}`;
}

/**
 * Writes `lines` as the lore of a UI label item, only touching the slot
 * when the text (or the slot lock) actually changed.
 *
 * @param {import("@minecraft/server").Container} inv
 * @param {number} slot
 * @param {string[]} lines
 */
export function writeLabel(inv, slot, lines) {
    const text    = lines.join("\n");
    const current = inv.getItem(slot);
    if (current?.getLore().join("\n") === text && current.lockMode === ItemLockMode.slot) return;

    const label = new ItemStack("utilitycraft:ui_label", 1);
    label.setLore(lines);
    label.lockMode = ItemLockMode.slot;
    inv.setItem(slot, label);
}
