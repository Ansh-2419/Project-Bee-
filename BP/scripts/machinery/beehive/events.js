// ============================================================
// Project Bee — Advanced Beehive / event wiring
//
// Block components and the break handler. No machine logic here.
// ============================================================

import { world, system } from "@minecraft/server";
import * as DoriosLib from "DoriosLib/index.js";
import { toSpawnId, toBeeId } from "../../core/bee.js";
import { writeGenes } from "../../core/genetics.js";
import { warnThrottled } from "../../core/log.js";
import { beesIds } from "../../data/data.js";
import { getBlockEntity } from "../containerEntity.js";
import { BLOCK_ID, EXTENSION_BOX_ID, EXPANDED_TAG, LAYOUTS, beeGenesProp } from "./constants.js";
import { getInventory, isUiItem, dropItems } from "./inventory.js";
import { hasExtensionBox } from "./detection.js";
import { dropHiveState, writeHiveData } from "./state.js";
import { createHiveEntity } from "./expansion.js";
import { AdvancedBeehive } from "./AdvancedBeehive.js";
import { registerMachineBlock } from "../orphans.js";

// ── Beehive block ─────────────────────────────────────────────

DoriosLib.registry.blockComponent(BLOCK_ID, {
    beforeOnPlayerPlace(event, { params: settings }) {
        if (!event.player) return;
        const block = event.block;
        if (!block?.isValid) return;

        system.run(() => {
            try {
                if (!block.isValid) return;
                const layout = hasExtensionBox(block) ? LAYOUTS.expanded : LAYOUTS.normal;
                const invSize = layout.expanded
                    ? (settings?.entity?.inventory_size_expanded ?? layout.inventorySize)
                    : (settings?.entity?.inventory_size ?? layout.inventorySize);

                dropHiveState(block); // never inherit state from a previous hive at this spot
                const entity = createHiveEntity(block, layout, invSize);
                if (!entity) {
                    warnThrottled("beehive:place", "[Project Bee] Beehive entity spawn failed.");
                    return;
                }
                writeHiveData(entity, {});
            } catch (err) {
                warnThrottled("beehive:place", `[Project Bee] Beehive onPlace error: ${err}`);
            }
        });
    },

    onTick(event) {
        if (!event.block?.isValid) return;
        try { new AdvancedBeehive(event.block).onTick(); }
        catch (err) { warnThrottled("beehive:tick", `[Project Bee] Beehive onTick error: ${err}`); }
    },
});

// ── Extension box ─────────────────────────────────────────────

DoriosLib.registry.blockComponent(EXTENSION_BOX_ID, {
    onPlace() {
        // Beehive detects the new box on its next extension sync.
    },
});

// ── Releasing a hive's contents ───────────────────────────────
// Shared by the player-break handler and the orphan cleanup, so a hive
// removed by a piston, explosion or command gives back exactly what a
// player-broken one does: every stored bee is released and every real
// item dropped.

/**
 * Reads everything a hive holds. Must run while the entity is still valid.
 * @param {import("@minecraft/server").Entity} entity
 * @returns {{ beesToSpawn: string[], drops: import("@minecraft/server").ItemStack[] } | undefined}
 */
function collectHiveContents(entity) {
    const inv = getInventory(entity);
    if (!inv) return undefined;

    const layout     = entity.hasTag(EXPANDED_TAG) ? LAYOUTS.expanded : LAYOUTS.normal;
    const beeSlotSet = new Set(layout.beeSlots);

    const beesToSpawn = [];
    const drops       = [];

    for (let i = 0; i < inv.size; i++) {
        const item = inv.getItem(i);
        if (!item || i === layout.progressSlot || isUiItem(item)) continue;

        if (beeSlotSet.has(i) && beesIds.includes(toBeeId(item.typeId))) {
            beesToSpawn.push({ spawnId: toSpawnId(item.typeId), genes: entity.getDynamicProperty(beeGenesProp(i)) });
        } else {
            drops.push(item);
        }
    }
    return { beesToSpawn, drops };
}

function releaseHiveContents({ beesToSpawn, drops }, location, dimension) {
    for (const { spawnId, genes } of beesToSpawn) {
        try { writeGenes(dimension.spawnEntity(spawnId, location), genes); }
        catch (err) { warnThrottled("beehive:break", `[Project Bee] Release bee spawn failed (${spawnId}): ${err}`); }
    }
    dropItems(drops, location, dimension);
}

// ── Beehive break by a player — release all bees ──────────────
// spawnEntity / spawnItem / entity.kill() cannot run inside beforeEvents
// (read-only context), so everything is captured first and applied in
// system.run(). Bees from every slot are released; the container entity
// is killed.

world.beforeEvents.playerBreakBlock.subscribe(e => {
    if (e.block.typeId !== BLOCK_ID) return;
    const entity = getBlockEntity(e.block);
    if (!entity?.isValid) return;

    // Capture everything BEFORE the block breaks and the entity may be invalidated
    const block     = e.block;
    const location  = { ...e.block.location };
    const dimension = e.block.dimension;
    const contents  = collectHiveContents(entity);
    if (!contents) return;

    system.run(() => {
        releaseHiveContents(contents, location, dimension);
        try { if (entity.isValid) entity.kill(); } catch { }
        try { dropHiveState(block); } catch { }
    });
});

// ── Beehive removed by anything else ──────────────────────────
// Piston, explosion, /setblock, /fill, other add-ons: see orphans.js.

registerMachineBlock({
    blockId: BLOCK_ID,
    titles:  [LAYOUTS.normal.title, LAYOUTS.expanded.title],
    release(entity, { dimension, location }) {
        const contents = collectHiveContents(entity);
        if (contents) releaseHiveContents(contents, location, dimension);
        dropHiveState({ location, dimension });
    },
});
