import { PRODUCTIVITY_LEVELS, geneticsConfig as cfg } from "../config/genetics.js";
import { beehiveConfig } from "../config/beehive.js";

export const GENES_PROP = "pb:genes";

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export { formatIdentifier as prettyName } from "../DoriosLib/text/index.js";

export function readGenes(source) {
    try {
        const value = source?.getDynamicProperty(GENES_PROP);
        return typeof value === "string" ? value : undefined;
    } catch { return undefined; }
}

export function writeGenes(target, genes) {
    if (!genes) return;
    try { target.setDynamicProperty(GENES_PROP, genes); }
    catch (err) { console.warn(`[Project Bee] writeGenes failed: ${err}`); }
}

export function encodeGenes({ level, vigor, flower, parents }) {
    return JSON.stringify([level, vigor, flower ?? "", parents ?? []]);
}

const decodeCache = new Map();

export function decodeGenes(beeId, genes) {
    const fallback = { level: 1, vigor: 100, flower: "", parents: [] };
    if (!genes) return fallback;
    const hit = decodeCache.get(genes);
    if (hit) return hit;
    try {
        const [level, vigor, flower, parents] = JSON.parse(genes);
        const decoded = Object.freeze({
            level:   clamp(Math.floor(level), 0, PRODUCTIVITY_LEVELS.length - 1),
            vigor:   clamp(vigor, cfg.vigorMin, cfg.vigorMax),
            flower:  flower ?? "",
            parents: parents ?? [],
        });
        if (decodeCache.size > 512) decodeCache.clear();
        decodeCache.set(genes, decoded);
        return decoded;
    } catch { return fallback; }
}

export function levelLabel(level) {
    const def = PRODUCTIVITY_LEVELS[level];
    return `${def.color}${def.name}`;
}

export function cycleTicks(beeId, genes, interval, minTicks) {
    const { level, vigor } = decodeGenes(beeId, genes);
    const speed = PRODUCTIVITY_LEVELS[level].speed * (vigor / 100);
    return Math.max(minTicks, Math.round(interval / speed));
}

export function combsPerMinute(ticks, count = 3, chance = 99) {
    return (count * (chance / 100) * 1200) / ticks;
}

export function geneLore(beeId, genes) {
    const info  = decodeGenes(beeId, genes);
    const ticks = cycleTicks(beeId, genes, beehiveConfig.recipe.baseTicks, beehiveConfig.recipe.minTicks);
    const lines = [
        `§7Productivity: ${levelLabel(info.level)} §7(${info.vigor}%)`,
        `§7Base rate: §f${combsPerMinute(ticks).toFixed(1)} combs/min`,
    ];
    if (info.flower) lines.push(`§7Likes: §d${prettyName(info.flower)}`);
    if (info.parents.length === 2) {
        lines.push(`§7Parent 1: §f${prettyName(info.parents[0])}`);
        lines.push(`§7Parent 2: §f${prettyName(info.parents[1])}`);
    }
    return lines;
}

export function rollGenes() {
    const weights = cfg.wildLevelWeights;
    let roll = Math.random() * weights.reduce((sum, w) => sum + w, 0);
    let level = 0;
    while (level < weights.length - 1 && roll >= weights[level]) roll -= weights[level++];
    const vigor = cfg.vigorMin + Math.floor(Math.random() * (cfg.vigorMax - cfg.vigorMin + 1));
    return encodeGenes({ level, vigor });
}

export function legendaryChance(parents) {
    const both = parents.every(p => decodeGenes(p.beeId, p.genes).level === 3);
    return both ? cfg.legendaryChanceBothParents : cfg.legendaryChance;
}

export function breedGenes(childId, parents, allowedFlowers) {
    const [a, b] = parents.map(p => decodeGenes(p.beeId, p.genes));

    let level;
    if (Math.random() < legendaryChance(parents)) {
        level = 3;
    } else {
        const average = (a.level + b.level) / 2;
        const base = Math.random() < 0.5 ? Math.floor(average) : Math.ceil(average);
        const roll = Math.random();
        const shift = roll < cfg.upgradeChance ? 1 : roll < cfg.upgradeChance + cfg.downgradeChance ? -1 : 0;
        level = clamp(Math.min(base, 2) + shift, 0, 2);
    }

    const mutation = Math.floor(Math.random() * (cfg.vigorMutation * 2 + 1)) - cfg.vigorMutation;
    const vigor = clamp(Math.round((a.vigor + b.vigor) / 2) + mutation, cfg.vigorMin, cfg.vigorMax);

    const favourites = [a.flower, b.flower].filter(f => f && allowedFlowers.includes(f));
    const pool = favourites.length && Math.random() < cfg.flowerInheritChance ? favourites : allowedFlowers;
    const flower = pool[Math.floor(Math.random() * pool.length)];

    return encodeGenes({ level, vigor, flower, parents: parents.map(p => p.beeId) });
}
