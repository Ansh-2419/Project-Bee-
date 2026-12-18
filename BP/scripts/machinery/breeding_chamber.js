import { getBlockEntity } from "./containerEntity.js";
// ============================================================
// Project Bee — Breeding Chamber
//
// SLOT MAP (inventory_size = 15)
//   0    – status label (UI only)
//   1    – (uc reserved)
//   2    – heart progress bar
//   3    – bee cage input 1
//   4    – bee cage input 2
//   5    – flower slot 1
//   6    – flower slot 2
//   7-8  – output slots (baby bee cages)
//   9    – empty cage input
//   10-14 – IO config (DoriosLib)
// ============================================================

import { world, system, ItemStack, ItemLockMode } from "@minecraft/server";
import * as DoriosLib from "DoriosLib/index.js";
import * as Utils from "DoriosCore/utils/entity.js";
import { InterfaceManager } from "DoriosCore/interfaces/index.js";
import { breedingRecipes } from "../config/recipes/breeding_chamber.js";
import { beeCageType, applyBeeCageLore } from "../data/data.js";
import { rollWeightedOutput } from "../core/recipes.js";
import { toBeeId, readFilledCage, createFilledCage } from "../core/bee.js";
import { decodeGenes, breedGenes, rollGenes, writeGenes, legendaryChance, levelLabel, prettyName } from "../core/genetics.js";
import { geneticsConfig } from "../config/genetics.js";
import { MachineState, createStateRegistry } from "../core/machineState.js";
import { breedingConfig } from "../config/machines.js";
import { int } from "../core/configCheck.js";
import { registerMachineBlock, dropContents } from "./orphans.js";

const BLOCK_ID = "projectbee:breeding_chamber";
const UI_TITLE = "projectbee.breeding_chamber.ui";

const HEART_PREFIX = "projectbee:heart_bar_";
const HEART_FRAMES = 10;

function heartItemId(frame) {
    return HEART_PREFIX + Math.max(0, Math.min(9, frame));
}

const LABEL_SLOT     = 0;
const PROGRESS_SLOT  = 2;
const CAGE_SLOT_1    = 3;
const CAGE_SLOT_2    = 4;
const FLOWER_SLOT_1  = 5;
const FLOWER_SLOT_2  = 6;
const OUTPUT_SLOTS   = [7, 8];
const EMPTY_CAGE_SLOT = 9;

// Block tick interval (BP/blocks/machine/breeding_chamber.json). Used only as
// the first-tick fallback; progress is advanced by real elapsed ticks.
const BLOCK_TICK_INTERVAL = 1;
const MAX_CATCHUP_TICKS   = 20;

const BASE_TICKS   = int("breeding.cycleTicks",  breedingConfig.cycleTicks,  { min: 1, max: 72000 });
const HOPPER_TICKS = int("breeding.hopperTicks", breedingConfig.hopperTicks, { min: 1, max: 1200 });

const PROP_PROGRESS = "pb:breed_ticks";

// ── State ───────────────────────────────────────────────────────
// Per-chamber runtime state (core/machineState.js): cached entity handle,
// progress persisted to the entity (survives reloads), and automatic
// eviction when the chamber stops ticking. Keys include the dimension, so
// chambers at the same coordinates in different dimensions never share state.

class ChamberState extends MachineState {
    get tick()  { return this.read(PROP_PROGRESS); }
    set tick(v) { this.write(PROP_PROGRESS, v); }
}

const chamberStates = createStateRegistry({
    create: () => new ChamberState(),
    resolveEntity: getBlockEntity,
    ttl: 1200,
    flushInterval: 20,
});

// ── Helpers ─────────────────────────────────────────────────────

function getInventory(entity) {
    return entity?.getComponent("minecraft:inventory")?.container;
}

/**
 * UI-only items are slot-locked so players cannot drag them out of the
 * machine GUI (script code can still replace them with setItem()).
 */
