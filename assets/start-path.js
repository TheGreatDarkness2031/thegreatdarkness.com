// VISITOR PASS (homepage) settings. Edit freely.
//
// SUGGESTED READING: the reading path, in order. Each entry is one record:
//   log: "maintenance" with id = the maintenance log entry number (#1, #42 ...)
//   log: "watch"       with id = the watch log record id (199800001 ...)
// The text is read from the published logs (/data/maintenance/<year>.json,
// /data/watch/WatchLog_<year>.json) when a visitor opens the path, so a
// record changed in the sheet shows its current wording.
// 2026-12-17: the path opens on the last watch (outside evaluations: the
// 1996 study-phase records lost first-time visitors by record 3). The
// founding records stay in the logs and BROWSE RECORDS.
// 2026-12-17: the path is the last watch, in time order (outside evaluations:
// the 1996 study-phase records lost first-time visitors by record 3; a 1998
// record in the middle broke the flow). It ends at the NEXUS terminal.
// 2026-12-18: opens on COMM alone on nights (a fresh stranger review left at
// the keys handoff: an insider name with no stakes).
window.OER_START_PATH = [
  { log: "watch", id: "202605448" },        // 2026-09-23 01:30 COMM: "Alone on nights. Twenty-eight years in the COMM seat..."
  { log: "watch", id: "202605469" },        // 2026-09-25 16:30 Brooks leaves the tape vault keys
  { log: "watch", id: "202605473" },        // 2026-09-25 21:30 COMM: newest record time, as instructed in July
  { log: "watch", id: "202605475" },        // 2026-09-26 02:40 COMM: read the first page of the 1998 log
  { log: "watch", id: "199800662" }         // 1998-06-25 02:40: first night on the floor, the same hour in 1998 (what 02:40 above points to)
];
// 2026-12-18: ends on the 1998 page instead of 06:16 "Going outside to play.",
// which is already on the homepage (second stranger review: the payoff repeated).
// (06:16 "Going outside to play." is on the homepage itself; the path stops
// short of it and hands over to the terminal instead of repeating it.)
