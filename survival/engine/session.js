/* SURVIVAL engine: everything around the actions (design sections 6, 7 and 9).
   Away time and standing orders, the situation report, suggested actions with
   their time, the epilogue and the score. Temperatures for the screen in F.
   window.SURVIVAL.session / require(). */
(function (root) {
  "use strict";

  var node = typeof module !== "undefined" && module.exports;
  var S = node ? null : root.SURVIVAL;
  var G = node ? require("./game.js") : S.game;
  var A = node ? require("./actions.js") : S.actions;
  var W = node ? require("./world.js") : S.world;
  var K = node ? require("./clock.js") : S.clock;
  var B = node ? require("./body.js") : S.body;

  var ORDERS = {
    REST:   { name: "REST IN SHELTER", blurb: "Sleep at night, rest by day. Stay put." },
    TEND:   { name: "TEND FIRE AND REST", blurb: "Keep the fire fed from the wood pile. It dies when the wood runs out." },
    AWAKE:  { name: "STAY AWAKE BY THE FIRE", blurb: "Keep watch and keep the fire going all night. Costs sleep." },
    SIGNAL: { name: "SIGNAL", blurb: "Keep the fire going and light the signal fire if a plane comes over." }
  };

  // ---- away time ----
  // The world moves on at quarter speed while the player is away (clock.AWAY_RATE);
  // the character follows the standing order. Writes an hour-by-hour line into the
  // journal (marked away) and returns the lines.
  function runAway(g, sc, minutes, order) {
    order = ORDERS[order] ? order : (g.order || "REST");
    var lines = [], left = Math.floor(minutes), startJ = g.journal.length;
    if (left <= 0 || g.over) return { minutes: 0, lines: lines };
    g.actions.push(["~away", left, order]);
    var logAt = g.actions.length;
    var start = g.min, fireAtStart = G.fireAt(g, g.zone);
    while (left > 0 && !g.over) {
      var dt = Math.min(60 - (g.min % 60) || 60, left);
      var w = W.conditions(G.worldOf(g, sc), g.zone, g.min);
      var fireOrder = order !== "REST";
      reflexes(g, sc, w, fireOrder);
      if (g.over) break;
      w = W.conditions(G.worldOf(g, sc), g.zone, g.min);
      if (fireOrder && G.fireAt(g, g.zone) !== "none") {
        var f = g.fires[g.zone];
        if (f.fuelMin < 30 && G.near(g, "fuel") > 0) G.perform(g, sc, "feed_fire");
        else if (G.fireAt(g, g.zone) === "embers" && G.has(g, "kindling")) G.perform(g, sc, "light_fire");
      }
      if (g.over) break;
      var act = order === "AWAKE" ? "rest" : (w.dark ? "sleep" : "rest");
      var before = g.min;
      var evs = G.advance(g, sc, dt, act, { inShelter: true });
      left -= g.min - before || dt;
      if (order === "SIGNAL" && !g.over && g.signals.pile === g.zone && G.fireAt(g, g.zone) !== "none" &&
          evs.some(function (e) { return e.id === "SEARCH_AIRCRAFT"; })) G.perform(g, sc, "light_signal");
      if (!g.over) {
        var d = B.describe(g.body), fire = G.fireAt(g, g.zone), sh = G.shelterHere(g, sc);
        var line = (act === "sleep" ? "SLEEPING" : order === "AWAKE" ? "AWAKE" : "RESTING") + (sh ? " IN THE " + sh.name : " IN THE OPEN") +
          ". " + d.temp + (d.wet !== "DRY" ? ", " + d.wet : "") + (d.water !== "OK" ? ", " + d.water : "") +
          (fire === "burning" ? ". FIRE BURNING." : fire === "embers" ? ". FIRE DOWN TO COALS." : ".");
        G.log(g, line, g.min); g.journal[g.journal.length - 1].away = true;
        lines.push({ min: g.min, text: line });
      }
    }
    if (g.over && g.over.result === "DEAD" && !g.over.logged) { g.over.logged = true; G.log(g, G.deathText(g.over.cause)); }
    g.actions.length = logAt;   // the order's own feeding/signals replay from the ~away entry
    var journal = g.journal.slice(startJ);
    return { minutes: g.min - start, lines: lines, journal: journal, summary: awaySummary(g, sc, g.min - start, fireAtStart, journal) };
  }

  // What anyone would do without thinking (owner-approved 2026-12-07): wrap up when
  // cold or at night, drink water within reach when thirsty, put wood on a dying
  // fire when cold, and leave rocks the rising tide will cut off. Nothing clever: no
  // trips, no building. Each is an ordinary action, so it shows in the journal.
  function reflexes(g, sc, w, fireOrder) {
    var d = B.describe(g.body), z = sc.zones[g.zone];
    // Water coming back in around the rocks: leave while the way is still open
    // (it closes at about half tide), not when it is already cut off.
    var wd = G.worldOf(g, sc);
    if (z.tidal && W.tide && W.tide(wd, g.min) >= 0.15 && W.tide(wd, g.min + 30) > W.tide(wd, g.min)) {
      var to = sc.links.map(function (l) { return l[0] === g.zone ? l[1] : l[1] === g.zone ? l[0] : null; })
        .filter(function (id) { return id && !sc.zones[id].tidal; })[0];
      if (to && !G.blocked(g, sc, "go", to)) { if (g.known.indexOf(to) < 0) g.known.push(to); G.perform(g, sc, "go", to); if (g.over) return; d = B.describe(g.body); }
    }
    if (G.has(g, "blanket") && !g.wrapped && (d.temp !== "OK" || w.dark)) G.perform(g, sc, "wrap");
    if (d.water !== "OK" && !G.blocked(g, sc, "drink")) G.perform(g, sc, "drink");
    if (g.over) return;
    var f = g.fires[g.zone];
    if (!fireOrder && d.temp !== "OK" && G.fireAt(g, g.zone) !== "none" && f.fuelMin < 30 && G.near(g, "fuel") > 0) G.perform(g, sc, "feed_fire");
  }

  var FEEL = { OK: "warm enough", COLD: "cold", SHIVERING: "shivering", HYPOTHERMIC: "dangerously cold", "SEVERE HYPOTHERMIA": "dying of cold" };
  function awaySummary(g, sc, minutes, fireAtStart, journal) {
    var out = [(Math.round(minutes / 6) / 10) + " hours passed out there."];
    if (g.over) return out.concat([g.over.result === "RESCUED" ? "You were found." : "You did not survive."]).join(" ");
    var out1 = journal.filter(function (j) { return /coals have gone cold/.test(j.text); }).pop();
    var down = journal.filter(function (j) { return /burned down to coals|beats the fire down/.test(j.text); }).pop();
    var fire = G.fireAt(g, g.zone);
    if (fireAtStart !== "none" && fire === "none") out.push("The fire went out around " + K.label(sc, (out1 || down || { min: g.min }).min).replace(/^DAY \d+ /, "") + ".");
    else if (fireAtStart === "burning" && fire === "embers") out.push("The fire is down to coals.");
    else if (fire === "burning") out.push("The fire is still burning.");
    var d = B.describe(g.body), feel = FEEL[d.temp] || d.temp.toLowerCase();
    var wet = d.wet === "DRY" ? "dry" : d.wet.toLowerCase();
    out.push("You're " + feel + (d.temp === "OK" ? " and " : wet === "dry" ? " but " : " and ") + wet + ".");
    if (d.water !== "OK") out.push("You're " + d.water.toLowerCase() + ".");
    return out.join(" ");
  }

  // From the saved real time to now.
  function applyAway(g, sc, lastSaveRealMs, nowRealMs) {
    var m = K.awayGameMinutes(lastSaveRealMs, nowRealMs);
    return runAway(g, sc, m, g.order);
  }

  // ---- what the screen shows ----
  function searchLine(g, sc) {
    var L = G.levelOf(g, sc), h = g.min / 60;
    if (g.over && g.over.result === "RESCUED") return "SEARCH: FOUND";
    if (L.hidden) return "SEARCH: UNKNOWN";
    if (h < L.searchH) return "SEARCH: NOT STARTED (DUE " + K.label(sc, L.searchH * 60) + ")";
    return "SEARCH: UNDERWAY // RESCUE BY " + K.label(sc, L.rescueH * 60);
  }

  // 2-4 plain sentences: where and when, the most urgent body need, the camp.
  function situation(g, sc) {
    if (g.over) return g.over.result === "RESCUED" ? "You have been found." : G.deathText(g.over.cause);
    var world = G.worldOf(g, sc), w = W.conditions(world, g.zone, g.min), d = B.describe(g.body), out = [];
    var sunset = K.minutesUntil(sc, g.min, sc.sunset), sunrise = K.minutesUntil(sc, g.min, sc.sunrise);
    var lightLeft = !w.dark && sunset < 180 ? " About " + (sunset < 60 ? sunset + " minutes" : Math.round(sunset / 30) / 2 + " hours") + " of daylight left." : "";
    var dawn = w.dark ? " Dawn is about " + Math.round(sunrise / 60) + " hours off." : "";
    out.push("You are in the " + sc.zones[g.zone].name.toLowerCase() + ". " + skyText(w) + lightLeft + dawn);
    var urgent = [];
    if (d.temp === "SEVERE HYPOTHERMIA") urgent.push("You have stopped shivering. Your thoughts are slow and thick. You are dying of cold.");
    else if (d.temp === "HYPOTHERMIC") urgent.push("You are shaking hard and your fingers won't work properly. You need to get warm now.");
    else if (d.temp === "SHIVERING") urgent.push("You are shivering.");
    if (d.wet === "SOAKED" || d.wet === "WET") urgent.push("Your clothes are " + d.wet.toLowerCase() + "; " + ((sc.say && sc.say.wet_clothes) || "cotton holds almost no warmth like this."));
    if (d.water === "SEVERELY DEHYDRATED") urgent.push("Your head pounds and your thinking is muddled. You need water badly.");
    else if (d.water === "DEHYDRATED") urgent.push("Your mouth is dry and your head aches. You need water.");
    else if (d.water === "THIRSTY") urgent.push("You are thirsty.");
    if (d.sleep === "EXHAUSTED" || d.sleep === "SPENT") urgent.push("You are exhausted.");
    if (d.food === "STARVING" || d.food === "WASTING") urgent.push("Hunger has become weakness; everything takes longer.");
    if (urgent.length) out.push(urgent.slice(0, 2).join(" "));
    var camp = [], sh = g.shelters[g.zone], fire = G.fireAt(g, g.zone);
    if (sh) camp.push("Your " + sh.name.toLowerCase() + " is here");
    if (fire === "burning") camp.push("the fire is burning (" + Math.round(g.fires[g.zone].fuelMin) + " min of wood in it, " + G.near(g, "fuel") + " armloads stacked)");
    else if (fire === "embers") camp.push("the fire is down to coals");
    if (camp.length) out.push(camp.join("; ").replace(/^./, function (x) { return x.toUpperCase(); }) + ".");
    else if (g.min > 6 * 60 && !Object.keys(g.shelters).length) out.push("You have no shelter.");
    return out.join(" ");
  }

  function skyText(w) {
    var t = W.tempF(w.airC);
    var sky = { "CLEAR": "The sky is clear", "PARTLY CLOUDY": "Some cloud", "CLOUDY": "Cloudy", "OVERCAST": "Overcast", "LIGHT RAIN": "A light rain is falling", "RAIN": "Steady rain", "LIGHT SNOW": "Light snow", "SNOW": "Snow is falling" }[w.sky] || w.sky;
    var wind = w.windWord === "CALM" ? "no wind" : w.windWord === "LIGHT" ? "a light wind" : w.windWord === "MODERATE" ? "a steady wind" : "a strong wind";
    return sky + ", " + t + ", " + wind + (w.dark ? ", and it is dark." : ".");
  }

  // Minutes an action would take now (for "(30 MIN)" next to it), without doing it.
  function estimate(g, sc, id, arg) {
    var def = A.byId[id]; if (!def) return null;
    var world = G.worldOf(g, sc), e = G.effects(g), w = W.conditions(world, g.zone, g.min);
    if (def.travel) { var t = W.travel(world, g.zone, arg, g.min, { timeMult: e.walkMult }); return t ? t.minutes : null; }
    var c = { sc: sc, world: world, zone: sc.zones[g.zone], w: w, e: e, G: G };
    var m = typeof def.minutes === "function" ? def.minutes(g, c, arg) : def.minutes;
    if (def.gather && w.dark && !G.fireBurning(g)) m *= 1.5;
    if (!def.fixedTime) m *= e.timeMult;
    return Math.max(1, Math.round(m));
  }

  // The numbered list (owner, 2026-12-07: it "felt like it was leading"). A fixed
  // order in groups, never ranked by what would be smart. GATHER shows only what
  // you can see here; the making and building projects show whether or not you are
  // ready (tapping one that isn't says what's missing, or does the steps in between);
  // the rest depends only on what you have (a fire, a blanket, food, a cut).
  var GROUPS = ["GATHER", "FIRE", "TOOLS", "SHELTER", "SIGNALS", "BODY", "MOVE"];
  var SEES = { gather_wood: "fuel", gather_kindling: "kindling", gather_tinder: "tinder", gather_leaves: "leaves", gather_boughs: "boughs",
    gather_pitch: "pitch", gather_stones: "stones", gather_chert: "chert", gather_acorns: "acorns", catch_crayfish: "crayfish", dig_cattail: "cattail" };
  function suggestions(g, sc) {
    if (g.over) return [];
    var zone = sc.zones[g.zone], res = zone.res || {}, list = [];
    var fire = G.fireAt(g, g.zone), burning = fire === "burning", sh = g.shelters[g.zone];
    var food = Object.keys(g.inv).some(function (k) { return g.inv[k] > 0 && G.ITEMS[k] && G.ITEMS[k].kcal; });
    var cut = g.body.injuries.some(function (i) { return !i.healed && (i.kind === "CUT HAND" || i.kind === "INFECTED CUT") && (!i.cleaned || i.kind === "INFECTED CUT"); });
    function add(group, id, arg, label, opts) {
      var def = A.byId[id]; if (!def || (def.scenarioOnly && def.scenarioOnly !== sc.id)) return;
      list.push({ id: id, arg: arg == null ? null : arg, group: group, label: label || def.name.toUpperCase(), minutes: estimate(g, sc, id, arg), repeat: !!(opts && opts.repeat) });
    }
    // GATHER: what is here to see.
    if (res.water) add("GATHER", "drink");
    if (res.water && (g.bowl || g.bottle)) add("GATHER", "fill_bowl");
    Object.keys(SEES).forEach(function (id) { if (res[SEES[id]]) add("GATHER", id, null, null, { repeat: true }); });
    A.list.forEach(function (d) { if (d.sees && d.scenarioOnly === sc.id && res[d.sees]) add("GATHER", d.id, null, null, { repeat: true }); });
    // FIRE
    if (!burning) add("FIRE", "light_fire", null, fire === "embers" ? "BLOW THE COALS BACK TO LIFE" : null);
    if (fire !== "none") add("FIRE", "feed_fire");
    if (burning) { add("FIRE", "bank_fire"); add("FIRE", "cook"); if (!g.bowl) add("FIRE", "burn_bowl"); if (g.bowl) add("FIRE", "boil_water"); }
    // TOOLS
    add("TOOLS", "prepare_tinder");
    add("TOOLS", "make_flake");
    add("TOOLS", "make_cord");
    if (!G.has(g, "drill")) add("TOOLS", "make_drill");
    if (!G.has(g, "bow")) add("TOOLS", "make_bow");
    // SHELTER
    add("SHELTER", "make_bed");
    if (!sh) { add("SHELTER", "build_hut"); add("SHELTER", "build_leanto"); } else add("SHELTER", "improve_hut");
    // SIGNALS
    if (g.signals.pile === g.zone) add("SIGNALS", "light_signal"); else add("SIGNALS", "build_signal");
    if (!g.signals.marker) add("SIGNALS", "make_marker");
    if (G.has(g, "mirror")) add("SIGNALS", "flash_mirror");
    if (G.has(g, "whistle")) add("SIGNALS", "blow_whistle");
    // BODY
    if (!res.water && (g.bowl && g.bowl.litres || g.bottle && g.bottle.litres)) add("BODY", "drink");
    if (food) add("BODY", "eat");
    if (G.has(g, "blanket")) add("BODY", g.wrapped ? "unwrap" : "wrap");
    if (burning) add("BODY", "dry_by_fire");
    if (cut) add("BODY", "treat_cut");
    add("BODY", "rest");
    add("BODY", "sleep");
    // MOVE
    add("MOVE", "look");
    add("MOVE", "explore");
    g.known.forEach(function (z) {
      if (z === g.zone) return;
      add("MOVE", "go", z, "GO TO THE " + sc.zones[z].name);
    });
    return list;
  }

  // Gather again and again: N times or until dark. Stops early when something
  // happens (an event, the weather), the body gets worse, or the action fails.
  var WORSE = { temp: ["OK", "COLD", "SHIVERING", "HYPOTHERMIC", "SEVERE HYPOTHERMIA"], wet: ["DRY", "DAMP", "WET", "SOAKED"] };
  function repeat(g, sc, id, arg, times) {
    var untilDark = times === "dark", n = untilDark ? 16 : Math.max(1, Math.min(12, +times || 1));
    var before = g.min, done = 0, last = null, journal = [], stop = "";
    var rank = function (k, v) { return WORSE[k] ? WORSE[k].indexOf(v) : 0; };
    for (var i = 0; i < n && !g.over; i++) {
      var w = W.conditions(G.worldOf(g, sc), g.zone, g.min);
      if (untilDark && w.dark) { stop = done ? "It's getting dark." : "It's already dark."; break; }
      var d0 = B.describe(g.body);
      last = G.perform(g, sc, id, arg);
      if (!last.ok) { if (!done) return last; stop = last.text; break; }
      done++;
      journal = journal.concat(last.journal || []);
      if (g.over) break;
      var d1 = B.describe(g.body);
      if ((last.journal || []).length > 1) { stop = "You stop: something has happened."; break; }
      if (rank("temp", d1.temp) > rank("temp", d0.temp)) { stop = "You stop: you're " + d1.temp.toLowerCase() + "."; break; }
      if (rank("wet", d1.wet) > rank("wet", d0.wet) && d1.wet !== "DAMP") { stop = "You stop: you're " + d1.wet.toLowerCase() + "."; break; }
    }
    var name = A.byId[id] ? A.byId[id].name.toLowerCase() : id;
    var text = done > 1 ? "You " + name + " " + done + " times (" + fmt(g.min - before) + ")." : (last && last.text) || "";
    if (done > 1 && last && last.text) text += " " + last.text;
    if (stop && !g.over) text += " " + stop;
    return { ok: done > 0, text: text, minutes: g.min - before, journal: journal, over: g.over, count: done };
  }
  function fmt(m) { return m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "") : m + " min"; }

  // Top line: daylight left (or dark left).
  function lightLine(g, sc) {
    var w = W.conditions(G.worldOf(g, sc), g.zone, g.min);
    var m = w.dark ? K.minutesUntil(sc, g.min, sc.sunrise) : K.minutesUntil(sc, g.min, sc.sunset);
    var t = m >= 60 ? Math.floor(m / 60) + " H " + ("0" + (m % 60)).slice(-2) : m + " MIN";
    return (w.dark ? "LIGHT IN " : "DARK IN ") + t;
  }

  // Under the top line: what happens if you leave now.
  function orderNote(g, sc) {
    var o = ORDERS[g.order] ? g.order : "REST", sh = G.shelterHere(g, sc), fire = G.fireAt(g, g.zone), bits = [];
    if (o === "REST") bits.push(sh ? "in the " + sh.name.toLowerCase() : "no shelter here: in the open");
    else {
      if (fire === "none") bits.push("no fire here");
      else { var mins = (fire === "burning" ? g.fires[g.zone].fuelMin : 0) + G.near(g, "fuel") * G.FIRE.ARMLOAD_MIN; bits.push(mins >= 60 ? "wood for about " + Math.round(mins / 60) + " h" : "wood for under an hour"); }
      if (o === "SIGNAL") bits.push(g.signals.pile === g.zone ? "signal fire ready" : "no signal fire built here");
    }
    return "IF YOU LEAVE: " + ORDERS[o].name + " (" + bits.join(", ") + ")";
  }

  function inventory(g) {
    var out = [];
    Object.keys(g.inv).forEach(function (k) {
      if (!g.inv[k] || !G.ITEMS[k]) return;
      var n = g.inv[k];
      out.push((n > 1 ? n + " x " : "") + G.ITEMS[k].name + (k === "blanket" && g.wrapped ? " (wrapped around you)" : ""));
    });
    if (g.bundles.length) out.push(g.bundles.length + " x prepared tinder bundle");
    if (g.bowl) out.push("bowl: " + (g.bowl.litres ? g.bowl.litres.toFixed(1) + " L of " + (g.bowl.safe ? "boiled" : "creek") + " water" : "empty"));
    return out;
  }

  function map(g, sc) {
    var world = G.worldOf(g, sc);
    return g.known.map(function (z) {
      var t = z === g.zone ? 0 : W.travel(world, g.zone, z, g.min).minutes;
      var bits = [];
      if (g.shelters[z]) bits.push(g.shelters[z].name);
      if (G.fireAt(g, z) !== "none") bits.push("FIRE");
      var p = g.piles[z]; if (p && p.fuel) bits.push(p.fuel + " WOOD");
      return { zone: z, name: sc.zones[z].name, here: z === g.zone, minutes: t, notes: bits.join(", ") };
    });
  }

  // ---- ending ----
  function score(g, sc) {
    var L = G.levelOf(g, sc), h = Math.min(g.min, L.rescueH * 60) / 60, d = B.describe(g.body);
    if (!g.over || g.over.result !== "RESCUED") return Math.round(h * 5 * L.scoreMult);
    var s = h * 10 + 300;
    s += d.temp === "OK" ? 200 : d.temp === "COLD" ? 120 : d.temp === "SHIVERING" ? 60 : 0;
    s += d.water === "OK" ? 100 : d.water === "THIRSTY" ? 60 : 0;
    s += d.food === "OK" || d.food === "HUNGRY" ? 60 : d.food === "WEAK FROM HUNGER" ? 30 : 0;
    if (g.over.how === "SPOTTED") s += 150;
    if (g.signals.marker) s += 50;
    s -= 50 * g.body.injuries.filter(function (i) { return !i.healed; }).length;
    s -= g.stats.hypoMin / 60 * 5;
    return Math.max(0, Math.round(s * L.scoreMult));
  }

  function epilogue(g, sc) {
    if (!g.over) return null;
    var L = G.levelOf(g, sc), st = g.stats, d = B.describe(g.body), lines = [], right = [], wrong = [];
    var hours = Math.round(g.over.atMin / 60);
    var when = K.label(sc, g.over.atMin) + " (" + K.dateLabel(sc, g.over.atMin) + ")";
    if (g.over.result === "RESCUED") {
      lines.push("Found " + when + ", " + hours + " hours " + (sc.startPhrase || "after you woke in the clearing") + ", " + (g.over.how === "SPOTTED" ? "after a search " + (sc.searchCraft || "plane") + " saw your signal." : "by a " + (sc.groundTeam || "ground search team") + "."));
      lines.push("Condition when found: body " + W.tempF(g.body.coreC, 1) + " (" + d.temp + "), water " + d.water + ", food " + d.food + ", " + d.wet + ", " + d.sleep + ".");
    } else {
      lines.push("You died of " + (g.over.cause || "").toLowerCase() + " on " + when + ", " + hours + " hours in.");
      if (g.over.cause === "HYPOTHERMIA" && st.severeAt) {
        var s = st.severeAt;
        lines.push("It was decided around " + K.label(sc, s.min) + ", when your body temperature fell below " + W.tempF(32, 1) + " " +
          (s.shelter ? "in your shelter" : "in the open") + " at the " + sc.zones[s.zone].name.toLowerCase() + (s.wet > 50 ? ", soaked through" : "") + (s.fire === "none" ? ", with no fire" : "") + ". After that, shivering stops and the body cannot warm itself.");
      }
      if (g.over.cause === "DEHYDRATION" && st.thirstyAt) lines.push("It was decided around " + K.label(sc, st.thirstyAt) + ", when you were 5 litres short and your thinking began to fail.");
      if (g.over.cause === "INFECTION") lines.push("The cut was never cleaned. Washing it out the day it happened, or hot soaks once it turned, would very likely have saved you.");
      if (g.over.cause === "SHELLFISH POISONING") lines.push("Paralytic shellfish poison is made by algae and builds up in mussels and clams. It looks, smells and tastes of nothing, and cooking does not destroy it. Coastal areas close shellfish beds when it is found; out here there was no way to know.");
      if (g.over.cause === "DROWNING") lines.push("The rocks you were on are cut off at high tide. Watch the tide line and the time; the sea comes back twice a day.");
    }
    if (g.flags.shelterAt != null) right.push("You had a shelter up by " + K.label(sc, g.flags.shelterAt) + ".");
    else wrong.push("You never built a shelter.");
    if (g.flags.firstFire != null) right.push("You got a fire going by " + K.label(sc, g.flags.firstFire) + ".");
    else wrong.push("You never got a fire going.");
    if (st.drinks) right.push("You drank " + st.drinks + (st.drinks === 1 ? " time." : " times."));
    if (st.maxWaterShort >= 3) wrong.push("At worst you were " + st.maxWaterShort.toFixed(1) + " litres short of water.");
    if (st.hypoMin >= 60) wrong.push("You spent " + Math.round(st.hypoMin / 60) + " hours hypothermic; your coldest was " + W.tempF(st.coldestC, 1) + ".");
    if (g.signals.marker) right.push("You marked the open ground for searchers.");
    if (g.signals.smoke.length) right.push("You put up signal smoke " + g.signals.smoke.length + (g.signals.smoke.length === 1 ? " time." : " times."));
    g.body.injuries.forEach(function (i) { wrong.push("Injury: " + i.kind.toLowerCase() + (i.healed ? " (healed)." : ".")); });
    // What came after (true to life: some things show up only later).
    var after = [];
    if (g.over.result === "RESCUED") {
      g.pending.forEach(function (p) {
        var days = Math.max(1, Math.round((p.onsetMin - g.over.atMin) / 1440));
        if (p.kind === "GIARDIA") after.push(days + " days after you were found, you came down with giardiasis from untreated water: weeks of cramps until a doctor treated it.");
        else after.push("The next day, a stomach bug from the " + (p.why || "water") + " caught up with you in hospital.");
      });
      if (g.body.illnesses.some(function (i) { return i.kind === "GIARDIA"; })) after.push("The doctors treated the giardiasis you picked up from untreated water.");
      if (st.rawCrayfish) after.push("You ate crayfish raw. In parts of North America they carry a lung fluke (Paragonimus) whose symptoms take weeks to appear; cooking kills it.");
    }
    return {
      title: g.over.result === "RESCUED" ? "RESCUED" : "DEAD",
      level: L.name, lines: lines, right: right, wrong: wrong, after: after,
      score: score(g, sc), hours: hours
    };
  }

  // Rebuild a game from seed + level + action log (bug reports, tests).
  function replay(sc, seed, level, actions) {
    var g = G.newGame(sc, seed, level);
    actions.forEach(function (a) {
      if (a[0] === "~away") runAway(g, sc, a[1], a[2]);
      else if (a[0] === "~order") setOrder(g, a[1]);
      else if (a[0] === "~friction") { (node ? require("./frictions.js") : root.SURVIVAL.frictions).record(g, a[1], a[2], a[3]); g.actions.push(a); }
      else G.perform(g, sc, a[0], a[1]);
    });
    return g;
  }

  function setOrder(g, order) { if (ORDERS[order] && g.order !== order) { g.order = order; g.actions.push(["~order", order]); } }

  var api = { ORDERS: ORDERS, replay: replay, setOrder: setOrder, runAway: runAway, applyAway: applyAway, searchLine: searchLine, situation: situation, estimate: estimate,
              suggestions: suggestions, GROUPS: GROUPS, repeat: repeat, lightLine: lightLine, orderNote: orderNote, reflexes: reflexes, inventory: inventory, map: map, epilogue: epilogue, score: score };
  if (node) module.exports = api;
  else { root.SURVIVAL = root.SURVIVAL || {}; root.SURVIVAL.session = api; }
})(this);
