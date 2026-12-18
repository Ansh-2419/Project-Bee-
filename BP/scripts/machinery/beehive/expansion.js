// ============================================================
// Project Bee — Advanced Beehive / extension box expansion
//
// An extension box above or below the hive grows the container
// (29 → 32 slots). Bedrock cannot resize a container entity, so the
// entity is removed and recreated with the new size and the contents
// are copied across.
//
// SAFETY NET: if the replacement entity cannot be created, the old
// contents are released into the world instead of being deleted.
// ============================================================

import { system, ItemStack } from "@minecraft/server";
import * as Utils from "DoriosCore/utils/entity.js";
import { InterfaceManager } from "DoriosCore/interfaces/index.js";
import { toSpawnId, toBeeId } from "../../core/bee.js";
import { readGenes, writeGenes } from "../../core/genetics.js";
import { warnThrottled } from "../../core/log.js";
import { beesIds } from "../../data/data.js";
import { EXPANDED_TAG, LAYOUTS, beeGenesProp } from "./constants.js";
import { getInventory, makeBeeItem, progressItemId, isUiItem, dropItems } from "./inventory.js";
import { hasExtensionBox } from "./detection.js";
import { dropHiveState, writeHiveData } from "./state.js";

// ── Entity creation (shared with onPlace) ─────────────────────

/**
 * Spawns the container entity for a layout and prepares its UI.
 * Must be called inside system.run() (spawning is not allowed in
 * read-only event contexts).
 *
 * @param {import("@minecraft/server").Block} block
 * @param {typeof LAYOUTS.normal} layout
 * @param {number} [inventorySize]
 * @returns {import("@minecraft/server").Entity | undefined}
 */
export function createHiveEntity(block, layout, inventorySize = layout.inventorySize) {
    const entity = Utils.spawnEntity(block, {
        entity: { type: "container", inventory_size: inventorySize },
    });
    if (!entity?.isValid) return undefined;

    entity.nameTag = layout.title;
    if (layout.expanded) entity.addTag(EXPANDED_TAG);

    getInventory(entity)
        ?.getSlot(layout.progressSlot)
        .setItem(new ItemStack(progressItemId(0), 1));

    system.run(() => {
        if (!entity?.isValid) return;
        try { InterfaceManager.ensureEntityInterfaces(entity); } catch { }
    });

    return entity;
}

// ── Sync ──────────────────────────────────────────────────────

/**
 * Compares the world (extension box present?) with the entity state and
 * rebuilds the entity when they differ. Throttled by the caller.
 *
 * @returns {boolean} true when a rebuild was started
 */
export function syncExtensionBox(hive) {
    const { entity, block } = hive;
    if (!entity?.isValid) return false;

    const shouldExpand = hasExtensionBox(block);
    const isExpanded   = entity.hasTag(EXPANDED_TAG);

    const targetTitle = shouldExpand ? LAYOUTS.expanded.title : LAYOUTS.normal.title;
    if (entity.nameTag !== targetTitle) entity.nameTag = targetTitle;

    if (shouldExpand === isExpanded) return false;

    if (!shouldExpand) prepareContraction(hive);
    rebuildEntity(hive, shouldExpand);
    return true;
}

// ── Snapshot ──────────────────────────────────────────────────

function snapshotInventory(hive) {
    const { inv, layout, state } = hive;
    return {
        bees:    layout.beeSlots.map(i => ({ item: inv.getItem(i), progress: state.getProgress(i), genes: state.getGenes(i) })),
        upgrades: layout.upgradeSlots.map(i => inv.getItem(i)),
        outputs:  layout.outputSlots.map(i => inv.getItem(i)),
        bottle:   inv.getItem(layout.bottleSlot),
        honeyPartial: state.getHoneyPartial(),
        honeyCharges: state.getHoneyCharges(),
    };
}

// ── Contraction cleanup ───────────────────────────────────────
// Bees from the extra slots are released 3 blocks away, outside the
// 2-block collection zone, so collectNearbyBees() cannot instantly
// re-absorb them.

