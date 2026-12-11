/* SURVIVAL ending card (owner-approved queue, 2026-12-10): a picture of how a
   game ended, to save or share, and a link that shows the same card. Nothing
   personal: scenario, level, result, hours, cause or how you came out, the
   marker's fixed words, the daily challenge's day, the score, the season.
   Link: /survival/?card=1.<scenario>.<level>.<how>.<hours>.<cause>.<phrase>.<day>.<score>.<season>
   Every field is checked against fixed lists on the way in; nothing typed by a
   player is ever in it. */
(function (root) {
  "use strict";
  var SCENARIOS = ["treeline", "highbasin", "wrackline"];
  var LEVELS = ["standard", "long", "lost"];
  var SEASONS = ["", "midwinter", "spring", "summer"];
  var CAUSES = ["HYPOTHERMIA", "DEHYDRATION", "INFECTION", "SHELLFISH POISONING", "DROWNING", "STARVATION", "HEAT ILLNESS"];
  // How it ended: G found by the ground search, S spotted from the air, W walked out, D died.
  var HOW = { G: "FOUND BY THE GROUND SEARCH", S: "SPOTTED FROM THE AIR", W: "FOUND THE WAY YOURSELF" };
  var MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

  function phrases() { var M = root.SURVIVAL && root.SURVIVAL.markers || (typeof require === "function" ? require("./markers.js") : null); return M ? M.PHRASES : []; }

  // The card's facts from a finished game.
  function fromGame(g, sc, score) {
    if (!g || !g.over) return null;
    var how = g.over.result !== "RESCUED" ? "D" : g.over.how === "WALKED OUT" ? "W" : g.over.how === "SPOTTED" ? "S" : "G";
    return {
      scenario: g.scenario, level: g.level || "standard", how: how, hours: Math.round(g.over.atMin / 60),
      cause: how === "D" ? Math.max(0, CAUSES.indexOf(g.over.cause)) : -1,
      phrase: how === "D" && g.markerPhrase != null && g.markerPhrase >= 0 ? g.markerPhrase : -1,
      day: g.daily || "", score: Math.max(0, Math.round(score || 0)), season: g.season || ""
    };
  }

  function encode(c) {
    return ["1", c.scenario, c.level, c.how, c.hours, c.cause, c.phrase, c.day, c.score, c.season].join(".");
  }

  function intIn(t, lo, hi) { if (!/^-?\d{1,6}$/.test(t)) return null; var n = Number(t); return n >= lo && n <= hi ? n : null; }
  // The facts from a link's ?card= value, or null when anything is off.
  function decode(s) {
    var f = String(s || "").split(".");
    if (f.length !== 10 || f[0] !== "1") return null;
    var c = { scenario: f[1], level: f[2], how: f[3], hours: intIn(f[4], 0, 9999), cause: intIn(f[5], -1, CAUSES.length - 1),
      phrase: intIn(f[6], -1, phrases().length - 1), day: f[7], score: intIn(f[8], 0, 99999), season: f[9] };
    if (SCENARIOS.indexOf(c.scenario) < 0 || LEVELS.indexOf(c.level) < 0 || "GSWD".indexOf(c.how) < 0 || c.how.length !== 1) return null;
    if (c.hours === null || c.cause === null || c.phrase === null || c.score === null || SEASONS.indexOf(c.season) < 0) return null;
    if (c.day && !/^20\d{6}$/.test(c.day)) return null;
    if (c.how === "D" ? c.cause < 0 : (c.cause !== -1 || c.phrase !== -1)) return null;
    return c;
  }

  function dayLabel(day) { return day ? Number(day.slice(6, 8)) + " " + MONTHS[Number(day.slice(4, 6)) - 1] + " " + day.slice(0, 4) : ""; }

  // The words on the card, top to bottom. scenarios = { id: scenario }.
  function texts(c, scenarios) {
    var sc = scenarios[c.scenario] || {}, L = (sc.levels || {})[c.level] || { name: c.level.toUpperCase() };
    var season = { midwinter: "MIDWINTER // ", spring: "SPRING // ", summer: "HIGH SUMMER // " }[c.season] || "";
    var t = {
      head: "SCENARIO " + (sc.number || 1) + " // " + (sc.name || c.scenario.toUpperCase()) + " // " + season + L.name,
      result: c.how === "D" ? "DEAD" : c.how === "W" ? "WALKED OUT" : "RESCUED",
      detail: (c.how === "D" ? CAUSES[c.cause] : HOW[c.how]) + " // " + c.hours + (c.hours === 1 ? " HOUR" : " HOURS"),
      marker: c.phrase >= 0 ? "UNDER THE MARKER: \"" + phrases()[c.phrase] + "\"" : "",
      daily: c.day ? "DAILY CHALLENGE // " + dayLabel(c.day) : "",
      score: "SCORE " + c.score,
      foot: "THEGREATDARKNESS.COM/SURVIVAL"
    };
    return t;
  }

  // Draw on a 2-D canvas context, 1200 x 630 (the size link previews use).
  var W = 1200, H = 630;
  function fit(ctx, text, max, size, weight, face) {
    do { ctx.font = weight + " " + size + "px " + face; } while (ctx.measureText(text).width > max && --size > 10);
  }
  function draw(ctx, t) {
    var MONO = "'Courier New', Consolas, monospace", ok = t.result !== "DEAD";
    ctx.fillStyle = "#070a08"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#2c3a30"; ctx.lineWidth = 2; ctx.strokeRect(24, 24, W - 48, H - 48);
    ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    ctx.fillStyle = "#5dff8f"; ctx.font = "bold 34px " + MONO; ctx.fillText("S U R V I V A L", 64, 96);
    ctx.fillStyle = "#f0a830"; fit(ctx, t.head, W - 128, 26, "normal", MONO); ctx.fillText(t.head, 64, 150);
    ctx.fillStyle = ok ? "#5dff8f" : "#ff6a4d"; fit(ctx, t.result, W - 128, 120, "bold", MONO); ctx.fillText(t.result, 60, 290);
    ctx.fillStyle = "#d8e6dc"; fit(ctx, t.detail, W - 128, 34, "normal", MONO); ctx.fillText(t.detail, 64, 350);
    var y = 410;
    if (t.marker) { ctx.fillStyle = "#b7c7bc"; fit(ctx, t.marker, W - 128, 28, "normal", MONO); ctx.fillText(t.marker, 64, y); y += 50; }
    if (t.daily) { ctx.fillStyle = "#f0a830"; fit(ctx, t.daily, W - 128, 28, "normal", MONO); ctx.fillText(t.daily, 64, y); }
    ctx.fillStyle = "#5dff8f"; ctx.font = "bold 40px " + MONO; ctx.fillText(t.score, 64, 556);
    ctx.fillStyle = "#6f8375"; ctx.font = "22px " + MONO; ctx.textAlign = "right"; ctx.fillText(t.foot, W - 64, 556); ctx.textAlign = "left";
  }

  var api = { fromGame: fromGame, encode: encode, decode: decode, texts: texts, draw: draw, W: W, H: H, CAUSES: CAUSES, SEASONS: SEASONS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SURVIVAL = root.SURVIVAL || {}; root.SURVIVAL.card = api;
})(typeof window !== "undefined" ? window : globalThis);
