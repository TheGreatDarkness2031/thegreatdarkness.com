/* SURVIVAL daily challenge (owner, 2026-12-10): one game a day, the same for
   everyone: the scenario, its seed and so its variety (weather, where things
   are, start cards) all come from the UTC date. STANDARD level. Personal games
   keep random seeds. The board is the arcade-style "survival_daily" column of
   the Scores sheet; each score is sent as YYYYMMDD * 10000 + points. */
(function (root) {
  "use strict";
  var ORDER = ["treeline", "highbasin", "wrackline"];
  var GAME = "survival_daily";

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  // "20261210" for a Date (UTC).
  function dayOf(d) { d = d || new Date(); return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()); }
  function dayNumber(day) { return Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8)) / 86400000; }

  // A 31-bit seed from the day (never 0).
  function seedOf(day) {
    var s = "survival daily|" + day, h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return (h % 2147483646) + 1;
  }

  // The season is the challenge day's own (UTC) month (owner, 2026-12-11; was
  // two days in seven): everyone plays the same season that day.
  var SE = typeof module !== "undefined" && module.exports ? require("./seasons.js") : root.SURVIVAL.seasons;
  // The day's game: scenarios take turns, so a week shows all three.
  function pick(day) {
    day = day || dayOf();
    return { day: day, scenario: ORDER[((dayNumber(day) % ORDER.length) + ORDER.length) % ORDER.length], seed: seedOf(day), level: "standard", season: SE.seasonOfMonth(+day.slice(4, 6) - 1) };
  }

  // What the board stores, and back.
  function boardScore(day, points) { return Number(day) * 10000 + Math.max(0, Math.min(9999, Math.round(points))); }
  function fromBoard(n) { n = Math.floor(Number(n)); return { day: String(Math.floor(n / 10000)), points: n % 10000 }; }
  // One day's rows from a board read ([{name, score}]), best first.
  function dayRows(rows, day) {
    return (rows || []).map(function (r) { var b = fromBoard(r.score); return { name: String(r.name || ""), day: b.day, points: b.points }; })
      .filter(function (r) { return r.day === day; })
      .sort(function (a, b) { return b.points - a.points; });
  }

  var api = { GAME: GAME, dayOf: dayOf, seedOf: seedOf, pick: pick, boardScore: boardScore, fromBoard: fromBoard, dayRows: dayRows };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SURVIVAL = root.SURVIVAL || {}; root.SURVIVAL.daily = api;
})(typeof window !== "undefined" ? window : globalThis);
