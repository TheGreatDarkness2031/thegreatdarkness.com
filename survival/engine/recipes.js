/* SURVIVAL engine: FIELD NOTES (what each project needs) and doing the steps in
   between for you (owner, 2026-12-07: "a legend of the steps that are required to
   build something so I didn't have to keep guessing").
   A recipe lists the steps a project needs, each checked against what you have or
   what is piled here. Asking for a project that is missing steps you could do right
   here (with what's here or in your hands) does those steps first, as separate
   actions in the log, so a replay is exact. Steps that need a trip are only named.
   The wording says what a thing is, never where it is.
   window.SURVIVAL.recipes / require(). */
(function (root) {
  "use strict";

  var node = typeof module !== "undefined" && module.exports;
  var S = node ? null : root.SURVIVAL;
  var G = node ? require("./game.js") : S.game;

  function res(c, k) { return c.zone.res && c.zone.res[k]; }
  // The scenario's own words for ground litter and green boughs (sc.say), so the
  // notes read right in each place without naming any place.
  function litter(sc) { return (sc && sc.say && sc.say.leaves_word) || "leaf litter"; }
  function boughs(sc) { return "green " + ((sc && sc.say && sc.say.boughs_word) || "pine boughs"); }
  function fireHere(g) { return G.fireAt(g, g.zone) !== "none"; }

  // steps: { text, have(g, c), by: action that supplies it, optional }
  var RECIPES = [
    { id: "light_fire", title: "FIRE",
      steps: [
        { text: function (g) { return g.lighter ? "A lighter (" + g.lighter.uses + " lights left) or a fire drill" : "A fire drill"; },
          have: function (g) { return G.has(g, "drill") || !!(g.lighter && g.lighter.uses > 0); }, by: "make_drill" },
        { text: "A prepared tinder bundle", have: function (g) { return g.bundles.length > 0; }, by: "prepare_tinder" },
        { text: "Kindling: pencil-thin dead twigs", have: function (g) { return G.has(g, "kindling"); }, by: "gather_kindling" },
        { text: "Light to work by (daylight or a fire)", have: function (g, c) { return !c.w.dark || fireHere(g) || !!(g.lighter && g.lighter.uses > 0); } },
        { text: "Firewood here to keep it going (logs for the night)", have: function (g) { return G.woodMin(g) > 0; }, by: "gather_wood", optional: true }
      ],
      note: function (g) { return (g.lighter ? "A lighter works in the dark, but a soaked one won't strike until it dries, and each light is one fewer. " : "") + "A bow spins the drill far faster: much better odds. Damp tinder, wind, rain, cold hands and the dark all make it harder."; } },
    { id: "make_bow", title: "BOW FOR THE DRILL",
      steps: [
        { text: "A fire drill", have: function (g) { return G.has(g, "drill"); }, by: "make_drill" },
        { text: "Cord: bark cord, a drawstring or shoelaces", have: function (g) { return ["cord", "drawstring", "shoelaces"].some(function (k) { return G.has(g, k); }); }, by: "make_cord" }
      ] },
    { id: "make_drill", title: "FIRE DRILL (SPINDLE AND HEARTH BOARD)",
      steps: [
        { text: "A sharp stone flake to shape it and cut the notch", have: function (g) { return G.has(g, "flake"); }, by: "make_flake" },
        { text: "Dry dead wood, here or in your arms", have: function (g, c) { return !!(res(c, "softwood") || res(c, "stalks") || res(c, "fuel") || G.near(g, "fuel")); } }
      ],
      note: "Soft, dry standing dead wood makes the best drill; hard or damp wood makes a poor one." },
    { id: "make_flake", title: "STONE FLAKE",
      steps: [
        { text: "A piece of chert: hard, glassy stone found among cobbles and loose rock", have: function (g) { return G.has(g, "chert"); }, by: "gather_chert" },
        { text: "A hammer stone: a flat stone in hand or loose stones here", have: function (g, c) { return G.has(g, "stones") || !!res(c, "stones"); }, by: "gather_stones" }
      ],
      note: "Chert can shatter, and the edges cut." },
    { id: "make_cord", title: "BARK CORD",
      steps: [
        { text: "Inner bark: stripped from dead trees, here or carried", have: function (g, c) { return !!res(c, "bark") || G.has(g, "inner bark"); } }
      ] },
    { id: "prepare_tinder", title: "TINDER BUNDLE",
      steps: [
        { text: "Tinder: dry grass, dry needles, cattail fluff, shredded inner bark or dry lichen", have: function (g) { return Object.keys(G.ITEMS).some(function (k) { return G.ITEMS[k].tinder && G.has(g, k); }); }, by: "gather_tinder" }
      ],
      note: "Damp tinder rarely catches. It dries slowly by a fire." },
    { id: "make_bed", title: "BED OF LEAVES OR BOUGHS", title2: function (sc) { return sc && sc.say && sc.say.leaves_word ? "BED OF " + sc.say.leaves_word.toUpperCase() + " OR BOUGHS" : null; },
      steps: [
        { text: function (g, sc) { return cap(litter(sc)) + " here, or 3 armfuls of it or 2 of " + boughs(sc) + " piled here"; }, have: function (g, c) { return !!res(c, "leaves") || G.near(g, "leaves") >= 3 || G.near(g, "boughs") >= 2; }, by: "gather_leaves" }
      ],
      note: "Bare ground pulls the heat out of you all night. A thick bed stops most of it." },
    { id: "build_hut", title: "DEBRIS HUT",
      steps: [
        { text: "A ridgepole and ribs: long dead branches, or 2 armloads of dead wood piled here", have: function (g, c) { return !!res(c, "ridgepole") || g.zone === "clearing" || G.near(g, "fuel") >= 2; }, by: "gather_wood" },
        { text: function (g, sc) { return "A great heap of " + litter(sc) + ": lying here, or 10 armfuls piled here"; }, have: function (g, c) { return !!res(c, "leaves") || G.near(g, "leaves") >= 10; }, by: "gather_leaves" },
        { text: "Ground above water", have: function (g, c) { return !c.w.flooded; } }
      ],
      note: "About 2.5 hours. Small and thick is warm; it sheds rain." },
    { id: "build_leanto", title: "LEAN-TO",
      steps: [
        { text: function (g, sc) { return cap(boughs(sc)) + ": growing here, or 4 armfuls piled here"; }, have: function (g, c) { return !!res(c, "boughs") || G.near(g, "boughs") >= 4; }, by: "gather_boughs" },
        { text: "Ground above water", have: function (g, c) { return !c.w.flooded; } }
      ],
      note: "About 1.5 hours. Little warmth on its own; with a fire in front it throws the heat back at you." },
    { id: "build_signal", title: "SIGNAL FIRE",
      steps: [
        { text: "Open sky above you", have: function (g, c) { return !!c.zone.open; } },
        { text: "2 armloads of firewood here", have: function (g) { return G.near(g, "fuel") >= 2; }, by: "gather_wood" },
        { text: function (g, sc) { return "2 armfuls of " + boughs(sc) + " here, for smoke"; }, have: function (g) { return G.near(g, "boughs") >= 2; }, by: "gather_boughs" }
      ],
      note: "Light it from a fire or coals when you hear an aircraft. Smoke is seen for a while after." },
    { id: "make_marker", title: "GROUND MARKER",
      steps: [
        { text: "Open ground, visible from the air", have: function (g, c) { return !!c.zone.open; } }
      ],
      note: "About 1.5 hours. A big shape in the open that doesn't happen in nature." },
    { id: "burn_bowl", title: "BURNED BOWL",
      steps: [
        { text: "A burning fire for coals", have: function (g) { return G.fireBurning(g); } },
        { text: "A chunk of wood: an armload here", have: function (g) { return G.near(g, "fuel") > 0; }, by: "gather_wood" }
      ],
      note: "About 4 hours. Holds about a litre." },
    { id: "boil_water", title: "SAFE WATER",
      steps: [
        { text: "A container", have: function (g) { return !!(g.bowl || g.bottle); }, by: "burn_bowl" },
        { text: "Water in the bowl", have: function (g) { return !!(g.bowl && g.bowl.litres); }, by: "fill_bowl" },
        { text: "A burning fire", have: function (g) { return G.fireBurning(g); } },
        { text: "2 flat stones to heat", have: function (g) { return G.has(g, "stones", 2); }, by: "gather_stones" }
      ],
      note: function (g, sc) { return "Hot stones dropped in until the water rolls, then more to hold it at a rolling boil for " + ((sc && sc.say && sc.say.boil_time) || "a full minute") + ". Untreated water is usually the right risk in a short emergency."; } }
,
    // ---- multi-day projects (2026-12-10) ----
    { id: "build_trap", title: "CRAYFISH TRAP", scenarios: ["treeline"],
      steps: [
        { text: "Running water with crayfish in it", have: function (g, c) { return !!res(c, "crayfish"); } },
        { text: "A bundle of thin, springy sticks (kindling)", have: function (g) { return G.has(g, "kindling"); }, by: "gather_kindling" },
        { text: "Cord: bark cord, a drawstring or shoelaces", have: function (g) { return ["cord", "drawstring", "shoelaces"].some(function (k) { return G.has(g, k); }); }, by: "make_cord" }
      ],
      note: function (g, sc) { var p = A().P(g), t = p.trap;
        return "About 1.5 hours to weave. It fishes while you sleep: check it every half day or so (6-hour spells, a few crayfish at best; it holds 6). Flood water can take it. Cook the catch." +
          (t && !t.lost ? " SET in the " + sc.zones[t.zone].name.toLowerCase() + "." : t && t.lost ? " LOST to high water." : "") + (p.caught ? " Caught so far: " + p.caught + "." : ""); } },
    { id: "build_weir", title: "STONE FISH TRAP", scenarios: ["wrackline"],
      steps: [
        { text: "Rocks the tide covers and uncovers", have: function (g, c) { return !!(c.zone.tidal && res(c, "stones")); } },
        { text: "Low tide", have: function (g, c) { return World().tide(c.world, g.min) <= 0.4; } }
      ],
      note: function (g) { var p = A().P(g), w = p.weir;
        return "A low curved wall of stones across a gully: when the tide drops, fish are left in the pool behind it. " + A().WEIR_STAGES + " sessions of about an hour at low tide; then check it at each low tide. Storm surf can knock part of it down. Cook the catch." +
          " BUILT: " + w.stages + " of " + A().WEIR_STAGES + "." + (p.caught ? " Caught so far: " + p.caught + "." : ""); } },
    { id: "build_wall", title: "WINDBREAK WALL", scenarios: ["highbasin"],
      steps: [
        { text: "Loose flat rock here", have: function (g, c) { return !!res(c, "stones"); } }
      ],
      note: function (g) { var n = A().P(g).walls[g.zone] || 0;
        return "Courses of stacked rock on the windward side of where you sit, about an hour each. Each course stops about 15% of the wind, 60% at full height (" + A().WALL_COURSES + " courses). Wind pulls heat out of you far faster than still air. HERE: " + n + " of " + A().WALL_COURSES + "."; } },
    { id: "enlarge_marker", title: "BIGGER GROUND MARKER",
      steps: [
        { text: "A ground marker laid out", have: function (g) { return !!g.signals.marker; }, by: "make_marker" },
        { text: "At the marker", have: function (g) { return g.signals.marker === g.zone; } }
      ],
      note: function (g) { return "About 1.5 hours a time. Longer, wider lines with bare ground beside them are seen far more often from the air. SIZE: " + (g.signals.marker ? (g.signals.markerSize || 1) : 0) + " of " + A().MARKER_MAX + "."; } }
  ];
  function A() { return node ? require("./actions.js") : S.actions; }
  function World() { return node ? require("./world.js") : S.world; }
  var byTarget = {};
  RECIPES.forEach(function (r) { byTarget[r.id] = r; });

  function ctxOf(g, sc) { return G.ctx(g, sc, G.worldOf(g, sc)); }
  function textOf(step, g, sc) { return typeof step.text === "function" ? step.text(g, sc) : step.text; }
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }

  // The panel: every project with each step ticked or not.
  function notes(g, sc) {
    var c = ctxOf(g, sc);
    // Only projects you have thought of (the menu has found them, 2026-12-10); old saves: all.
    return RECIPES.filter(function (r) { return (!r.scenarios || r.scenarios.indexOf(sc.id) >= 0) && (!g.found || (g.foundIds || []).indexOf(r.id) >= 0); }).map(function (r) {
      return { id: r.id, title: (r.title2 && r.title2(sc)) || r.title, note: (typeof r.note === "function" ? r.note(g, sc) : r.note) || "",
        steps: r.steps.map(function (s) { return { text: textOf(s, g, sc), have: !!s.have(g, c), optional: !!s.optional }; }) };
    });
  }

  function missingSteps(g, sc, id) {
    var r = byTarget[id]; if (!r) return [];
    var c = ctxOf(g, sc);
    return r.steps.filter(function (s) { return !s.optional && !s.have(g, c); });
  }

  // Can every missing step be done from here, without a trip?
  function feasible(g, sc, id, depth) {
    if (!G.blocked(g, sc, id)) return true;
    if (depth > 4) return false;
    var miss = missingSteps(g, sc, id);
    if (!miss.length) return false;              // has everything, blocked for another reason
    return miss.every(function (s) { return s.by && feasible(g, sc, s.by, depth + 1); });
  }

  // The next action to do toward id (id itself once it can be done).
  function nextStep(g, sc, id, depth) {
    if (!G.blocked(g, sc, id)) return id;
    if (depth > 4) return null;
    var miss = missingSteps(g, sc, id);
    for (var i = 0; i < miss.length; i++) {
      if (!miss[i].by) return null;
      var s = nextStep(g, sc, miss[i].by, depth + 1);
      if (s) return s;
      return null;
    }
    return null;
  }

  // "Still needed: a fire drill; kindling. (FIELD NOTES has the details.)"
  function stillNeeded(g, sc, id) {
    var miss = missingSteps(g, sc, id).map(function (s) { return textOf(s, g, sc).split(":")[0].replace(/^A /, "a ").replace(/^([A-Z])/, function (x) { return x.toLowerCase(); }); });
    return miss.length ? "Still needed: " + miss.join("; ") + ". (FIELD NOTES has the details.)" : "";
  }

  // Do the project, with the steps in between if they can all be done right here.
  // Returns perform()'s shape plus steps: [{ id, text, minutes }].
  function make(g, sc, id, arg) {
    var why = G.blocked(g, sc, id, arg);
    if (!why || !byTarget[id]) return G.perform(g, sc, id, arg);
    if (!feasible(g, sc, id, 0)) {
      var need = stillNeeded(g, sc, id);
      return { ok: false, text: why + (need && need.indexOf(why) < 0 ? " " + need : ""), minutes: 0 };
    }
    var before = g.min, steps = [], count = {}, journal = [], last = null;
    for (var n = 0; n < 10 && !g.over; n++) {
      var s = nextStep(g, sc, id, 0);
      if (!s) break;
      count[s] = (count[s] || 0) + 1;
      if (count[s] > (s.indexOf("gather_") === 0 ? 10 : 2)) break;   // no progress: stop
      last = G.perform(g, sc, s, s === id ? arg : undefined);
      steps.push({ id: s, text: last.text, minutes: last.minutes || 0 });
      journal = journal.concat(last.journal || []);
      if (!last.ok || s === id) break;
      // Something happened out there (an event, the weather): stop and let the player look.
      // (The evening light warnings don't count: they come from the clock, not out there.)
      if ((last.journal || []).filter(function (j) { return !j.light; }).length > 1) break;
    }
    var done = last && last.ok && steps.length && steps[steps.length - 1].id === id;
    var tail = !done && !g.over ? " (Stopped before the " + nameOf(id) + ".)" : "";
    return { ok: !!(last && last.ok), text: steps.map(function (x) { return x.text; }).filter(Boolean).join(" ") + tail,
      minutes: g.min - before, journal: journal, over: g.over, steps: steps, chained: steps.length > 1 };
  }

  function nameOf(id) { var A = node ? require("./actions.js") : S.actions; return A.byId[id] ? A.byId[id].name.toLowerCase() : id; }

  var api = { RECIPES: RECIPES, byTarget: byTarget, notes: notes, feasible: feasible, nextStep: nextStep, stillNeeded: stillNeeded, make: make };
  if (node) module.exports = api;
  else { root.SURVIVAL = root.SURVIVAL || {}; root.SURVIVAL.recipes = api; }
})(this);
