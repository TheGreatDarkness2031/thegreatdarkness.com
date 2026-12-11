/* SURVIVAL engine: the action catalog (design: C:\TGD\docs\survival\design.md, sections 4-5).
   Each action: id, name, verbs (for the parser, step 5), need(g, c, arg) -> reason
   or null, minutes (base, before the body's slowdown), act (body activity),
   fine (needs light and steady hands), gather (slower in the dark), run(g, c, arg, r)
   -> text, applied after the time has passed. r(key) is this action's seeded roll.
   c: { sc, world, zone, w (conditions now), e (effects), G (game.js) }.
   window.SURVIVAL.actions / require(). */
(function (root) {
  "use strict";

  var node = typeof module !== "undefined" && module.exports;
  var World = node ? require("./world.js") : root.SURVIVAL.world;
  var Body = node ? require("./body.js") : root.SURVIVAL.body;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function res(c, k) { return c.zone.res && c.zone.res[k]; }
  function full(c, g, weight) { return c.G.room(g) < weight ? "Your arms are full. Drop something first." : null; }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function F(c) { return World.tempF(c); }
  // Scenario wording: sc.say[key] replaces the default text (place-specific words).
  function T(c, key, def) { return (c.sc.say && c.sc.say[key]) || def; }

  // ---- fire-making chance (pinned by tests) ----
  // Hand drill: hard, more so damp, cold or tired. Bow drill: much better.
  function fireChance(g, c, method) {
    var bundle = g.bundles.length ? Math.max.apply(null, g.bundles) : 0;
    if (method === "lighter") {
      if (g.lighter.wet) return 0.05;
      var q = 0.9 * bundle * (1 - 0.7 * Math.max(g.damp.tinder, g.damp.kindling * 0.7));
      var shl = c.G.shelterHere(g, c.sc);
      if (c.w.rain > 0.1 && !(shl && (shl.type === "leanto" || shl.type === "overhang"))) q *= 0.4;
      if (c.w.windKmh > 20) q *= 0.7;
      return clamp(q, 0.05, 0.95);
    }
    // 2026-12-08 accuracy check: friction fire is hard even for practised hands
    // (Backpacker, Outdoor Life); was bow 0.35 (+0.1, max +0.3), hand 0.12 (+0.04, max +0.2).
    var p = method === "bow" ? 0.20 + Math.min(0.25, g.practice.bow * 0.06) : 0.05 + Math.min(0.12, g.practice.hand * 0.02);
    p *= bundle;                                       // tinder quality (0.8-1.2)
    if (c.G.has(g, "pitch")) p *= 1.15;
    p *= 1 - 0.8 * Math.max(g.damp.tinder, g.damp.kindling * 0.7);
    if (g.body.coreC < 36.0) p *= 0.6;                 // cold hands
    if (method === "hand" && g.blisters >= 3) p *= 0.6;
    p *= 1 - c.e.fumble;
    var sh = c.G.shelterHere(g, c.sc);
    if (c.w.rain > 0.1 && !(sh && (sh.type === "leanto" || sh.type === "overhang"))) p *= 0.3;
    if (c.w.windKmh > 20) p *= 0.8;
    if (c.w.dark) p *= 0.8;
    p *= g.flags.drillQ || 1;
    return clamp(p, 0.02, 0.85);
  }

  function gatherTo(g, c, item, n, dampKey) {
    var G = c.G;
    if (dampKey) {
      var count = dampKey === "fuel" ? G.near(g, "fuel") + G.near(g, "log") : dampKey === "kindling" ? (g.inv.kindling || 0) : tinderCount(g);
      G.mixDamp(g, dampKey, count, G.gatherDamp(c.w, dampKey, c.zone), n);
    }
    if (G.ITEMS[item].bulky) G.pile(g, g.zone)[item] += n; else G.add(g, item, n);
  }
  function A_T(c, key, def) { return (c.sc.say && c.sc.say[key]) || def; }
  function tinderKinds() { var G = node ? require("./game.js") : root.SURVIVAL.game; return Object.keys(G.ITEMS).filter(function (k) { return G.ITEMS[k].tinder; }); }
  function tinderCount(g) { var n = g.bundles.length; tinderKinds().forEach(function (k) { n += g.inv[k] || 0; }); return n; }

  function fuelLeft(g, c) {
    var cap = res(c, "fuel"); if (!cap) return 0;
    return cap - (g.taken[g.zone] || 0);
  }

  function lookText(g, c) {
    var z = c.zone, w = c.w, parts = [];
    parts.push(z.name + ". " + w.sky.charAt(0) + w.sky.slice(1).toLowerCase() + ", " + F(w.airC) + ", wind " + w.windWord.toLowerCase() + ".");
    parts.push("Here: " + z.has.join(", ") + ".");
    var p = c.G.pile(g, g.zone), piled = [];
    if (p.fuel) piled.push(plural(p.fuel, "armload of firewood", "armloads of firewood"));
    if (p.leaves) piled.push(plural(p.leaves, "armful of leaves", "armfuls of leaves"));
    if (p.boughs) piled.push(plural(p.boughs, "armful of boughs", "armfuls of boughs"));
    if (piled.length) parts.push("Piled here: " + piled.join(", ") + ".");
    var sh = g.shelters[g.zone]; if (sh) parts.push("Your " + sh.name.toLowerCase() + " is here.");
    var f = c.G.fireAt(g, g.zone); if (f !== "none") parts.push(f === "burning" ? "Your fire is burning." : "Your fire is down to coals.");
    if (w.flooded) parts.push("Brown water covers most of the ground.");
    if (res(c, "fuel") && fuelLeft(g, c) <= 0) parts.push("You have picked up all the dead wood near here.");
    // What you can see or hear from here.
    var found = [];
    (z.see || []).forEach(function (id) { if (g.known.indexOf(id) < 0) { g.known.push(id); found.push(c.sc.zones[id].name); } });
    if (z.hear && g.known.indexOf(z.hear) < 0 && w.windKmh < 15) { g.known.push(z.hear); found.push(c.sc.zones[z.hear].name + " (you can hear running water" + (c.sc.hearWord || " downhill") + ")"); }
    if (found.length) parts.push("You can make out: " + found.join(", ") + ".");
    var others = g.known.filter(function (id) { return id !== g.zone; }).map(function (id) { return c.sc.zones[id].name; });
    if (others.length) parts.push("Places you know: " + others.join(", ") + ".");
    return parts.join(" ");
  }

  // Quick stomach bugs show in 12-48 h. Giardia (a parasite common in clean-looking
  // streams) takes 1-2 weeks, so in a short game it only shows in the epilogue.
  var ILLS = {
    "STOMACH ILLNESS": { hours: 24, waterLH: 0.15, kcalLH: 0, text: "Cramps fold you over. Your stomach is turning itself out; you are losing water fast." },
    "GIARDIA": { hours: 240, waterLH: 0.08, kcalLH: 60, text: "Your gut churns with foul gas and cramps that come in waves. Something you drank days ago has caught up with you." }
  };
  // ---- projects state (older saves have none) ----
  var WEIR_STAGES = 3, WALL_COURSES = 4, MARKER_MAX = 3, TRAP_BLOCK = 360, TRAP_HOLDS = 6, WEIR_HOLDS = 6;
  function P(g) {
    if (!g.projects) g.projects = { trap: null, weir: { stages: 0, zone: null, lastCheck: null }, walls: {}, caught: 0 };
    return g.projects;
  }
  // Each 6-hour block the trap sat in the water since the last check: a seeded
  // chance of 0-3 crayfish (about one); a block of flood water (creek over its banks) can
  // wash the trap away. The trap holds a handful at most (they fight, some escape).
  function trapCatch(g, c) {
    // Spells already counted are remembered (doneBlock), so a check in the middle of a spell loses nothing.
    var t = P(g).trap, n = 0, from = t.doneBlock != null ? t.doneBlock : Math.ceil(t.setAt / TRAP_BLOCK), to = Math.floor(g.min / TRAP_BLOCK);
    for (var b = from; b < to; b++) {
      var mid = b * TRAP_BLOCK + TRAP_BLOCK / 2, w = World.conditions(c.world, t.zone, mid);
      if (w.creekLevel >= c.sc.creek.floodAt && World.roll(g.seed, "trapwash", b) < 0.3) { t.lost = true; return { n: 0, lost: true }; }
      var r = World.roll(g.seed, "trap", b);
      n += r < 0.1 ? 3 : r < 0.3 ? 2 : r < 0.6 ? 1 : 0;   // about 1 a spell
    }
    t.lastCheck = g.min; t.doneBlock = Math.max(from, to);
    return { n: Math.min(n, TRAP_HOLDS), lost: false };
  }
  // Each low tide since the last check: a seeded chance of 1-2 small fish left in
  // the pool; a low tide in a strong wind can knock part of the wall down (then it
  // stops catching until rebuilt).
  function weirCatch(g, c) {
    var w = P(g).weir, n = 0, broken = false, t0 = Math.floor(w.lastCheck / 30) * 30 + 30, prev = World.tide(c.world, t0 - 30) < 0.3;
    for (var t = t0; t <= g.min; t += 30) {
      var lvl = World.tide(c.world, t), low = lvl < 0.3;
      if (low && prev === false) {
        var wx = World.conditions(c.world, w.zone, t);
        if (wx.windKmh >= 35 && World.roll(g.seed, "weirstorm", t) < 0.25) { broken = true; break; }
        var r = World.roll(g.seed, "weir", t);
        if (r < 0.5) n += r < 0.2 ? 2 : 1;
      }
      prev = low;
    }
    if (broken) w.stages = WEIR_STAGES - 1;
    w.lastCheck = g.min;
    return { n: Math.min(n, WEIR_HOLDS), broken: broken };
  }
  function rawCookable(g, c) { return Object.keys(g.inv).filter(function (k) { return g.inv[k] > 0 && c.G.ITEMS[k] && c.G.ITEMS[k].cooks; })[0] || null; }

  function foodList(c) {
    var order = ["cooked crayfish", "leached acorns", "cattail", "crayfish", "acorns"];
    Object.keys(c.G.ITEMS).forEach(function (k) { if (c.G.ITEMS[k].kcal && order.indexOf(k) < 0) order.unshift(k); });
    return order;
  }

  function carriedWater(g) {
    if (g.bowl && g.bowl.litres > 0 && g.bowl.safe) return g.bowl;
    if (g.bottle && g.bottle.litres > 0) return g.bottle;
    return g.bowl && g.bowl.litres > 0 ? g.bowl : null;
  }

  function scheduleIllness(g, r, kind, chance, onsetFrom, onsetTo, why) {
    var busy = g.pending.some(function (p) { return p.kind === kind; }) || g.body.illnesses.some(function (i) { return i.kind === kind; });
    if (busy || r("ill" + kind) >= chance) return;
    var I = ILLS[kind], onset = g.min + Math.round((onsetFrom + r("onset" + kind) * (onsetTo - onsetFrom)) * 60);
    g.pending.push({ kind: kind, onsetMin: onset, hours: I.hours, waterLH: I.waterLH, kcalLH: I.kcalLH, why: why, text: I.text });
  }
  // Giardia per untreated drink of clear wild water: about 1 in 80 (2026-12-08; was 0.04).
  // Welch 2000 (systematic review): the risk from North American wilderness water is low.
  var GIARDIA_PER_DRINK = 0.012;
  function untreatedWater(g, r, why) {
    g.stats.untreatedDrinks++;
    var muddy = (g.friction || []).some(function (f) { return f.kind === "TREMOR" && g.min >= f.fromMin && g.min < f.fromMin + 12 * 60; });
    scheduleIllness(g, r, "STOMACH ILLNESS", muddy ? 0.12 : 0.06, 12, 48, why);
    scheduleIllness(g, r, "GIARDIA", GIARDIA_PER_DRINK, 7 * 24, 14 * 24, why);
  }

  function injure(g, kind, text) {
    if (g.body.injuries.some(function (i) { return i.kind === kind && !i.healed; })) return "";
    g.body.injuries.push({ kind: kind, atMin: g.min, cleaned: false, healMin: g.min + (kind === "SPRAINED ANKLE" ? 48 : 72) * 60 });
    return " " + text;
  }

  var list = [
    // ---- looking and moving ----
    { id: "look", name: "Look around", verbs: ["look", "look around", "survey", "where am i"], minutes: 0, act: "rest", fixedTime: true,
      run: function (g, c) { return lookText(g, c); } },
    { id: "explore", name: "Explore nearby", verbs: ["explore", "scout", "search the area", "wander"], minutes: 20, act: "walk", gather: true,
      need: function (g, c) {
        var unknown = c.sc.links.filter(function (l) { return (l[0] === g.zone && g.known.indexOf(l[1]) < 0) || (l[1] === g.zone && g.known.indexOf(l[0]) < 0); });
        return unknown.length ? null : "You have found every place you can reach from here.";
      },
      run: function (g, c, arg, r) {
        var unknown = c.sc.links.filter(function (l) { return (l[0] === g.zone && g.known.indexOf(l[1]) < 0) || (l[1] === g.zone && g.known.indexOf(l[0]) < 0); })
          .map(function (l) { return l[0] === g.zone ? l[1] : l[0]; });
        // (What you heard on the way may already have been the last place left, 2026-12-10.)
        if (!unknown.length || r("find") > (c.w.dark ? 0.3 : 0.75)) return "You circle out and back but find nothing new" + (c.w.dark ? " in the dark." : ".");
        var id = unknown[Math.floor(r("pick") * unknown.length)];
        g.known.push(id);
        return "Working outward, you find the " + c.sc.zones[id].name.toLowerCase() + ". You could find your way back to it.";
      } },
    { id: "go", name: "Go to", verbs: ["go", "walk", "head", "travel", "move", "go to"], args: "zone",
      need: function (g, c, to) {
        if (!to) return "Go where?";
        if (!c.sc.zones[to]) return "You don't know a place called that.";
        if (to === g.zone) return "You are already here.";
        if (g.known.indexOf(to) < 0) return "You don't know the way there. Look around or explore first.";
        var tr = World.travel(c.world, g.zone, to, g.min);
        if (tr && tr.blocked === "tide") return A_T(c, "tide_blocked", "The tide is in. The way around the rocks is under water. Wait for low tide.");
        return null;
      },
      travel: function (g, c, to, r) {
        var G = c.G, trip = World.travel(c.world, g.zone, to, g.min, { timeMult: c.e.walkMult });
        var notes = [], tripNo = g.trips++, startMin = g.min;
        for (var i = 0; i < trip.path.length - 1 && !g.over; i++) {
          var leg = World.travel(G.worldOf(g, c.sc), trip.path[i], trip.path[i + 1], g.min, { timeMult: G.effects(g).walkMult });
          if (leg.blocked) { notes.push("The water has come in over the rocks; you turn back."); break; }
          // WALK-OUT (2026-12-10): on rough ground the way can be lost (odds from
          // the light and weather as you set off); you burn an hour or more and
          // end up back where the leg started.
          var lk = World.linkOf(c.sc, trip.path[i], trip.path[i + 1]), lostP = 0;
          if (lk && lk[3] && lk[3].rough) {
            var cw = World.conditions(G.worldOf(g, c.sc), trip.path[i], g.min);
            lostP = 0.2 + 0.35 * (1 - cw.light) + (cw.rain >= 0.3 || cw.snow ? 0.15 : 0) + (lk[3].lost || 0);
          }
          G.advance(g, c.sc, leg.minutes, "walk");
          if (g.over) break;
          if (lostP) {
            if (World.roll(g.seed, "lost", tripNo, i) < lostP) {
              G.advance(g, c.sc, Math.round(90 + 150 * World.roll(g.seed, "lostfor", tripNo, i)), "walk");
              if (g.over) break;
              notes.push(T(c, "lost_way", cw.dark ? "In the dark you lose the line completely. Hours later you stumble back to where you started." : "The way gives out in blowdown and side gullies. After a long time casting about, you are back where you started."));
              break;
            }
          }
          g.zone = trip.path[i + 1];
          // Crossings and wading on the way out soak you to this point.
          if (lk && lk[3] && lk[3].wet && g.body.wetPct < lk[3].wet) { g.body.wetPct = lk[3].wet; notes.push(T(c, "route_wet", "The way crosses the water again and again. You are wet to the thighs.")); }
          if (g.visited.indexOf(g.zone) < 0) g.visited.push(g.zone);
          if (g.known.indexOf(g.zone) < 0) g.known.push(g.zone);
          if (leg.legs[0].wade) { g.body.wetPct = Math.max(g.body.wetPct, 60); notes.push("You wade thigh-deep through cold floodwater."); }
          var L = leg.legs[0];
          if (World.tripRoll(c.world, tripNo, i) < L.injuryChance) {
            notes.push(L.dark ? injure(g, "SPRAINED ANKLE", "Your foot drops into a hole you never saw. Your ankle rolls hard.").trim()
              : injure(g, "CUT HAND", "You catch yourself on a broken branch and it opens your palm.").trim());
          }
          if (g.body.wetPct > 50 && leg.minutes > 20 && !g.body.injuries.some(function (x) { return x.kind === "BLISTERED FEET"; }) && r("blister" + i) < 0.3)
            notes.push(injure(g, "BLISTERED FEET", "Wet socks are rubbing your heels raw.").trim());
        }
        if (g.over) return null;
        if (c.sc.zones[g.zone].exit) { c.G.walkedOut(g, c.sc); return null; }
        return "You reach the " + c.sc.zones[g.zone].name.toLowerCase().replace(/^the /, "") + " (" + (g.min - startMin) + " min" + (trip.darkLegs ? ", in the dark" : "") + ")." + (notes.length ? " " + notes.filter(Boolean).join(" ") : "");
      } },

    // ---- gathering ----
    { id: "gather_wood", name: "Gather firewood", verbs: ["gather wood", "collect wood", "get firewood", "gather firewood", "find wood"], gather: true,
      // In the big woods there is always more, but once the near wood is gone it is a long walk.
      minutes: function (g, c) { return fuelLeft(g, c) > 0 ? 15 : 40; },
      need: function (g, c) { if (!res(c, "fuel")) return "There's no dead wood worth carrying here."; return fuelLeft(g, c) > 0 || res(c, "ridgepole") ? null : "You have already picked up all the dead wood near here."; },
      run: function (g, c) { var far = fuelLeft(g, c) <= 0; g.taken[g.zone] = (g.taken[g.zone] || 0) + 1; gatherTo(g, c, "fuel", 1, "fuel");
        return (far ? "The near wood is long gone. You range out and drag back an armload of dead branches." : "You drag in an armload of dead branches and stack it here.") + (g.damp.fuel > 0.4 ? " It's wet." : ""); } },
    // A log burns for hours on an established fire: the way to get through a night.
    { id: "drag_log", name: "Drag in a log", verbs: ["drag log", "drag in a log", "get a log", "haul log", "haul a log", "big wood", "get logs", "drag a log", "log"], gather: true,
      minutes: function (g, c) { return fuelLeft(g, c) >= 2 ? 45 : 75; },
      need: function (g, c) { if (!res(c, "ridgepole") && !(res(c, "fuel") >= 20)) return T(c, "no_logs", "There's no dead wood here big enough to be worth dragging."); return null; },
      run: function (g, c) { var far = fuelLeft(g, c) < 2; g.taken[g.zone] = (g.taken[g.zone] || 0) + 2; gatherTo(g, c, "log", 1, "fuel");
        return T(c, "drag_log", far ? "You range a long way and drag back a dead limb as thick as your leg, breaking it to length over a rock." : "You drag a fallen limb as thick as your leg back and break it to length. On a good fire it will burn for hours.") + (g.damp.fuel > 0.4 ? " It's wet." : ""); } },
    { id: "gather_kindling", name: "Gather kindling", verbs: ["gather kindling", "collect kindling", "get sticks", "small sticks"], minutes: 15, gather: true,
      need: function (g, c) { return res(c, "kindling") ? full(c, g, 1) : "Nothing here makes good kindling."; },
      run: function (g, c) { gatherTo(g, c, "kindling", 1, "kindling"); return "You snap a bundle of pencil-thin dead twigs from low branches." + (g.damp.kindling > 0.4 ? " They're damp." : ""); } },
    { id: "gather_tinder", name: "Gather tinder", verbs: ["gather tinder", "collect tinder", "get tinder", "find tinder"], minutes: 15, gather: true,
      need: function (g, c) { if (!res(c, "tinder")) return "Nothing here would catch a spark."; if (c.w.flooded) return "The cattails stand in floodwater."; return full(c, g, 0.2); },
      run: function (g, c) { var k = res(c, "tinder"); gatherTo(g, c, k, 1, "tinder"); return "You gather a " + c.G.ITEMS[k].name + "." + (g.damp.tinder > 0.4 ? " It's damp." : ""); } },
    { id: "gather_leaves", name: "Gather leaves", verbs: ["gather leaves", "collect leaves", "rake leaves", "get leaves"], minutes: 15, gather: true,
      need: function (g, c) { return res(c, "leaves") ? null : "There's no leaf litter here."; },
      run: function (g, c) { c.G.pile(g, g.zone).leaves += 2; return T(c, "gather_leaves", "You scoop two armfuls of leaves onto a pile."); } },
    { id: "gather_boughs", name: "Cut pine boughs", verbs: ["gather boughs", "cut boughs", "get branches", "pine boughs"], minutes: 20, gather: true,
      need: function (g, c) { return res(c, "boughs") ? null : T(c, "no_boughs", "There are no pines here."); },
      run: function (g, c) { c.G.pile(g, g.zone).boughs += 2; return T(c, "gather_boughs", "You twist off two armfuls of green pine boughs. Your hands are sticky with sap."); } },
    { id: "gather_pitch", name: "Collect pine pitch", verbs: ["collect pitch", "get pitch", "pine pitch", "resin", "sap"], minutes: 20, gather: true,
      need: function (g, c) { return res(c, "pitch") ? null : T(c, "no_boughs", "There are no pines here."); },
      run: function (g, c) { c.G.add(g, "pitch"); return T(c, "gather_pitch", "You pry a lump of hardened pitch from a wound in a pine trunk. It will burn hot."); } },
    { id: "gather_stones", name: "Collect flat stones", verbs: ["collect stones", "get stones", "gather rocks", "rocks", "stones"], minutes: 10,
      need: function (g, c) { return res(c, "stones") ? full(c, g, 2) : "There are no loose stones here."; },
      run: function (g, c) { c.G.add(g, "stones", 2); return T(c, "gather_stones", "You pick two flat stones from the creek bed."); } },
    { id: "gather_chert", name: "Look for chert", verbs: ["find chert", "look for chert", "flint", "chert"], minutes: 15,
      need: function (g, c) { return res(c, "chert") ? null : "There's no chert here."; },
      run: function (g, c, a, r) { if (r() < 0.25) return "You turn over cobbles but find only soft, crumbly rock."; c.G.add(g, "chert"); return "You find a fist-sized piece of grey chert with a glassy break."; } },
    { id: "gather_acorns", name: "Collect acorns", verbs: ["collect acorns", "gather acorns", "acorns", "nuts"], minutes: 30, gather: true,
      need: function (g, c) { return res(c, "acorns") ? null : "There are no oaks here."; },
      run: function (g, c, a, r) { var n = r() < 0.3 ? 1 : 2; c.G.add(g, "acorns", n); return "You pick " + plural(n, "handful", "handfuls") + " of acorns from the leaf litter, throwing out the ones with holes."; } },
    { id: "catch_crayfish", name: "Catch crayfish", verbs: ["catch crayfish", "crayfish", "crawdads", "fish"], minutes: 45, gather: true,
      need: function (g, c) { if (!res(c, "crayfish")) return "There's no water with crayfish here."; if (c.w.creekHigh) return "The creek is high and brown. You can't see the bottom."; return null; },
      run: function (g, c, a, r) {
        g.body.wetPct = Math.min(100, g.body.wetPct + 20);
        var n = Math.floor(r() * (c.w.dark ? 2 : 5));
        if (n) c.G.add(g, "crayfish", n);
        return (n ? "You turn stones and pin " + plural(n, "crayfish", "crayfish") + "." : "The crayfish shoot backward under the stones every time.") + " Your hands and sleeves are soaked and aching.";
      } },
    { id: "dig_cattail", name: "Dig cattail roots", verbs: ["dig cattail", "cattail roots", "dig roots", "cattails"], minutes: 45,
      need: function (g, c) { if (!res(c, "cattail")) return "There are no cattails here."; if (c.w.flooded) return "The cattails stand in floodwater."; return null; },
      run: function (g, c) { g.body.wetPct = Math.min(100, g.body.wetPct + 30); c.G.add(g, "cattail"); return "Up to your elbows in cold mud, you pull a bundle of starchy cattail roots."; } },
    { id: "take", name: "Pick up", verbs: ["take", "pick up", "carry", "grab"], args: "item", minutes: 2, fixedTime: true, hidden: true,
      need: function (g, c, item) { item = item || "fuel"; var p = c.G.pile(g, g.zone); if (!p[item]) return "There's nothing like that piled here."; return full(c, g, c.G.ITEMS[item].weight); },
      run: function (g, c, item) { item = item || "fuel"; c.G.pile(g, g.zone)[item] -= 1; c.G.add(g, item); return "You pick up an " + c.G.ITEMS[item].name + "."; } },
    { id: "drop", name: "Put down", verbs: ["drop", "put down", "set down", "stack"], args: "item", minutes: 1, fixedTime: true, hidden: true,
      need: function (g, c, item) { item = item || "fuel"; return c.G.has(g, item) ? null : "You aren't carrying that."; },
      run: function (g, c, item) { item = item || "fuel"; c.G.add(g, item, -1); if (c.G.ITEMS[item].bulky) c.G.pile(g, g.zone)[item] += 1; else { var p = c.G.pile(g, g.zone); p[item] = (p[item] || 0) + 1; }
        if (item === "blanket") g.wrapped = false; return "You put down the " + c.G.ITEMS[item].name + "."; } },

    // ---- water and food ----
    { id: "drink", name: "Drink water", verbs: ["drink", "drink water", "drink from creek", "water", "drink from stream", "drink from lake"], minutes: 10, act: "rest",
      need: function (g, c) {
        if (res(c, "water")) return res(c, "salty") && c.world && World.tide && World.tide(c.world, g.min) > 0.75 ? T(c, "salty", "At high tide the water here is salty.") : null;
        return carriedWater(g) ? null : "There's no water here.";
      },
      run: function (g, c, a, r) {
        if (!res(c, "water")) {
          var cont = carriedWater(g), l = Math.min(cont.litres, Math.max(0.2, g.body.waterShortL)); g.body = Body.drink(g.body, l); cont.litres -= l;
          g.stats.drinks++;
          if (!cont.safe) untreatedWater(g, r, "water");
          return "You drink " + l.toFixed(1) + " L from the " + (cont === g.bottle ? "bottle" : "bowl") + (cont.safe ? "." : ".");
        }
        var drunk = Math.min(1.5, g.body.waterShortL);
        g.body = Body.drink(g.body, drunk);
        g.stats.drinks++;
        untreatedWater(g, r, "creek water");
        return drunk > 0.2 ? T(c, "drink", "You lie on the bank and drink until your stomach is tight. The water is so cold it hurts your teeth.") : "You aren't thirsty, but you drink a little anyway.";
      } },
    { id: "eat", name: "Eat", verbs: ["eat", "eat food", "have food"], args: "item", minutes: 10, act: "rest",
      need: function (g, c, item) {
        var food = item || foodList(c).filter(function (k) { return c.G.has(g, k); })[0];
        return food && c.G.ITEMS[food] && c.G.ITEMS[food].kcal && c.G.has(g, food) ? null : "You have nothing to eat.";
      },
      run: function (g, c, item, r) {
        var food = item || foodList(c).filter(function (k) { return c.G.has(g, k); })[0];
        var IT = c.G.ITEMS[food];
        var n = IT.eatAll ? g.inv[food] : 1;
        c.G.add(g, food, -n);
        g.body = Body.eat(g.body, c.G.ITEMS[food].kcal * n);
        g.stats.kcalEaten += c.G.ITEMS[food].kcal * n;
        if (food === "crayfish") { g.stats.rawCrayfish = true; scheduleIllness(g, r, "STOMACH ILLNESS", 0.2, 6, 24, "raw crayfish"); return "You crack the raw crayfish and eat the tails. There isn't much to them."; }
        if (food === "acorns") { g.body.waterShortL += 0.1; return "Raw acorns: so bitter your mouth puckers dry. You get them down."; }
        if (IT.risk) IT.risk.forEach(function (k) { if (k.kind === "PSP") { if (r("psp") < k.chance) g.pending.push({ kind: "SHELLFISH POISONING", onsetMin: g.min + 45, hours: 12, waterLH: 0.05, kcalLH: 0, why: food, text: "Your lips and fingertips prickle, then go numb. The numbness is spreading into your face. It was the shellfish.", psp: true }); } else scheduleIllness(g, r, k.kind, k.chance, k.from, k.to, food); });
        if (IT.eatText) return IT.eatText;
        return "You eat the " + c.G.ITEMS[food].name.replace(/^(handful|bundle) of /, "") + ".";
      } },

    // ---- crafting ----
    { id: "make_flake", name: "Knap a stone flake", verbs: ["knap", "make flake", "make knife", "sharp stone", "knap chert", "make a blade"], minutes: 20, fine: true,
      need: function (g, c) { if (!c.G.has(g, "chert")) return "You need a piece of chert to knap."; return c.G.has(g, "stones") || res(c, "stones") ? null : "You need a hammer stone."; },
      run: function (g, c, a, r) {
        var extra = r("cut") < 0.15 ? injure(g, "CUT HAND", "A sliver of chert opens the side of your thumb.") : "";
        if (r() < 0.3 + c.e.fumble) { c.G.add(g, "chert", -1); return "The chert shatters into useless chips." + extra; }
        c.G.add(g, "flake"); return "A long, sharp flake comes off clean. It will cut wood." + extra;
      } },
    { id: "make_cord", name: "Make bark cord", verbs: ["make cord", "make rope", "twist cord", "bark cord", "cordage"], minutes: 40, fine: true,
      need: function (g, c) { return res(c, "bark") || c.G.has(g, "inner bark") ? null : "You need inner bark: strip it from dead trees in the woods, or carry some with you."; },
      run: function (g, c, a, r) { if (!res(c, "bark")) c.G.add(g, "inner bark", -1); if (r() < 0.2 + c.e.fumble) return "The fibres keep breaking. You end up with a tangle."; c.G.add(g, "cord"); return "You strip and twist inner bark into an arm's length of cord."; } },
    { id: "make_drill", name: "Make a fire drill", verbs: ["make drill", "make fire drill", "fire drill", "hand drill", "carve drill"], minutes: 45, fine: true,
      need: function (g, c) {
        if (c.G.has(g, "drill")) return "You already have a fire drill.";
        if (!c.G.has(g, "flake")) return "You need something sharp to shape the wood and cut the notch.";
        return res(c, "softwood") || res(c, "stalks") || res(c, "fuel") || c.G.near(g, "fuel") ? null : "You need dry dead wood: there's none here, and you aren't carrying any.";
      },
      run: function (g, c) {
        g.flags.drillQ = res(c, "softwood") ? 1.0 : res(c, "stalks") ? 0.9 : 0.75;
        c.G.add(g, "drill");
        return "You shape a straight spindle and a flat hearth board, cut a socket and a notch with the flake." + (g.flags.drillQ < 0.8 ? " The wood is harder than you'd like." : "");
      } },
    { id: "make_bow", name: "Make a bow for the drill", verbs: ["make bow", "bow drill", "make a bow"], minutes: 20, fine: true,
      need: function (g, c) {
        if (c.G.has(g, "bow")) return "You already have a bow.";
        if (!c.G.has(g, "drill")) return "You need a fire drill first.";
        return ["cord", "drawstring", "shoelaces"].some(function (k) { return c.G.has(g, k); }) ? null : "You need cord for the bow.";
      },
      run: function (g, c) {
        var used = ["cord", "drawstring", "shoelaces"].filter(function (k) { return c.G.has(g, k); })[0];
        c.G.add(g, used, -1); c.G.add(g, "bow");
        return "You string a curved stick with your " + c.G.ITEMS[used].name + ". The spindle spins much faster with a bow.";
      } },
    { id: "prepare_tinder", name: "Prepare a tinder bundle", verbs: ["prepare tinder", "make tinder", "tinder bundle", "make a nest"], minutes: 15, fine: true,
      need: function (g) { return tinderKinds().some(function (k) { return (g.inv[k] || 0) > 0; }) ? null : "You have no tinder to work."; },
      run: function (g, c) {
        var k = tinderKinds().sort(function (a, b) { return c.G.ITEMS[b].tinder - c.G.ITEMS[a].tinder; }).filter(function (t) { return (g.inv[t] || 0) > 0; })[0];
        c.G.add(g, k, -1); g.bundles.push(c.G.ITEMS[k].tinder);
        return "You rub and fluff the " + k + " into a loose bird's nest, finest fibres in the middle.";
      } },
    { id: "burn_bowl", name: "Burn out a bowl", verbs: ["burn bowl", "make bowl", "make container", "burn a bowl"], minutes: 240, fine: true,
      need: function (g, c) { if (c.G.has(g, "bowl")) return "You already have a bowl."; if (!c.G.fireBurning(g)) return "You need a burning fire for coals."; return c.G.near(g, "fuel") ? null : "You need a chunk of wood to burn out."; },
      run: function (g, c) { c.G.useNear(g, "fuel", 1); c.G.add(g, "bowl"); g.bowl = { litres: 0, safe: false };
        return "Hours of laying coals on a chunk of wood and scraping out the char leave you with a crude bowl. It holds about a litre."; } },

    // ---- fire ----
    { id: "light_fire", name: "Try to start a fire", verbs: ["start fire", "make fire", "light fire", "light a fire", "build fire", "start a fire", "make a fire", "use drill"], fine: true,
      minutes: function (g, c) { return c.G.has(g, "bow") ? 15 : 20; },
      need: function (g, c) {
        if (c.G.fireBurning(g)) return "There's already a fire here.";
        if (c.G.fireAt(g, g.zone) === "embers") return null;
        if (!c.G.has(g, "drill") && !(g.lighter && g.lighter.uses > 0)) return g.lighter ? "The lighter is out of fuel. You need a fire drill: a sharp stone edge and dry soft wood." : "You have no way to make fire yet. A fire drill needs a sharp stone edge and dry soft wood.";
        if (!g.bundles.length) return "You need a prepared tinder bundle.";
        if (!c.G.has(g, "kindling")) return "You need kindling to feed the first flame.";
        return null;
      },
      run: function (g, c, a, r) {
        var G = c.G;
        if (G.fireAt(g, g.zone) === "embers") return feed(g, c, "You blow the coals back to life with kindling.");
        var method = g.lighter && g.lighter.uses > 0 ? "lighter" : G.has(g, "bow") ? "bow" : "hand", p = fireChance(g, c, method);
        if (method === "lighter") { g.lighter.uses--; } else g.body.kcalDeficit += 80;
        if (method === "hand") { g.blisters++; }
        if (g.practice[method] != null) g.practice[method]++;
        var extra = method === "hand" && g.blisters === 3 ? " Your palms are blistered from the spindle." : "";
        if (r() >= p) {
          var why = method === "lighter" ? (g.lighter.wet ? "The lighter's wheel is wet. It sparks but won't catch." : g.damp.tinder > 0.4 ? "The flame licks the damp tinder and dies." : "The wind snuffs the flame before the tinder takes.") + " (" + g.lighter.uses + " lights left.)"
            : g.damp.tinder > 0.4 ? "The tinder is too damp; the coal dies in it." : c.w.windKmh > 20 ? "The wind scatters the coal before it catches." : method === "hand" ? "Smoke, a black powder, but no coal. Your arms are burning." : "Smoke and a small coal, but it goes out in the tinder.";
          return why + extra;
        }
        var q = g.bundles.indexOf(Math.max.apply(null, g.bundles)); g.bundles.splice(q, 1);
        G.add(g, "kindling", -1);
        g.fires[g.zone] = { fuelMin: 15, emberMin: 0, banked: false, lit: g.min };
        g.flags.firstFire = g.flags.firstFire != null ? g.flags.firstFire : g.min;
        return feed(g, c, (method === "lighter" ? "The tinder catches from the lighter. You build it up with kindling." + " (" + g.lighter.uses + " lights left.)" : "A coal glows in the notch. You fold it into the tinder and blow until it bursts into flame, then build it up with kindling.") + extra);
      } },
    { id: "feed_fire", name: "Feed the fire", verbs: ["feed fire", "add wood", "stoke fire", "tend fire", "put wood on"], minutes: 5, act: "rest",
      need: function (g, c) { if (c.G.fireAt(g, g.zone) === "none") return "There's no fire here."; return c.G.near(g, "fuel") || c.G.near(g, "log") || c.G.has(g, "kindling") ? null : "You have no firewood here."; },
      run: function (g, c) { return feed(g, c, ""); } },
    { id: "bank_fire", name: "Bank the fire for the night", verbs: ["bank fire", "bank the fire", "keep fire overnight"], minutes: 10, act: "rest",
      need: function (g, c) { if (!c.G.fireBurning(g)) return "There's no fire burning here."; return c.G.near(g, "log") || c.G.near(g, "fuel") >= 2 ? null : "You need a log or two armloads of wood to bank it."; },
      run: function (g, c) { var f = g.fires[g.zone], G = c.G;
        if (G.near(g, "log")) { G.useNear(g, "log", 1); f.fuelMin += G.FIRE.LOG_MIN; } else { G.useNear(g, "fuel", 2); f.fuelMin += 2 * G.FIRE.ARMLOAD_MIN; }
        f.banked = true;
        return "You lay big wood on the coals and cover the fire with ash. It will burn slow and low for hours."; } },
    { id: "boil_water", name: "Boil water with hot stones", verbs: ["boil water", "purify water", "heat water", "boil"], minutes: 45, act: "work",
      need: function (g, c) { if (!g.bowl) return "You have nothing to boil water in."; if (!g.bowl.litres) return "The bowl is empty."; if (!c.G.fireBurning(g)) return "You need a burning fire to heat stones."; return c.G.has(g, "stones", 2) ? null : "You need two stones to heat."; },
      run: function (g, c) {
        // CDC: a rolling boil for 1 minute; 3 minutes above 6,500 ft (sc.say.boil_time).
        var hold = "keep feeding in hot stones to hold it at a rolling boil for " + T(c, "boil_time", "a full minute");
        g.bowl.safe = true;
        if (g.bottle && !g.bottle.litres) { g.bottle.litres = Math.min(g.bottle.cap || 1, g.bowl.litres); g.bottle.safe = true; g.bowl.litres -= g.bottle.litres; return "You drop fire-hot stones into the bowl until the water rolls, " + hold + ", then let it cool and pour it into the bottle. It's safe to drink."; }
        return "You drop fire-hot stones into the bowl, one after another, until the water rolls, and " + hold + ". It's safe to drink.";
      } },
    { id: "fill_bowl", name: "Fill your water container", verbs: ["fill bowl", "fill bottle", "get water", "collect water", "carry water", "fill"], minutes: 5,
      need: function (g, c) { if (!g.bowl && !g.bottle) return "You have nothing to carry water in."; return res(c, "water") ? null : "There's no water here."; },
      run: function (g) { var n = []; if (g.bottle) { g.bottle.litres = g.bottle.cap || 1; g.bottle.safe = false; n.push("bottle"); } if (g.bowl) { g.bowl.litres = 1; g.bowl.safe = false; n.push("bowl"); } return "You fill the " + n.join(" and the ") + "."; } },
    { id: "cook", name: "Cook food", verbs: ["cook", "cook food", "roast", "cook crayfish"], minutes: 20, act: "rest",
      need: function (g, c) { if (!c.G.fireBurning(g)) return "You need a fire to cook on."; return c.G.has(g, "crayfish") || rawCookable(g, c) || (c.G.has(g, "acorns") && g.bowl && g.bowl.litres) ? null : "You have nothing to cook."; },
      run: function (g, c) {
        var raw = rawCookable(g, c);
        if (raw) { var k = g.inv[raw]; c.G.add(g, raw, -k); c.G.add(g, c.G.ITEMS[raw].cooks, k); return c.G.ITEMS[raw].cookText || "You cook them at the edge of the coals."; }
        if (c.G.has(g, "crayfish")) { var n = g.inv.crayfish; c.G.add(g, "crayfish", -n); c.G.add(g, "cooked crayfish", n); return "You roast the crayfish on a flat stone at the edge of the coals until they turn red."; }
        var a = g.inv.acorns; c.G.add(g, "acorns", -a); c.G.add(g, "leached acorns", a); g.bowl.litres = 0;
        return "You crack the acorns and boil the meats with hot stones, pouring off the brown water. The bitterness fades.";
      } },

    // ---- shelter ----
    { id: "make_bed", name: "Make a bed of leaves", verbs: ["make bed", "leaf bed", "bed of leaves", "insulate ground", "make a bed"], minutes: 30,
      need: function (g, c) { if ((g.beds[g.zone] || 0) >= 0.8) return "Your bed here is as thick as it will get."; return res(c, "leaves") || c.G.near(g, "leaves") >= 3 || c.G.near(g, "boughs") >= 2 ? null : "There's nothing here to make a bed from."; },
      run: function (g, c) {
        var boughs = c.G.near(g, "boughs") >= 2;
        if (boughs) c.G.useNear(g, "boughs", 2); else if (!res(c, "leaves")) c.G.useNear(g, "leaves", 3);
        g.beds[g.zone] = Math.min(0.8, (g.beds[g.zone] || 0) + (boughs ? 0.5 : 0.4));
        return "You heap " + (boughs ? T(c, "boughs_word", "pine boughs") : T(c, "leaves_word", "leaves")) + " into a bed a hand's width thick. It will keep the cold ground off you.";
      } },
    { id: "build_hut", name: "Build a debris hut", verbs: ["build hut", "debris hut", "build shelter", "make shelter", "leaf hut", "build a shelter"], minutes: 150,
      need: function (g, c) {
        if (g.shelters[g.zone]) return "You already have a shelter here.";
        if (!res(c, "ridgepole") && !(g.zone === "clearing") && c.G.near(g, "fuel") < 2) return "You need a ridgepole and ribs: long dead branches grow in wooded places, or bring two armloads of dead wood here.";
        if (c.w.flooded) return "The ground here is under water.";
        return res(c, "leaves") || c.G.near(g, "leaves") >= 10 ? null : T(c, "need_leaves", "You need a lot of leaves: there are none here.");
      },
      run: function (g, c) {
        var s = c.sc.shelters.debris;
        g.shelters[g.zone] = { type: "debris", name: s.name, clo: s.clo, wind: s.wind, rain: s.rain, bed: s.bed };
        if (g.flags.shelterAt == null) g.flags.shelterAt = g.min;
        if (!res(c, "leaves")) c.G.useNear(g, "leaves", 10);
        if (!res(c, "ridgepole") && g.zone !== "clearing") c.G.useNear(g, "fuel", 2);
        return T(c, "build_hut", "You prop a ridgepole on a stump, lean ribs of dead branches along both sides and heap leaves over it all, arm-deep. It's barely bigger than you, which is the point.");
      } },
    { id: "build_leanto", name: "Build a lean-to", verbs: ["build lean-to", "lean-to", "leanto", "lean to", "build a lean-to"], minutes: 90,
      need: function (g, c) {
        if (g.shelters[g.zone]) return "You already have a shelter here.";
        if (c.w.flooded) return "The ground here is under water.";
        return res(c, "boughs") || c.G.near(g, "boughs") >= 4 ? null : T(c, "need_boughs", "You need pine boughs: four armfuls here.");
      },
      run: function (g, c) {
        var s = c.sc.shelters.leanto;
        g.shelters[g.zone] = { type: "leanto", name: s.name, clo: s.clo, wind: s.wind, rain: s.rain, bed: s.bed };
        if (g.flags.shelterAt == null) g.flags.shelterAt = g.min;
        if (!res(c, "boughs")) c.G.useNear(g, "boughs", 4);
        return T(c, "build_leanto", "You lash a crosspole between two trees and lean a roof of pine boughs against it. With a fire in front, it will throw the heat back at you.");
      } },
    { id: "improve_hut", name: "Thicken the shelter", verbs: ["improve shelter", "add leaves", "thicken shelter", "improve hut"], minutes: 45,
      need: function (g, c) { var s = g.shelters[g.zone]; if (!s) return "You have no shelter here."; if (s.clo >= (s.type === "debris" ? 3.0 : 0.6)) return "Another layer won't make much difference."; return res(c, "leaves") || res(c, "boughs") ? null : "There's nothing here to add to it."; },
      run: function (g) { var s = g.shelters[g.zone]; s.clo = Math.round((s.clo + (s.type === "debris" ? 0.5 : 0.15)) * 100) / 100; s.rain = Math.min(0.95, s.rain + 0.02);
        return "You pile on another thick layer and weigh it down with branches."; } },

    // ---- body ----
    { id: "wrap", name: "Wrap up in the blanket", verbs: ["wrap", "wrap blanket", "wear blanket", "use blanket", "wrap up", "put on blanket", "blanket"], minutes: 1, fixedTime: true,
      need: function (g, c) { if (!c.G.has(g, "blanket")) return "You don't have the blanket."; return g.wrapped ? "You are already wrapped in it." : null; },
      run: function (g, c) { g.wrapped = true; return "You wrap the " + c.G.ITEMS.blanket.name + " around your shoulders."; } },
    { id: "unwrap", name: "Take off the blanket", verbs: ["unwrap", "take off blanket", "remove blanket"], minutes: 1, fixedTime: true, hidden: true,
      need: function (g) { return g.wrapped ? null : "You aren't wrapped in it."; },
      run: function (g) { g.wrapped = false; return "You fold the blanket over your arm."; } },
    { id: "rest", name: "Rest", verbs: ["rest", "sit", "sit down", "take a break"], args: "minutes", act: "rest", inShelter: true, fixedTime: true,
      minutes: function (g, c, m) { return clamp(+m || 30, 5, 240); },
      run: function (g, c) { return c.G.shelterHere(g, c.sc) ? "You rest in the shelter." : "You sit and rest."; } },
    // One piece of a WAIT (session.js wait): time passing, nothing said. Hidden: WAIT is its own menu slot.
    { id: "wait", name: "Wait", verbs: ["wait", "let the hours pass", "pass time", "pass the time"], args: "minutes", act: "rest", inShelter: true, fixedTime: true, hidden: true,
      minutes: function (g, c, m) { return clamp(+m || 30, 1, 60); },
      run: function () { return null; } },
    { id: "sleep", name: "Sleep", verbs: ["sleep", "go to sleep", "lie down", "nap", "get some sleep"], args: "hours", act: "sleep", inShelter: true, fixedTime: true,
      minutes: function (g, c, h) {
        if (+h) return clamp(+h * 60, 30, 720);
        var toDawn = c.w.dark ? require_clock().minutesUntil(c.sc, g.min, c.sc.sunrise) + 30 : 120;
        return clamp(toDawn, 30, 840);
      },
      run: function (g, c) {
        var d = Body.describe(g.body);
        return d.temp === "OK" ? "You sleep, and wake stiff but rested." : d.temp === "COLD" ? "You sleep in fits, waking cold." : "You barely sleep. The cold wakes you again and again.";
      } },
    { id: "dry_by_fire", name: "Dry off by the fire", verbs: ["dry clothes", "dry off", "warm up", "warm by fire", "dry by fire"], minutes: 60, act: "rest", fixedTime: true,
      need: function (g, c) { return c.G.fireBurning(g) ? null : "You need a fire."; },
      run: function (g, c) { return g.body.wetPct > 20 ? T(c, "dry_by_fire", "You turn slowly in front of the fire. Steam lifts off your jeans.") : "You sit close to the fire, warm through for the first time in a while."; } },
    { id: "treat_cut", name: "Clean the cut", verbs: ["treat cut", "clean cut", "wash wound", "clean wound", "bandage", "soak cut", "soak hand", "hot soak"], minutes: 10,
      need: function (g, c) {
        var bad = g.body.injuries.filter(function (i) { return i.kind === "INFECTED CUT"; })[0];
        if (bad) {
          var last = (bad.soaks || []).slice(-1)[0];
          if (last != null && g.min - last < c.G.INFECT.SOAK_GAP_H * 60) return "You soaked it a short while ago. Give it a couple of hours between soaks.";
          return g.bowl && g.bowl.litres && c.G.fireBurning(g) && c.G.has(g, "stones", 2) ? null : "The cut is infected. You need hot water: a bowl of water, a fire and stones to heat it.";
        }
        var cut = g.body.injuries.filter(function (i) { return i.kind === "CUT HAND" && !i.cleaned && !i.healed; })[0];
        if (!cut) return "You have no cut that needs cleaning.";
        return res(c, "water") || (g.bowl && g.bowl.litres) ? null : "You need water to wash it.";
      },
      run: function (g, c) {
        var bad = g.body.injuries.filter(function (i) { return i.kind === "INFECTED CUT"; })[0];
        if (bad) {
          var I = c.G.INFECT, soak = "You soak the hand in water as hot as you can stand, again and again, and press the wound until it drains.";
          if (bad.spread) {
            var add = Math.min(I.DELAY_H, I.DELAY_MAX_H - (bad.delayedH || 0));
            bad.deathAt += add * 60; bad.delayedH = (bad.delayedH || 0) + add;
            (bad.soaks = bad.soaks || []).push(g.min);
            return soak + " The throbbing eases a little, but the red streaks are still there and the fever doesn't break.";
          }
          bad.soaks = (bad.soaks || []).filter(function (m) { return g.min - m < I.SOAK_WINDOW_H * 60; });
          bad.soaks.push(g.min);
          bad.spreadAt = Math.max(bad.spreadAt || 0, g.min + I.HOLD_H * 60);
          if (bad.soaks.length >= I.SOAKS) {
            bad.kind = "CUT HAND"; bad.cleaned = true; bad.healMin = g.min + 96 * 60; bad.deathAt = null; bad.spread = false; bad.soaks = [];
            return soak + " The swelling has gone down and the heat has gone out of it. The cut looks clean now.";
          }
          return soak + (bad.soaks.length === 1 ? " The throbbing eases for now. One soak won't clear it: it needs more, a couple of hours apart." : " The swelling is going down. Another soak in a couple of hours should clear it.");
        }
        g.body.injuries.forEach(function (i) { if (i.kind === "CUT HAND") i.cleaned = true; });
        return "You wash the cut until it runs clean and press it closed.";
      } },

    // ---- multi-day projects (owner, 2026-12-10: "build the multi-day projects") ----
    // Time now, payoff later. All catches are seeded by the hour block or the low
    // tide they happen in (never by when you look), so checking early or late
    // changes nothing but how much is waiting.
    // CRAYFISH TRAP (TREELINE): a funnel basket of thin sticks lashed with cord,
    // set in the creek; crayfish walk in and seldom find the way out. Unbaited it
    // catches little, but it works while you sleep.
    { id: "build_trap", name: "Weave a crayfish trap", verbs: ["build trap", "make trap", "crayfish trap", "weave trap", "set trap", "fish trap"], minutes: 90, fine: true, scenarioOnly: "treeline",
      need: function (g, c) {
        var t = P(g).trap;
        if (t && !t.lost) return "Your trap is already set in the " + c.sc.zones[t.zone].name.toLowerCase() + ".";
        if (!res(c, "crayfish")) return "A trap needs running water with crayfish in it.";
        if (c.w.creekHigh) return "The creek is high and brown. It would carry a trap away.";
        if (!c.G.has(g, "kindling")) return "You need a bundle of thin, springy sticks.";
        return ["cord", "drawstring", "shoelaces"].some(function (k) { return c.G.has(g, k); }) ? null : "You need cord to lash it.";
      },
      run: function (g, c) {
        var used = ["cord", "drawstring", "shoelaces"].filter(function (k) { return c.G.has(g, k); })[0];
        c.G.add(g, used, -1); c.G.add(g, "kindling", -1);
        P(g).trap = { zone: g.zone, setAt: g.min, lastCheck: g.min, lost: false };
        return "You lash thin sticks into a long basket with a funnel mouth, using your " + c.G.ITEMS[used].name + ", and weigh it down with stones in a slow run of the creek, mouth downstream. Crayfish walk in; few find the way out. Check it in half a day or so.";
      } },
    { id: "check_trap", name: "Check the crayfish trap", verbs: ["check trap", "empty trap", "check the trap", "lift trap"], minutes: 20, scenarioOnly: "treeline",
      need: function (g, c) { var t = P(g).trap; if (!t) return "You haven't set a trap."; if (t.lost) return "The trap is gone."; return t.zone === g.zone ? null : "Your trap is in the " + (c.sc.zones[t.zone] ? c.sc.zones[t.zone].name.toLowerCase() : "creek") + "."; },
      run: function (g, c) {
        g.body.wetPct = Math.min(100, g.body.wetPct + 10);
        var out = trapCatch(g, c);
        if (out.lost) return "Where the trap was there is only scoured gravel. The high water took it.";
        if (out.n) { c.G.add(g, "crayfish", out.n); P(g).caught = (P(g).caught || 0) + out.n; }
        return (out.n ? "You lift the trap, streaming. " + plural(out.n, "crayfish is", "crayfish are") + " clicking inside. You tip them out and set it again." : "The trap is empty. You reset it and weigh it down again.") + " Cook them before you eat them.";
      } },
    // STONE FISH TRAP (WRACK LINE): a low curved wall of stones on the rocks at the
    // point; as the tide drops, fish are left in the pool behind it. Built over
    // several low tides; a storm surge can knock part of it down.
    { id: "build_weir", name: "Build a stone fish trap", verbs: ["build weir", "fish weir", "stone trap", "build fish trap", "fish trap", "build trap"], minutes: 60, scenarioOnly: "wrackline",
      need: function (g, c) {
        var w = P(g).weir;
        if (!c.zone.tidal || !res(c, "stones")) return "A fish trap goes on the rocks the tide covers and uncovers.";
        if (w.stages >= WEIR_STAGES) return "The wall is finished. Check it at low tide.";
        return World.tide(c.world, g.min) > 0.4 ? A_T(c, "weir_tide", "The tide is over the rocks. Wait for low water.") : null;
      },
      run: function (g, c) {
        var w = P(g).weir; w.stages++; w.zone = g.zone;
        if (w.stages >= WEIR_STAGES) { w.lastCheck = g.min; return "You set the last stones. A low curved wall now closes off a pool on the rocks: when the tide drops, whatever is inside stays inside."; }
        return "You roll and stack stones into a low curved wall across a gully in the rocks, working fast between the waves. (" + w.stages + " of " + WEIR_STAGES + " done.)";
      } },
    { id: "check_weir", name: "Check the fish trap", verbs: ["check weir", "check fish trap", "check trap", "empty trap"], minutes: 30, scenarioOnly: "wrackline",
      need: function (g, c) {
        var w = P(g).weir;
        if (w.stages < WEIR_STAGES) return "The stone fish trap isn't finished.";
        if (w.zone !== g.zone) return "Your fish trap is on the rocks at the point.";
        return World.tide(c.world, g.min) > 0.4 ? "The tide is over the trap. Wait for low water." : null;
      },
      run: function (g, c) {
        g.body.wetPct = Math.min(100, g.body.wetPct + 15);
        var out = weirCatch(g, c);
        if (out.n) { c.G.add(g, "small fish", out.n); P(g).caught = (P(g).caught || 0) + out.n; }
        var t = out.n ? "Behind the wall, " + plural(out.n, "small fish darts", "small fish dart") + " in the pool. You corner them against the stones and grab them." : "The pool behind the wall is empty this time.";
        if (out.broken) t += " The surf has knocked part of the wall down; it needs rebuilding before it will hold fish again.";
        return t + (out.n ? " Cook fish before you eat it." : "");
      } },
    // WINDBREAK WALL (HIGH BASIN): dry-stone courses on the windward side of your
    // spot. Wind strips heat from you far faster than still air; behind a
    // chest-high wall most of it goes over you.
    { id: "build_wall", name: "Build a windbreak wall", verbs: ["build wall", "windbreak", "wind wall", "stack rocks", "rock wall", "build windbreak"], minutes: 60, scenarioOnly: "highbasin",
      need: function (g, c) {
        if (!res(c, "stones")) return "There's no loose rock here to build with.";
        return (P(g).walls[g.zone] || 0) >= WALL_COURSES ? "The wall here is as high as you can build it." : null;
      },
      run: function (g, c) {
        var n = P(g).walls[g.zone] = (P(g).walls[g.zone] || 0) + 1;
        return n >= WALL_COURSES ? "You set the last course. A curved wall chest-high when you sit, on the windward side: behind it the wind goes over you."
          : "You stack a course of flat rocks into a curve on the windward side, big ones at the bottom, gaps chinked with small stones. (" + n + " of " + WALL_COURSES + " courses.)";
      } },
    // BIGGER MARKER (all): a ground marker read from the air needs size and
    // contrast; lines several metres long at the least, the longer the better.
    { id: "enlarge_marker", name: "Make the marker bigger", verbs: ["bigger marker", "enlarge marker", "extend marker", "improve marker", "make marker bigger"], minutes: 90,
      need: function (g) {
        if (!g.signals.marker) return "You haven't laid out a ground marker.";
        if (g.signals.marker !== g.zone) return "Your marker is somewhere else.";
        return (g.signals.markerSize || 1) >= MARKER_MAX ? "It's as big as you can make it." : null;
      },
      run: function (g, c) {
        var n = g.signals.markerSize = (g.signals.markerSize || 1) + 1;
        return A_T(c, "enlarge_marker", "You drag more deadfall and stones out along the arms of the X, making each line longer and wider, and scrape the ground bare beside it for contrast.") + " (" + n + " of " + MARKER_MAX + ".)";
      } },

    // ---- signals ----
    { id: "build_signal", name: "Build a signal fire", verbs: ["signal fire", "build signal fire", "build a signal fire", "smoke signal"], minutes: 60,
      need: function (g, c) { if (!c.zone.open) return "Nobody would see smoke through the trees here. You need open sky."; if (g.signals.pile === g.zone) return "Your signal fire is already built here.";
        if (c.G.near(g, "fuel") < 2) return "You need two armloads of firewood here."; return c.G.near(g, "boughs") >= 2 ? null : "You need green boughs for smoke: two armfuls here."; },
      run: function (g, c) { c.G.useNear(g, "fuel", 2); c.G.useNear(g, "boughs", 2); g.signals.pile = g.zone;
        return "You build a tall cone of dry wood with green boughs stacked ready beside it. Lit, it will throw thick white smoke."; } },
    { id: "light_signal", name: "Light the signal fire", verbs: ["light signal", "light signal fire", "signal", "make smoke"], minutes: 5, fixedTime: true,
      need: function (g, c) { if (g.signals.pile !== g.zone) return "There's no signal fire built here."; return c.G.fireAt(g, g.zone) !== "none" ? null : "You need flame or coals here to light it."; },
      run: function (g, c) {
        g.signals.pile = null; g.signals.smoke.push(g.min);
        var t = "You push burning sticks into the signal fire. It roars up, and you smother it with green boughs. A thick white column climbs above the trees.";
        var planes = (g.flags.planes || []).filter(function (p) { return p <= g.min && g.min - p <= 30; });
        if (planes.length && g.flags.spottedAt == null) { c.G.spot(g, c.sc, g.min); }
        return t;
      } },
    { id: "flash_mirror", name: "Flash the mirror at the sky", verbs: ["flash", "flash mirror", "signal mirror", "mirror", "flash the phone", "reflect sun"], minutes: 10, act: "rest", fixedTime: true,
      need: function (g, c) { if (!c.G.has(g, "mirror")) return "You have nothing bright enough to flash."; if (c.w.dark || c.w.cloud > 0.6) return "There's no sun to flash."; return c.zone.open ? null : "You need open sky."; },
      run: function (g, c, a, r) {
        var planes = (g.flags.planes || []).filter(function (p) { return p <= g.min && g.min - p <= 20; });
        if (planes.length && g.flags.spottedAt == null && r() < 0.6) { c.G.spot(g, c.sc, g.min, T(c, "mirror_spotted", "You catch the sun in the glass and sweep it across the plane. It banks hard toward you and rocks its wings. They've seen you.")); return T(c, "mirror_after", "You keep flashing until the plane is overhead."); }
        return planes.length ? T(c, "mirror_missed", "You sweep the flash across the sky where the plane went. Nothing.") : "You practise catching the sun in the glass and aiming it between two fingers.";
      } },
    { id: "blow_whistle", name: "Blow the whistle", verbs: ["whistle", "blow whistle", "blow the whistle", "call for help", "shout", "yell"], minutes: 10, act: "rest", fixedTime: true,
      need: function (g, c) { return c.G.has(g, "whistle") ? null : "You have no whistle. Shouting carries a fraction as far and wears you out."; },
      run: function (g) { g.flags.whistleAt = g.min; return "Three long blasts, a pause, three more. The sound carries a long way."; } },
    { id: "make_marker", name: "Make a ground marker", verbs: ["make marker", "mark clearing", "sos", "make sos", "ground signal", "make an x", "marker"], minutes: 90,
      need: function (g, c) { if (!c.zone.open) return "A marker needs open ground where it can be seen from the air."; return g.signals.marker ? "Your marker is already laid out." : null; },
      run: function (g, c) { g.signals.marker = g.zone; return T(c, "make_marker", "You drag deadfall and stones into a huge X in the open. From the air it would be hard to miss."); } }
  ];

  // Scenario foods: sc.forage = [{ id, name, verbs, res, item, minutes, n:[min,max], wet, text, none, needLow }]
  function forageActions(sc) {
    return (sc.forage || []).map(function (f) {
      return { id: f.id, name: f.name, verbs: f.verbs, minutes: f.minutes, gather: true, scenarioOnly: sc.id, sees: f.res, short: (f.short || f.item).toUpperCase(),
        need: function (g, c) {
          if (!res(c, f.res)) return f.notHere || "There's nothing like that here.";
          if (f.needLow && World.tide && World.tide(c.world, g.min) > 0.4) return f.tideHigh || "The tide is in. You'll have to wait for low water.";
          return null;
        },
        run: function (g, c, a, r) {
          if (f.wet) g.body.wetPct = Math.min(100, g.body.wetPct + f.wet);
          var n = f.n[0] + Math.floor(r() * (f.n[1] - f.n[0] + 1));
          if (c.w.dark) n = Math.floor(n / 2);
          if (n) c.G.add(g, f.item, n);
          return n ? f.text.replace("{n}", n) : f.none;
        } };
    });
  }

  function require_clock() { return node ? require("./clock.js") : root.SURVIVAL.clock; }

  function feed(g, c, lead) {
    var f = g.fires[g.zone], G = c.G;
    // The last coals can die while you reach for the wood (2026-12-11: this threw).
    if (!f) return (lead + " The coals have gone cold.").trim();
    // A log on a fire that has some heat in it: hours of burn for one piece.
    if (G.near(g, "log") && (f.fuelMin >= 15 || !G.near(g, "fuel"))) {
      G.useNear(g, "log", 1); f.fuelMin += G.FIRE.LOG_MIN * (1 - 0.3 * g.damp.fuel); f.emberMin = 0;
      return (lead + " You roll a log onto the fire" + (g.damp.fuel > 0.4 ? "; it steams and hisses" : "") + ". It will burn for hours.").trim();
    }
    var n = Math.min(G.near(g, "fuel"), 2);
    if (!n && G.has(g, "kindling")) { G.add(g, "kindling", -1); f.fuelMin += G.FIRE.KINDLING_MIN; f.emberMin = 0; return (lead + " You feed it the last kindling. It needs real wood soon.").trim(); }
    if (!n) return (lead + " You have no firewood here to keep it going.").trim();
    G.useNear(g, "fuel", n);
    f.fuelMin += n * G.FIRE.ARMLOAD_MIN * (1 - 0.3 * g.damp.fuel); f.emberMin = 0;
    return (lead + " You feed it " + plural(n, "armload", "armloads") + " of wood" + (g.damp.fuel > 0.4 ? "; it hisses and smokes" : "") + ".").trim();
  }

  var byId = {};
  list.forEach(function (d) { byId[d.id] = d; });
  // Each scenario adds its own foods once its data is loaded (addScenario).
  function addScenario(sc) {
    forageActions(sc).forEach(function (d) { if (!byId[d.id]) { list.push(d); byId[d.id] = d; } });
  }

  var api = { P: P, WEIR_STAGES: WEIR_STAGES, WALL_COURSES: WALL_COURSES, MARKER_MAX: MARKER_MAX, list: list, byId: byId, fireChance: fireChance, lookText: lookText, ILLS: ILLS, GIARDIA_PER_DRINK: GIARDIA_PER_DRINK, addScenario: addScenario, T: T };
  if (node) module.exports = api;
  else { root.SURVIVAL = root.SURVIVAL || {}; root.SURVIVAL.actions = api; }
})(this);
