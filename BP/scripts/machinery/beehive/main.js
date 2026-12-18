// ============================================================
// Project Bee — Advanced Beehive / entry point
//
//   constants.js        IDs, slot layouts, timings
//   state.js            per-hive runtime state + persistence
//   detection.js        flowers, feeders, extension box
//   inventory.js        hive container helpers
//   bees.js             bee input slot + nearby bee collection
//   production.js       per-bee timers, combs, honey
//   display.js          progress arrow + status label
//   output.js           hopper export
//   expansion.js        extension box expand / contract
//   AdvancedBeehive.js  per-tick orchestration
//   events.js           block components + break handler
//
// Importing events.js registers everything; the other modules
// are pulled in through it.
// ============================================================
import "./events.js";