function lockUi(item) {
    item.lockMode = ItemLockMode.slot;
    return item;
}

function setProgressHeart(inv, tick, interval) {
    const frame  = Math.min(9, Math.floor((tick / Math.max(1, interval)) * HEART_FRAMES));
    const itemId = heartItemId(frame);
    const current = inv.getItem(PROGRESS_SLOT);
    if (current?.typeId !== itemId || current.lockMode !== ItemLockMode.slot) {
        inv.getSlot(PROGRESS_SLOT).setItem(lockUi(new ItemStack(itemId, 1)));
    }
}

/** Removes heart-bar items that ended up anywhere except the progress slot (older saves). */
function sweepStrayHearts(inv) {
    for (let i = 0; i < inv.size; i++) {
        if (i === PROGRESS_SLOT) continue;
        if (inv.getItem(i)?.typeId.startsWith(HEART_PREFIX)) inv.setItem(i, undefined);
    }
}

function readParent(inv, slot) {
    const item = inv.getItem(slot);
    const old = readFilledCage(item);
    if (old && !old.genes) {
        writeGenes(item, rollGenes());
        applyBeeCageLore(item, old.beeId, old.isBaby);
        inv.setItem(slot, item);
    }
    const data = readFilledCage(inv.getItem(slot));
    return data ? { ...data, beeId: toBeeId(data.beeId) } : null;
}

function canFitOutput(inv) {
    return OUTPUT_SLOTS.some(i => !inv.getItem(i));
}

function canProduce(inv) {
    const cage = inv.getItem(EMPTY_CAGE_SLOT);
    return !!cage && beeCageType.emptyCageIds.includes(cage.typeId) && canFitOutput(inv);
}

function consumeOne(inv, slot) {
    const item = inv.getItem(slot);
    if (!item) return;
    if (item.amount > 1) { item.amount--; inv.setItem(slot, item); }
    else inv.setItem(slot, undefined);
}

function insertFilledCage(inv, beeId, genes) {
    const emptyCage = inv.getItem(EMPTY_CAGE_SLOT);
    if (!emptyCage) return false;
    const emptyIdx = beeCageType.emptyCageIds.indexOf(emptyCage.typeId);
    if (emptyIdx === -1) return false;
    const target = OUTPUT_SLOTS.find(i => !inv.getItem(i));
    if (target === undefined) return false;

    const cage = createFilledCage({
        filledCageId: beeCageType.filledCageIds[emptyIdx],
        beeId,
        isBaby: true,
        genes,
    });

    consumeOne(inv, EMPTY_CAGE_SLOT);
    inv.getSlot(target).setItem(cage);
    return true;
}

function findPairing(bee1, bee2) {
    const matches = breedingRecipes.filter(r =>
        (r.parent1 === bee1 && r.parent2 === bee2) ||
        (r.parent1 === bee2 && r.parent2 === bee1)
    );
    if (!matches.length) return null;
    return {
        outputs: matches.flatMap(r => r.outputs),
        flowerTypes: [...new Set(matches.flatMap(r => r.flowerTypes))],
    };
}

function evaluate(inv) {
    const parents = [readParent(inv, CAGE_SLOT_1), readParent(inv, CAGE_SLOT_2)];
    const flowers = [inv.getItem(FLOWER_SLOT_1)?.typeId, inv.getItem(FLOWER_SLOT_2)?.typeId];
    const result = { parents, pairing: null, duration: BASE_TICKS, problem: null };

    if (!parents[0] || !parents[1]) return { ...result, problem: "Add two bee cages" };
    if (parents.some(p => p.isBaby)) return { ...result, problem: "Babies can't breed" };

    const pairing = findPairing(parents[0].beeId, parents[1].beeId);
    if (!pairing) return { ...result, problem: "Incompatible pair" };
    result.pairing = pairing;

    const matched = parents.filter(p => flowers.includes(decodeGenes(p.beeId, p.genes).flower)).length;
    result.duration = Math.max(1, Math.round(BASE_TICKS * (1 - matched * geneticsConfig.favouriteFlowerTimeBonus)));

    if (!flowers[0] || !flowers[1]) return { ...result, problem: "Add two flowers" };
    if (!flowers.every(f => pairing.flowerTypes.includes(f))) return { ...result, problem: "Wrong flowers" };
    return result;
}

