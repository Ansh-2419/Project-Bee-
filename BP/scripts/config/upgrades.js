// ============================================================
// Project Bee — Upgrade Definitions  (remodeled)
//
// UPGRADE TYPES
//   Speed      — reduces production interval (stackable per slot)
//   Productivity — multiplies comb output count (stackable, capped)
//   Capacity   — not applied here; consumed by expansion logic
//   Breeding   — not applied here; reserved for breeding chamber
//   Simulator  — switches hive to simulator mode (feeder required)
//
// HELPERS (exported for advance_beehive.js)
//   getTotalSpeedBonus(slotItems)        → tick reduction number
//   getTotalProductivityMultiplier(...)  → output multiplier (≥1)
//   hasSimulator(slotItems)              → boolean
// ============================================================

// ── Speed Upgrades ────────────────────────────────────────────
// tickReduction is in GAME ticks (see config/beehive.js: base cycle 400,
// minimum 40). Reductions stack across the hive's 4 upgrade slots.
import { row } from "../core/labels.js";

export const speedUpgrades = [
    { tier: 1, itemId: "projectbee:speed_upgrade_1", tickReduction:  20, label: "Speed Upgrade I"   },
    { tier: 2, itemId: "projectbee:speed_upgrade_2", tickReduction:  40, label: "Speed Upgrade II"  },
    { tier: 3, itemId: "projectbee:speed_upgrade_3", tickReduction:  60, label: "Speed Upgrade III" },
    { tier: 4, itemId: "projectbee:speed_upgrade_4", tickReduction:  80, label: "Speed Upgrade IV"  },
    { tier: 5, itemId: "projectbee:speed_upgrade_5", tickReduction: 100, label: "Speed Upgrade V"   },
];

// The generic UtilityCraft speed upgrade also works in a hive.
export const legacySpeedUpgrade = { itemId: "utilitycraft:speed_upgrade", tickReduction: 60 };

// ── Productivity Upgrades ─────────────────────────────────────
// Each installed productivity upgrade adds +1 to the output count multiplier.
// Maximum multiplier is capped at MAX_PRODUCTIVITY_MULTIPLIER to prevent runaway output.
export const productivityUpgrades = [
    { itemId: "projectbee:productivity_upgrade", outputBonus: 1, label: "Productivity Upgrade" },
];
export const MAX_PRODUCTIVITY_MULTIPLIER = 4; // base 1× + up to 3 upgrades → 4×

// ── Simulator Upgrade ─────────────────────────────────────────
export const simulatorUpgrade = {
    itemId: "utilitycraft:simulator_upgrade",
    label:  "Simulator Upgrade",
};

// ── Helpers ───────────────────────────────────────────────────

/**
 * Returns total tick reduction from all speed upgrades in the given slot items.
 * Also supports the legacy UtilityCraft generic speed upgrade.
 * @param {(import("@minecraft/server").ItemStack|undefined)[]} slotItems
 * @returns {number}
 */
export function getTotalSpeedBonus(slotItems) {
    let bonus = 0;
    for (const item of slotItems) {
        if (!item) continue;
        const def = speedUpgrades.find(u => u.itemId === item.typeId);
        if (def) bonus += def.tickReduction;
        // Legacy UC speed upgrade support
        if (item.typeId === legacySpeedUpgrade.itemId) bonus += legacySpeedUpgrade.tickReduction;
    }
    return bonus;
}

/**
 * Returns output multiplier (integer ≥ 1) from all productivity upgrades.
 * @param {(import("@minecraft/server").ItemStack|undefined)[]} slotItems
 * @returns {number}
 */
export function getTotalProductivityMultiplier(slotItems) {
    let multiplier = 1;
    for (const item of slotItems) {
        if (!item) continue;
        const def = productivityUpgrades.find(u => u.itemId === item.typeId);
        if (def) multiplier += def.outputBonus;
    }
    return Math.min(multiplier, MAX_PRODUCTIVITY_MULTIPLIER);
}

/**
 * Returns true if any upgrade slot contains a simulator upgrade.
 * @param {(import("@minecraft/server").ItemStack|undefined)[]} slotItems
 * @returns {boolean}
 */
export function hasSimulator(slotItems) {
    return slotItems.some(item => item?.typeId === simulatorUpgrade.itemId);
}

/**
 * Returns a human-readable summary of active upgrades for UI display.
 * @param {(import("@minecraft/server").ItemStack|undefined)[]} slotItems
 * @returns {string[]}  Lines to show in UI
 */
export function getUpgradeSummaryLines(slotItems) {
    const lines = [];
    const speedBonus = getTotalSpeedBonus(slotItems);
    if (speedBonus > 0) lines.push(row("Speed", `§a-${speedBonus}t`));
    const prodMult = getTotalProductivityMultiplier(slotItems);
    if (prodMult > 1) lines.push(row("Productivity", `§ax${prodMult}`));
    if (hasSimulator(slotItems)) lines.push(row("Simulator", "§aON"));
    return lines;
}

// ── Machine-upgrade registration payload ──────────────────────
// DoriosCore's Machine class (Powered Centrifuge, Incubator...) only applies
// upgrade items that were registered in its upgrade registry; the hive reads
// its slots directly. This builds the registry payload so the SAME items work
// in both. Perks: speed (x), energy_cost (x), productivity (extra output).
//
// Every tier gets its own `type`, so different tiers stack across slots just
// like they do in the hive (the registry counts each `type` once per machine).
export const MACHINE_ENERGY_PER_SPEED = 0.5;  // +50 % of the speed gain as extra power cost
export const MACHINE_PRODUCTIVITY_ENERGY = 0.5;

/**
 * @param {number} baseTicks  hive base cycle (tickReduction is relative to it)
 * @returns {Record<string, { type: string, levels: Record<number, Record<string, number>> }>}
 */
export function buildMachineUpgradePayload(baseTicks) {
    const round = (n) => Math.round(n * 1000) / 1000;
    const payload = {};

    for (const u of speedUpgrades) {
        // A cycle of (base - reduction) ticks is base / (base - reduction) times faster.
        const speed = round(baseTicks / Math.max(1, baseTicks - u.tickReduction) - 1);
        payload[u.itemId] = {
            type: `projectbee_speed_${u.tier}`,
            levels: { 1: { speed, energy_cost: round(speed * MACHINE_ENERGY_PER_SPEED) } },
        };
    }

    for (const u of productivityUpgrades) {
        payload[u.itemId] = {
            type: "projectbee_productivity",
            levels: { 1: { productivity: u.outputBonus, energy_cost: MACHINE_PRODUCTIVITY_ENERGY } },
        };
    }

    return payload;
}