function prepareContraction(hive) {
    const { inv, layout, state, dimension, block } = hive;
    const { x, y, z } = block.location;

    const releaseOffsets = [
        { dx:  3, dy: 1, dz: 0 },
        { dx: -3, dy: 1, dz: 0 },
    ];

    let offsetIdx = 0;
    for (const i of layout.extraBeeSlots) {
        const item = inv.getItem(i);
        if (!item) continue;
        const off = releaseOffsets[offsetIdx++ % releaseOffsets.length];
        try {
            writeGenes(dimension.spawnEntity(toSpawnId(item.typeId), {
                x: x + off.dx + 0.5,
                y: y + off.dy,
                z: z + off.dz + 0.5,
            }), state.getGenes(i));
        } catch (err) {
            warnThrottled("beehive:release", `[Project Bee] prepareContraction spawn failed: ${err}`);
        }
        state.clearProgress(i);
        state.setGenes(i, undefined);
        inv.getSlot(i).setItem(undefined);
    }

    for (const i of layout.extraUpgradeSlots) {
        const item = inv.getItem(i);
        if (item && !isUiItem(item)) {
            try { dimension.spawnItem(item, { x: x + 0.5, y: y + 1, z: z + 0.5 }); } catch { }
        }
        inv.getSlot(i).setItem(undefined);
    }
}

// ── Rebuild ───────────────────────────────────────────────────

function rebuildEntity(hive, expand) {
    const { block, dimension } = hive;
    const snapshot = snapshotInventory(hive);
    const target   = expand ? LAYOUTS.expanded : LAYOUTS.normal;

    try { hive.entity.remove(); } catch { }
    dropHiveState(block); // the new entity starts with fresh runtime state

    system.run(() => {
        try {
            const entity = createHiveEntity(block, target);
            const inv    = getInventory(entity);
            if (!entity || !inv) {
                warnThrottled("beehive:rebuild", "[Project Bee] rebuildEntity: entity spawn failed, releasing contents.");
                releaseSnapshot(snapshot, block, dimension);
                return;
            }

            const progress = new Map();

            snapshot.bees.forEach(({ item, progress: value, genes }, idx) => {
                if (!item || idx >= target.beeSlots.length) return;
                const slot = target.beeSlots[idx];
                inv.getSlot(slot).setItem(makeBeeItem(item.typeId));
                entity.setDynamicProperty(beeGenesProp(slot), genes);
                if (value) progress.set(slot, value);
            });

            copyInto(inv, snapshot.upgrades, target.upgradeSlots);
            copyInto(inv, snapshot.outputs,  target.outputSlots);
            if (snapshot.bottle) {
                try { inv.getSlot(target.bottleSlot).setItem(snapshot.bottle); } catch { }
            }

            writeHiveData(entity, {
                progress,
                honeyPartial: snapshot.honeyPartial,
                honeyCharges: snapshot.honeyCharges,
            });
        } catch (err) {
            warnThrottled("beehive:rebuild", `[Project Bee] rebuildEntity error: ${err}`);
            releaseSnapshot(snapshot, block, dimension);
        }
    });
}

function copyInto(inv, items, slots) {
    const count = Math.min(items.length, slots.length);
    for (let idx = 0; idx < count; idx++) {
        if (items[idx]) inv.getSlot(slots[idx]).setItem(items[idx]);
    }
}

/** Last resort: put everything back into the world rather than delete it. */
function releaseSnapshot(snapshot, block, dimension) {
    const location = { x: block.location.x + 0.5, y: block.location.y + 1, z: block.location.z + 0.5 };

    for (const { item, genes } of snapshot.bees) {
        if (!item) continue;
        const beeId = toBeeId(item.typeId);
        if (!beesIds.includes(beeId)) continue;
        try { writeGenes(dimension.spawnEntity(toSpawnId(item.typeId), location), genes); } catch { }
    }
    dropItems([...snapshot.upgrades, ...snapshot.outputs, snapshot.bottle], location, dimension);
}
