// ============================================================
// Project Bee — register upgrade items with the machine upgrade registry
//
// Without this, DoriosCore's Machine class (Powered Centrifuge) ignores
// every Project Bee upgrade item, because it only applies registered ones.
// DoriosLib queues the registration and sends it after worldLoad.
// ============================================================
import * as DoriosLib from "DoriosLib/index.js";
import { beehiveConfig } from "./beehive.js";
import { buildMachineUpgradePayload } from "./upgrades.js";

DoriosLib.registry.registerMachineUpgrade(
    buildMachineUpgradePayload(beehiveConfig.recipe.baseTicks)
);
