/* SURVIVAL engine: seasons (owner-approved queue, 2026-12-10). Each scenario's
   own season is its autumn; MIDWINTER and HIGH SUMMER change a scenario copy in
   place (variety.js calls apply() first): the date and the light, the climate
   the weather is built from, what you are wearing, what grows or can be had,
   and the words that would be wrong in that season.
   Physically: midwinter = short days, snow, nights far below freezing, acorns
   buried and eaten, crayfish down in the creek mud, bull kelp died back (it is
   an annual), less shellfish poison; high summer = long days, heat and
   thunderstorms, more water lost sweating (game.js adds it above 24 C), acorns
   and rose hips still green, the summer shellfish-poison blooms.
   window.SURVIVAL.seasons / require(). */
(function (root) {
  "use strict";

  // Words in a place's description that go with a resource that is gone.
  var HAS_WORD = { acorns: "acorns", crayfish: "crayfish", cattail: "cattails", rosehips: "rose bushes", kelp: "kelp", mussels: "mussel beds" };

  var LIST = {
    midwinter: {
      name: "MIDWINTER",
      treeline: {
        month: 0, day: 9, sunrise: "07:30", sunset: "16:50",
        climate: { highC: -1, lowC: -11, wind: 10, storm: 32, rain: 0.5 },
        generated: { untilHours: 400, highC: -1, coolPerDay: 0, swingC: 6, frontChance: 0.35, nightDrop: 10, nightDropVar: 4 },
        // A winter jacket over the hoodie and jeans; boots.
        clothing: [{ clo: 0.75, wetKeep: 0.3 }, { clo: 0.6, wetKeep: 0.7, windBlock: 0.5 }],
        remove: ["acorns", "crayfish"], snow: true,
        intro: "You wake in the snow at the edge of a clearing in a hardwood forest, early January. A winter jacket over a hoodie, jeans, boots, a wool blanket. Nothing in your pockets.",
        startText: "You wake in the snow at the edge of a clearing. Your head aches and you are thirsty. You don't know where you are.",
        say: { drink: "You break the ice at the edge where the water still runs and drink. It is so cold it hurts your teeth." }
      },
      highbasin: {
        month: 0, day: 6, sunrise: "07:20", sunset: "16:45",
        climate: { highC: -5, lowC: -16, wind: 15, storm: 45, rain: 0.4 },
        generated: { untilHours: 400, highC: -5, coolPerDay: 0, swingC: 5, frontChance: 0.3, nightDrop: 11, nightDropVar: 4 },
        // Winter layers: synthetic underneath, a puffy jacket, the shell.
        clothing: [{ clo: 1.3, wetKeep: 0.75 }, { clo: 0.15, wetKeep: 1, windBlock: 0.7, rainBlock: 0.75 }],
        remove: ["rosehips"], snow: true,
        intro: "Early January, high in the mountains on snowshoes. You came down off a pass too fast and your ankle went over between two buried rocks. Your phone took the fall too. You have a day pack: half a litre of water, a lighter with a few lights left, a puffy jacket, a shell, a foil emergency blanket and a granola bar. You were due back at the trailhead tonight.",
        swap: [["The sun is warm on the rocks.", "The sun is bright on the snow and gives no warmth."], ["a small lake", "a small frozen lake"]],
        say: { drink: "You chip through the ice at the outlet, where the water still moves under it, and drink." },
        events: { ELK: "A branch somewhere below lets go of its snow with a soft rush.", PIKA: "Snow slides off a boulder with a hiss and goes quiet." }
      },
      wrackline: {
        month: 0, day: 12, sunrise: "07:55", sunset: "16:40",
        climate: { highC: 7, lowC: 2, wind: 22, storm: 55, rain: 0.8 },
        generated: { untilHours: 400, highC: 7, coolPerDay: 0, swingC: 3, frontChance: 0.6, nightDrop: 3, nightDropVar: 2, frontDrop: 2 },
        remove: ["kelp"], psp: 0.01,
        intro: "Early January on a wild stretch of coast. A winter squall rolled your sea kayak off a rocky point at half past three. You swam to a gravel cove and dragged yourself out, soaked, in a life jacket, a fleece and a paddling jacket. The kayak is gone. A small dry bag clipped to the life jacket held a lighter, a whistle and a granola bar. The light is already going."
      }
    },
    summer: {
      name: "HIGH SUMMER",
      treeline: {
        month: 6, day: 14, sunrise: "05:40", sunset: "20:35",
        climate: { highC: 29, lowC: 16, wind: 6, storm: 30, rain: 0.6 },
        generated: { untilHours: 400, highC: 29, coolPerDay: 0, swingC: 5, frontChance: 0.35, nightDrop: 11, nightDropVar: 3, frontDrop: 7 },
        // T-shirt, shorts, sneakers.
        clothing: { clo: 0.45, wetKeep: 0.3 },
        remove: ["acorns"],
        startBody: { waterShortL: 1.1 },              // a hot morning since your last drink
        intro: "You wake in leaf litter at the edge of a clearing in a hardwood forest, mid-July. The air is heavy and hot. A T-shirt, shorts, sneakers, a wool blanket. Nothing in your pockets.",
        say: { drink: "You lie on the bank and drink until your stomach is tight. The water is cool and tastes of stone." }
      },
      highbasin: {
        month: 6, day: 22, sunrise: "05:45", sunset: "20:40",
        climate: { highC: 19, lowC: 4, wind: 12, storm: 40, rain: 0.5 },
        generated: { untilHours: 400, highC: 19, coolPerDay: 0, swingC: 5, frontChance: 0.35, nightDrop: 13, nightDropVar: 3 },
        remove: ["rosehips"],
        intro: "Late July, high in the mountains. You came down off a pass too fast and your ankle went over on the talus. Your phone took the fall too. You have a day pack: half a litre of water, a lighter with a few lights left, a fleece, a rain shell, a foil emergency blanket and a granola bar. You were due back at the trailhead tonight.",
        events: { ELK: "A cow elk barks an alarm somewhere below, sharp as a dog. Then nothing from the trees." }
      },
      wrackline: {
        month: 6, day: 18, sunrise: "05:30", sunset: "21:10",
        climate: { highC: 17, lowC: 11, wind: 15, storm: 35, rain: 0.3 },
        generated: { untilHours: 400, highC: 17, coolPerDay: 0, swingC: 3, frontChance: 0.3, nightDrop: 4, nightDropVar: 2, frontDrop: 2 },
        psp: 0.15,
        // The swim: salt water swallowed, then hours in the sun and wind on the gravel.
        startBody: { waterShortL: 1.3 },
        intro: "Mid-July on a wild stretch of coast. A fog bank and a breaking swell rolled your sea kayak off a rocky point at half past three. You swam to a gravel cove and dragged yourself out, soaked, in a life jacket, a fleece and a paddling jacket. The kayak is gone. A small dry bag clipped to the life jacket held a lighter, a whistle and a granola bar.",
        swap: [["Rain is blowing in off the water.", "Fog is blowing in off the water."]]
      }
    }
  };

  function apply(sc, season) {
    var S = LIST[season], s = S && S[sc.base || sc.id];
    if (!s) return;
    sc.season = season; sc.seasonName = S.name;
    sc.month = s.month; sc.day = s.day; sc.sunrise = s.sunrise; sc.sunset = s.sunset;
    sc.climate = s.climate;
    sc.generated = s.generated;
    if (s.clothing) sc.clothing = s.clothing;
    if (s.intro) sc.intro = s.intro;
    sc.start = sc.start || {};
    if (s.startText) sc.start.text = s.startText;
    if (s.startBody) { sc.start.body = Object.assign({}, sc.start.body || {}, s.startBody); }
    (s.swap || []).forEach(function (p) {
      if (sc.start.text) sc.start.text = sc.start.text.split(p[0]).join(p[1]);
      if (sc.intro) sc.intro = sc.intro.split(p[0]).join(p[1]);
    });
    if (s.say) { sc.say = sc.say || {}; Object.keys(s.say).forEach(function (k) { sc.say[k] = s.say[k]; }); }
    (s.remove || []).forEach(function (k) {
      Object.keys(sc.zones).forEach(function (z) {
        var zz = sc.zones[z]; if (!zz.res || !zz.res[k]) return;
        delete zz.res[k];
        if (HAS_WORD[k]) zz.has = (zz.has || []).filter(function (h) { return h.toLowerCase().indexOf(HAS_WORD[k]) < 0; });
      });
    });
    if (s.snow) Object.keys(sc.zones).forEach(function (z) { var zz = sc.zones[z]; if (!zz.exit && !zz.route && zz.has) zz.has = ["snow"].concat(zz.has); });
    if (s.psp != null && sc.items) Object.keys(sc.items).forEach(function (k) {
      (sc.items[k].risk || []).forEach(function (rk) { if (rk.kind === "PSP") rk.chance = s.psp; });
    });
    if (s.events && sc.events) sc.events.forEach(function (e) { if (s.events[e.id]) e.text = s.events[e.id]; });
  }

  var api = { LIST: LIST, apply: apply, IDS: ["midwinter", "summer"] };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { root.SURVIVAL = root.SURVIVAL || {}; root.SURVIVAL.seasons = api; }
})(this);
