export const PRODUCTIVITY_LEVELS = [
    { name: "Low",       color: "§7", speed: 0.85 },
    { name: "Medium",    color: "§a", speed: 1.0  },
    { name: "High",      color: "§b", speed: 1.15 },
    { name: "Legendary", color: "§6", speed: 1.3  },
];

export const geneticsConfig = {
    wildLevelWeights: [35, 45, 19, 1],
    vigorMin: 95,
    vigorMax: 105,
    vigorMutation: 2,
    upgradeChance: 0.10,
    downgradeChance: 0.20,
    legendaryChance: 0.01,
    legendaryChanceBothParents: 0.03,
    flowerInheritChance: 0.7,
    favouriteFlowerTimeBonus: 0.10,
};
