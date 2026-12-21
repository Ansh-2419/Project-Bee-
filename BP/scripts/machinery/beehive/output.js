// ============================================================
// Project Bee — hopper export (shared by hive and breeding chamber)
// ============================================================

/**
 * Moves items from `slots` of `inv` into a hopper directly below `block`.
 * Partial transfers keep the remainder in the source.
 */
export function exportToHopper(block, inv, slots) {
    try {
        const hopper = block.below();
        if (hopper?.typeId !== "minecraft:hopper") return;
        const dest = hopper.getComponent("inventory")?.container;
        if (!dest) return;

        for (const i of slots) {
            const item = inv.getItem(i);
            if (!item) continue;
            const remainder = dest.addItem(item);
            if (!remainder) inv.setItem(i, undefined);
            else if (remainder.amount !== item.amount) inv.setItem(i, remainder);
        }
    } catch { }
}

export const transferToHopper = ({ block, inv, layout }) => exportToHopper(block, inv, layout.outputSlots);
