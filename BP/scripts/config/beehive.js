// ============================================================
// Project Bee — Advanced Beehive tuning
//
// Pure data: edit values here to rebalance, no logic changes needed.
// Everything is validated on load (core/configCheck.js); out-of-range
// numbers are clamped and malformed IDs dropped, with a console warning.
//
// TIME UNITS: every duration is in GAME TICKS (20 ticks = 1 second),
// and means exactly what it says — "400" is 20 s of real time.
// ============================================================

export const beehiveConfig = {
    // One bee's production cycle. Speed upgrades (config/upgrades.js)
    // subtract from baseTicks; the result never goes below minTicks.
    recipe: {
        baseTicks: 400,   // 20 s
        minTicks:  40,    //  2 s
    },

    // Honey: every `cyclesPerCharge` finished cycles add one charge;
    // `maxCharges` charges + a glass bottle make a honey bottle.
    honey: {
        cyclesPerCharge: 5,
        maxCharges: 6,
    },

    // Housekeeping cadence. These are minimum gaps between runs,
    // measured in elapsed ticks (the hive itself ticks every 4).
    intervals: {
        beeIntakeTicks:     10,  // bee input slot, nearby bee pickup, honey bottling
        hopperAndLabelTicks: 20, // hopper export + status label
        extensionBoxTicks:  20,  // extension box check
        saveTicks:          20,  // write cached progress to the entity
        maxCatchupTicks:    20,  // most time one tick may add to progress after a gap
    },

    // How long scan results are reused.
    cache: {
        flowerScanTicks:    40,
        feederLookupTicks:  20,
        idleStateTicks:     1200, // forget hives that stopped ticking (unloaded/removed)
    },

    flowers: {
        // Half-extents of the box scanned around the hive.
        scanRadius: { x: 5, y: 2, z: 5 },

        // Blocks that count as a flower.
        blocks: [
            "minecraft:dandelion", "minecraft:poppy", "minecraft:blue_orchid",
            "minecraft:allium", "minecraft:azure_bluet", "minecraft:red_tulip",
            "minecraft:orange_tulip", "minecraft:white_tulip", "minecraft:pink_tulip",
            "minecraft:oxeye_daisy", "minecraft:cornflower", "minecraft:lily_of_the_valley",
            "minecraft:sunflower", "minecraft:lilac", "minecraft:rose_bush", "minecraft:peony",
            "minecraft:spore_blossom", "minecraft:torchflower", "minecraft:pitcher_plant",
        ],

        // Bees that only work while a flower is in range (natural mode).
        requiredByBees: [
            "minecraft:bee",
            "utilitycraft:biomass_bee",
            "utilitycraft:blue_banded_bee",
            "utilitycraft:blue_mason_bee",
            "utilitycraft:bumble_bee",
            "utilitycraft:leaf_cutter_bee",
        ],
    },
};
