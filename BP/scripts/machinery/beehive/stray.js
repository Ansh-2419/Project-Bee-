// ============================================================
// Project Bee — stray bee recovery
//
// Bedrock's touch UI can still move a slot-locked bee item out of
// the hive into the player's inventory. There it is locked in place
// (cannot be moved, dropped or removed) and the hive has lost it.
// This sweep turns any such bee back into a normal filled cage that
// keeps its genes, so nothing gets stuck or lost.
// ============================================================

import { world, system } from "@minecraft/server";
import { beesIds, beeCageType } from "../../data/data.js";
import { toStorageId, toBeeId, createFilledCage } from "../../core/bee.js";
import { readGenes } from "../../core/genetics.js";

const SWEEP_INTERVAL = 10;
const STORAGE_IDS = new Set(beesIds.map(toStorageId));

system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        try {
            const container = player.getComponent("inventory")?.container;
            if (!container) continue;

            for (let i = 0; i < container.size; i++) {
                const item = container.getItem(i);
                if (!item || !STORAGE_IDS.has(item.typeId)) continue;

                container.setItem(i, createFilledCage({
                    filledCageId: beeCageType.filledCageIds[0],
                    beeId: toBeeId(item.typeId),
                    isBaby: false,
                    genes: readGenes(item),
                }));
                player.sendMessage("§e[Project Bee] A bee left the hive and was put back into a Bee Cage.");
            }
        } catch { }
    }
}, SWEEP_INTERVAL);
