/* SURVIVAL engine: variety (owner, 2026-12-10: "after a few plays it becomes easy to win").
   A game's scenario is the base scenario changed by its seed: which 3-day weather
   pattern comes (shifted a few hours), where the useful things are, one or two
   start cards (what you have, how you are) and sometimes a change in the
   situation (the search late or early, a stomach bug coming on). Everything is
   a seeded roll, so the same seed always gives the same scenario and a game
   still replays exactly from seed + action log. Games saved before this (no
   g.vary) keep the base scenario.
   forGame(base, seed, opts) -> the scenario to play; opts.season (seasons.js:
   midwinter, spring, summer; none = autumn).
   window.SURVIVAL.variety in the browser, require() in node. */
(function (root) {
  "use strict";

  var node = typeof module !== "undefined" && module.exports;
  var World = node ? require("./world.js") : root.SURVIVAL.world;
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  // A deep copy that keeps functions (the events' when()).
  function clone(o) {
    if (typeof o === "function" || o === null || typeof o !== "object") return o;
    if (Array.isArray(o)) return o.map(clone);
    var out = {}; Object.keys(o).forEach(function (k) { out[k] = clone(o[k]); }); return out;
  }

  // ---- weather patterns ----
  // Per scenario: the usual day high and night low on open ground, the usual
  // wind, a storm's wind, and how far a clear night drops below the low.
  var CLIMATE = {
    treeline:  { highC: 11, lowC: -1, wind: 8,  storm: 25, rain: 0.6 },
    highbasin: { highC: 11, lowC: -5, wind: 12, storm: 38, rain: 0.5 },
    wrackline: { highC: 9,  lowC: 3,  wind: 18, storm: 45, rain: 0.7 }
  };
  // Each pattern: name (for tests and notes, never shown), then what it does
  // over the first 72 hours as spans [fromH, toH, {dT, cloud, rain, wind}].
  // "at" times are shifted together by up to +-4 h per game.
  var PATTERNS = [
    { id: "SCRIPTED" },                                            // the scenario's own script
    { id: "EARLY STORM", spans: [[3, 13, { dT: -2, cloud: 1, rain: 1, wind: "storm" }], [13, 30, { dT: -3, cloud: 0.1 }], [30, 72, { dT: -1, cloud: 0.7, rain: 0.3 }]] },
    { id: "COLD SNAP", spans: [[0, 72, { dT: -6, cloud: 0.05, wind: 1.1 }]] },
    { id: "WET START", spans: [[0, 11, { dT: -1, cloud: 1, rain: 0.8 }], [11, 36, { dT: 1, cloud: 0.85, rain: 0.15 }], [36, 72, { dT: -2, cloud: 0.1 }]] },
    { id: "WARM THEN FREEZE", spans: [[0, 38, { dT: 4, cloud: 0.3 }], [38, 47, { dT: 0, cloud: 1, rain: 0.8, wind: "storm" }], [47, 72, { dT: -6, cloud: 0.05 }]] },
    { id: "WIND", spans: [[0, 16, { cloud: 0.4 }], [16, 42, { dT: -2, cloud: 0.6, wind: "storm" }], [42, 72, { dT: -2, cloud: 0.2 }]] }
  ];

  function spanAt(p, h, shift) {
    for (var i = 0; i < p.spans.length; i++) { var s = p.spans[i]; if (h >= s[0] + shift && h < s[1] + shift) return s[2]; }
    return {};
  }
  // Open-ground keyframes every 3 hours for 72 h from a pattern: a day/night
  // swing (warmest 15:00, coldest 06:00; cloud halves the swing), then the
  // pattern's changes.
  function patternWeather(sc, cl, p, shift) {
    var out = [], start = (sc.startHour || 0) + (sc.startMinute || 0) / 60;
    var mid = (cl.highC + cl.lowC) / 2, amp = (cl.highC - cl.lowC) / 2;
    for (var h = 0; h <= 72; h += 3) {
      var s = spanAt(p, h, shift), hd = (start + h) % 24;
      var cloud = s.cloud != null ? s.cloud : 0.3;
      var swing = Math.cos(2 * Math.PI * (hd - 15) / 24);      // 1 at 15:00, -1 at 03:00
      var a = amp * (1 - 0.5 * cloud) * (swing < 0 ? 1.15 : 1);  // clear nights go a little further
      var t = mid + a * swing + (s.dT || 0);
      var wind = s.wind === "storm" ? cl.storm : cl.wind * (s.wind || 1) * (swing > 0 ? 1.2 : 0.7);
      out.push([h, Math.round(t * 10) / 10, Math.round(wind), s.rain ? Math.min(1, cl.rain * s.rain) : 0, cloud]);
    }
    return out;
  }

  // ---- where things are ----
  // Food and extras come and go by place (each kept with this chance); there is
  // always at least one place with each. Deadfall varies (x0.4 .. x1.6). The
  // natural shelter is at one of a few places that could have one.
  var MAYBE = { acorns: 0.7, crayfish: 0.7, cattail: 0.75, rosehips: 0.7, mussels: 0.8, kelp: 0.8, pitch: 0.7, chert: 0.65, bark: 0.75, boughs: 0.8 };
  var HAS_WORD = { acorns: "acorns", crayfish: "crayfish", cattail: "cattails", rosehips: "rose bushes", mussels: "mussel beds", kelp: "kelp", pitch: "pitch", chert: "chert", bark: "bark" };
  var SHELTER_SPOTS = {
    treeline: [
      { zone: "ridge", name: "ROCK OVERHANG", has: "rock overhang", o: { clo: 0.1, wind: 0.4, rain: 0.95 } },
      { zone: "hardwoods", name: "ROOT HOLLOW", has: "a root hollow under a fallen oak", o: { clo: 0.15, wind: 0.5, rain: 0.8 } },
      { zone: "creek", name: "UNDERCUT BANK", has: "an undercut bank under tree roots", o: { clo: 0.1, wind: 0.5, rain: 0.85 } }
    ],
    highbasin: [
      { zone: "boulders", name: "BOULDER CAVE", has: "a hollow under two of them", o: { clo: 0.2, wind: 0.6, rain: 0.9 } },
      { zone: "talus", name: "ROCK SHELF", has: "a rock shelf you can crawl under", o: { clo: 0.1, wind: 0.5, rain: 0.8 } },
      { zone: "krummholz", name: "SPRUCE MAT HOLLOW", has: "a hollow under the thickest mat", o: { clo: 0.2, wind: 0.7, rain: 0.6 } }
    ],
    wrackline: [
      { zone: "logs", name: "LOG JAM HOLLOW", has: "a dry hollow under them", o: { clo: 0.3, wind: 0.7, rain: 0.6 } },
      { zone: "fringe", name: "HOLLOW STUMP", has: "a hollow cedar stump big enough to sit in", o: { clo: 0.2, wind: 0.8, rain: 0.7 } },
      { zone: "bluff", name: "UNDERCUT", has: "an undercut in the bluff face", o: { clo: 0.1, wind: 0.5, rain: 0.85 } }
    ]
  };

  // ---- start cards ----
  // Each changes what you start with or how you are; the start text says so.
  var CARDS = [
    { id: "LIGHTER", not: ["highbasin"], text: "In your jeans pocket there is a cheap lighter. It sloshes when you shake it: not much left.",
      // A lighter that was in a dry bag stays in it (WRACK LINE).
      apply: function (st) { var dry = st.lighter && st.lighter.dry; st.lighter = { uses: 2, wet: false }; if (dry) st.lighter.dry = true; } },
    { id: "FULL BOTTLE", not: ["highbasin"], text: "A half-crushed plastic bottle is in your hoodie pocket, still full.",
      apply: function (st) { st.bottle = { litres: 1, cap: 1, safe: true }; } },
    { id: "ANKLE", not: ["highbasin"], text: "Your ankle is swollen and hot. You must have turned it when you fell.",
      apply: function (st) { st.injuries = (st.injuries || []).concat([{ kind: "SPRAINED ANKLE", hours: 48 }]); } },
    { id: "THIRSTY", text: "Your mouth is dry and your head pounds. You haven't drunk anything in a long time.",
      apply: function (st) { st.body = st.body || {}; st.body.waterShortL = (st.body.waterShortL || 0) + 1.0; } },
    { id: "FED", text: "At least you ate well before this started. You feel strong.",
      apply: function (st) { st.body = st.body || {}; st.body.kcalDeficit = 0; } },
    { id: "LIGHTER DEAD", only: ["highbasin"], text: "You try the lighter. It sparks and nothing more: it's nearly dead.",
      apply: function (st) { if (st.lighter) st.lighter.uses = 1; } },
    { id: "MORE WATER", only: ["highbasin"], text: "You'd filled the bottle at the last stream. It's full.",
      apply: function (st) { if (st.bottle) st.bottle.litres = st.bottle.cap || 1; } },
    { id: "LATE", text: "The light is already going.", late: true, apply: function () {} }
  ];
  // A late start is this long before the season's sunset (2026-12-11; autumn
  // stays 16:30 / 17:00 / 15:30). A season's own `late` hour still wins (spring).
  // LATE_START = the clock times before 2026-12-11, for games saved before then.
  var LATE_BEFORE_MIN = { treeline: 105, highbasin: 100, wrackline: 70 };
  var LATE_START = { treeline: 16.5, highbasin: 17, wrackline: 15.5 };
  function hm(s) { var a = String(s).split(":"); return (+a[0]) * 60 + (+a[1] || 0); }
  function lateStartMin(sc, id, legacy) {
    if (sc.lateStart) return Math.round(sc.lateStart * 60);
    if (legacy || !sc.sunset) return Math.round((LATE_START[id] || 16.5) * 60);
    return Math.round((hm(sc.sunset) - (LATE_BEFORE_MIN[id] || 105)) / 5) * 5;
  }

  // The start text's weather line (sc.startSky: line = the sentence in the text;
  // clear, cloud, rain, snow = what it says in that weather) by the open weather
  // at the first minute, so the words never disagree with the sky.
  function skyKind(w) { return w.rain >= 0.05 ? (w.airC <= 1 ? "snow" : "rain") : w.cloud >= 0.85 ? "cloud" : "clear"; }
  function skyLine(sky, kind) {
    return sky[kind] || (kind === "snow" ? sky.rain : null) || (kind === "cloud" ? sky.clear : null) || sky.line;
  }

  // ---- situation ----
  var SITUATIONS = [
    { id: "SEARCH LATE", apply: function (sc) { Object.keys(sc.levels).forEach(function (k) { var L = sc.levels[k]; L.searchH = Math.min(L.rescueH - 6, L.searchH + 12); }); } },
    { id: "STOMACH BUG", apply: function (sc, r) { sc.start.pending = (sc.start.pending || []).concat([{ kind: "STOMACH ILLNESS", onsetMin: Math.round((18 + r("bug") * 24) * 60), why: "a bug you were already coming down with" }]); } }
  ];

  var cache = {};
  function forGame(base, seed, opts) {
    opts = opts || {};
    // opts.startAt: the game's recorded start (minutes after midnight, g.startAt);
    // opts.legacyLate: a game saved before 2026-12-11 (no g.startAt) keeps the old late clock.
    var key = base.id + "|" + seed + "|" + (opts.season || "") + (opts.startAt != null ? "|@" + opts.startAt : opts.legacyLate ? "|L" : "");
    if (cache[key]) return cache[key];
    var r = function (what) { return World.roll(seed, "vary", base.id, what); };
    var sc = clone(base);
    sc.cacheKey = key;
    sc.base = base.id;
    var picks = { cards: [], situation: null, pattern: null, shelter: null };

    // Season first (it changes the climate, the light and what grows).
    var S = node ? require("./seasons.js") : root.SURVIVAL.seasons;
    if (opts.season && S && S.apply) S.apply(sc, opts.season);
    picks.season = opts.season || null;

    // Start cards: one, sometimes two.
    var deck = CARDS.filter(function (c) { return (!c.only || c.only.indexOf(base.id) >= 0) && (!c.not || c.not.indexOf(base.id) < 0); });
    var n = r("ncards") < 0.4 ? 2 : 1, used = {};
    for (var i = 0; i < n; i++) {
      var c = deck[Math.floor(r("card" + i) * deck.length)];
      if (!c || used[c.id]) continue;
      used[c.id] = true; picks.cards.push(c.id);
      sc.start = sc.start || {}; c.apply(sc.start);
      var said = (c.late && sc.lateText) || (sc.cardText && sc.cardText[c.id]) || c.text;
      sc.start.text = (sc.start.text || "You wake in leaf litter at the edge of a clearing. Your head aches and you are thirsty. You don't know where you are.") + " " + said;
      if (c.late) { var t = lateStartMin(sc, base.id, opts.legacyLate); sc.startHour = Math.floor(t / 60); sc.startMinute = t % 60; }
    }
    if (opts.startAt != null) { sc.startHour = Math.floor(opts.startAt / 60); sc.startMinute = opts.startAt % 60; }

    // Weather: one of the patterns, its times shifted. A late start needs a
    // pattern written for its clock (the script assumes the usual start).
    var cl = sc.climate || CLIMATE[base.id];
    var list = PATTERNS.filter(function (p) { return p.id !== "SCRIPTED" || (!used.LATE && !opts.season); });
    var p = list[Math.floor(r("pattern") * list.length)];
    var shift = Math.round((r("shift") - 0.5) * 8);
    picks.pattern = p.id; picks.shift = shift;
    if (p.id !== "SCRIPTED" && cl) sc.weather = patternWeather(sc, cl, p, shift);
    if (sc.startSky && sc.start && sc.start.text) {
      var kind = skyKind(World.openWeather({ scenario: sc, seed: seed }, 0)), line = skyLine(sc.startSky, kind);
      picks.sky = kind;
      if (line && line !== sc.startSky.line) sc.start.text = sc.start.text.split(sc.startSky.line).join(line);
    }

    // Where things are.
    var zones = Object.keys(sc.zones).filter(function (z) { return !sc.zones[z].exit; });
    Object.keys(MAYBE).forEach(function (k) {
      var at = zones.filter(function (z) { return sc.zones[z].res && sc.zones[z].res[k]; });
      if (!at.length) return;
      var keep = at.filter(function (z) { return r("keep|" + k + "|" + z) < MAYBE[k]; });
      if (!keep.length) keep = [at[Math.floor(r("must|" + k) * at.length)]];
      at.forEach(function (z) {
        if (keep.indexOf(z) >= 0) return;
        var zz = sc.zones[z]; delete zz.res[k];
        if (HAS_WORD[k]) zz.has = zz.has.filter(function (h) { return h.toLowerCase().indexOf(HAS_WORD[k]) < 0; });
      });
    });
    zones.forEach(function (z) {
      var res = sc.zones[z].res;
      if (res && typeof res.fuel === "number" && !sc.zones[z].route) res.fuel = Math.max(2, Math.round(res.fuel * (0.4 + 1.2 * r("fuel|" + z))));
    });
    var spots = SHELTER_SPOTS[base.id];
    if (spots) {
      var spot = spots[Math.floor(r("shelter") * spots.length)];
      picks.shelter = spot.zone;
      spots.forEach(function (s) {
        var zz = sc.zones[s.zone]; if (!zz) return;
        if (s.zone === spot.zone) { zz.overhang = copy(s.o); zz.overhangName = s.name; if (zz.has.indexOf(s.has) < 0) zz.has.push(s.has); }
        else if (zz.overhang) { delete zz.overhang; delete zz.overhangName; zz.has = zz.has.filter(function (h) { return h !== s.has; }); }
      });
      if (sc.shelters && sc.shelters.overhang) sc.shelters.overhang.name = spot.name;
    }

    // Sometimes the situation changes too (felt, never announced).
    if (r("situation") < 0.5) {
      var sit = SITUATIONS[Math.floor(r("which") * SITUATIONS.length)];
      sit.apply(sc, r); picks.situation = sit.id;
    }

    sc.picks = picks;
    cache[key] = sc;
    return sc;
  }

  var api = { forGame: forGame, PATTERNS: PATTERNS, CARDS: CARDS, CLIMATE: CLIMATE, patternWeather: patternWeather, lateStartMin: lateStartMin, skyKind: skyKind, LATE_BEFORE_MIN: LATE_BEFORE_MIN };
  if (node) module.exports = api;
  else { root.SURVIVAL = root.SURVIVAL || {}; root.SURVIVAL.variety = api; }
})(this);