function updateLabel(inv, info, tick) {
    const lines = [];
    info.parents.forEach((parent, index) => {
        if (!parent) {
            lines.push(`§7Parent ${index + 1}: §8none`);
            return;
        }
        const genes = decodeGenes(parent.beeId, parent.genes);
        lines.push(`§e${prettyName(parent.beeId)}`);
        lines.push(`${levelLabel(genes.level)} §7${genes.vigor}%`);
        lines.push(`§7Likes: §d${genes.flower ? prettyName(genes.flower) : "Any"}`);
    });

    const percent = Math.floor((Math.min(tick, info.duration) / info.duration) * 100);
    lines.push(`§7Progress: §a${percent}%`);

    if (info.pairing) {
        const wanted = info.pairing.flowerTypes;
        lines.push(wanted.length > 2
            ? "§7Needs: §fany flowers"
            : `§7Needs: §f${wanted.map(prettyName).join(", ")}`.slice(0, 50));
        lines.push(`§7Legendary: §6${Math.round(legendaryChance(info.parents) * 100)}%`);
    }

    if (info.problem) lines.push(`§c${info.problem}`);
    else if (tick >= info.duration) lines.push(canProduce(inv) ? "§aHatching" : "§cNeed cage/space");
    else lines.push("§aBreeding");

    const current  = inv.getItem(LABEL_SLOT);
    const existing = current?.getLore().join("\n");
    if (existing === lines.join("\n") && current.lockMode === ItemLockMode.slot) return;
    const label = new ItemStack("utilitycraft:ui_label", 1);
    label.setLore(lines);
    inv.getSlot(LABEL_SLOT).setItem(lockUi(label));
}

// ── BreedingChamber class ───────────────────────────────────────

class BreedingChamber {
    constructor(block) {
        this.block  = block;
        this.state  = chamberStates.get(block);
        this.entity = this.state.resolveEntity(block);
    }

    get inv() { return getInventory(this.entity); }

    onTick() {
        if (!this.entity?.isValid) return;
        const inv = this.inv;
        if (!inv) return;

        const state = this.state;
        const now   = system.currentTick;

        // Real elapsed ticks, so the 200-tick cycle is 10 s whatever the
        // block's tick interval or phase.
        const elapsed = state.elapsed("progress", now, {
            fallback: BLOCK_TICK_INTERVAL,
            cap: MAX_CATCHUP_TICKS,
        });
        const hopperDue = state.due("hopper", HOPPER_TICKS, now);

        const info = evaluate(inv);

        if (info.problem) {
            if (state.tick !== 0) {
                state.tick = 0;
                setProgressHeart(inv, 0, info.duration);
            }
        } else if (state.tick < info.duration) {
            state.tick = Math.min(info.duration, state.tick + elapsed);
            setProgressHeart(inv, state.tick, info.duration);
        } else if (canProduce(inv)) {
            this.breed(inv, info, state);
        } else {
            setProgressHeart(inv, info.duration, info.duration);
        }

        if (hopperDue) this.transferToHopper();
        if (state.due("label", 10, now)) updateLabel(inv, info, state.tick);
        if (state.due("sweep", 100, now)) sweepStrayHearts(inv);
        state.flushIfDue(now);
    }

    breed(inv, { parents, pairing }, state) {
        const babyId = rollWeightedOutput(pairing.outputs)?.beeId;
        if (babyId && insertFilledCage(inv, babyId, breedGenes(babyId, parents, pairing.flowerTypes))) {
            consumeOne(inv, FLOWER_SLOT_1);
            consumeOne(inv, FLOWER_SLOT_2);
        }
        state.tick = 0;
        setProgressHeart(inv, 0, BASE_TICKS);
    }

