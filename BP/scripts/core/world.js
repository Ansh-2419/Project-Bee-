// ============================================================
// Project Bee — core/world.js
//
// World-query helpers shared by machines.
// ============================================================

import { BlockVolume } from "@minecraft/server";

/**
 * Returns true when at least one block of the given types exists inside
 * the box centred on `center` with the given per-axis radius.
 *
 * Fast path: Dimension.containsBlock() performs the search natively.
 * It is feature-detected and wrapped in try/catch; if it is missing or
 * throws (e.g. unloaded chunk), the function falls back to a manual
 * getBlock() scan that stops at the first match.
 *
 * @param {import("@minecraft/server").Dimension} dimension
 * @param {import("@minecraft/server").Vector3} center  block coordinates
 * @param {{ x: number, y: number, z: number }} radius
 * @param {Set<string> | string[]} typeIds
 * @returns {boolean}
 */
export function hasBlockNearby(dimension, center, radius, typeIds) {
    const idSet = typeIds instanceof Set ? typeIds : new Set(typeIds);
    if (idSet.size === 0) return false;

    const from = { x: center.x - radius.x, y: center.y - radius.y, z: center.z - radius.z };
    const to   = { x: center.x + radius.x, y: center.y + radius.y, z: center.z + radius.z };

    if (typeof dimension.containsBlock === "function") {
        try {
            return dimension.containsBlock(
                new BlockVolume(from, to),
                { includeTypes: [...idSet] },
            );
        } catch { /* fall through to manual scan */ }
    }

    try {
        for (let x = from.x; x <= to.x; x++) {
            for (let y = from.y; y <= to.y; y++) {
                for (let z = from.z; z <= to.z; z++) {
                    const block = dimension.getBlock({ x, y, z });
                    if (block && idSet.has(block.typeId)) return true;
                }
            }
        }
    } catch { }
    return false;
}
