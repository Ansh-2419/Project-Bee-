// ============================================================
// Project Bee — shared machine tuning (pure data, game ticks)
// ============================================================

// Breeding Chamber
export const breedingConfig = {
    cycleTicks:  200,  // 10 s from full inputs to a baby cage
    hopperTicks: 20,   // output → hopper below
};

// Feeding Slab
export const feedingSlabConfig = {
    titleSyncTicks: 20, // how often the UI title is re-checked
};

// Cleanup for machines whose block was removed by something other
// than a player (piston, explosion, /setblock, /fill, other add-ons).
export const orphanConfig = {
    sweepTicks:   100, // how often loaded machine entities are checked
    confirmTicks: 100, // a block must stay missing this long before its entity is cleaned up
};