    transferToHopper() {
        try {
            const { x, y, z } = this.block.location;
            const hopper = this.block.dimension.getBlock({ x, y: y - 1, z });
            if (hopper?.typeId !== "minecraft:hopper") return;
            const src  = this.inv;
            const dest = hopper.getComponent("inventory")?.container;
            if (!src || !dest) return;
            for (const i of OUTPUT_SLOTS) {
                const item = src.getItem(i);
                if (!item) continue;
                const remainder = dest.addItem(item);
                if (!remainder) src.setItem(i, undefined);
                else if (remainder.amount !== item.amount) src.setItem(i, remainder);
            }
        } catch { }
    }
}

// ── Block Component ───────────────────────────────────────────

DoriosLib.registry.blockComponent(BLOCK_ID, {
    beforeOnPlayerPlace(event, { params: settings }) {
        if (!event.player) return;
        const block = event.block;
        if (!block?.isValid) return;
        system.run(() => {
            try {
                const entity = Utils.spawnEntity(block, {
                    entity: {
                        type: "container",
                        inventory_size: settings?.entity?.inventory_size ?? 15,
                    },
                });
                if (!entity?.isValid) { console.warn("[Project Bee] Breeding chamber entity spawn failed."); return; }
                entity.nameTag = UI_TITLE;
                const inv = getInventory(entity);
                if (inv) inv.getSlot(PROGRESS_SLOT).setItem(new ItemStack(heartItemId(0), 1));
                system.run(() => {
                    if (!entity?.isValid) return;
                    try { InterfaceManager.ensureEntityInterfaces(entity); } catch { }
                });
            } catch (err) {
                console.warn(`[Project Bee] Breeding chamber onPlace error: ${err}`);
            }
        });
    },

    onTick(event) {
        if (!event.block?.isValid) return;
        try { new BreedingChamber(event.block).onTick(); }
        catch (err) { console.warn(`[Project Bee] Breeding chamber onTick error: ${err}`); }
    },
});

// ── Block break ───────────────────────────────────────────────
// BUG FIX: Drop items in system.run() to stay out of the beforeEvents
// read-only context. Also clean up the helper entity after the break.

world.beforeEvents.playerBreakBlock.subscribe(e => {
    if (e.block.typeId !== BLOCK_ID) return;
    const entity = getBlockEntity(e.block);
    if (!entity?.isValid) return;
    const inv = getInventory(entity);
    if (!inv) return;

    const drops = [];
    for (let i = 0; i < inv.size; i++) {
        const item = inv.getItem(i);
        if (!item) continue;
        if (i === PROGRESS_SLOT || i === LABEL_SLOT) continue;
        if (item.hasTag?.("utilitycraft:ui_element")) continue;
        if (item.hasTag?.("utilitycraft:ui.element")) continue;
        if (item.typeId.startsWith(HEART_PREFIX)) continue;
        drops.push(item);
    }

    system.run(() => {
        for (const item of drops) {
            try { e.block.dimension.spawnItem(item, e.block.location); } catch { }
        }
        // Clean up the helper entity after a confirmed block break. Empty it first and
        // remove() it (not kill()) so nothing - heart bar, label - can drop from it.
        try {
            const container = getInventory(entity);
            if (container) for (let i = 0; i < container.size; i++) container.setItem(i, undefined);
        } catch { }
        try { if (entity.isValid) entity.remove(); } catch { }
        try { chamberStates.drop(e.block); } catch { }
    });
});

// Chamber removed by anything other than a player (piston, explosion, command…)
registerMachineBlock({
    blockId: BLOCK_ID,
    titles:  [UI_TITLE],
    release(entity, where) {
        dropContents(entity, where);
        chamberStates.drop(where);
    },
});
