/* SURVIVAL scenario 1 "Treeline": the world data (design: C:\TGD\docs\survival\design.md,
   sections 1, 2 and 6). Data only; world.js reads it. Times are game hours/minutes
   since the start (12:00 on day 1). window.SURVIVAL.scenarios.treeline / require(). */
(function (root) {
  "use strict";

  var scenario = {
    id: "treeline",
    name: "TREELINE",
    // Clock (clock.js reads these).
    startHour: 12, startMinute: 0, year: 2026, month: 9, day: 24,
    sunrise: "07:30", sunset: "18:15",

    // The player at the start: where, what they know, what they carry.
    start: {
      zone: "clearing",
      known: ["clearing", "hardwoods"],
      body: { waterShortL: 0.6, kcalDeficit: 300 },   // last drink 6 h ago, ate breakfast
      inv: { blanket: 1, drawstring: 1, shoelaces: 1 }
    },
    // T-shirt, hoodie, jeans, socks, sneakers: all cotton, most warmth lost when wet.
    clothing: { clo: 0.75, wetKeep: 0.3 },
    blanket: { clo: 1.2, wetKeep: 0.6 },              // wool keeps more of its warmth wet
    shelters: {
      debris:   { name: "DEBRIS HUT", clo: 2.0, wind: 0.95, rain: 0.9, bed: 0.8 },
      leanto:   { name: "LEAN-TO",    clo: 0.3, wind: 0.6,  rain: 0.7, bed: 0.5, reflector: true },
      overhang: { name: "ROCK OVERHANG", clo: 0.1, wind: 0.4, rain: 0.95, bed: 0 }
    },

    // Zones. micro = how the place changes the open-ground weather:
    //   wind / rain: share that reaches you; dayC: air difference by day;
    //   nightC: difference on a clear, still night (cold air drains into hollows,
    //   ridges stay milder, a canopy holds heat). open: sky visible from the ground.
    zones: {
      clearing:   { name: "CLEARING",   open: true,  micro: { wind: 1.0,  rain: 1.0,  dayC: 0.5,  nightC: -1.0 },
                    has: ["dry grass", "deadfall", "open sky"],
                    res: { tinder: "dry grass", stalks: true, kindling: true, fuel: 6, leaves: true }, see: ["pine", "ridge"] },
      hardwoods:  { name: "HARDWOODS",  open: false, micro: { wind: 0.6,  rain: 0.85, dayC: 0,    nightC: 0 },
                    has: ["dead branches", "leaf litter", "acorns", "deer sign"],
                    res: { tinder: "inner bark", kindling: true, fuel: 40, leaves: true, acorns: true, bark: true, ridgepole: true }, hear: "creek" },
      creek:      { name: "CREEK",      open: false, micro: { wind: 0.7,  rain: 0.9,  dayC: -1.0, nightC: -1.5 },
                    has: ["water", "cobbles", "chert", "mud", "crayfish", "leaf drifts against the bank", "flood wrack"],
                    res: { water: true, stones: true, chert: true, crayfish: true, kindling: true, fuel: 8, leaves: true, ridgepole: true }, see: ["bottomland"] },
      ridge:      { name: "RIDGE",      open: true,  micro: { wind: 1.7,  rain: 1.0,  dayC: -1.0, nightC: 1.0 },
                    has: ["view", "rock overhang", "wind"],
                    res: { kindling: true, fuel: 5 }, overhang: { clo: 0.1, wind: 0.4, rain: 0.95 }, see: ["pine", "clearing"] },
      pine:       { name: "PINE STAND", open: false, micro: { wind: 0.35, rain: 0.55, dayC: -0.5, nightC: 0.5 },
                    has: ["dry needles", "pine pitch", "standing dead wood"],
                    res: { tinder: "dry needles", kindling: true, fuel: 20, leaves: true, boughs: true, pitch: true, softwood: true, ridgepole: true }, canopy: true },
      bottomland: { name: "BOTTOMLAND", open: true,  micro: { wind: 0.8,  rain: 1.0,  dayC: 0,    nightC: -2.5 },
                    has: ["cattails", "wet ground", "the creek running on downhill"], floods: true,
                    res: { tinder: "cattail fluff", cattail: true, water: true } },
      // WALK-OUT (owner, 2026-12-10): leave the search area and try for a road.
      // route = outside the search area (planes can't pick you out, ground teams
      // rarely look here); exit = reaching it ends the game, walked out.
      gorge:      { name: "LOWER CREEK", open: false, route: true, micro: { wind: 0.6, rain: 0.9, dayC: -0.5, nightC: -1.5 },
                    has: ["water", "steep wet banks", "deadfall across the stream"],
                    res: { water: true, stones: true, kindling: true, fuel: 15, leaves: true, ridgepole: true } },
      road:       { name: "LOGGING ROAD", open: true, exit: true, micro: { wind: 1.0, rain: 1.0, dayC: 0, nightC: 0 },
                    has: ["gravel", "old tire ruts"], res: {} }
    },

    // Paths and walking minutes in daylight. From the clearing the shortest
    // routes match the design table: hardwoods 5, pine 15, creek 25,
    // bottomland 35, ridge 40.
    links: [
      ["clearing", "hardwoods", 5],
      ["clearing", "pine", 15],
      ["clearing", "creek", 25],
      ["clearing", "bottomland", 35],
      ["clearing", "ridge", 40],
      ["hardwoods", "pine", 10],
      ["hardwoods", "creek", 20],
      ["pine", "ridge", 25],
      ["creek", "bottomland", 15],
      ["creek", "ridge", 30],
      // Rough walking: the way can be lost (more in the dark, the rain or snow).
      // Harder here (owner, 2026-12-10): braided channels and logging slash
      // (lost +0.15), the creek crossed again and again (wet 80).
      ["bottomland", "gorge", 300, { rough: true, wet: 80, lost: 0.15 }],
      ["gorge", "road", 360, { rough: true, wet: 80, lost: 0.15 }]
    ],

    // Controlled weather: open-ground values at these hours, straight lines between.
    // [hour, airC, windKmh, rain 0-1, cloud 0-1]
    // Night 1 clear with frost; the rain front at hour 30 (light, then 8 h steady,
    // wind 25); it clears before dawn on day 3 and that night turns colder; a
    // last frosty night before the rescue.
    weather: [
      [0,    11,  8,  0,    0.1],
      [3,    12, 10,  0,    0.1],
      [6,     8,  6,  0,    0.1],
      [9,     4,  4,  0,    0],
      [14,    1,  3,  0,    0],
      [18,   -1,  3,  0,    0],
      [20,    1,  4,  0,    0.1],
      [23,    7,  8,  0,    0.3],
      [26,   10, 12,  0,    0.6],
      [29,    9, 15,  0,    0.9],
      [30,    8, 18,  0.15, 1],
      [32,    7, 25,  0.6,  1],
      [36,    6, 25,  0.7,  1],
      [40,    4, 22,  0.5,  1],
      [40.5,  3.5, 20, 0,   0.7],
      [42,    0, 15,  0,    0.3],
      [43,   -3, 12,  0,    0.1],
      [45,    0, 12,  0,    0.1],
      [48,    5, 14,  0,    0.2],
      [51,    7, 12,  0,    0.2],
      [54,    3,  8,  0,    0.1],
      [60,   -1,  5,  0,    0],
      [66,   -2,  4,  0,    0],
      [69,    2,  6,  0,    0.1],
      [72,    6,  8,  0,    0.2]
    ],
    // After the scripted days the seed writes the weather (world.js frames()).
    generated: { untilHours: 400, highC: 11, coolPerDay: 0.25, swingC: 6, frontChance: 0.35 },

    // Difficulty = how long until rescue (owner, 2026-11-24). The search starts
    // at searchH; from halfway to rescueH a ground team can find you, sooner if
    // you are findable; a search plane that sees your smoke brings them in about
    // 2 h. At rescueH they reach you if you are alive. LOST hides the times.
    levels: {
      standard: { name: "STANDARD", rescueH: 72,  searchH: 48,  scoreMult: 1,   blurb: "Three days. Shelter, fire and water all matter." },
      long:     { name: "LONG",     rescueH: 168, searchH: 96,  scoreMult: 2,   blurb: "A week. Food runs short, wood runs out near camp, the water catches up with you." },
      lost:     { name: "LOST",     rescueH: 336, searchH: 192, scoreMult: 3,   hidden: true, blurb: "Two weeks, maybe. Nobody tells you when they are coming." }
    },

    // Creek: rain fills it, it drains slowly; the bottomland floods above floodAt.
    creek: { fill: 0.5, drainHours: 16, floodAt: 1.2 },

    // Events that come from the world. Each slot (minutes) is rolled once from
    // the seed, so the same seed always gives the same world. when() sees the
    // conditions at that moment and the player's context.
    events: [
      { id: "DOE", slot: 30, chance: 0.35, onePerDay: true,
        when: function (w, ctx) { return w.dusk && ["clearing", "hardwoods", "creek", "bottomland"].indexOf(ctx.zone) >= 0; },
        text: "A doe steps out at the edge of the trees, stops, and moves off downhill. Her tracks lead toward the creek.",
        data: { hint: "creek" } },
      { id: "BRANCH", slot: 60, chance: 0.15,
        when: function (w, ctx) { return w.windKmh >= 18 && (ctx.zone === "hardwoods" || ctx.zone === "pine"); },
        text: "A gust brings a dead limb down with a crack, close enough to hear it hit.",
        data: { adds: { "large branch": 1 } } },
      { id: "AIRCRAFT", slot: 120, chance: 0.4,
        when: function (w, ctx) { return !w.dark && w.cloud < 0.8 && w.hour < (ctx.searchH || 48); },
        text: "A jet drones high overhead, far too high to see you.",
        data: { signal: false } },
      { id: "SEARCH_AIRCRAFT", slot: 90, chance: 0.5,
        when: function (w, ctx) { return !w.dark && w.cloud < 0.9 && w.hour >= (ctx.searchH || 48); },
        text: "A small plane passes low over the trees, slow, turning in a wide circle.",
        data: { signal: true } },
      { id: "COYOTES", slot: 180, chance: 0.2,
        when: function (w) { return w.dark; },
        text: "Coyotes yip somewhere downhill, then stop.", data: {} },
      { id: "MICE", slot: 120, chance: 0.06,
        when: function (w, ctx) { return w.dark && ctx.inShelter; },
        text: "Something small rustles in the leaves of the shelter, then goes still.", data: {} }
    ]
  };

  if (typeof module !== "undefined" && module.exports) module.exports = scenario;
  else { root.SURVIVAL = root.SURVIVAL || {}; root.SURVIVAL.scenarios = root.SURVIVAL.scenarios || {}; root.SURVIVAL.scenarios.treeline = scenario; }
})(this);
