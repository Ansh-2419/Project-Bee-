// ============================================================
// Project Bee — core/cooldown.js
// Tick-based per-player cooldowns. A missing timestamp means
// "never used" (not on cooldown).
// ============================================================
import { system } from "@minecraft/server";

/** @type {Map<string, number>} playerId:actionId → last-used tick */
const cooldowns = new Map();

export function isOnCooldown(playerId, actionId, currentTick, duration) {
    const last = cooldowns.get(`${playerId}:${actionId}`);
    return last !== undefined && currentTick - last < duration;
}

export function setCooldown(playerId, actionId, currentTick = system.currentTick) {
    cooldowns.set(`${playerId}:${actionId}`, currentTick);
}

export function clearCooldown(playerId, actionId) {
    cooldowns.delete(`${playerId}:${actionId}`);
}
