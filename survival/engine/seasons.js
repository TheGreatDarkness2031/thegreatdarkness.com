/* SURVIVAL engine: seasons (owner-approved queue, 2026-12-10). Each scenario's
   own season is its autumn; MIDWINTER and HIGH SUMMER change a scenario copy in
   place (variety.js calls apply() first): the date and the light, the climate
   the weather is built from, what you are wearing, what grows or can be had,
   and the words that would be wrong in that season.
   Physically: midwinter = short days, snow, nights far below freezing, acorns
   buried and eaten, crayfish down in the creek mud, bull kelp died back (it is
   an annual), less shellfish poison; high summer = long days, heat and
   thunderstorms, more water lost sweating (game.js adds it above 24 C), acorns
   and rose hips still green, the summer shellfish-poison blooms; spring (owner,
   2026-12-11) = mid-April: snowmelt (creeks high and cold from the start, so
   the bottomland floods sooner and every route crossing water soaks you more),
   cold rain and mud, nights near freezing, days lengthening; almost nothing to
   eat yet (last autumn's acorns eaten or sprouting, rose hips gone, crayfish
   still down in the cold water, no new kelp), cattail roots still there; deep
   rotten snow up high slows every step; the sea at its coldest.
   The season follows the calendar (owner, 2026-12-11): seasonFor(date) gives
   it, December-February midwinter, March-May spring, June-August summer,
   September-November autumn (null). A game keeps the season it started in.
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
        climate: { highC: -1, lowC: -13, wind: 10, storm: 32, rain: 0.5 },
        generated: { untilHours: 400, highC: -1, coolPerDay: 0, swingC: 6, frontChance: 0.35, nightDrop: 11, nightDropVar: 5 },
        // A winter jacket over the hoodie and jeans; boots.
        clothing: [{ clo: 0.75, wetKeep: 0.3 }, { clo: 0.6, wetKeep: 0.7, windBlock: 0.5 }],
        remove: ["acorns", "crayfish"], snow: true,
        // Jeans and boots in snow: the legs soak through walking, more in wet snow.
        snowGround: { walkH: 20, walkCap: 27, wetSnowCapAdd: 15, sitH: 3, sitCap: 8 },
        intro: "You wake in the snow at the edge of a clearing in a hardwood forest, early January. A winter jacket over a hoodie, jeans, boots, a wool blanket. Nothing in your pockets.",
        startText: "You wake in the snow at the edge of a clearing. Your head aches and you are thirsty. You don't know where you are.",
        say: { drink: "You break the ice at the edge where the water still runs and drink. It is so cold it hurts your teeth." }
      },
      highbasin: {
        month: 0, day: 6, sunrise: "07:20", sunset: "16:45",
        climate: { highC: -5, lowC: -18, wind: 15, storm: 45, rain: 0.4 },
        generated: { untilHours: 400, highC: -5, coolPerDay: 0, swingC: 5, frontChance: 0.3, nightDrop: 12, nightDropVar: 5 },
        // Winter layers: synthetic underneath, a puffy jacket, the shell.
        clothing: [{ clo: 1.3, wetKeep: 0.75 }, { clo: 0.15, wetKeep: 1, windBlock: 0.7, rainBlock: 0.75 }],
        remove: ["rosehips"], snow: true,
        // Snowshoes and shell trousers: the snow gets in less.
        snowGround: { walkH: 10, walkCap: 15, wetSnowCapAdd: 10, sitH: 3, sitCap: 8 },
        intro: "Early January, high in the mountains on snowshoes. You came down off a pass too fast and your ankle went over between two buried rocks. Your phone took the fall too. You have a day pack: half a litre of water, a lighter with a few lights left, a puffy jacket, a shell, a foil emergency blanket and a granola bar. You were due back at the trailhead tonight.",
        swap: [["The sun is warm on the rocks.", "The sun is bright on the snow and gives no warmth."], ["a small lake", "a small frozen lake"]],
        sky: { cloud: "Low cloud hangs over the snow." },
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
        cards: {
          LIGHTER: "In the pocket of your shorts there is a cheap lighter. It sloshes when you shake it: not much left.",
          "FULL BOTTLE": "A half-crushed plastic bottle lies in the leaves beside you, still full."
        },
        lateText: "It is already evening. The sun is low behind the trees and the shadows are long.",
        intro: "You wake in leaf litter at the edge of a clearing in a hardwood forest, mid-July. The air is heavy and hot. A T-shirt, shorts, sneakers, a wool blanket. Nothing in your pockets.",
        say: { drink: "You lie on the bank and drink until your stomach is tight. The water is cool and tastes of stone." }
      },
      highbasin: {
        month: 6, day: 22, sunrise: "05:45", sunset: "20:40",
        climate: { highC: 19, lowC: 4, wind: 12, storm: 40, rain: 0.5 },
        generated: { untilHours: 400, highC: 19, coolPerDay: 0, swingC: 5, frontChance: 0.35, nightDrop: 13, nightDropVar: 3 },
        remove: ["rosehips"],
        intro: "Late July, high in the mountains. You came down off a pass too fast and your ankle went over on the talus. Your phone took the fall too. You have a day pack: half a litre of water, a lighter with a few lights left, a fleece, a rain shell, a foil emergency blanket and a granola bar. You were due back at the trailhead tonight.",
        lateText: "It is already evening. The sun is low over the ridge and the shadows are long.",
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
        swap: [["Rain is blowing in off the water.", "Fog is blowing in off the water."]],
        sky: { rain: "Rain is blowing in off the water.", clear: "Fog is blowing in off the water." },
        lateText: "The sun is low over the water. You must have lain here for hours."
      }
    },
    spring: {
      name: "SPRING",
      treeline: {
        month: 3, day: 12, sunrise: "06:40", sunset: "19:40",
        climate: { highC: 9, lowC: -1, wind: 10, storm: 30, rain: 0.9 },
        generated: { untilHours: 400, highC: 9, coolPerDay: -0.2, swingC: 6, frontChance: 0.55, nightDrop: 9, nightDropVar: 4 },
        startWet: 30,                                   // a night on soaked ground
        // Snowmelt: the creek runs high before any rain, rises faster and stays up.
        creek: { base: 0.6, fill: 0.7, drainHours: 24 },
        links: { wetAdd: 20, lostAdd: 0.05 },
        remove: ["acorns", "crayfish"], snow: "old snow in the shadows", late: 18,
        intro: "You wake in wet leaf litter at the edge of a clearing in a hardwood forest, mid-April. The trees are still bare and old snow lies in the shadows. A T-shirt, a hoodie, jeans, sneakers, a wool blanket. Nothing in your pockets.",
        startText: "You wake in cold, wet leaf litter at the edge of a clearing. Your head aches and you are thirsty. You don't know where you are.",
        say: { drink: "You crouch at the edge where the creek runs high and cloudy with snowmelt and drink. It is so cold it hurts your teeth." },
        events: { COYOTES: "Spring peepers are shrilling down in the bottomland, hundreds of them. They stop all at once, then start again." }
      },
      highbasin: {
        month: 3, day: 14, sunrise: "06:35", sunset: "19:35",
        climate: { highC: 2, lowC: -9, wind: 14, storm: 42, rain: 0.6 },
        generated: { untilHours: 400, highC: 2, coolPerDay: -0.2, swingC: 5, frontChance: 0.4, nightDrop: 11, nightDropVar: 4 },
        // A base layer and a fleece under the shell; snowshoes.
        clothing: [{ clo: 1.05, wetKeep: 0.75 }, { clo: 0.15, wetKeep: 1, windBlock: 0.7, rainBlock: 0.75 }],
        creek: { base: 0.6 },
        links: { wetAdd: 20, lostAdd: 0.05 },
        walkMult: 1.4,                                  // the ankle, and every step breaks through
        startWet: 25,                                   // wet snow packed into your boots and trouser legs
        remove: ["rosehips"], snow: "deep rotten snow", late: 18,
        intro: "Mid-April, high in the mountains on snowshoes. The snow is deep, and by afternoon it is rotten. You came down off a pass too fast and your ankle went over between two buried rocks. Your phone took the fall too. You have a day pack: half a litre of water, a lighter with a few lights left, a fleece, a rain shell, a foil emergency blanket and a granola bar. You were due back at the trailhead tonight.",
        swap: [["The sun is warm on the rocks.", "The sun is warm on the rocks and the snow around them is wet and sagging."], ["a small lake", "a small lake still white with ice"]],
        say: { drink: "You kneel where meltwater runs off the ice into the outlet and drink. It's so cold it makes your teeth ache." },
        events: { ELK: "Somewhere below, a load of wet snow slides off a spruce and lands with a thud." }
      },
      wrackline: {
        month: 3, day: 16, sunrise: "06:25", sunset: "19:55",
        climate: { highC: 10, lowC: 4, wind: 22, storm: 55, rain: 0.8 },
        generated: { untilHours: 400, highC: 10, coolPerDay: -0.1, swingC: 3, frontChance: 0.6, nightDrop: 3, nightDropVar: 2, frontDrop: 2 },
        creek: { base: 0.3 },
        links: { wetAdd: 20, lostAdd: 0.05 },
        remove: ["kelp"], late: 18.75,
        // The sea is at its coldest of the year: the swim takes more out of you.
        startBody: { coreC: 35.3 },
        intro: "Mid-April on a wild stretch of coast. A spring gale came up fast and rolled your sea kayak off a rocky point at half past three. You swam to a gravel cove through water cold enough to stop your breath and dragged yourself out, soaked, in a life jacket, a fleece and a paddling jacket. The kayak is gone. A small dry bag clipped to the life jacket held a lighter, a whistle and a granola bar.",
        swap: [["Rain is blowing in off the water.", "Cold rain is blowing in off the water."]],
        lateText: "The light is already going. You must have lain here a long time.",
        say: { drink: "You drink from the creek above the tide line. It runs high and brown after the rain and tastes of cedar." },
        events: { SEALIONS: "Out past the point a gray whale blows, a low bushy puff, and is gone." }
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
    if (s.creek) sc.creek = Object.assign({}, sc.creek, s.creek);
    if (s.walkMult) sc.start = Object.assign({}, sc.start, { walkMult: s.walkMult });
    if (s.late) sc.lateStart = s.late;
    // Routes that cross water soak you more; rough ground loses you more often.
    if (s.links) (sc.links || []).forEach(function (l) {
      if (!l[3]) return;
      if (l[3].wet && s.links.wetAdd) l[3].wet = Math.min(100, l[3].wet + s.links.wetAdd);
      if (l[3].rough && s.links.lostAdd) l[3].lost = (l[3].lost || 0) + s.links.lostAdd;
    });
    if (s.clothing) sc.clothing = s.clothing;
    if (s.snowGround) sc.snowGround = s.snowGround;
    if (s.intro) sc.intro = s.intro;
    sc.start = sc.start || {};
    if (s.startText) sc.start.text = s.startText;
    if (s.startWet != null) sc.start.wetPct = Math.max(sc.start.wetPct || 0, s.startWet);
    if (s.startBody) { sc.start.body = Object.assign({}, sc.start.body || {}, s.startBody); }
    if (sc.startSky) sc.startSky = Object.assign({}, sc.startSky);
    (s.swap || []).forEach(function (p) {
      if (sc.start.text) sc.start.text = sc.start.text.split(p[0]).join(p[1]);
      if (sc.intro) sc.intro = sc.intro.split(p[0]).join(p[1]);
      if (sc.startSky) Object.keys(sc.startSky).forEach(function (k) { sc.startSky[k] = sc.startSky[k].split(p[0]).join(p[1]); });
    });
    // The start text's weather line by the weather the game starts in (variety.js).
    if (s.sky && sc.startSky) Object.keys(s.sky).forEach(function (k) { sc.startSky[k] = s.sky[k]; });
    // Start cards in this season's words; a late start by this season's light.
    if (s.cards) sc.cardText = Object.assign({}, sc.cardText || {}, s.cards);
    if (s.lateText) sc.lateText = s.lateText;
    if (s.say) { sc.say = sc.say || {}; Object.keys(s.say).forEach(function (k) { sc.say[k] = s.say[k]; }); }
    (s.remove || []).forEach(function (k) {
      Object.keys(sc.zones).forEach(function (z) {
        var zz = sc.zones[z]; if (!zz.res || !zz.res[k]) return;
        delete zz.res[k];
        if (HAS_WORD[k]) zz.has = (zz.has || []).filter(function (h) { return h.toLowerCase().indexOf(HAS_WORD[k]) < 0; });
      });
    });
    if (s.snow) Object.keys(sc.zones).forEach(function (z) { var zz = sc.zones[z]; if (!zz.exit && !zz.route && zz.has) zz.has = [typeof s.snow === "string" ? s.snow : "snow"].concat(zz.has); });
    if (s.psp != null && sc.items) Object.keys(sc.items).forEach(function (k) {
      (sc.items[k].risk || []).forEach(function (rk) { if (rk.kind === "PSP") rk.chance = s.psp; });
    });
    if (s.events && sc.events) sc.events.forEach(function (e) { if (s.events[e.id]) e.text = s.events[e.id]; });
  }

  // The season for a date: the player's own calendar (local) for a normal game,
  // the challenge's UTC day for the daily one. null = autumn (the base).
  var BY_MONTH = ["midwinter", "midwinter", "spring", "spring", "spring", "summer", "summer", "summer", null, null, null, "midwinter"];
  function seasonOfMonth(m) { return BY_MONTH[((m % 12) + 12) % 12]; }
  function seasonFor(date, utc) { date = date || new Date(); return seasonOfMonth(utc ? date.getUTCMonth() : date.getMonth()); }
  // Names on the screen; "" = autumn.
  var NAMES = { "": "AUTUMN", midwinter: "MIDWINTER", spring: "SPRING", summer: "HIGH SUMMER" };
  function nameOf(season) { return NAMES[season || ""] || NAMES[""]; }

  var api = { LIST: LIST, apply: apply, IDS: ["midwinter", "spring", "summer"], seasonFor: seasonFor, seasonOfMonth: seasonOfMonth, NAMES: NAMES, nameOf: nameOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { root.SURVIVAL = root.SURVIVAL || {}; root.SURVIVAL.seasons = api; }
})(this);
