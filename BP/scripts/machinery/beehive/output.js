// ============================================================
// Project Bee — Advanced Beehive / output export
// ============================================================

/**
 * Moves output items into a hopper directly below the hive.
 * Partial transfers keep the remainder in the hive.
 */
export function transferToHopper(hive) {
    const { block, dimension, inv, layout } = hive;
    try {
        const { x, y, z } = block.location;
        const hopper = dimension.getBlock({ x, y: y - 1, z });
        if (hopper?.typeId !== "minecraft:hopper") return;

        const dest = hopper.getComponent("inventory")?.container;
        if (!dest) return;

        for (const i of layout.outputSlots) {
            const item = inv.getItem(i);
            if (!item) continue;
            const remainder = dest.addItem(item);
            if (!remainder) inv.getSlot(i).setItem(undefined);
            else if (remainder.amount !== item.amount) inv.getSlot(i).setItem(remainder);
        }
    } catch { }
}
