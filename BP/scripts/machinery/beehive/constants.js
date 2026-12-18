// ============================================================
// Project Bee — Advanced Beehive / constants
//
// Every ID, slot index and timing value lives here so the other
// modules contain logic only.
//
// SLOT MAP — NORMAL (inventory_size = 29)
//   0   – text status label  (UI only, written by script)
//   1   – (uc reserved)
//   2   – progress arrow
//   3   – bee INPUT slot
//   4-8 – bee storage (5 slots)
//   9   – bottle/catalyst input
//   10-18 – 3×3 output grid
//   19-22 – upgrade slots (4)
//   23-28 – IO config (DoriosLib)
//
// SLOT MAP — EXPANDED (inventory_size = 32)
//   0    – text status label
//   1    – (uc reserved)
//   2    – progress arrow
//   3    – bee INPUT slot
//   4-10 – bee storage (7 slots)
//   11   – bottle/catalyst input
//   12-20 – 3×3 output grid
//   21-24 – upgrade slots (4)
//   25-31 – IO config (DoriosLib)
// ============================================================

import { beehiveConfig } from "../../config/beehive.js";
import { int, idSet, radius3 } from "../../core/configCheck.js";

// ── IDs ───────────────────────────────────────────────────────
export const BLOCK_ID         = "projectbee:advance_beehive";
export const EXTENSION_BOX_ID = "utilitycraft:extension_box";
export const FEEDING_SLAB_ID  = "projectbee:feeding_slab";
export const NORMAL_TITLE     = "projectbee.advance_beehive.ui";
export const EXPANDED_TITLE   = "projectbee.advance_beehive_expanded.ui";
export const EXPANDED_TAG     = "projectbee:expanded_beehive";

// ── Progress bar ──────────────────────────────────────────────
export const PROGRESS_PREFIX = "utilitycraft:progress_right_big_bar_";
export const PROGRESS_FRAMES = 23;

// ── Slot layouts ──────────────────────────────────────────────
function freezeLayout(layout) {
    for (const value of Object.values(layout)) {
        if (Array.isArray(value)) Object.freeze(value);
    }
    return Object.freeze(layout);
}

export const LAYOUTS = Object.freeze({
    normal: freezeLayout({
        expanded:       false,
        title:          NORMAL_TITLE,
        inventorySize:  29,
        labelSlot:      0,
        progressSlot:   2,
        beeInputSlot:   3,
        beeSlots:       [4, 5, 6, 7, 8],
        bottleSlot:     9,
        outputSlots:    [10, 11, 12, 13, 14, 15, 16, 17, 18],
        upgradeSlots:   [19, 20, 21, 22],
        extraBeeSlots:     [],
        extraUpgradeSlots: [],
    }),
    expanded: freezeLayout({
        expanded:       true,
        title:          EXPANDED_TITLE,
        inventorySize:  32,
        labelSlot:      0,
        progressSlot:   2,
        beeInputSlot:   3,
        beeSlots:       [4, 5, 6, 7, 8, 9, 10],
        bottleSlot:     11,
        outputSlots:    [12, 13, 14, 15, 16, 17, 18, 19, 20],
        upgradeSlots:   [21, 22, 23, 24],
        // Slots that only exist when expanded (released on contraction)
        extraBeeSlots:     [9, 10],
        extraUpgradeSlots: [23, 24],
    }),
});

// ── Production timing ─────────────────────────────────────────
// The block ticks every BLOCK_TICK_INTERVAL game ticks
// (see BP/blocks/machine/advance_beehive.json → minecraft:tick; a test
// keeps the two in sync). All other values come from config/beehive.js.
export const BLOCK_TICK_INTERVAL = 4;

const cfg = beehiveConfig;

export const BASE_RECIPE_TICKS = int("recipe.baseTicks", cfg.recipe?.baseTicks, { min: 1, max: 72000 });
export const MIN_RECIPE_TICKS  = int("recipe.minTicks",  cfg.recipe?.minTicks,  { min: 1, max: BASE_RECIPE_TICKS });
export const HONEY_FILLS_AT    = int("honey.cyclesPerCharge", cfg.honey?.cyclesPerCharge, { min: 1, max: 1000 });
export const HONEY_CHARGES_MAX = int("honey.maxCharges",      cfg.honey?.maxCharges,      { min: 1, max: 64 });

// ── Throttles (in game ticks, measured by elapsed time) ───────
export const FAST_INTERVAL   = int("intervals.beeIntakeTicks",      cfg.intervals?.beeIntakeTicks,      { min: 1, max: 1200 });
export const SLOW_INTERVAL   = int("intervals.hopperAndLabelTicks", cfg.intervals?.hopperAndLabelTicks, { min: 1, max: 1200 });
export const SYNC_INTERVAL   = int("intervals.extensionBoxTicks",   cfg.intervals?.extensionBoxTicks,   { min: 1, max: 1200 });
export const FLUSH_INTERVAL  = int("intervals.saveTicks",           cfg.intervals?.saveTicks,           { min: 1, max: 1200 });
// Most time one block tick may add to a bee's progress (guards against
// crediting a long gap after lag or a chunk reload).
export const MAX_CATCHUP_TICKS = int("intervals.maxCatchupTicks",   cfg.intervals?.maxCatchupTicks,     { min: BLOCK_TICK_INTERVAL, max: 1200 });

export const FLOWER_TTL     = int("cache.flowerScanTicks",   cfg.cache?.flowerScanTicks,   { min: 1, max: 12000 });
export const FEEDER_TTL     = int("cache.feederLookupTicks", cfg.cache?.feederLookupTicks, { min: 1, max: 12000 });
export const STATE_IDLE_TTL = int("cache.idleStateTicks",    cfg.cache?.idleStateTicks,    { min: 40, max: 72000 });

// ── Persistence keys ──────────────────────────────────────────
export const PROP_HONEY_PARTIAL = "pb:honey_partial";
export const PROP_HONEY_CHARGES = "pb:honey_charges";
export const beeProgressProp = (slotIndex) => `pb:prog:${slotIndex}`;

export const beeGenesProp = (slotIndex) => `pb:genes:${slotIndex}`;

// Persisted-format version (see core/machineState.js).
//   1 (unstamped) – bee progress counted in BLOCK TICKS (0..100)
//   2             – bee progress counted in GAME TICKS  (0..recipe ticks)
export const HIVE_SCHEMA_VERSION = 2;

// ── Environment ───────────────────────────────────────────────
export const CARDINAL_OFFSETS = Object.freeze({
    north: { dx:  0, dz: -1 },
    south: { dx:  0, dz:  1 },
    east:  { dx:  1, dz:  0 },
    west:  { dx: -1, dz:  0 },
});

export const FLOWER_SCAN_RADIUS = radius3("flowers.scanRadius", cfg.flowers?.scanRadius);

export const FLOWER_BLOCKS = idSet("flowers.blocks", cfg.flowers?.blocks);

export const FLOWER_REQUIRING_BEES = idSet("flowers.requiredByBees", cfg.flowers?.requiredByBees);
