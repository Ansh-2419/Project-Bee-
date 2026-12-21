// ============================================================
// Project Bee — Advanced Beehive / machine class
//
// Orchestrates one hive per block tick. All logic lives in the
// sibling modules; this class only decides WHEN each step runs.
//
// The block ticks every BLOCK_TICK_INTERVAL (4) game ticks, so the
// periodic steps are scheduled by ELAPSED time (state.due), not by
// `currentTick % N`. A modulo check only matches when the block's
// tick phase lines up with N; with a 4-tick interval, hives on the
// wrong phase would never run the step at all. Bee progress is also
// advanced by elapsed game ticks, so "Interval: 400t" is real time.
// ============================================================

import { system } from "@minecraft/server";
import {
    getTotalSpeedBonus,
    getTotalProductivityMultiplier,
    hasSimulator,
} from "../../config/upgrades.js";
import {
    BASE_RECIPE_TICKS,
    MIN_RECIPE_TICKS,
    BLOCK_TICK_INTERVAL,
    MAX_CATCHUP_TICKS,
    FAST_INTERVAL,
    SLOW_INTERVAL,
    SYNC_INTERVAL,
} from "./constants.js";
import { getHiveState } from "./state.js";
import { getCachedFeederBees } from "./detection.js";
import { drainBeeInputSlot, collectNearbyBees } from "./bees.js";
import { tickProduction, flushHoneyBottle } from "./production.js";
import { updateProgressArrow, updateStatusLabel } from "./display.js";
import { transferToHopper } from "./output.js";
import { syncExtensionBox } from "./expansion.js";
import "./stray.js";

export class AdvancedBeehive {
    /** @param {import("@minecraft/server").Block} block */
    constructor(block) {
        this.block     = block;
        this.dimension = block.dimension;
        this.state     = getHiveState(block);
        this.entity    = this.state.resolveEntity(block);
        this.inv       = this.state.container;
        this.layout    = this.state.layout;
    }

    onTick() {
        const { entity, inv, state, layout, block } = this;
        if (!entity?.isValid || !inv) return;

        const now = system.currentTick;

        const upgradeItems = layout.upgradeSlots.map(i => inv.getItem(i));
        const isSim        = hasSimulator(upgradeItems);
        const interval     = Math.max(MIN_RECIPE_TICKS, BASE_RECIPE_TICKS - getTotalSpeedBonus(upgradeItems));
        const multiplier   = getTotalProductivityMultiplier(upgradeItems);
        const allowedBees  = isSim ? getCachedFeederBees(block, state, now) : null;

        // ── Fast housekeeping ─────────────────────────────────
        if (state.due("fast", FAST_INTERVAL, now)) {
            drainBeeInputSlot(this);
            if (!isSim) collectNearbyBees(this);
            flushHoneyBottle(this);
        }

        // ── Slow housekeeping ─────────────────────────────────
        const slowDue = state.due("slow", SLOW_INTERVAL, now);
        if (slowDue) {
            state.lastFrame = -1; // re-verify the arrow item once per cycle
            transferToHopper(this);
        }

        // ── Production ────────────────────────────────────────
        const elapsed = state.elapsed("production", now, {
            fallback: BLOCK_TICK_INTERVAL,
            cap: MAX_CATCHUP_TICKS,
        });
        const fraction = tickProduction(this, { isSim, allowedBees, interval, multiplier, elapsed, now });
        updateProgressArrow(this, fraction, 1);

        if (slowDue) {
            updateStatusLabel(this, { upgradeItems, isSim, allowedBees, interval, multiplier, now });
        }

        // ── Extension box ─────────────────────────────────────
        if (state.due("sync", SYNC_INTERVAL, now)) {
            if (syncExtensionBox(this)) return; // entity replaced; its state starts fresh
        }

        state.flushIfDue(now);
    }
}
