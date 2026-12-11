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
      var t0 = g.min;   // the orders' own work counts against the time away too
      var w = W.conditions(G.worldOf(g, sc), g.zone, g.min);
      var fireOrder = order !== "REST";
      standing(g, sc, w, { away: true, fireOrder: fireOrder });
      if (g.over) break;
      w = W.conditions(G.worldOf(g, sc), g.zone, g.min);
      if (fireOrder && G.fireAt(g, g.zone) !== "none") {
        var f = g.fires[g.zone];
        if (f.fuelMin < 30 && G.woodMin(g) > 0) G.perform(g, sc, "feed_fire");
        else if (G.fireAt(g, g.zone) === "embers" && G.has(g, "kindling")) G.perform(g, sc, "light_fire");
      }
      if (g.over) break;
      var act = order === "AWAKE" ? "rest" : (w.dark ? "sleep" : "rest");
      var dt = Math.min(60 - (g.min % 60) || 60, left - (g.min - t0));
      var evs = dt > 0 ? G.advance(g, sc, dt, act, { inShelter: true }) : [];
      left -= g.min - t0 || dt;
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

  // ---- standing orders (owner, 2026-12-08: "just build it") ----
  // Policies the player sets once; they run while you WAIT and while you are away.
  // Each only does what you could do by hand, through the real actions (G.perform),
  // so time, wood and the body follow the ordinary rules. All on by default; the
  // defaults are the reflexes the away time had before (2026-12-07), plus fetching
  // wood by day and walking to cover before rain.
  var STANDING = [
    { key: "fire", name: "KEEP THE FIRE FED", blurb: "Wood on the fire when it burns low. Asleep under REST IN SHELTER: only when you wake cold." },
    { key: "wood", name: "GATHER WOOD WHEN LOW", blurb: "By day, with a fire here and under 2 hours of wood stacked, fetch an armload. Away: only while tending the fire." },
    { key: "drink", name: "DRINK WHEN THIRSTY", blurb: "When there is water here or you carry some." },
    { key: "wrap", name: "BLANKET BY TEMPERATURE", blurb: "Wrap up when cold or at night; take it off when warm by day.", blanket: true },
    { key: "shelter", name: "TAKE COVER FROM RAIN", blurb: "Rain coming and no cover here: by day, walk to known cover within 30 minutes." }
  ];
  var STAND_KEY = {};
  STANDING.forEach(function (s) { STAND_KEY[s.key] = s; });
  var WOOD_LOW = 90;   // minutes of fire stacked: under this the wood order fetches more
  function standingFor(sc) { return STANDING.filter(function (s) { return !s.blanket || (sc.start.inv || {}).blanket; }); }
  function ordersOf(g) { var o = {}; STANDING.forEach(function (s) { o[s.key] = !(g.orders && g.orders[s.key] === false); }); return o; }
  // Changing an order is a logged entry, so a replay applies it at the same moment.
  function setStanding(g, key, on) {
    if (!STAND_KEY[key] || g.over) return false;
    on = !!on;
    if (ordersOf(g)[key] === on) return false;
    g.orders = g.orders || {};
    g.orders[key] = on;
    g.actions.push(["~stand", key, on]);
    return true;
  }

  // Open-sky rain now ("now") or within `ahead` minutes ("soon"), else null.
  function rainSoon(g, sc, ahead) {
    var wd = G.worldOf(g, sc);
    for (var t = 0; t <= ahead; t += 5) if (W.openWeather(wd, g.min + t).rain > 0) return t === 0 ? "now" : "soon";
    return null;
  }
  // The nearest known shelter or overhang within 30 minutes' walk (never tidal rocks).
  function nearestCover(g, sc) {
    var best = null;
    g.known.forEach(function (z) {
      if (z === g.zone || sc.zones[z].tidal || !(g.shelters[z] || sc.zones[z].overhang)) return;
      if (G.blocked(g, sc, "go", z)) return;
      var m = estimate(g, sc, "go", z);
      if (m != null && m <= 30 && (!best || m < best.m)) best = { z: z, m: m };
    });
    return best && best.z;
  }
  function tideTurning(g, sc) {
    var z = sc.zones[g.zone], wd = G.worldOf(g, sc);
    return !!(z.tidal && W.tide && W.tide(wd, g.min) >= 0.15 && W.tide(wd, g.min + 30) > W.tide(wd, g.min));
  }

  // One pass of the standing orders. ctx: { away, fireOrder (the away order tends
  // the fire itself) }. Returns what they did and whether something happened meanwhile.
  function standing(g, sc, w, ctx) {
    ctx = ctx || {};
    var o = ordersOf(g), out = { journal: [], did: [], event: false, light: false };
    var run = function (id, arg) {
      var r = G.perform(g, sc, id, arg);
      if (!r.ok) return r;
      var lj = r.journal || [];
      out.did.push(id);
      out.journal = out.journal.concat(lj);
      if (lj.filter(function (j) { return !j.light; }).length > (r.text ? 1 : 0)) out.event = true;
      if (lj.some(function (j) { return j.light; })) out.light = true;
      return r;
    };
    var d = B.describe(g.body);
    // Away: water coming back in around the rocks: leave while the way is still open
    // (it closes at about half tide), not when it is already cut off. (A wait stops instead.)
    if (ctx.away && tideTurning(g, sc)) {
      var to = sc.links.map(function (l) { return l[0] === g.zone ? l[1] : l[1] === g.zone ? l[0] : null; })
        .filter(function (id) { return id && !sc.zones[id].tidal; })[0];
      if (to && !G.blocked(g, sc, "go", to)) { if (g.known.indexOf(to) < 0) g.known.push(to); run("go", to); if (g.over) return out; d = B.describe(g.body); }
    }
    if (o.shelter && !w.dark && !G.shelterHere(g, sc) && rainSoon(g, sc, 30)) {
      var cover = nearestCover(g, sc);
      if (cover) { run("go", cover); if (g.over) return out; d = B.describe(g.body); w = W.conditions(G.worldOf(g, sc), g.zone, g.min); }
    }
    if (o.wrap && G.has(g, "blanket")) {
      if (!g.wrapped && (d.temp !== "OK" || w.dark)) run("wrap");
      else if (g.wrapped && !w.dark && d.temp === "OK" && g.body.coreC >= 37.2 && w.airC >= 15 && !(w.rain > 0)) run("unwrap");
    }
    if (o.drink && d.water !== "OK" && !G.blocked(g, sc, "drink")) run("drink");
    if (g.over) return out;
    // The fire: the away orders TEND / AWAKE / SIGNAL tend it themselves; asleep under
    // REST you only get up for it when cold; while you wait you keep it going.
    var f = g.fires[g.zone], fire = G.fireAt(g, g.zone);
    if (o.fire && fire !== "none" && !(ctx.away && ctx.fireOrder) && f.fuelMin < (ctx.away ? 30 : 40) && G.woodMin(g) > 0 &&
        (!ctx.away || d.temp !== "OK") && !G.blocked(g, sc, "feed_fire")) run("feed_fire");
    if (g.over) return out;
    w = W.conditions(G.worldOf(g, sc), g.zone, g.min);
    // One armload per half-hour piece of a wait; up to two in an hour away (a fire eats about 1.3 an hour).
    for (var k = 0; k < (ctx.away ? 2 : 1) && !g.over; k++) {
      if (k) w = W.conditions(G.worldOf(g, sc), g.zone, g.min);
      if (!(o.wood && !w.dark && G.fireAt(g, g.zone) !== "none" && G.woodMin(g) < WOOD_LOW && (!ctx.away || ctx.fireOrder) && !G.blocked(g, sc, "gather_wood"))) break;
      if (!run("gather_wood").ok) break;
    }
    return out;
  }
  // The old name (away time before 2026-12-08).
  function reflexes(g, sc, w, fireOrder) { return standing(g, sc, w, { away: true, fireOrder: fireOrder }); }

  // ---- WAIT: let the hours pass ----
  // In half-hour pieces (a hidden "wait" action each, so the log replays exactly);
  // the standing orders run before each piece. It stops and hands back for anything
  // that needs a choice: an event, a light warning, the body getting worse in a way
  // the orders can't fix, rain coming with no cover, the fire running out of wood,
  // the tide turning. "until something happens" stops at 12 hours anyway.
  var WAIT_CAP = 12 * 60, WAIT_STEP = 30;
  var RANK = { temp: ["OK", "COLD", "SHIVERING", "HYPOTHERMIC", "MODERATE HYPOTHERMIA"], wet: ["DRY", "DAMP", "WET", "SOAKED"], water: ["OK", "THIRSTY", "DEHYDRATED", "SEVERELY DEHYDRATED"],
    sleep: ["RESTED", "TIRED", "EXHAUSTED", "SPENT"], food: ["OK", "HUNGRY", "WEAK FROM HUNGER", "VERY WEAK FROM HUNGER", "STARVING", "WASTING"] };
  var RAIN_NOTICE = /^(It starts to rain\.|The rain settles in|The rain stops\.|Snowflakes start|The snow comes thick|The snow stops\.)/;
  function woodTrouble(g) {
    var fire = G.fireAt(g, g.zone);
    return fire !== "none" && (fire === "embers" || g.fires[g.zone].fuelMin < 40) && G.woodMin(g) === 0;
  }
  // Why the body change means stopping (null = keep waiting, or an order will see to it).
  function bodyStop(g, sc, d0, d1, o) {
    var up = function (k) { return RANK[k].indexOf(d1[k]) > RANK[k].indexOf(d0[k]); };
    if (up("temp") && !(o.wrap && G.has(g, "blanket") && !g.wrapped)) return "You stop: you're " + d1.temp.toLowerCase() + ".";
    if (up("wet") && d1.wet !== "DAMP") return "You stop: you're " + d1.wet.toLowerCase() + ".";
    if (up("water") && !(o.drink && !G.blocked(g, sc, "drink"))) return "You stop: you're " + d1.water.toLowerCase() + ".";
    if (up("sleep")) return "You stop: you're " + d1.sleep.toLowerCase() + ".";
    if (up("food")) return "You stop: you're " + d1.food.toLowerCase() + ".";
    return null;
  }
  // how: minutes (60, 180, ...) or "event" / nothing = until something happens.
  function wait(g, sc, how) {
    if (g.over) return { ok: false, text: "The game is over." };
    if (tideTurning(g, sc)) return { ok: false, text: "The sea is coming back in around the rocks. This is no place to sit and wait.", minutes: 0 };
    var untilEvent = !(+how > 0);
    var total = untilEvent ? WAIT_CAP : Math.max(15, Math.min(WAIT_CAP, Math.round(+how)));
    var before = g.min, n0 = g.actions.length, journal = [], stop = "", o = ordersOf(g);
    // What you already knew when you sat down (rain on its way, a fire short of wood) is not a reason to stop.
    var rain0 = !!rainSoon(g, sc, WAIT_STEP), wood0 = woodTrouble(g), dRef = B.describe(g.body);
    while (!g.over && g.min - before < total) {
      if (tideTurning(g, sc)) { stop = "You stop: the sea is coming back in around the rocks."; break; }
      var st = standing(g, sc, W.conditions(G.worldOf(g, sc), g.zone, g.min), {});
      journal = journal.concat(st.journal);
      if (g.over) break;
      if (st.event) { stop = "You stop: something has happened."; break; }
      if (st.light) { stop = "You stop and look at the light."; break; }
      if (g.min - before >= total) break;
      if (!G.shelterHere(g, sc) && !rain0 && rainSoon(g, sc, WAIT_STEP)) { stop = "You stop: rain is coming."; break; }
      if (!wood0 && woodTrouble(g)) { stop = "You stop: the fire is burning low and there's no wood here."; break; }
      var r = G.perform(g, sc, "wait", Math.min(WAIT_STEP, total - (g.min - before)));
      if (!r.ok) { stop = r.text; break; }
      var lj = r.journal || [];
      journal = journal.concat(lj);
      if (g.over) break;
      var covered = o.shelter && G.shelterHere(g, sc);
      var ev = lj.filter(function (j) { return !j.light && !(covered && RAIN_NOTICE.test(j.text)); })[0];
      if (ev) { stop = RAIN_NOTICE.test(ev.text) && !G.shelterHere(g, sc) ? "You stop: rain, and no cover here." : "You stop: something has happened."; break; }
      if (lj.some(function (j) { return j.light; })) { stop = "You stop and look at the light."; break; }
      var d1 = B.describe(g.body), why = bodyStop(g, sc, dRef, d1, o);
      if (why) { stop = why; break; }
      dRef = d1;
      rain0 = rain0 && !!rainSoon(g, sc, WAIT_STEP);   // once the rain has passed, new rain counts again
      wood0 = wood0 && woodTrouble(g);
    }
    var waited = g.min - before;
    if (g.actions.length === n0) return { ok: false, text: (stop ? stop.replace(/^You stop: /, "Not now: ") : "You can't wait now."), minutes: 0 };
    var text = null;
    if (!g.over) {
      text = "You wait " + fmt(waited) + "." + (stop ? " " + stop : untilEvent ? " Nothing has needed you." : "");
      note(g, text);
      journal.push(g.journal[g.journal.length - 1]);
    }
    return { ok: true, text: text, minutes: waited, journal: journal, over: g.over, stop: stop, waited: true };
  }
  // A line in the story that is not an action's own (logged, so a replay writes it too).
  function note(g, text) { G.log(g, text); g.actions.push(["~note", text]); }

  var FEEL = { OK: "warm enough", COLD: "cold", SHIVERING: "shivering", HYPOTHERMIC: "dangerously cold", "MODERATE HYPOTHERMIA": "dying of cold" };
  function awaySummary(g, sc, minutes, fireAtStart, journal) {
    var out = [(Math.round(minutes / 6) / 10) + " hours passed out there."];
    if (g.over) return out.concat([g.over.result === "RESCUED" ? (g.over.how === "WALKED OUT" ? "You walked out." : "You were found.") : "You did not survive."]).join(" ");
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
    var fetched = journal.filter(function (j) { return /drag in an armload|drag back an armload/.test(j.text); }).length;
    if (fetched) out.push("You fetched " + fetched + (fetched === 1 ? " armload" : " armloads") + " of wood.");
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
    if (g.over && g.over.result === "RESCUED") return g.over.how === "WALKED OUT" ? "SEARCH: WALKED OUT" : "SEARCH: FOUND";
    if (L.hidden) return "SEARCH: UNKNOWN";
    if (h < L.searchH) return "SEARCH: NOT STARTED (DUE " + K.label(sc, L.searchH * 60) + ")";
    return "SEARCH: UNDERWAY // RESCUE BY " + K.label(sc, L.rescueH * 60);
  }

  // 2-4 plain sentences: where and when, the most urgent body need, the camp.
  function situation(g, sc) {
    if (g.over) return g.over.result === "RESCUED" ? (g.over.how === "WALKED OUT" ? "You made it out on your own." : "You have been found.") : G.deathText(g.over.cause);
    var world = G.worldOf(g, sc), w = W.conditions(world, g.zone, g.min), d = B.describe(g.body), out = [];
    var sunset = K.minutesUntil(sc, g.min, sc.sunset), sunrise = K.minutesUntil(sc, g.min, sc.sunrise);
    var lightLeft = !w.dark && sunset < 180 ? " About " + (sunset < 60 ? sunset + " minutes" : Math.round(sunset / 30) / 2 + " hours") + " of daylight left." : "";
    var dawn = w.dark ? " Dawn is about " + Math.round(sunrise / 60) + " hours off." : "";
    out.push("You are in the " + sc.zones[g.zone].name.toLowerCase() + ". " + skyText(w) + lightLeft + dawn);
    var urgent = [];
    if (d.temp === "MODERATE HYPOTHERMIA") urgent.push((g.body.coreC <= B.C.CORE_SHIVER_STOP + 0.5 ? "You have stopped shivering." : "Your shivering comes in weak bursts now.") + " Your thoughts are slow and thick. You are dying of cold.");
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
    if (fire === "burning") camp.push("the fire is burning, with " + (G.woodMin(g) ? G.woodWords(g).toLowerCase().replace(" h", " hours").replace(" min", " minutes") + " of wood stacked" : "no wood stacked"));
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

  // The menu (owner, 2026-12-07, second round: "look around should always be the
  // same number", "I didn't see eat on the menu until nearly the end", "I had to
  // scroll the menu"). Every action this scenario can ever offer has a fixed slot
  // and number; what can't be done right now is dimmed, not hidden (tapping it
  // says why, or does the steps in between). Paired actions share a slot. Never
  // ranked. Travel is a separate row of places (places()).
  var GROUPS = ["LOOK", "GATHER", "FOOD + WATER", "FIRE", "TOOLS", "SHELTER", "SIGNALS", "BODY"];
  var SEES = { gather_wood: "fuel", drag_log: "logs", gather_kindling: "kindling", gather_tinder: "tinder", gather_leaves: "leaves", gather_boughs: "boughs",
    gather_pitch: "pitch", gather_stones: "stones", gather_chert: "chert", gather_acorns: "acorns", catch_crayfish: "crayfish", dig_cattail: "cattail" };
  // [group, short label, action id or function(g) -> id, label function or null]
  var SLOTS = [
    ["LOOK", "LOOK AROUND", "look"], ["LOOK", "EXPLORE", "explore"],
    ["GATHER", "FIREWOOD", "gather_wood"], ["GATHER", "DRAG A LOG", "drag_log"], ["GATHER", "KINDLING", "gather_kindling"], ["GATHER", "TINDER", "gather_tinder"],
    ["GATHER", "LEAVES", "gather_leaves"], ["GATHER", "BOUGHS", "gather_boughs"], ["GATHER", "PITCH", "gather_pitch"], ["GATHER", "STONES", "gather_stones"],
    ["GATHER", "CHERT", "gather_chert"], ["GATHER", "ACORNS", "gather_acorns"], ["GATHER", "CRAYFISH", "catch_crayfish"], ["GATHER", "CATTAIL ROOTS", "dig_cattail"],
    "FORAGE",
    ["FOOD + WATER", "DRINK", "drink"], ["FOOD + WATER", "FILL CONTAINER", "fill_bowl"], ["FOOD + WATER", "EAT", "eat"], ["FOOD + WATER", "COOK", "cook"], ["FOOD + WATER", "BOIL WATER", "boil_water"],
    ["FIRE", "START FIRE", function (g) { return G.fireAt(g, g.zone) === "burning" ? "feed_fire" : "light_fire"; },
      function (g) { var f = G.fireAt(g, g.zone); return f === "burning" ? "FEED FIRE" : f === "embers" ? "BLOW ON COALS" : "START FIRE"; }],
    ["FIRE", "BANK FIRE", "bank_fire"], ["FIRE", "BURN A BOWL", "burn_bowl"],
    ["TOOLS", "TINDER BUNDLE", "prepare_tinder"], ["TOOLS", "STONE FLAKE", "make_flake"], ["TOOLS", "BARK CORD", "make_cord"], ["TOOLS", "FIRE DRILL", "make_drill"], ["TOOLS", "DRILL BOW", "make_bow"],
    ["SHELTER", "BED", "make_bed"], ["SHELTER", "DEBRIS HUT", function (g) { return g.shelters[g.zone] && g.shelters[g.zone].type === "debris" ? "improve_hut" : "build_hut"; },
      function (g) { return g.shelters[g.zone] && g.shelters[g.zone].type === "debris" ? "THICKEN HUT" : "DEBRIS HUT"; }],
    ["SHELTER", "LEAN-TO", function (g) { return g.shelters[g.zone] && g.shelters[g.zone].type === "leanto" ? "improve_hut" : "build_leanto"; },
      function (g) { return g.shelters[g.zone] && g.shelters[g.zone].type === "leanto" ? "THICKEN LEAN-TO" : "LEAN-TO"; }],
    ["SIGNALS", "SIGNAL FIRE", function (g) { return g.signals.pile === g.zone ? "light_signal" : "build_signal"; },
      function (g) { return g.signals.pile === g.zone ? "LIGHT SIGNAL" : "SIGNAL FIRE"; }],
    ["SIGNALS", "GROUND MARKER", function (g) { return g.signals.marker ? "enlarge_marker" : "make_marker"; },
      function (g) { return g.signals.marker ? "BIGGER MARKER" + ((g.signals.markerSize || 1) > 1 ? " " + g.signals.markerSize + "/" + A.MARKER_MAX : "") : "GROUND MARKER"; }], ["SIGNALS", "FLASH MIRROR", "flash_mirror"], ["SIGNALS", "WHISTLE", "blow_whistle"],
    ["BODY", "WRAP UP", function (g) { return g.wrapped ? "unwrap" : "wrap"; }, function (g) { return g.wrapped ? "UNWRAP" : "WRAP UP"; }],
    ["BODY", "DRY BY FIRE", "dry_by_fire"], ["BODY", "CLEAN CUT", "treat_cut"], ["BODY", "REST", "rest"], ["BODY", "SLEEP", "sleep"],
    ["BODY", "WAIT", "wait"],   // added 2026-12-08 at the end, so no other number moved
    // Multi-day projects (2026-12-10), at the end for the same reason. [5] = the
    // action that says which scenario the slot belongs to.
    ["FOOD + WATER", "CRAYFISH TRAP", function (g) { var t = g.projects && g.projects.trap; return t && !t.lost ? "check_trap" : "build_trap"; },
      function (g) { var t = g.projects && g.projects.trap; return t && !t.lost ? "CHECK TRAP" : "CRAYFISH TRAP"; }, null, "build_trap"],
    ["FOOD + WATER", "FISH TRAP", function (g) { var w = g.projects && g.projects.weir; return w && w.stages >= A.WEIR_STAGES ? "check_weir" : "build_weir"; },
      function (g) { var w = g.projects && g.projects.weir; return w && w.stages >= A.WEIR_STAGES ? "CHECK FISH TRAP" : "FISH TRAP" + (w && w.stages ? " " + w.stages + "/" + A.WEIR_STAGES : ""); }, null, "build_weir"],
    ["SHELTER", "WINDBREAK", "build_wall", function (g) { var n = g.projects && g.projects.walls && g.projects.walls[g.zone]; return "WINDBREAK" + (n ? " " + n + "/" + A.WALL_COURSES : ""); }]
  ];
  function resAnywhere(sc, key) {
    return Object.keys(sc.zones).some(function (z) { var r = sc.zones[z].res || {}; return key === "logs" ? (r.ridgepole || r.fuel >= 20) : r[key]; });
  }
  function resHere(sc, zone, key) { var r = sc.zones[zone].res || {}; return key === "logs" ? !!(r.ridgepole || r.fuel >= 20) : !!r[key]; }
  // The slots this scenario has, in order (fixed for the whole game).
  function slotsFor(sc) {
    var out = [];
    SLOTS.forEach(function (sl) {
      if (sl === "FORAGE") { A.list.forEach(function (d) { if (d.sees && d.scenarioOnly === sc.id) out.push(["GATHER", d.short, d.id, null, d.sees]); }); return; }
      var id = typeof sl[2] === "string" ? sl[2] : null;
      if (id && SEES[id] && !resAnywhere(sc, SEES[id])) return;
      if (id === "flash_mirror" && !(sc.start.inv || {}).mirror) return;
      if (id === "blow_whistle" && !(sc.start.inv || {}).whistle) return;
      if (sl[1] === "WRAP UP" && !(sc.start.inv || {}).blanket) return;
      if (/^(make_flake|make_drill|make_bow)$/.test(id) && !resAnywhere(sc, "chert")) return;   // no stone to knap anywhere
      if (id && !A.byId[id]) return;
      var base = id || sl[5], bd = base && A.byId[base];
      if (bd && bd.scenarioOnly && bd.scenarioOnly !== sc.id) return;
      out.push(sl);
    });
    return out;
  }
  // ---- the menu (owner, 2026-12-10) ----
  // Fixed numbers only for the basics that never change; every other action
  // appears once you have noticed it (a look or an exploration that shows it,
  // or the first time you could do it) and then stays, in the order found,
  // looking the same everywhere: never dimmed or lit by place (that would tell
  // you where to use it). Using it in the wrong place just says why, no time.
  // Typed commands still work for anything you think of. Games saved before
  // this (no g.found) keep the whole list.
  var BASICS = ["LOOK AROUND", "EXPLORE", "DRINK", "EAT", "START FIRE", "REST", "SLEEP", "WAIT"];
  function isBasic(sl) { return BASICS.indexOf(sl[1]) >= 0; }
  function slotId(g, sl) { return typeof sl[2] === "function" ? sl[2](g) : sl[2]; }
  // Every action id a slot can stand for (paired slots), for typed commands and notes.
  var PAIRS = { "START FIRE": ["light_fire", "feed_fire"], "DEBRIS HUT": ["build_hut", "improve_hut"], "LEAN-TO": ["build_leanto", "improve_hut"],
    "SIGNAL FIRE": ["build_signal", "light_signal"], "GROUND MARKER": ["make_marker", "enlarge_marker"], "WRAP UP": ["wrap", "unwrap"],
    "CRAYFISH TRAP": ["build_trap", "check_trap"], "FISH TRAP": ["build_weir", "check_weir"] };
  function slotIds(sl) { return PAIRS[sl[1]] || (typeof sl[2] === "string" ? [sl[2]] : []); }
  // Could it be done here and now (the old lit test; recipes count their steps)?
  function okHere(g, sc, sl, chain) {
    var R = node ? require("./recipes.js") : root.SURVIVAL.recipes, id = slotId(g, sl), key = sl[4] || SEES[id];
    if (key && !resHere(sc, g.zone, key)) return false;
    if (!A.byId[id]) return false;
    return !G.blocked(g, sc, id) || !!(chain && R && R.byTarget[id] && R.feasible(g, sc, id, 0));
  }
  function noticeSlot(g, sl) {
    if (g.found.indexOf(sl[1]) >= 0) return false;
    g.found.push(sl[1]);
    g.foundIds = (g.foundIds || []).concat(slotIds(sl).filter(function (x) { return (g.foundIds || []).indexOf(x) < 0; }));
    return true;
  }
  // how: "look" (a look or exploration: everything this place offers, at
  // least one new thing the first time you look at a place), "did" (an action
  // you just did, typed or not), or any other action (what you can now do
  // with what you have; gathering is only ever noticed by looking).
  function discover(g, sc, how, id) {
    if (!g.found || g.over) return [];
    var added = [], slots = slotsFor(sc).filter(function (sl) { return !isBasic(sl) && g.found.indexOf(sl[1]) < 0; });
    if (!slots.length) return added;
    if (id) slots.forEach(function (sl) { if (slotIds(sl).indexOf(id) >= 0 || slotId(g, sl) === id) { if (noticeSlot(g, sl)) added.push(sl[1]); } });
    var look = how === "look";
    // Without a look, only what you can do with what you have: judged as if
    // this place offered nothing (its resources are noticed by looking).
    var bare = look ? sc : Object.assign({}, sc, { zones: Object.assign({}, sc.zones) });
    if (!look) { bare.zones[g.zone] = Object.assign({}, sc.zones[g.zone], { res: {}, has: [] }); delete bare.zones[g.zone].overhang; }
    slots.forEach(function (sl) {
      if (g.found.indexOf(sl[1]) >= 0) return;
      var gathering = !!(sl[4] || SEES[slotId(g, sl)]);
      if (gathering && !look) return;
      if (okHere(g, bare, sl, look)) { if (noticeSlot(g, sl)) added.push(sl[1]); }
    });
    if (look) {
      g.looked = g.looked || [];
      if (g.looked.indexOf(g.zone) < 0) {
        g.looked.push(g.zone);
        // The first look at a place always gives you at least one new idea.
        if (!added.length) { var next = slots.filter(function (sl) { return g.found.indexOf(sl[1]) < 0; })[0]; if (next && noticeSlot(g, next)) added.push(next[1]); }
      }
    }
    return added;
  }
  G.afterAction = function (g, sc, id) { discover(g, sc, id === "look" || id === "explore" ? "look" : "after", id); };

  // The menu: the basics (fixed numbers), then what you have found. Each entry:
  // { n, id, label, group, minutes, enabled (always true now), ... }.
  function suggestions(g, sc) {
    if (g.over) return [];
    if (!g.found) return catalog(g, sc);
    var all = catalog(g, sc), byLabel = {};
    slotsFor(sc).forEach(function (sl, i) { byLabel[sl[1]] = all[i]; });
    var list = BASICS.map(function (b) { return byLabel[b]; }).filter(Boolean).map(function (x) { return Object.assign({}, x, { group: "BASICS" }); })
      .concat(g.found.map(function (lb) { return byLabel[lb]; }).filter(Boolean).map(function (x) { return Object.assign({}, x, { group: "FOUND" }); }));
    return list.map(function (x, i) { x.n = i + 1; x.enabled = true; return x; });
  }

  // The whole catalogue for this scenario with what could be done now (the
  // menu before 2026-12-10; still used for discovery and by old saves).
  function catalog(g, sc) {
    if (g.over) return [];
    var R = node ? require("./recipes.js") : root.SURVIVAL.recipes, dl = K.daylight(sc, g.min);
    return slotsFor(sc).map(function (sl, i) {
      var id = typeof sl[2] === "function" ? sl[2](g) : sl[2];
      var label = sl[3] ? sl[3](g) : sl[1];
      var key = sl[4] || SEES[id];
      var why = G.blocked(g, sc, id);
      var ok = !why || (R && R.byTarget[id] && R.feasible(g, sc, id, 0));
      if (key && !resHere(sc, g.zone, key)) ok = false;   // gathering: only what is here
      var def = A.byId[id];
      var mins = id === "wait" ? WAIT_CAP : estimate(g, sc, id);
      // Ending after dark is the point of sleeping, resting and waiting: no mark there.
      return { n: i + 1, id: id, arg: null, group: sl[0], label: label, minutes: mins, enabled: !!ok, repeat: !!(def && def.gather), wait: id === "wait",
               afterDark: !NO_DARK_MARK[id] && endsAfterDark(dl, mins) };
    });
  }
  var NO_DARK_MARK = { sleep: true, rest: true, wait: true };
  // Doing it now would end after dark: it is light now and its time runs past
  // sunset (or, in the last twilight after sunset, past the fall of dark).
  // A mark on the button only; nothing is dimmed or blocked.
  function endsAfterDark(dl, minutes) {
    if (dl.dark || !(minutes > 0)) return false;
    return minutes > (dl.toSunset != null ? dl.toSunset : dl.toDark);
  }

  // The day bar at the top: sunrise to sunset with a mark at now; amber in the
  // last 2 hours of daylight; at night, how long until sunrise.
  function dayBar(g, sc) {
    var dl = K.daylight(sc, g.min), m = dl.minuteOfDay;
    if (dl.dark) {
      var nightLen = (dl.riseMin + 1440 - dl.setMin) % 1440 || 1440, since = (m - dl.setMin + 1440) % 1440;
      return { night: true, late: false, sunrise: dl.sunrise, sunset: dl.sunset, pos: Math.max(0, Math.min(1, since / nightLen)),
               left: "NIGHT", right: "SUNRISE IN " + hmWords(dl.toSunrise), now: K.label(sc, g.min) };
    }
    var span = dl.setMin - dl.riseMin;
    var toEnd = dl.toSunset != null ? dl.toSunset : 0;
    return { night: false, late: toEnd <= 120, sunrise: dl.sunrise, sunset: dl.sunset, pos: Math.max(0, Math.min(1, (m - dl.riseMin) / span)),
             left: "SUNRISE " + dl.sunrise, right: "SUNSET " + dl.sunset, now: K.label(sc, g.min), toSunset: toEnd };
  }
  function hmWords(m) { return m >= 60 ? Math.floor(m / 60) + " H " + ("0" + (m % 60)).slice(-2) : m + " MIN"; }
  // Travel: the places you know, with walking time now.
  function places(g, sc) {
    var dl = K.daylight(sc, g.min);
    return g.known.filter(function (z) { return z !== g.zone; }).map(function (z) {
      var mins = estimate(g, sc, "go", z);
      return { id: "go", arg: z, label: sc.zones[z].name, minutes: mins, enabled: !G.blocked(g, sc, "go", z), afterDark: endsAfterDark(dl, mins) };
    });
  }

  // Gather again and again: N times or until dark. Stops early when something
  // happens (an event, the weather), the body gets worse, or the action fails.
  var WORSE = { temp: ["OK", "COLD", "SHIVERING", "HYPOTHERMIC", "MODERATE HYPOTHERMIA"], wet: ["DRY", "DAMP", "WET", "SOAKED"] };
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
      var lj = last.journal || [];
      if (lj.filter(function (j) { return !j.light; }).length > 1) { stop = "You stop: something has happened."; break; }
      // An evening light warning stops a counted repeat ("until dark" goes on to dark).
      if (!untilDark && lj.some(function (j) { return j.light; }) && i < n - 1) { stop = "You stop and look at the light."; break; }
      if (rank("temp", d1.temp) > rank("temp", d0.temp)) { stop = "You stop: you're " + d1.temp.toLowerCase() + "."; break; }
      if (rank("wet", d1.wet) > rank("wet", d0.wet) && d1.wet !== "DAMP") { stop = "You stop: you're " + d1.wet.toLowerCase() + "."; break; }
    }
    var name = A.byId[id] ? A.byId[id].name.toLowerCase() : id;
    var text = done > 1 ? "You " + name + " " + done + " times (" + fmt(g.min - before) + ")." : (last && last.text) || "";
    if (done > 1 && last && last.text) text += " " + last.text;
    if (stop && !g.over) text += " " + stop;
    return { ok: done > 0, text: text, minutes: g.min - before, journal: journal, over: g.over, count: done };
  }
  function fmt(m) { if (!m) return "no time"; return m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "") : m + " min"; }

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
      else { var mins = (fire === "burning" ? g.fires[g.zone].fuelMin : 0) + G.woodMin(g); bits.push(mins >= 60 ? "wood for about " + Math.round(mins / 60) + " h" : "wood for under an hour"); }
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
      var pr = g.projects;
      if (pr && pr.trap && !pr.trap.lost && pr.trap.zone === z) bits.push("TRAP");
      if (pr && pr.weir && pr.weir.zone === z && pr.weir.stages) bits.push("FISH TRAP" + (pr.weir.stages < A.WEIR_STAGES ? " " + pr.weir.stages + "/" + A.WEIR_STAGES : ""));
      if (pr && pr.walls && pr.walls[z]) bits.push("WALL " + pr.walls[z] + "/" + A.WALL_COURSES);
      if (g.signals.marker === z) bits.push("MARKER");
      return { zone: z, name: sc.zones[z].name, here: z === g.zone, minutes: t, notes: bits.join(", ") };
    });
  }

  // ---- the journal as found pages (2026-12-10) ----
  // One page per day of the game; a busy day runs on to more pages. Each line
  // keeps its time; time away is marked. The notebook ends with blank pages.
  var PAGE_LINES = 14;
  function pages(g, sc, perPage) {
    perPage = perPage || PAGE_LINES;
    var days = [];
    (g.journal || []).forEach(function (e) {
      var p = K.parts(sc, e.min), d = days[days.length - 1];
      if (!d || d.day !== p.day) { d = { day: p.day, date: K.dateLabel(sc, e.min), lines: [] }; days.push(d); }
      d.lines.push({ time: (p.hour < 10 ? "0" : "") + p.hour + ":" + (p.minute < 10 ? "0" : "") + p.minute, text: e.text, away: !!e.away });
    });
    // A long day is shared out evenly over its pages (never one line left over).
    var out = [];
    days.forEach(function (d) {
      var n = Math.ceil(d.lines.length / perPage), size = Math.ceil(d.lines.length / n);
      for (var k = 0; k < n; k++) out.push({ day: d.day, title: "DAY " + d.day + (k ? ", CONTINUED" : ""), date: d.date, lines: d.lines.slice(k * size, (k + 1) * size) });
    });
    out.forEach(function (pg, i) { pg.n = i + 1; pg.of = out.length; });
    return out;
  }

  // ---- ending ----
  function score(g, sc) {
    var L = G.levelOf(g, sc), h = Math.min(g.min, L.rescueH * 60) / 60, d = B.describe(g.body);
    // Walking out counts the whole wait as survived, plus the risk taken (2026-12-10).
    if (g.over && g.over.how === "WALKED OUT") h = L.rescueH;
    if (!g.over || g.over.result !== "RESCUED") return Math.round(h * 5 * L.scoreMult);
    var s = h * 10 + 300;
    s += d.temp === "OK" ? 200 : d.temp === "COLD" ? 120 : d.temp === "SHIVERING" ? 60 : 0;
    s += d.water === "OK" ? 100 : d.water === "THIRSTY" ? 60 : 0;
    s += d.food === "OK" || d.food === "HUNGRY" ? 60 : d.food === "WEAK FROM HUNGER" ? 30 : 0;
    if (g.over.how === "SPOTTED") s += 150;
    if (g.over.how === "WALKED OUT") s += 150;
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
      if (g.over.how === "WALKED OUT") lines.push("Walked out to the " + sc.zones[g.zone].name.toLowerCase() + " " + when + ", " + hours + " hours " + (sc.startPhrase || "after you woke in the clearing") + ". Nobody found you: you found the way.");
      else lines.push("Found " + when + ", " + hours + " hours " + (sc.startPhrase || "after you woke in the clearing") + ", " + (g.over.how === "SPOTTED" ? "after a search " + (sc.searchCraft || "plane") + " saw your signal." : "by a " + (sc.groundTeam || "ground search team") + "."));
      lines.push("Condition when found: body " + W.tempF(g.body.coreC, 1) + " (" + d.temp + "), water " + d.water + ", food " + d.food + ", " + d.wet + ", " + d.sleep + ".");
    } else {
      lines.push("You died of " + (g.over.cause || "").toLowerCase() + " on " + when + ", " + hours + " hours in.");
      if (g.over.cause === "HYPOTHERMIA" && st.severeAt) {
        var s = st.severeAt;
        lines.push("It was decided around " + K.label(sc, s.min) + ", when your body temperature fell below " + W.tempF(32, 1) + " " +
          (s.shelter ? "in your shelter" : "in the open") + " at the " + sc.zones[s.zone].name.toLowerCase() + (s.wet > 50 ? ", soaked through" : "") + (s.fire === "none" ? ", with no fire" : "") + ". After that, shivering fades out and the body cannot warm itself.");
      }
      if (g.over.cause === "DEHYDRATION" && st.thirstyAt) lines.push("It was decided around " + K.label(sc, st.thirstyAt) + ", when you were 5 litres short and your thinking began to fail.");
      if (g.over.cause === "INFECTION") lines.push("The cut was never cleaned. Washing it out the day it happened, or hot soaks every few hours once it turned, would very likely have saved you. Once the red streaks and fever came, it needed antibiotics.");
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
    if (g.signals.marker) right.push((g.signals.markerSize || 1) > 1 ? "You laid out a big ground marker for searchers." : "You marked the open ground for searchers.");
    if (g.projects && g.projects.caught) right.push("Your " + (sc.id === "wrackline" ? "stone fish trap" : "trap") + " caught " + g.projects.caught + (sc.id === "wrackline" ? " fish." : " crayfish."));
    if (g.projects && g.projects.walls && Object.keys(g.projects.walls).some(function (z) { return g.projects.walls[z] >= A.WALL_COURSES; })) right.push("You built a windbreak wall.");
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
      g.body.injuries.forEach(function (i) {
        if (i.kind !== "INFECTED CUT" || i.healed) return;
        after.push(i.spread ? "The infection from the cut had spread into your arm and blood. In hospital it took antibiotics through a drip to stop it; nothing out there could have."
          : "A doctor opened and cleaned the infected cut and gave you antibiotics.");
      });
      if (st.rawCrayfish) after.push("You ate crayfish raw. In parts of North America they carry a lung fluke (Paragonimus) whose symptoms take weeks to appear; cooking kills it.");
    }
    return {
      title: g.over.result === "RESCUED" ? "RESCUED" : "DEAD",
      level: L.name, lines: lines, right: right, wrong: wrong, after: after,
      score: score(g, sc), hours: hours
    };
  }

  // Rebuild a game from seed + level + action log (bug reports, tests).
  function replay(sc, seed, level, actions) { return replayOnto(G.newGame(sc, seed, level), sc, actions); }
  // The same, onto a game already set up (tests that start from a prepared camp).
  function replayOnto(g, sc, actions) {
    actions.forEach(function (a) {
      if (a[0] === "~away") runAway(g, sc, a[1], a[2]);
      else if (a[0] === "~order") setOrder(g, a[1]);
      else if (a[0] === "~stand") setStanding(g, a[1], a[2]);
      else if (a[0] === "~note") { G.log(g, a[1]); g.actions.push(a); }
      else if (a[0] === "~friction") { (node ? require("./frictions.js") : root.SURVIVAL.frictions).record(g, a[1], a[2], a[3]); g.actions.push(a); }
      else G.perform(g, sc, a[0], a[1]);
    });
    return g;
  }

  function setOrder(g, order) { if (ORDERS[order] && g.order !== order) { g.order = order; g.actions.push(["~order", order]); } }

  var api = { ORDERS: ORDERS, replay: replay, replayOnto: replayOnto, setOrder: setOrder, runAway: runAway, applyAway: applyAway, searchLine: searchLine, situation: situation, estimate: estimate,
              suggestions: suggestions, catalog: catalog, discover: discover, BASICS: BASICS, places: places, slotsFor: slotsFor, GROUPS: GROUPS, repeat: repeat, lightLine: lightLine, dayBar: dayBar, endsAfterDark: endsAfterDark, orderNote: orderNote, reflexes: reflexes,
              STANDING: STANDING, standingFor: standingFor, ordersOf: ordersOf, setStanding: setStanding, standing: standing, wait: wait, WAIT_CAP: WAIT_CAP, inventory: inventory, map: map, epilogue: epilogue, score: score, pages: pages };
  if (node) module.exports = api;
  else { root.SURVIVAL = root.SURVIVAL || {}; root.SURVIVAL.session = api; }
})(this);
