/* SURVIVAL grave markers (owner, 2026-12-10). When a player dies, the page sends
   the place, the game hour, the cause and a last-words phrase from this fixed
   list (Supabase rpc survival_marker_add checks every field against fixed
   lists); other players find the 3 newest markers at each place.
   DISPLAY ONLY: markers never touch the game state, time or rolls, so a replay
   is always exact. The page shows them under the place description. */
(function (root) {
  "use strict";
  // Index = the number stored (0-11). Never reorder; only add at the end (and widen the check in the migration).
  var PHRASES = [
    "TELL THEM I TRIED",
    "SHOULD HAVE STAYED",
    "WATER",
    "IT WAS THE NIGHT",
    "I SAW THE PLANE",
    "KEEP THE FIRE GOING",
    "STAY DRY",
    "I THOUGHT I KNEW THE WAY",
    "NOBODY CAME",
    "TELL MY FAMILY",
    "NOT HERE",
    "SO COLD"
  ];
  var CAUSES = ["HYPOTHERMIA", "DEHYDRATION", "INFECTION", "SHELLFISH POISONING", "DROWNING"];

  // Places a marker can be left: every place but the way-out exits.
  function zones(sc) { return Object.keys(sc.zones).filter(function (z) { return !sc.zones[z].exit; }); }

  function dayOf(sc, hour) { return Math.floor(((sc.startHour || 0) + hour) / 24) + 1; }

  // One marker, as a player comes across it.
  function text(m, sc) {
    var p = m.phrase != null && PHRASES[m.phrase] ? " Under it: \"" + PHRASES[m.phrase] + "\"." : "";
    var what = sc.markerWord || "A small cairn of stones, a stick jammed in it";
    return what + ". Scratched into the wood: " + m.cause + ". DAY " + dayOf(sc, m.hour) + "." + p;
  }

  // The markers at one place (newest first, at most 3), or [].
  function here(all, sc, zone) {
    var list = all && all[zone];
    if (!Array.isArray(list)) return [];
    return list.filter(function (m) { return m && CAUSES.indexOf(m.cause) >= 0 && m.hour >= 0 && m.hour <= 400; }).slice(0, 3).map(function (m) { return text(m, sc); });
  }

  // What the page sends for a finished game, or null (only deaths at a real place).
  function payload(g, sc, phrase, token) {
    if (!g.over || g.over.result !== "DEAD" || CAUSES.indexOf(g.over.cause) < 0) return null;
    if (zones(sc).indexOf(g.zone) < 0 || !/^[0-9a-f]{16}$/.test(token || "")) return null;
    return { p_token: token, p_scenario: sc.id, p_zone: g.zone, p_hour: Math.max(0, Math.min(400, Math.floor(g.over.atMin / 60))),
             p_cause: g.over.cause, p_phrase: phrase != null && phrase >= 0 && phrase < PHRASES.length ? phrase : null };
  }

  var api = { PHRASES: PHRASES, CAUSES: CAUSES, zones: zones, text: text, here: here, payload: payload, dayOf: dayOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { root.SURVIVAL = root.SURVIVAL || {}; root.SURVIVAL.markers = api; }
})(this);
