// SHORT CLIPS (owner, 2026-12-01: silent TikTok clips, "build them so I can
// see them"; 2026-12-02: "build what you think will work, and then name the
// files so I know which ones need posted on what days"): 9:16 recordings of
// the live site with a computer-room sound (owner 2026-12-22: no radar
// ping; fan, hum, drive chatter, clicks and keys). No voice, no music.
//
//   node recap/build/clips.mjs <scene[:n]> ...      one clip per argument
//   node recap/build/clips.mjs --week [YYYY-MM-DD]  the 8-day set, first day
//                                                    = the date (default tomorrow)
//   locally: set RECAP_BROWSER=msedge
//
//   node recap/build/clips.mjs --daily YYYY-MM-DD OUTDIR
//                                   the DAILY SHORT (2026-12-07): that day's
//                                   event map, OER-DAILY-BRIEFING-<day>-SHORT.mp4
//                                   + -SHORT.txt (title + caption), posted by hand
//                                   each morning until uploads can be automatic
//
// Scenes: radar[:n] (n = 1st, 2nd, 3rd worst contact, one per monitor),
// countdown, map, personnel, sealed, uptime, records, and (2026-12-07)
// file[:id] (one personnel file), game[:name] (a cabinet's top score, then
// play), log[:n] (a real day in the watch log, LOGS), page[:n] (RESOURCES),
// mapweek (last week's map, zoomed into the worst contact).
// Single clips go to recap/out/clips/OER-CLIP-<SCENE>-<day>.mp4; the week set
// to recap/out/tiktok/<nn>-<DAY>-<MON><dd>-<SCENE>.mp4 plus POSTING.txt
// (what to post which day, with the caption).
//
// Every clip is frame-stepped: the page's animations are paused and moved on
// exactly 1/30 s per frame and each frame is a screenshot, so motion is even
// however slow the capture. Each scene opens the real page (real data),
// skips the entry notice, and never shows a puzzle answer or explains the story.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const RECAP = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(RECAP, "out", "clips");
const WEEK_OUT_DEFAULT = path.join(RECAP, "out", "tiktok");
const SITE = process.env.CLIP_SITE || "https://thegreatdarkness.com";
const CSS = { width: 360, height: 640 };          // smallest phone page (bigger text) ...
const SCALE = 3;                                   // ... recorded at 1080x1920
const VIDEO = { width: CSS.width * SCALE, height: CSS.height * SCALE };
const RATE = 44100;
const FPS = 30;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

function ffmpegPath() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  try { return require("ffmpeg-static"); } catch (e) { return "ffmpeg"; }
}
function run(bin, a) {
  const r = spawnSync(bin, a, { stdio: ["ignore", "ignore", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(path.basename(bin) + " failed: " + String(r.stderr || "").split("\n").slice(-6).join(" | "));
}
// Facility (Central) calendar day of a time, as "02 DEC 2026" and "2026-12-02".
function facilityDay(t) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(t);
  const g = (k) => p.find((x) => x.type === k).value;
  return { iso: g("year") + "-" + g("month") + "-" + g("day"), text: g("day") + " " + MONTHS[Number(g("month")) - 1] + " " + g("year") };
}

// ---------------------------------------------------------------- sound
// One mono WAV: a computer-room bed for the whole clip, plus the events.
// Owner 2026-12-22: "drop the radar ping ... go with computer background
// noise". Before that every clip carried the radar page's 440 Hz tone and
// its ping (900 -> 300 Hz) on every open, tick and sweep contact.
export function soundTrack(seconds, events) {
  const n = Math.ceil(seconds * RATE);
  const a = new Float32Array(n);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  // Fan: white noise through two one-pole low-passes (a soft hiss, no edge),
  // with a slow swell so it doesn't sound like a test tone.
  let l1 = 0, l2 = 0;
  for (let i = 0; i < n; i++) {
    l1 += 0.06 * (rnd() - l1); l2 += 0.06 * (l1 - l2);
    const swell = 1 + 0.12 * Math.sin(2 * Math.PI * 0.23 * i / RATE);
    a[i] = 0.2 * l2 * swell;
  }
  // Power-supply hum: 120 Hz and a little 240 Hz, well under the fan.
  for (let i = 0; i < n; i++) a[i] += 0.004 * Math.sin(2 * Math.PI * 120 * i / RATE) + 0.0015 * Math.sin(2 * Math.PI * 240 * i / RATE);
  const add = (at, len, f) => {
    const s = Math.floor(at * RATE), e = Math.min(n, s + Math.floor(len * RATE));
    for (let i = Math.max(0, s); i < e; i++) a[i] += f((i - s) / RATE);
  };
  // Hard drive: a short burst of seek clicks every 2-6 s (seeded: the same
  // every run).
  let dseed = 23;
  const drnd = () => (dseed = (dseed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let t = 1.1 + drnd() * 2; t < seconds - 0.3; t += 2 + drnd() * 4) {
    const clicks = 3 + Math.floor(drnd() * 5);
    for (let k = 0; k < clicks; k++) add(t + k * (0.018 + drnd() * 0.03), 0.012, (u) => 0.05 * rnd() * Math.exp(-u * 700));
  }
  // A mouse click: press and release 70 ms apart.
  const click = (at, g) => {
    add(at, 0.015, (u) => g * rnd() * Math.exp(-u * 600));
    add(at + 0.07, 0.012, (u) => 0.6 * g * rnd() * Math.exp(-u * 700));
  };
  for (const ev of events) {
    if (ev.at < 0 || ev.at > seconds) continue;
    if (ev.kind === "key") add(ev.at, 0.03, (t) => 0.22 * rnd() * Math.exp(-t * 260));
    else if (ev.kind === "enter") add(ev.at, 0.06, (t) => 0.3 * rnd() * Math.exp(-t * 120));
    else if (ev.kind === "clock") add(ev.at, 0.02, (t) => 0.12 * rnd() * Math.exp(-t * 400));
    else if (ev.kind === "open") click(ev.at, 0.16);
    else if (ev.kind === "tick") click(ev.at, 0.08);
    // Sounds you'd know (2026-12-22, scroll test: "a sound you'd recognise at
    // 0.0"): a badge printer's clunk (low thump + latch), an alarm's two short
    // beeps (1 kHz), a heavier keyboard clack for the first key of a clip.
    else if (ev.kind === "chunk") {
      add(ev.at, 0.09, (u) => 0.32 * Math.sin(2 * Math.PI * 70 * u) * Math.exp(-u * 40) + 0.05 * rnd() * Math.exp(-u * 90));
      add(ev.at + 0.05, 0.02, (u) => 0.18 * rnd() * Math.exp(-u * 500));
    } else if (ev.kind === "beep") {
      for (const o of [0, 0.2]) add(ev.at + o, 0.12, (u) => 0.16 * Math.sign(Math.sin(2 * Math.PI * 1000 * u)) * (u < 0.11 ? 1 : 0));
    } else if (ev.kind === "clack") add(ev.at, 0.05, (t) => 0.4 * rnd() * Math.exp(-t * 150));
    // "ping" (the radar sweep passing a contact) makes no sound now.
  }
  // 50 ms in and out only, so neither end clicks. No fade from silence or
  // black since 2026-12-02 (the first second is the hook), no fade out since
  // 2026-12-09 (owner): black reads as "over" and breaks the loop back to the hook.
  for (let i = 0; i < n; i++) a[i] *= Math.min(1, i / (RATE * 0.05), (n - i) / (RATE * 0.05));
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, a[i])) * 32767), 44 + i * 2);
  return buf;
}

// ---------------------------------------------------------------- caption
// The hook, big, on every frame from the first (2026-12-02: the first posted
// clip lost most viewers at 0:01; the old 17px strip sat under TikTok's own
// "Following | For You" bar and the address under its caption). The box sits
// in the app's safe area: below the top bar (~64 of 640 px), clear of the
// right-hand buttons, with the address inside it instead of at the bottom.
// at: px from the top of the 640 px page (default 84: TikTok's "Following | For You"
// bar covers the top ~10%, checked in TikTok Studio's preview 2026-12-02).
// path (door mode, 2026-12-12): sub is a site address, shown exactly as typed
// (lower case: the site's paths are case-sensitive), no letter spacing, broken
// before its "?" when long (doorPieces), and no fixed address line under it.
// The hook strip (2026-12-22, after a blind scroll test: "the same green box
// on every clip reads as one ad and covers the content"): a slim band with an
// accent bar instead of the glowing box, no address in it (the address is the
// door's job at the end). accent: the series colour (green by default).
let CAP_ACCENT = "#33ff33";
async function caption(page, top, sub, at, path) {
  await page.evaluate(([top, sub, at, path, acc]) => {
    const old = document.getElementById("oerClipCap"); if (old) old.remove();
    const d = document.createElement("div");
    d.id = "oerClipCap";
    d.innerHTML =
      '<div style="position:fixed;left:0;right:40px;top:' + at + 'px;z-index:2147483646;background:rgba(0,0,0,.94);border-left:5px solid ' + acc + ';' +
      'padding:7px 8px 6px 10px;text-align:left;font-family:Courier New,monospace;pointer-events:none">' +
      '<div style="color:#fff;font-size:25px;font-weight:bold;letter-spacing:0;line-height:1.1">' + top + '</div>' +
      '<div style="color:' + acc + ';font-size:' + (path ? '13' : '11') + 'px;font-weight:bold;letter-spacing:' + (path ? '0' : '1px') + ';margin-top:5px">' + sub + '</div></div>';
    document.body.appendChild(d);
  }, [top, sub, at || 84, !!path, CAP_ACCENT]);
}

// THE DOOR (owner, 2026-12-12: clips get views but nobody clicks through):
// every pool clip ends on DOOR_SECONDS more in the same box: the door line
// (something unfinished) over the exact address that finishes it. No fade; the
// clip still loops straight back to the hook on frame 1.
export const DOOR_SECONDS = 2.0;
export const DOOR_PATH_MAX = 38;   // characters per green line (12 px Courier, 288 px)
export function doorPieces(p) {
  const q = p.indexOf("?");
  return p.length > DOOR_PATH_MAX && q > 0 ? [p.slice(0, q), p.slice(q)] : [p];
}
async function showDoor(page, hold, mark, door) {
  await caption(page, door.line, doorPieces(door.path).join("<br>"), 84, true);
  mark("open");
  await hold(DOOR_SECONDS);
}
// Every clip ends on a door (2026-12-16, owner: "rebuild them tonight"; the
// videos got views but nobody came to the site): the weekday scenes too, each
// on the exact address of what it showed, and the caption carries it.
export function withAddr(caption, p) {
  const a = "thegreatdarkness.com" + p;
  if (caption.indexOf(a) >= 0) return caption;
  const c = caption.replace(/ thegreatdarkness\.com\/?\S*/, "");
  const i = c.indexOf(" #");
  return i < 0 ? c + " " + a : c.slice(0, i) + " " + a + c.slice(i);
}
async function endDoor(page, hold, mark, line, p, r) {
  const door = { line, path: "thegreatdarkness.com" + p };
  await showDoor(page, hold, mark, door);
  return Object.assign(r, { door, caption: withAddr(r.caption, p) });
}

// The NEXUS terminal, logged in as guest off camera on an empty screen.
async function terminalReady(page, top, sub) {
  await page.goto(SITE + "/terminal/", { waitUntil: "domcontentloaded" });
  const input = page.locator("input").first();
  await input.waitFor({ timeout: 30000 });
  await page.addStyleTag({ content: ".oer-term-screen{height:calc(100vh - 150px)!important;font-size:15px!important;line-height:1.35!important}" });
  await caption(page, top, sub);
  await sleep(800);
  await input.click();
  const quiet = async (text, wait) => { await page.keyboard.type(text, { delay: 20 }); await page.keyboard.press("Enter"); await sleep(wait); };
  await quiet("guest", 1500);
  await quiet("clear", 400);
  await page.evaluate(() => { const s = document.querySelector(".oer-term-screen"); if (s) s.scrollIntoView({ block: "center" }); });
  await sleep(400);
}
// Typing on camera: seeded key rhythm (the same every run), a sound per key.
function typist(page, hold, mark) {
  let seed = 11;
  const gap = () => 0.06 + ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 80) / 1000;
  return async (text, pause) => {
    for (const ch of text) {
      await page.keyboard.type(ch);
      mark("key");
      await hold(gap());
    }
    await hold(0.18);
    await page.keyboard.press("Enter");
    mark("enter");
    await sleep(150);  // the answer is printed before the next frame
    await hold(pause);
  };
}

// Radar: the worst live contacts, one per monitor, worst first. Opens each
// card off camera and reads its title line ("POWER GRID // ELEVATED").
// The site's short monitor names, in words a stranger reads at a glance,
// and the hashtags that fit each.
const PLAIN = {
  "TEMP DEV": ["TEMPERATURE", "#weather #temperature"], "SEVERE WX": ["SEVERE WEATHER", "#weather #storm"],
  "POWER GRID": ["POWER GRID", "#powergrid #energy"], "EARTHQUAKE": ["EARTHQUAKE", "#earthquake"],
  "WILDFIRE": ["WILDFIRE", "#wildfire"], "VOLCANIC": ["VOLCANO", "#volcano"], "TRANSPORT": ["TRANSPORTATION", "#aviation #travel"],
  "NETWORK": ["INTERNET", "#internet #outage"], "GPS": ["GPS", "#gps #space"], "GPS / NAV": ["GPS", "#gps #space"], "AI INCIDENT": ["AI OUTAGE", "#ai #outage"],
  "SPACE WX": ["SPACE WEATHER", "#spaceweather #sun"], "NEAR-EARTH": ["NEAR-EARTH OBJECT", "#asteroid #space"]
};
const plainTitle = (t) => {
  const parts = t.split("//").map((x) => x.trim());
  const p = PLAIN[parts[0]];
  return { title: (p ? p[0] : parts[0]) + " // " + (parts[1] || ""), tags: p ? p[1] : "#weather" };
};
// The event map Short's hashtags: #arg #unfiction #map, the focused contact's
// monitor tags (PLAIN), then its state when the card names one (severe
// weather #KYwx, others #Alaska, as the social bot tags them). label = the
// dot's aria-label ("EARTHQUAKE: 1 contact, ELEVATED"); card = its card text.
const STATE_NAMES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
  KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi",
  MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island",
  SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico" };
const LOCATED = { "SEVERE WX": 1, "EARTHQUAKE": 1, "WILDFIRE": 1, "VOLCANIC": 1 };
export function focusTags(label, card) {
  const mon = String(label || "").split(":")[0].trim().toUpperCase();
  const p = PLAIN[mon];
  const tags = ["#arg", "#unfiction", "#map"].concat((p ? p[1] : "#earthquake #weather").split(" "));
  if (p && LOCATED[mon]) {
    const text = String(card || "").toUpperCase();
    let code = "", best = Infinity;
    for (const c in STATE_NAMES) {
      const at = [text.search(new RegExp("\\b" + STATE_NAMES[c].toUpperCase() + "\\b")), text.search(new RegExp(", " + c + "\\b"))].filter((i) => i >= 0);
      const i = at.length ? Math.min.apply(null, at) : -1;
      if (i >= 0 && i < best) { best = i; code = c; }
    }
    if (code) tags.push("#" + (mon === "SEVERE WX" ? code + "wx" : STATE_NAMES[code].replace(/ /g, "")));
  }
  return Array.from(new Set(tags)).join(" ");
}
// The daily Short's hook (owner, 2026-12-15: "lead with the biggest event"):
// the contact the clip zooms into, in two short lines, read from its map card.
// The day's count drops to the small line. The same "N REAL EVENTS. ONE DAY."
// every morning had people swiping away (stayed 20% -> 8% by 13 Dec).
// mon = the card's monitor name (map source label), label = its contact line,
// rows = [[KEY, value], ...] from the card. Returns "" when nothing fits.
const UP = (t) => String(t || "").replace(/\s+/g, " ").trim().toUpperCase();
// The agency behind each monitor, for the daily Short's first line.
// Only monitors with one agency behind them (as in assets/source-register.js).
export const SOURCE_OF = { "SEVERE WX": "NWS", "TEMP DEV": "NWS", "EARTHQUAKE": "USGS", "VOLCANIC": "USGS", "SPACE WX": "NOAA SWPC", "POWER GRID": "EIA",
  "WILDFIRE": "NIFC", "NETWORK": "IODA" };
export function mapHeadline(mon, label, rows) {
  const row = {}; (rows || []).forEach((r) => { if (r && r.length >= 2) row[UP(r[0])] = UP(r[1]); });
  const m = UP(mon).split(":")[0].trim(), L = UP(label), parts = L.split("//").map((x) => x.trim()).filter(Boolean);
  const two = (a, b) => a && b ? a.replace(/\.$/, "") + ".<br>" + b.replace(/\.$/, "") + "." : a ? a.replace(/\.$/, "") + "." : "";
  if (!L) return "";
  if (m === "SEVERE WX") {
    const area = (row.AREA || "").split(";")[0].trim();
    return two(row.WARNING || L, area);
  }
  if (m === "EARTHQUAKE") {
    const mag = (row.MAGNITUDE || parts[0] || "").replace(/^M?/, "M");
    const place = row.PLACE || parts[1] || "";
    const near = / OF (.+)$/.exec(place);
    return two(mag + " EARTHQUAKE", near ? "NEAR " + near[1] : place);
  }
  if (m === "TEMP DEV") {
    const dev = /([+-])\s*([\d.]+)\s*F/.exec(row.DEVIATION || parts[1] || "");
    if (!dev) return two(parts[0], parts[1]);
    return two(parts[0] || row.LOCATION, Math.round(Number(dev[2])) + " F " + (dev[1] === "-" ? "BELOW" : "ABOVE") + " NORMAL");
  }
  if (m === "POWER GRID") return two(parts[0], (parts[1] || "").replace(/ VS FORECAST$/, ""));
  if (m === "TRANSPORT") return parts.length >= 3 ? two(parts[1], parts.slice(2).join(" ").replace(/^[A-Z0-9]{3,4} \((.+)\)$/, "$1")) : two(parts[0], parts[1]);
  if (m === "NETWORK") return two("INTERNET OUTAGE", row.REGION || L.replace(/ OUTAGE$/, ""));
  if (m === "AI INCIDENT") return row["PROVIDER STATUS"] ? two(row.PROVIDER || parts[0].split(" ")[0], row["PROVIDER STATUS"]) : two((row.PROVIDER || parts[0].split(" ")[0]) + " AI OUTAGE", "");
  if (m === "VOLCANIC") return two("VOLCANO", parts[0]);
  return two(parts[0], parts[1]);
}
const LEVEL_RANK = { CRITICAL: 4, ELEVATED: 3, WATCH: 2, NOMINAL: 1 };
async function radarContacts(page) {
  const n = await page.locator(".radar-contact").count();
  const seen = [];
  for (let i = 0; i < n; i++) {
    const info = await page.evaluate((i) => {
      const c = document.querySelectorAll(".radar-contact")[i];
      if (!c) return null;
      const r = c.getBoundingClientRect();
      c.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
      const card = document.getElementById("radarDetail");
      const text = card ? card.innerText : "";
      const x = card && card.querySelector(".radar-detail-close");
      if (x) x.click(); else if (card) card.style.display = "none";
      const title = (text.split("\n").map((s) => s.trim()).find((s) => /\/\/ (CRITICAL|ELEVATED|WATCH|NOMINAL)\b/.test(s)) || "").replace(/\s+SEV\s+\d+$/, "");
      return { i, title, size: parseFloat(c.style.width) || 0 };
    }, i);
    if (info && info.title) seen.push(info);
    await sleep(120);
  }
  const level = (t) => LEVEL_RANK[(/\/\/ (\w+)/.exec(t) || [])[1]] || 0;
  seen.sort((a, b) => level(b.title) - level(a.title) || b.size - a.size);
  const out = [], mons = {};
  for (const s of seen) {
    const mon = s.title.split("//")[0].trim();
    if (mons[mon]) continue;
    mons[mon] = 1;
    out.push(s);
  }
  return out;
}

// The event map contact the day clip leads with (owner, 2026-12-15: "prefer
// storms and quakes over temperature, also transportation"): a severe weather,
// earthquake or transportation dot at WATCH or above first, then by level
// (CRITICAL first); a lone dot before a stack of the same rank. A stack is
// fine: its card opens on its worst contact (openMapCard). Remembers the dot's
// map position in window.__clipAt for the zoom.
// Returns its aria-label (or true), false when the map has none.
function pickMapTarget(page) {
  return page.evaluate(() => {
        const all = Array.from(document.querySelectorAll("#blips .blip"));
        const one = all.filter((b) => / 1 contact,/.test(b.getAttribute("aria-label") || ""));
        const lab = (b) => b.getAttribute("aria-label") || "";
        const rank = (b) => /CRITICAL/.test(lab(b)) ? 3 : /ELEVATED/.test(lab(b)) ? 2 : /WATCH/.test(lab(b)) ? 1 : 0;
        const svg = document.getElementById("mapSvg").getBoundingClientRect();
        const inside = (b) => { const r = b.getBoundingClientRect(); return r.top > svg.top + 20 && r.bottom < svg.bottom - 20 && r.left > svg.left + 20 && r.right < svg.right - 20; };
        const lead = (b) => rank(b) < 1 ? 0 : /^(SEVERE WX|EARTHQUAKE):/.test(lab(b)) ? 20 : /^TRANSPORT:/.test(lab(b)) ? 10 : 0;
        const lone = (b) => one.indexOf(b) >= 0 ? 0.5 : 0;
        const score = (b) => lead(b) + rank(b) + lone(b);
        const pool = all.filter(inside);
        pool.sort((a, b) => score(b) - score(a));
        const b = pool[0];
        if (!b) return false;
        // Map position (a zoom step redraws every dot, so no marker survives).
        const c = b.querySelectorAll("circle")[1];
        window.__clipAt = { cx: c.getAttribute("cx"), cy: c.getAttribute("cy") };
        return lab(b) || true;
    });
}
// Clicks the remembered dot; a stack opens as a list, so its first row (the
// stack's worst contact: the map sorts each stack worst first) is clicked too.
async function openMapCard(page) {
  const ok = await page.evaluate(() => {
    const at = window.__clipAt;
    const b = at && Array.from(document.querySelectorAll("#blips .blip")).find((g) => { const c = g.querySelectorAll("circle")[1]; return c && c.getAttribute("cx") === at.cx && c.getAttribute("cy") === at.cy; });
    if (b) b.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return !!b;
  });
  if (ok) await page.evaluate(() => { const r = document.querySelector("#detail .pick"); if (r) r.click(); });
  return ok;
}
// Opens the remembered contact's card, waits for its rows, reads it, closes it.
async function readMapCard(page) {
  if (!(await openMapCard(page))) return null;
  let card = null;
  for (let i = 0; i < 30 && !card; i++) {
    await sleep(200);
    card = await page.evaluate(() => {
      const d = document.getElementById("detail");
      if (!d || d.hidden || !d.querySelector(".kv")) return null;
      const head = d.querySelector(".dh span"), ct = d.querySelector(".ct"), lv = ct && ct.querySelector("span");
      return {
        mon: head ? head.textContent : "",
        label: ct ? ct.textContent.slice(lv ? lv.textContent.length : 0).trim() : "",
        rows: Array.from(d.querySelectorAll(".kv")).map((k) => [k.querySelector("span").textContent, k.querySelector("b").textContent])
      };
    });
  }
  await page.evaluate(() => { const x = document.querySelector("#detail [data-close]"); if (x) x.click(); });
  await sleep(200);
  return card;
}

// ---------------------------------------------------------------- 2026-12-07 series
// Smooth page scroll to y over seconds (eased), one step per frame.
async function glide(page, hold, y, seconds) {
  const from = await page.evaluate(() => scrollY);
  const steps = Math.max(1, Math.round(seconds * FPS)), e = (x) => x * x * (3 - 2 * x);
  await hold(steps / FPS, async (k) => { await page.evaluate((v) => window.scrollTo(0, v), from + (y - from) * e((k + 1) / steps)); });
}
// The Personnel Office data (hr/data.js, built from OER_Personnel).
function hrData() {
  const src = fs.readFileSync(path.join(RECAP, "..", "hr", "data.js"), "utf8");
  const w = {};
  new Function("window", src)(w);
  return w.HR;
}
// The personnel file's opening line: hired, then gone or still there.
export function fileHook(p) {
  const h = p.hire.slice(0, 4);
  if (!p.sep) return "HIRED " + h + ".<br>STILL ON STAFF?";
  const y = p.sep.slice(0, 4);
  return y === h ? "HIRED AND GONE<br>IN " + h + ". WHY?" : "HIRED " + h + ".<br>GONE BY " + y + ". WHY?";
}
// File number n of the weekly series: a fixed shuffled order (no repeat
// for 173 weeks), the same on every machine.
export function pickFile(n, HR) {
  const h = (s) => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0; return x; };
  const pool = HR.people.slice().sort((a, b) => h(a.id) - h(b.id) || (a.id < b.id ? -1 : 1));
  return pool[((n % pool.length) + pool.length) % pool.length];
}
// Games run on requestAnimationFrame + performance.now: both follow the clip
// clock once the first frame is taken (stepPage), so play is even speed.
function clipClockInit() {
  const realRaf = window.requestAnimationFrame.bind(window);
  const realNow = performance.now.bind(performance);
  window.__clipRaf = [];
  window.requestAnimationFrame = (cb) => { if (window.__clipNow === undefined) return realRaf(cb); window.__clipRaf.push(cb); return window.__clipRaf.length; };
  performance.now = () => (window.__clipNow === undefined ? realNow() : window.__clipNow);
}
// Cabinets with simple steady input that plays on camera (cabinet numbers
// as on /arcade/).
export const GAMES = [
  { id: "alieninvaders", cab: "02", name: "ALIEN INVADERS", input: "move-fire" },
  { id: "alienrun", cab: "01", name: "ALIEN RUN", input: "jump" },
  { id: "meteorminer", cab: "07", name: "METEOR MINER", input: "move-fire" },
  { id: "pong", cab: "06", name: "PONG", input: "updown" }
];
// Real days in the watch log (checked on the live page 2026-12-07). Facts
// only; the story is never explained. Hooks rewritten 2026-12-22 as one odd,
// checkable fact from that day's entries (blind scroll test: labels get swiped).
export const LOGS = [
  { day: "2003-08-14", find: /loss of utility power/, hook: "14 AUG 2003. 15:11.<br>THE LIGHTS GO OUT.", caption: "the 2003 northeast blackout, as one monitoring office logged it. where were you? #arg #unfiction #blackout #history #lostmedia" },
  { day: "2000-01-01", find: /New Century/, hook: "ONE PROVIDER DIDN'T<br>ANSWER AT Y2K.", caption: "the y2k rollover on a monitoring office's watch floor. where were you at midnight? #arg #unfiction #y2k #history #lostmedia" },
  { day: "2021-02-15", find: /rotating outages/, hook: "TEXAS GOES DARK.<br>NODE 4 HOLDS.", caption: "the texas freeze, as one monitoring office logged it. where were you? #arg #unfiction #texas #powergrid #history" },
  { day: "2017-08-21", find: /eclipse/, hook: "THE SUN DIMMED.<br>THE GRID NOTICED.", caption: "the 2017 eclipse, as the power grid saw it. logged by one monitoring office. where did you watch it? #arg #unfiction #eclipse #history" },
  { day: "2011-03-11", find: /tsunami/, hook: "02:30. A TSUNAMI<br>BULLETIN ARRIVES.", caption: "the night of the japan earthquake, logged by one monitoring office. where were you? #arg #unfiction #tsunami #history" },
  { day: "2024-04-08", find: /eclipse/, hook: "THE ECLIPSE CROSSED<br>THE GRID. 13:40.", caption: "the 2024 eclipse crossing the power grid, logged by one monitoring office. where did you watch it? #arg #unfiction #eclipse #history" }
];
// Resource pages.
export const RESOURCES = [
  { url: "/hr/?view=board&year=2000", hook: "THE BULLETIN BOARD.<br>2000.", sub: "OER // PERSONNEL OFFICE // ROOM 112", door: "READ THE WHOLE BOARD.", caption: "notices from the oer break room wall. the coffee rule still stands. #arg #unfiction #internetmystery #officelife" },
  { url: "/hr/?view=forms", hook: "THERE IS A FORM<br>FOR EVERYTHING.", sub: "OER // PERSONNEL OFFICE // FORMS RACK", door: "PICK A FORM.", caption: "the personnel office forms rack. every form opens. #arg #unfiction #internetmystery #officelife" },
  { url: "/wiki/", hook: "THE OPERATIONS<br>WIKI.", sub: "OER // WATCH FLOOR // REFERENCE", door: "READ THE WIKI.", caption: "how the watch floor works, written by the people who worked it. #arg #unfiction #internetmystery #lostmedia" },
  { url: "/sources/", hook: "EVERY DOT IS REAL.<br>THE SOURCES.", sub: "OER // SOURCE REGISTER", start: "LIVE DATA", door: "CHECK EVERY SOURCE.", caption: "where every event on the oer radar comes from. usgs, noaa, nws, eia and more. #arg #unfiction #weather #earthquake #data" }
];

// ------------------------------------------------- the weekly Saturday / Sunday pools
// Owner, 2026-12-09: "there are a lot of things we can pick ... before we
// settle on repeats". The weekly set's Saturday and Sunday clips come from
// these two fixed lists, one item a week in order, starting with the set
// built for Monday 21 Dec 2026 (item 0 = Sat 26 / Sun 27 Dec). A week always
// makes the same clip and no item is used twice. Past the end of a list the
// slot falls back to a personnel file and the run prints a warning: add items.
// Kinds: page (a site page, read slowly), doc (a register drawing stepping
// through its revisions, or one form; pictures in recap/docshots/, made by
// the private repo's webtools/clipshots.mjs), term (NEXUS terminal commands).
// stop: text the page read never scrolls down to (a ticket whose door sends
// people to its work log stops above it, so the answer stays on the site).
// door (2026-12-12, owner): { line, path } for the last DOOR_SECONDS, set with
// D(item, line, path): a short all-caps line that leaves something unfinished
// (at most 2 lines of 19 characters, <br> between) and the exact public page
// that finishes it; the caption's address becomes that page. Every claim was
// checked against the site's data (docs/history.md 2026-12-12). Puzzle
// starting points get a flat line and the address only, never a question.
export const POOL_START = "2026-12-21";
const ADDR = "thegreatdarkness.com";
const HRP = "thegreatdarkness.com/hr/", WIKI = "thegreatdarkness.com/wiki/", REG = "thegreatdarkness.com/maintenance/", SUP = "thegreatdarkness.com/support/", TERM = "thegreatdarkness.com/terminal/", MON = "thegreatdarkness.com/monitor/";
const OFFICE = "#arg #unfiction #internetmystery #officelife", ENGT = "#arg #unfiction #engineering #datacenter #retrocomputing";
const form = (id, doc, hook, what) => ({ id, kind: "doc", doc, hook, sub: "OER // PERSONNEL // FORM " + doc, caption: what + " " + HRP + " " + OFFICE });
const wiki = (id, a, hook, what, stop) => ({ id, kind: "page", url: "/wiki/?a=" + a, start: "h2", hook, sub: "OER // OPERATIONS WIKI", stop: stop || "NOTE:", caption: what + " " + WIKI + " #arg #unfiction #internetmystery #lostmedia" });
const drawing = (id, doc, hook, what) => ({ id, kind: "doc", doc, hook, sub: "OER // DRAWING // " + doc, caption: what + " " + REG + " " + ENGT });
const ticket = (id, t, hook, what) => ({ id, kind: "page", url: "/support/?t=" + t, start: "=== TROUBLE TICKET", hook, sub: "OER // IT SUPPORT // " + t, caption: what + " " + SUP + " #arg #unfiction #techsupport #officelife" });
// at: the posted notice (its heading) the read starts on.
const board = (id, y, at, hook, what) => ({ id, kind: "page", url: "/hr/?view=board&year=" + y, start: at, hook, sub: "OER // BULLETIN BOARD // " + y, caption: what + " " + HRP + " " + OFFICE });
const office = (id, view, hook, sub, what, then) => Object.assign({ id, kind: "page", url: "/hr/?view=" + view, hook, sub: "OER // " + sub, caption: what + " " + HRP + " " + OFFICE }, then ? { then } : {});
const monitor = (id, m, hook, name, what, tags) => ({ id, kind: "page", url: "/monitor/" + m + "/", hook, sub: "OER // MONITOR // " + name, caption: what + " " + MON + m + "/ #arg #unfiction " + tags });
const term = (id, cmds, hook, sub, what) => ({ id, kind: "term", cmds, hook, sub, caption: what + " " + TERM + " #arg #unfiction #retrocomputing #terminal" });
const D = (it, line, p) => Object.assign(it, { door: { line, path: ADDR + p }, caption: it.caption.replace(/thegreatdarkness\.com\/\S*/, ADDR + p) });
// The flat line for puzzle starting points (no question, no hint).
const SEE = "SEE FOR YOURSELF.";

// Hooks (owner, 2026-12-15): a specific odd fact or a question, never a bare
// label ("THE STAFF HANDBOOK." / "GPS, WATCHED."): labels and dates kept 5-15%
// watching, "THIS SERVER HASN'T REBOOTED SINCE 1996." 40.7%.
export const SAT_POOL = [
  D(form("form-hr95", "HR-95", "THERE IS A FORM<br>FOR BIRTHDAY CAKE.", "form hr-95, birthday cake allocation sign-up. every slice accounted for."), "LEAP DAY 2000.<br>WHOSE CAKE?", "/maintenance/?rec=1277"),
  D(wiki("wiki-holidays", "holiday-staffing", "CHRISTMAS DAY.<br>SOMEONE IS ON WATCH.", "holidays and weather days, from the oer operations wiki."), "WHO WORKED<br>CHRISTMAS 1998?", "/watch/?year=1998&date=1998-12-25"),
  D(drawing("drw-flr002", "FLR-002", "CRT MONITORS TO<br>AN LED WALL.", "the watch floor layout, every revision. crt monitors to an led wall."), "EVERY SEAT HAD A<br>NAME. ANY DAY.", "/schedule/?view=rotation"),
  D(form("form-hr97", "HR-97", "THE COFFEE BURNER<br>WAS REPLACED TWICE.", "form hr-97, coffee pot incident report. the burner was replaced twice."), "HOW MANY POTS A<br>DAY? IT'S LOGGED.", "/maintenance/?rec=27"),
  D(wiki("wiki-generator", "generator-test", "ONCE A MONTH.<br>NEVER AT TURNOVER.", "the monthly generator test, from the oer operations wiki."), "HOW DID THE FIRST<br>MONTHLY TEST GO?", "/maintenance/?rec=173"),
  D(Object.assign(ticket("tkt-usb", "TT-2009-0008", "THE USB STICK<br>DOES NOTHING.", "a 2009 trouble ticket from the oer watch floor. closed, no fault."), { stop: "WORK LOG" }), "CLOSED, NO FAULT.<br>READ THE WORK LOG.", "/support/?t=TT-2009-0008"),
  D(form("form-hr94", "HR-94", "THERE IS A FORM<br>FOR REPLY-ALL.", "form hr-94, reply-all incident report."), "IT HAPPENED AGAIN<br>IN 2016.", "/hr/?view=board&year=2016"),
  D(drawing("drw-rck02", "RCK-02", "200 GB IN 1997.<br>120 PB IN 2025.", "storage and tape, row b, every revision since 1997."), "EVERY REVISION<br>SINCE 1997.", "/maintenance/?view=register&doc=RCK-02"),
  D(form("form-hr96", "HR-96", "A FORM TO ASK<br>FOR A FORM.", "form hr-96, request for authorization to request a form."), "EVERY OTHER FORM<br>IS IN THE RACK.", "/hr/?view=forms"),
  D(wiki("wiki-clocks", "clock-change-nights", "02:00 BECOMES 03:00.<br>THE NIGHT WATCH.", "clock-change nights, from the oer operations wiki."), "THE MICROWAVE<br>NEVER CHANGED.", "/maintenance/?rec=370"),
  D(drawing("drw-flr001", "FLR-001", "THE MACHINE ROOM.<br>1996 TO 2024.", "the machine room floor plan, every revision since 1996."), "WHERE WERE THE<br>SPARE PARTS KEPT?", "/maintenance/?rec=1159"),
  D(ticket("tkt-chair", "TT-2004-0030", "THE CHAIR WON'T<br>STAY UP.", "a 2004 trouble ticket from the oer watch floor. referred to facilities."), "WHOSE CHAIRS WERE<br>THE FIRST ONES?", "/watch/?rec=199800116"),
  D(form("form-hr91", "HR-91", "THERE IS A FORM<br>FOR THE STAPLER.", "form hr-91, office supply reassignment request (stapler)."), "WHERE ARE THE<br>GOOD PENS KEPT?", "/watch/?rec=200503701"),
  D(wiki("wiki-tapevault", "tape-vault", "EVERY TAPE<br>SINCE 1996.", "the tape vault, from the oer operations wiki."), "WHO HAD THE<br>VAULT KEY IN 2003?", "/maintenance/?rec=2022"),
  D(drawing("drw-net001", "NET-001", "10 MB/S IN 1996.<br>800 GB IN 2025.", "the local network, every revision since 1996."), "WHERE DID THE OLD<br>NETWORK GO?", "/maintenance/?rec=1405"),
  D(ticket("tkt-dst", "TT-2007-0028", "TWO PCS MISSED<br>DAYLIGHT TIME.", "a 2007 trouble ticket: the year the clocks changed early."), "TWO DAYS BEFORE,<br>THE LOG SAID...", "/watch/?rec=200701396"),
  D(form("form-hr92", "HR-92", "THERE IS A FORM<br>FOR THE FRIDGE.", "form hr-92, shared refrigerator clean-out notice. every other friday, 18:30."), "THE MUSTARD. WHAT<br>HAPPENED TO IT?", "/hr/?view=board&year=2023"),
  D(wiki("wiki-fire", "fire-suppression", "FIRST THE BELL.<br>THEN THE HORN.", "fire alarm and clean-agent suppression, from the oer operations wiki."), "THE FIRST DRILL<br>FAILED. WHY?", "/maintenance/?rec=112"),
  D(drawing("drw-siteb", "SITE-B-001", "THE OTHER<br>WATCH FLOOR.", "the alternate operations site, every revision since 1997."), "WHO SHARED ITS<br>GENERATOR?", "/maintenance/?rec=302"),
  D(ticket("tkt-first", "TT-2002-0001", "TICKET NUMBER ONE.<br>2002.", "the first trouble ticket at oer."), "THERE ARE OVER<br>4,000 MORE.", "/support/"),
  D(form("form-hr93", "HR-93", "THERE IS A FORM<br>FOR THE THERMOSTAT.", "form hr-93, thermostat adjustment request."), "WHO NEEDS A COAT?<br>IT'S LOGGED.", "/maintenance/?rec=523"),
  D(wiki("wiki-cooling", "cooling-alarm", "27 C IS NORMAL.<br>32 C IS NOT.", "the machine room temperature alarm runbook, from the oer operations wiki."), "WHAT WAS LEFT ON<br>THE TAPE LIBRARY?", "/maintenance/?rec=184"),
  D(drawing("drw-node", "NODE-001", "EIGHT NODES.<br>ONE LAYOUT.", "the regional node standard layout, n1 to n8, every revision since 1996."), "HURRICANE WEEKEND.<br>WHAT DID N4 DO?", "/maintenance/?rec=686"),
  D(Object.assign(ticket("tkt-ransom", "TT-2017-0080", "\"ARE WE<br>EXPOSED?\"", "a 2017 trouble ticket from the oer watch floor."), { stop: "WORK LOG" }), "THE ANSWER IS IN<br>THE WORK LOG.", "/support/?t=TT-2017-0080"),
  D(form("form-hr98", "HR-98", "THERE IS A FORM<br>FOR PARKING.", "form hr-98, parking space dispute resolution."), "WHOSE SPACE IS IT?<br>THE BOARD SAYS.", "/hr/?view=board&year=1998"),
  D(wiki("wiki-logentries", "watch-log-entries", "SOMEBODY WILL READ<br>YOUR ENTRY.", "writing watch log entries, from the oer operations wiki."), "OVER 214,000<br>ENTRIES. READ ONE.", "/watch/"),
  D(drawing("drw-pwr005", "PWR-005", "TWO GENERATORS.<br>ONE MONTHLY TEST.", "the generator plant, every revision since 2005."), "HOW LONG DID THE<br>OLD ONE RUN?", "/maintenance/?rec=4173"),
  D(form("form-hr99", "HR-99", "THERE IS A FORM<br>FOR YOUR LUNCH.", "form hr-99, unclaimed lunch container notice."), "THANKSGIVING 1998.<br>WHO BROUGHT FOOD?", "/watch/?rec=199803988")
];

export const SUN_POOL = [
  D(term("term-who", [["who", 4.4], ["date", 3.8]], "GUEST ACCESS.<br>WHO ELSE IS ON?", "NEXUS // GUEST ACCESS OPEN", "the nexus server still answers. guest access still works."), SEE, "/terminal/"),
  D(board("board-1998", 1998, "OPERATIONS BEGIN", "THE FIRST NOTICES<br>ON THE WALL. 1998.", "notices from the oer break room wall, the year the watch floor opened."), "WHO WERE THE<br>FIRST EIGHTEEN?", "/hr/?view=wall&year=1998"),
  D(term("term-home", [["ls /home", 3.0], ["ls -l /home/cbrooks", 5.2]], "THE HOME FOLDERS.<br>GUEST ACCESS.", "NEXUS // /HOME", "home folders on the nexus server, as a guest sees them."), SEE, "/terminal/"),
  D(board("board-1999", 1999, "YEAR-END STAFFING", "NO LEAVE OVER<br>THE Y2K ROLLOVER.", "the 1999 bulletin board at oer. fire drills and the y2k rollover."), "WHAT HAPPENED AT<br>MIDNIGHT? LOGGED.", "/watch/?year=2000&date=2000-01-01"),
  D(office("phone-tree", "phone&year=1998", "WHO CALLS YOU<br>AT 3 AM?", "CALL-OUT TREE", "who calls whom when the watch needs everyone. 1998, then 2026.", { url: "/hr/?view=phone&year=2026", at: 5.0 }), "WHO CALLS YOU?<br>PICK ANY YEAR.", "/hr/?view=phone"),
  D(Object.assign(ticket("tkt-ttya01", "TT-2013-0098", "NO PORT. NO OWNER.<br>IT STILL ANSWERS.", "a 2013 trouble ticket from oer engineering. closed, referred."), { stop: "WORK LOG" }), SEE, "/support/?t=TT-2013-0098"),
  D(board("board-2001", 2001, "BADGE PHOTOGRAPHS", "BADGE PHOTOS.<br>FRIDAY 26 OCTOBER.", "the 2001 bulletin board at oer. new badges for everyone."), "EVERY FACE ON<br>STAFF IN 2001.", "/hr/?view=wall&year=2001"),
  D(board("board-2007", 2007, "DAYLIGHT SAVING TIME CHANGE", "THE CLOCKS CHANGE<br>EARLY THIS YEAR.", "the 2007 bulletin board at oer. daylight saving time moved."), "TWO PCS DIDN'T<br>GET THE MEMO.", "/support/?t=TT-2007-0028"),
  D(Object.assign(drawing("drw-rck01", "RCK-01", "ROW A.<br>RETAINED, POWERED.", "rack elevations, row a, every revision since 1997."), { whole: true }), SEE, "/maintenance/?view=register&doc=RCK-01"),
  D(board("board-2011", 2011, "THERMOSTAT", "SWEATERS ARE IN<br>THE SUPPLY ROOM.", "the 2011 bulletin board at oer. the thermostat is set for the equipment."), "THE THERMOSTAT<br>FORM IS STAMPED...", "/tools/document/?doc=HR-93"),
  D(office("org-chart", "org", "173 PEOPLE.<br>EVERY FILE IS OPEN.", "ORG CHART", "the oer org chart."), "FIND ANYONE.<br>READ THEIR FILE.", "/hr/?view=directory"),
  D({ id: "wiki-deleted", kind: "page", url: "/wiki/?a=row-a-retained-racks", start: "h2", hook: "THIS PAGE HAS<br>BEEN DELETED.", sub: "OER // OPERATIONS WIKI", caption: "a page from the oer operations wiki. " + WIKI + " #arg #unfiction #internetmystery #lostmedia" }, SEE, "/wiki/?a=row-a-retained-racks"),
  D(board("board-2016", 2016, "REPLY-ALL", "PLEASE CHECK THE<br>RECIPIENT LIST.", "the 2016 bulletin board at oer. reply-all happened."), "WHAT DOES HR-94<br>ASK YOU?", "/tools/document/?doc=HR-94"),
  D(office("contractors", "contractors", "THE CONTRACTORS.<br>WHO ELSE COMES IN.", "CONTRACTORS", "the contractors who keep the oer facility running."), SEE, "/hr/?view=contractors"),
  D(monitor("mon-quake", "quake", "EVERY EARTHQUAKE.<br>LOGGED LIVE.", "EARTHQUAKE", "the oer earthquake monitor. real data, live.", "#earthquake #data"), "THIS IS LIVE.<br>RIGHT NOW.", "/monitor/quake/"),
  D(board("board-2023", 2023, "BREAK ROOM", "THE MUSTARD DID NOT<br>MAKE THE MOVE.", "the 2023 bulletin board at oer. a new break room refrigerator."), "HOW LONG WAS THE<br>MUSTARD THERE?", "/tools/document/?doc=HR-92"),
  D(office("handbook", "handbook", "READ THIS BEFORE<br>YOUR FIRST WATCH.", "HANDBOOK", "the oer staff handbook."), "NO FOOD AT THE<br>CONSOLES. EXCEPT...", "/maintenance/?rec=601"),
  D(monitor("mon-spacewx", "spacewx", "SOMEONE IS STILL<br>WATCHING THE SUN.", "SPACE WEATHER", "the oer space weather monitor. real data, live.", "#spaceweather #sun"), "THE SUN TODAY.<br>LIVE.", "/monitor/spacewx/"),
  D(board("board-2002", 2002, "REPORT COVER SHEETS", "THE REVISED<br>COVER SHEET.", "the 2002 bulletin board at oer. report cover sheets, rev. 3."), "WHAT CHANGED IN<br>REV. 3? READ IT.", "/tools/document/?doc=HR-90"),
  D({ id: "schedule", kind: "page", url: "/schedule/", hook: "WHO WAS ON WATCH<br>ON YOUR BIRTHDAY?", sub: "OER // WATCH SCHEDULE", caption: "two crews, day and night, every day of the year. thegreatdarkness.com/schedule/ #arg #unfiction #internetmystery #shiftwork" }, "PICK ANY DATE.", "/schedule/?view=rotation"),
  D(monitor("mon-volcano", "volcano", "EVERY VOLCANO<br>ON WATCH.", "VOLCANIC", "the oer volcano monitor. real data, live.", "#volcano #data"), "WHICH ONES ARE<br>ON WATCH NOW?", "/monitor/volcano/"),
  D(board("board-2004", 2004, "NORTH LOT RESEALING", "NORTH LOT CLOSED.<br>24-25 JULY.", "the 2004 bulletin board at oer."), "WHO GETS THE<br>SPACE? SEE HR-98.", "/tools/document/?doc=HR-98"),
  D(monitor("mon-neo", "neo", "ROCKS PASSING<br>EARTH. LOGGED.", "NEAR-EARTH", "the oer near-earth object monitor. real data, live.", "#asteroid #space"), "WHAT PASSES EARTH<br>THIS WEEK?", "/monitor/neo/"),
  D({ id: "floor", kind: "page", url: "/floor/", hook: "EVERY SCREEN HERE<br>IS REAL DATA.", sub: "OER // WATCH FLOOR", caption: "the oer watch wall: every monitor, live. thegreatdarkness.com/floor/ #arg #unfiction #data #weather" }, "EVERY MONITOR.<br>LIVE.", "/floor/"),
  D(monitor("mon-gps", "gps", "IS GPS OK<br>RIGHT NOW?", "GPS / NAV", "the oer gps monitor. real data, live.", "#gps #space"), "THIS IS LIVE.<br>RIGHT NOW.", "/monitor/gps/"),
  D(monitor("mon-wildfire", "wildfire", "EVERY WILDFIRE.<br>LOGGED LIVE.", "WILDFIRE", "the oer wildfire monitor. real data, live.", "#wildfire #data"), "WHAT'S BURNING<br>RIGHT NOW?", "/monitor/wildfire/")
];

// THE TAPE (owner, 2026-12-22: "do all of them, what do we have to lose"):
// cuts from the 1998 new-staff orientation tape, one a week. The tape is
// built privately (C:\TGD\films); films/tape_cuts.mjs makes each cut a
// finished vertical clip (this hook box, the speaker's line under the
// picture, this door for the last DOOR_SECONDS) and the release "tape-cuts"
// holds them as TAPE-NN.mp4; the weekly job downloads the week's cut.
// from / to = seconds in the tape, cut on its own pauses.
const tape = (id, from, to, hook, quote, who, line, p, what) => ({ id, from, to, hook, sub: "OER // ORIENTATION TAPE // OCT 1998", quote, who,
  door: { line, path: ADDR + p }, caption: what + " " + ADDR + p + " #arg #unfiction #analoghorror #vhs #trainingvideo" });
export const TAPE_CUTS = [
  tape("tape-welcome", 31.9, 46.0, "A TRAINING TAPE<br>FROM OCTOBER 1998.", "\u201cEvery hour since then, somebody has been in every seat.\u201d", "NARRATOR",
    "EVERY HOUR SINCE.<br>IT'S ALL LOGGED.", "/watch/?year=1998&date=1998-07-01", "new staff orientation, oer watch floor, october 1998."),
  tape("tape-lastword", 474.6, 493.4, "\u201cREAD WHAT THE LAST<br>WATCH LEFT YOU.\u201d", "\u201cLeave the next one something better.\u201d", "R. KOWALSKI // WATCH LEAD",
    "THE LAST WATCH.<br>READ IT.", "/", "the last word on the oer orientation tape, 1998."),
  Object.assign(tape("tape-line3", 313.3, 327.2, "LINE 3 ALSO RINGS<br>IN ENGINEERING.", "\u201cThey were very nice about it.\u201d", "J. TILLMAN // COMM",
    "WHO CALLS WHOM?<br>1998.", "/hr/?view=phone&year=1998", "comm, from the oer orientation tape, 1998."), { ring: true }),
  tape("tape-log", 375.6, 385.0, "\u201cSOMEBODY WILL READ<br>YOUR ENTRY.\u201d", "\u201cWrite so they can.\u201d", "NARRATOR",
    "OVER 214,000<br>ENTRIES. READ ONE.", "/watch/", "the watch log, from the oer orientation tape, 1998."),
  tape("tape-dontknow", 179.2, 201.5, "NEVER FIRED FOR<br>\u201cI DON'T KNOW YET.\u201d", "\u201cSay so. Then find out.\u201d", "R. KOWALSKI // WATCH LEAD",
    "FIND ANYONE.<br>READ THEIR FILE.", "/hr/?view=directory", "the lead, from the oer orientation tape, 1998."),
  tape("tape-nights", 340.1, 363.3, "SAME JOB.<br>LIGHTS DOWN.", "\u201cWatch relieved.\u201d", "W. DUNMORE // NIGHT WATCH",
    "WHO HAD THE NIGHT?<br>PICK ANY DATE.", "/schedule/?view=rotation", "night watch, from the oer orientation tape, 1998."),
  tape("tape-unknown", 257.0, 278.2, "\u201cWE DO NOT KNOW.<br>SO WE WRITE THAT.\u201d", "\u201cPossible relationship, not confirmed.\u201d", "H. SALAZAR // CORRELATION",
    "EVERY REAL EVENT.<br>LOGGED TODAY.", "/map/", "correlation, from the oer orientation tape, 1998."),
  tape("tape-mute", 327.7, 338.9, "SEVEN JOINED.<br>THE EIGHTH ON MUTE.", "\u201cYou always call them back.\u201d", "J. TILLMAN // COMM",
    "EIGHT NODES.<br>ONE LAYOUT.", "/maintenance/?view=register&doc=NODE-001", "the first bridge test, from the oer orientation tape, 1998.")
];
export const tapeFile = (n) => "TAPE-" + String(n + 1).padStart(2, "0") + ".mp4";

// FROM THE SERVER (owner, 2026-12-22): a numbered series of guest sessions
// on the NEXUS host, Mondays, the format that holds people (terminal clips
// 29.8% stayed on YouTube, arcade 7.8%). Only what a guest login shows; hooks
// say only what the screen shows (no idle counts or day counts that change
// between recording and posting). Near the puzzle trail: SEE + the terminal.
// Never finger, auth.log or /var/log listings (puzzle paths; tests check).
// font: smaller text for the wide listings (ps, df, netstat, last).
const server = (id, n, cmds, hook, what, line, p, font) => Object.assign(
  D(term(id, cmds, hook, "FROM THE SERVER // " + String(n).padStart(2, "0"), what), line, p), font ? { font } : {});
export const SERVER_SERIES = [
  server("server-ps", 1, [["ps aux", 7.0]], "THESE PROCESSES<br>STARTED IN 1996.", "the process list on the nexus server. still running.", SEE, "/terminal/?guest=1", 10),
  server("server-df", 2, [["df", 6.0]], "8 TB OF TAPE.<br>STILL MOUNTED.", "the disks on the nexus server. the tape vault is still mounted.", "WHAT'S IN THE<br>TAPE VAULT?", "/wiki/?a=tape-vault", 10),
  server("server-last", 3, [["last", 6.5]], "WHO LOGGED IN<br>LAST SUMMER?", "the login record on the nexus server.", SEE, "/terminal/?guest=1", 10),
  server("server-w", 4, [["w", 4.2]], "ONE USER NEVER<br>LOGGED OUT.", "guest access on the nexus server. one session is still open.", SEE, "/terminal/?guest=1", 8),
  server("server-netstat", 5, [["netstat", 7.0]], "ONE LINE IS STILL<br>CONNECTED.", "the network connections on the nexus server.", SEE, "/terminal/?guest=1", 10)
];
// The odd thing on each screen, marked in amber once it prints (2026-12-22,
// scroll test: "put the hook inside the content, not on top of it").
const SERVER_HI = { "server-w": "\\d+days", "server-ps": "\\b1996\\b", "server-df": "/vault", "server-last": "ttyA01", "server-netstat": "ESTABLISHED" };
SERVER_SERIES.forEach((x) => { if (SERVER_HI[x.id]) x.hi = SERVER_HI[x.id]; });
// THE BADGES (owner, 2026-12-22): one person through every badge they were
// issued, Wednesdays. Everyone with 3+ badges, most badges first.
export function badgePeople(HR) {
  const by = {};
  for (const b of HR.badges) if (b.img) (by[b.emp] = by[b.emp] || []).push(b);
  return HR.people.filter((p) => (by[p.id] || []).length >= 3)
    .map((p) => ({ p, badges: by[p.id].sort((a, b) => (a.issue < b.issue ? -1 : 1)) }))
    .sort((a, b) => b.badges.length - a.badges.length || (a.p.hire < b.p.hire ? -1 : a.p.hire > b.p.hire ? 1 : 0));
}
const NUM = ["ZERO", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE"];
// The week's item of a series (n from 0), or null past its end.
export const seriesPick = (list, n) => (n >= 0 && n < list.length ? list[n] : null);

// Which pool item a weekly set (its Monday, ms) uses; past the end a
// personnel file number (fileBase + week) and a warning.
export function poolWeek(mon) {
  return Math.round((mon - Date.parse(POOL_START + "T12:00:00Z")) / (7 * 86400000));
}
export function poolPick(pool, mon, fileBase) {
  const w = poolWeek(mon);
  if (w >= 0 && w < pool.length) return ["pool", { item: pool[w], tag: pool[w].id.toUpperCase() }];
  console.log("::warning::clip pool used up (week " + w + "): a personnel file instead. Add items to SAT_POOL / SUN_POOL.");
  return ["file", { n: fileBase + Math.max(0, w) }];
}

// ---------------------------------------------------------------- scenes
// run(page, { hold, mark, opts }) -> { hook, sub, caption } for POSTING.txt.
// hold(seconds[, onFrame]) takes frames; mark(kind) notes a sound now.
const SCENES = {
  // The sweep turns from the first frame, a ping each time it passes a
  // contact, then that contact's card, then the scope spins on.
  radar: {
    async run(page, { hold, mark, opts }) {
      await page.goto(SITE + "/radar/", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".radar-contact", { timeout: 45000 }).catch(() => {});
      await sleep(2500);
      const list = await radarContacts(page);
      const pick = list[Math.min(list.length - 1, Math.max(0, (opts.n || 1) - 1))];
      const day = facilityDay(new Date()).text;
      const plain = pick ? plainTitle(pick.title) : null;
      const monName = plain ? plain.title.split("//")[0].trim() : "";
      const level = plain ? (plain.title.split("//")[1] || "").trim() : "";
      const hook = plain ? "REAL " + monName + "<br>ALERT." : "THIS RADAR SHOWS<br>REAL EVENTS.";
      const sub = (level ? "LEVEL " + level + " // " : "REAL CONTACT // ") + day;
      // The hook under the scope (over the sources list), so the scope and
      // the ringed dot stay clear; still above TikTok's caption area.
      const under = await page.evaluate(() => {
        // The "SCANNING // n CONTACTS" bar just under the scope (~403 of 640).
        const bar = document.querySelector(".radar-status");
        return bar ? Math.round(bar.getBoundingClientRect().top) : 0;
      });
      // Bottom of the box stays above TikTok's caption area (~500 of 640).
      await caption(page, hook, sub, under > 200 && under < 420 ? under : 84);
      // A ring on the chosen dot from the first frame, so the eye has a target
      // before the card opens (the card opened at 4.2 s before 2026-12-02).
      if (pick) await page.evaluate((i) => {
        const c = document.querySelectorAll(".radar-contact")[i];
        if (!c) return;
        const r = c.getBoundingClientRect();
        const ring = document.createElement("div");
        ring.id = "oerClipRing";
        ring.style.cssText = "position:fixed;z-index:2147483645;pointer-events:none;border:3px solid #ff3b3b;border-radius:50%;" +
          "box-shadow:0 0 12px #ff3b3b;left:" + (r.left + r.width / 2 - 22) + "px;top:" + (r.top + r.height / 2 - 22) + "px;width:44px;height:44px";
        ring.animate([{ transform: "scale(1.6)", opacity: 0.2 }, { transform: "scale(1)", opacity: 1 }], { duration: 700, iterations: Infinity, direction: "alternate" });
        document.body.appendChild(ring);
      }, pick.i);
      await sleep(600);
      await hold(1.0);
      const opened = pick && await page.evaluate((i) => {
        const c = document.querySelectorAll(".radar-contact")[i];
        if (!c) return false;
        const r = c.getBoundingClientRect();
        c.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
        return true;
      }, pick.i);
      await page.evaluate(() => { const ring = document.getElementById("oerClipRing"); if (ring) ring.remove(); });
      if (opened) mark("open");
      await hold(4.0);
      await page.evaluate(() => {
        const x = document.querySelector("#radarDetail .radar-detail-close");
        if (x) x.click(); else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      mark("tick");
      await hold(2.2);
      const mon = plain ? plain.title.split("//")[0].trim().toLowerCase() : "radar";
      return { hook, sub, caption: "a real " + mon + " alert on the OER radar, " + day.toLowerCase() + ". every dot is a real event. #arg #unfiction #radar " + (plain ? plain.tags : "#weather") };
    }
  },

  // Homepage: the X header, a slow drift down to the countdown, the seconds
  // ticking. Visits are not counted (the counter calls are blocked).
  countdown: {
    async run(page, { hold, mark }) {
      await page.route(/rpc\/home_visit|[?&]hit=1/, (r) => r.abort());
      await page.goto(SITE + "/", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#timeLine", { timeout: 30000 });
      await sleep(2500);
      const hook = "THIS SITE IS COUNTING DOWN.";
      const sub = "01 JULY 2031 // 12:00 UTC";
      await caption(page, hook, sub);
      await page.evaluate(() => {
        window.__clipEachStep = () => { if (typeof updateCountdown === "function") updateCountdown(); };
      });
      const dist = await page.evaluate(() => {
        const box = document.querySelector(".late-addendum");
        return box ? Math.max(0, box.getBoundingClientRect().top - 70) : 0;
      });
      await hold(1.2, async (k) => { if (k % 30 === 0) mark("clock"); });
      const steps = 60;
      const e = (x) => x * x * (3 - 2 * x);
      await hold(steps / FPS, async (k) => {
        await page.evaluate((dy) => window.scrollBy(0, dy), dist * (e((k + 1) / steps) - e(k / steps)));
        if ((k + 36) % 30 === 0) mark("clock");
      });
      await hold(6.0, async (k) => { if ((k + 96) % 30 === 0) mark("clock"); });
      return { hook, sub, caption: "no explanation on the site. just the clock. #arg #unfiction #countdown #internetmystery" };
    }
  },

  // Event map: yesterday's every logged contact, a slow zoom into the worst
  // one, then its card.
  map: {
    async run(page, { hold, mark, opts }) {
      // opts.day = that day; opts.week = the 7 days ending that day; else yesterday.
      const y = facilityDay(opts.day || opts.week ? new Date((opts.day || opts.week) + "T18:00:00Z") : new Date(Date.now() - (opts.back || 1) * 86400000));
      const wk = opts.week ? facilityDay(new Date(Date.parse(opts.week + "T18:00:00Z") - 6 * 86400000)) : null;
      await page.goto(SITE + "/map/?day=" + y.iso + (wk ? "&range=week" : ""), { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#blips .blip", { timeout: 45000 });
      await sleep(2500);
      const total = await page.evaluate(() => {
        const m = /(\d[\d,]*)\s+(?:NEW\s+)?CONTACTS/.exec(document.body.innerText);
        return m ? m[1] : "";
      });
      let hook = opts.zoom && wk ? (total ? total + " " : "") + "REAL EVENTS.<br>THIS WAS THE WORST." :
        (total ? total + " REAL EVENTS." : "REAL EVENTS.") + (wk ? " ONE WEEK." : " ONE DAY.");
      let sub = (wk ? "EVENT MAP // " + wk.text.replace(/ [0-9]{4}$/, "") + " - " + y.text : "OER // EVENT MAP // " + y.text);
      await page.evaluate(() => { const w = document.getElementById("mapWrap") || document.getElementById("mapSvg"); if (w) w.scrollIntoView({ block: "center" }); window.scrollBy(0, 20); });
      await sleep(500);
      // The day clip leads with the contact it zooms into (mapHeadline): pick
      // it and read its card now, off camera (nothing is recorded before hold).
      let lead = null;
      if (!wk) {
        lead = await pickMapTarget(page);
        const c = lead ? await readMapCard(page) : null;
        const h = c ? mapHeadline(c.mon, c.label, c.rows) : "";
        if (h) {
          hook = h;
          // The agency's name first (2026-12-22, weather fan: "put the real fact
          // in plain words; keep OER words out of frame 1").
          sub = (SOURCE_OF[c.mon] ? SOURCE_OF[c.mon] + " // " : "") + y.text.replace(/ [0-9]{4}$/, "") + (total ? " // ONE OF " + total : "");
        }
        // The map below the strip, not under it.
        await page.evaluate(() => { const w = document.getElementById("mapWrap") || document.getElementById("mapSvg"); if (w) window.scrollBy(0, w.getBoundingClientRect().top - 176); });
      }
      await caption(page, hook, sub);
      // The week: the whole map and its counts, nothing else (owner, 2026-12-02:
      // "the map with the weekly counts and that's it").
      if (wk && !opts.zoom) {
        await hold(6.5, async (k) => { if (k % 30 === 0) mark("tick"); });
        return { hook, sub, caption: "every real event one monitoring office logged across the US, " + (wk.text + " to " + y.text).toLowerCase() + ". quakes, storms, the power grid. #arg #unfiction #map #earthquake #weather" };
      }
      // The worst single contact on screen (ELEVATED+ first), else any single.
      const target = lead || await pickMapTarget(page);
      // The day clip zooms from frame 1 (2026-12-22: still frames get swiped).
      if (wk) await hold(1.6);
      const where = () => page.evaluate(() => {
        const at = window.__clipAt, svg = document.getElementById("mapSvg");
        if (!at || !svg) return null;
        const pt = svg.createSVGPoint(); pt.x = Number(at.cx); pt.y = Number(at.cy);
        const q = pt.matrixTransform(svg.getScreenCTM());
        return { x: q.x, y: q.y };
      });
      if (target) {
        await hold(2.6, async () => {
          const p = await where();
          if (p) await page.evaluate((p) => { const s = document.getElementById("mapSvg"); if (s) s.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -9, clientX: p.x, clientY: p.y })); }, p);
        });
        await openMapCard(page);
        mark("open");
        if (/ELEVATED|CRITICAL/.test(typeof target === "string" ? target : "")) mark("beep");
        await sleep(1500);  // the card reads that one Event Log entry
        // The card opens under the map: bring it up, keeping the zoomed dot in view.
        const need = await page.evaluate(() => {
          const d = document.getElementById("detail");
          if (!d) return 0;
          const r = d.getBoundingClientRect();
          return Math.max(0, Math.min(r.bottom - (innerHeight - 34), r.top - 180));
        });
        if (need > 0) {
          const steps = 24, e = (x) => x * x * (3 - 2 * x);
          await hold(steps / FPS, async (k) => { await page.evaluate((dy) => window.scrollBy(0, dy), need * (e((k + 1) / steps) - e(k / steps))); });
        }
      }
      await hold(3.4);
      // Sign-off (owner, 2026-12-09; "leave the CT off"): the daily Short ends
      // on a log line that says it comes back every morning, typed out under
      // the caption (DAILY_SIGNOFF). The weekly set's map clips have none.
      if (opts.signoff) {
        await page.evaluate((line) => {
          const cap = document.querySelector("#oerClipCap > div");
          const top = cap ? cap.getBoundingClientRect().bottom + 10 : 200;
          const d = document.createElement("div");
          d.id = "oerClipSign";
          d.style.cssText = "position:fixed;left:8px;right:44px;top:" + top + "px;z-index:2147483646;background:rgba(0,0,0,.9);border:2px solid #33ff33;" +
            "padding:8px;text-align:center;font-family:Courier New,monospace;font-size:17px;font-weight:bold;color:#33ff33;letter-spacing:1px;line-height:1.3;white-space:pre-line;pointer-events:none;box-shadow:0 0 18px rgba(51,255,51,.35)";
          d.dataset.full = line; d.textContent = " ";
          document.body.appendChild(d);
        }, opts.signoff);
        const full = opts.signoff, per = 3;
        await hold(Math.ceil(full.length / per) / FPS * 2, async (k) => {
          const n = Math.min(full.length, Math.floor(k / 2) * per + per);
          await page.evaluate((n) => { const d = document.getElementById("oerClipSign"); if (d) d.textContent = d.dataset.full.slice(0, n); }, n);
          if (k % 2 === 0) mark("key");
        });
        await hold(1.0);   // short end hold: ~10 s clip (owner, 2026-12-09)
      }
      // Hashtags follow the contact the clip zooms into (owner, 2026-12-09).
      const card = target ? await page.evaluate(() => { const d = document.getElementById("detail"); return d ? d.innerText : ""; }) : "";
      const tags = focusTags(typeof target === "string" ? target : "", card);
      if (wk) return endDoor(page, hold, mark, "SEE THE WHOLE WEEK.", "/map/", { hook, sub, caption: "the worst of a week's real events, one monitoring office, " + (wk.text + " to " + y.text).toLowerCase() + ". #arg #unfiction #map #earthquake #weather" });
      return { hook, sub, lead: typeof target === "string" ? target : "", card, caption: "every real event one monitoring office logged across the US on " + y.text.toLowerCase() + ". quakes, storms, the power grid. " + tags };
    }
  },

  // Personnel Office photo wall: a steady scroll past the badge photos.
  personnel: {
    async run(page, { hold, mark, opts }) {
      await page.goto(SITE + "/hr/?view=wall", { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.querySelectorAll("img").length > 30, null, { timeout: 45000 }).catch(() => {});
      await sleep(1500);
      const hook = "173 EMPLOYEE FILES.<br>ONE FACILITY.";
      const sub = "OER // PERSONNEL OFFICE // ROOM 112";
      // The scroller: the photo wall's own box if it scrolls, else the page.
      await page.evaluate(() => {
        const img = Array.from(document.querySelectorAll("img")).find((i) => i.getBoundingClientRect().width > 40 && i.getBoundingClientRect().top > 150);
        let e = img ? img.parentElement : null;
        while (e && e !== document.body && !(e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
        window.__clipScroller = e && e !== document.body ? e : document.scrollingElement;
        window.__clipImg = img;
      });
      // Load every photo first (they load as they come into view), then back.
      for (let i = 0; i < 12; i++) { await page.evaluate(() => { window.__clipScroller.scrollTop += 600; }); await sleep(250); }
      await page.evaluate(() => {
        window.__clipScroller.scrollTop = 0;
        if (window.__clipImg) { window.__clipImg.scrollIntoView({ block: "start" }); window.scrollBy(0, -90); }
      });
      // A different stretch of the wall each week (opts.offset px).
      if (opts.offset) await page.evaluate((o) => { const e = window.__clipScroller; e.scrollTop = Math.min(o, Math.max(0, e.scrollHeight - e.clientHeight - 300)); }, opts.offset);
      await page.waitForFunction(() => Array.from(document.querySelectorAll("img")).slice(0, 60).every((i) => i.complete), null, { timeout: 20000 }).catch(() => {});
      await caption(page, hook, sub);
      await sleep(800);
      await hold(9.0, async (k) => {
        await page.evaluate(() => { window.__clipScroller.scrollTop += 2.6; });
        if (k % 20 === 0) mark("clock");
      });
      return { hook, sub, caption: "the personnel office kept a file on everyone who worked the watch floor. 1996 to 2026. #arg #unfiction #internetmystery #lostmedia" };
    }
  },

  // The sealed folder: ls shows it, cd is refused until 2031.
  sealed: {
    async run(page, { hold, mark }) {
      const hook = "THIS FOLDER OPENS<br>01 JULY 2031.";
      const sub = "NEXUS // /ARCHIVE/2031 // SEALED";
      await terminalReady(page, hook, sub);
      const type = typist(page, hold, mark);
      await hold(0.1);
      await type("cd /archive", 0.6);
      await type("ls -l", 1.6);
      await type("cd 2031", 3.2);
      return { hook, sub, caption: "guest access still works on this server. one folder doesn't. #arg #unfiction #internetmystery #terminal" };
    }
  },

  uptime: {
    async run(page, { hold, mark }) {
      const hook = "THIS SERVER HASN'T<br>REBOOTED SINCE 1996.";
      const sub = "NEXUS // GUEST ACCESS OPEN";
      await terminalReady(page, hook, sub);
      const type = typist(page, hold, mark);
      await hold(0.1);
      await type("uptime", 1.8);
      await type("date", 1.4);
      await type("ps", 1.6);
      await type("clear", 0.7);
      return { hook, sub, caption: "11,000+ days without a reboot. it's still answering. #arg #unfiction #retrocomputing #terminal" };
    }
  },

  // One personnel file (2026-12-07, owner: "a personnel file vid once a
  // week"): the photo, the file details, then the badges issued.
  file: {
    async run(page, { hold, mark, opts }) {
      const HR = hrData();
      const p = HR.people.find((x) => x.id === opts.arg) || pickFile(opts.n || 0, HR);
      await page.goto(SITE + "/hr/?view=file&id=" + encodeURIComponent(p.id), { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => Array.from(document.images).some((i) => i.complete && i.naturalWidth > 100 && i.getBoundingClientRect().width > 100), null, { timeout: 45000 }).catch(() => {});
      await sleep(1500);
      // A question, not a label (owner, 2026-12-22: no clip had a single comment).
      const hook = fileHook(p);
      const sub = "FILE " + p.id + " // HIRED " + p.hire.slice(0, 4);
      await caption(page, hook, sub);
      // Page positions of the photo, the NAME row and the badges heading.
      const at = await page.evaluate(() => {
        const y = (e) => (e ? Math.round(e.getBoundingClientRect().top + scrollY) : null);
        const img = Array.from(document.images).find((i) => i.getBoundingClientRect().width > 100);
        const leaf = (re) => Array.from(document.querySelectorAll("body *")).find((e) => !e.children.length && re.test(e.textContent.trim()));
        return { photo: y(img), name: y(leaf(/^NAME$/)), badges: y(leaf(/^IDENTIFICATION BADGES/)), end: document.documentElement.scrollHeight - innerHeight };
      });
      const LINE = 200;   // just under the caption box
      await page.evaluate((t) => window.scrollTo(0, t), Math.max(0, (at.photo || 0) - LINE));
      await page.waitForFunction(() => Array.from(document.images).slice(0, 8).every((i) => i.complete), null, { timeout: 20000 }).catch(() => {});
      await sleep(400);
      await hold(1.8);
      if (at.name) { await glide(page, hold, at.name - LINE, 0.8); mark("tick"); await hold(2.2); }
      if (at.badges) {
        await glide(page, hold, at.badges - LINE + 30, 1.1); mark("tick"); await hold(2.4);
        await glide(page, hold, Math.min(at.end, at.badges - LINE + 430), 1.1); await hold(2.0);
      }
      const name = (p.known || p.name).toLowerCase();
      const years = p.hire.slice(0, 4) + (p.sep ? " to " + p.sep.slice(0, 4) : "");
      return endDoor(page, hold, mark, "READ THE FILE.", "/hr/?view=file&id=" + p.id, { hook, sub, id: p.id, caption: name + ". " + p.title.toLowerCase() + ", " + years + ". one of " + HR.people.length + " files in the oer personnel office. #arg #unfiction #internetmystery #lostmedia" });
    }
  },

  // A break-room cabinet (2026-12-07): the staff top score, then a few
  // seconds of play (simple steady input, frame-stepped like everything else).
  game: {
    init: clipClockInit,
    async run(page, { hold, mark, opts }) {
      const g = GAMES.find((x) => x.id === opts.arg) || GAMES[(opts.n || 0) % GAMES.length];
      await page.goto(SITE + "/arcade/" + g.id + "/", { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => { const b = document.querySelector(".shared-leaderboard-scores"); return b && /\d/.test(b.innerText) && !/LOADING/.test(b.innerText); }, null, { timeout: 45000 }).catch(() => {});
      await sleep(1200);
      const top = await page.evaluate(() => {
        const b = document.querySelector(".shared-leaderboard-scores");
        const m = b && /1\.\s+(.+?)\s+(\d[\d,]*)/.exec(b.innerText.replace(/\s+/g, " "));
        return m ? { who: m[1].trim(), score: m[2] } : null;
      });
      const hook = top ? "HIGH SCORE: " + top.score + ".<br>BEAT IT." : "8 CABINETS.<br>FREE PLAY.";
      const sub = "BREAK ROOM // CABINET " + g.cab + " // " + g.name;
      await caption(page, hook, sub);
      await hold(1.8);
      const started = await page.evaluate(() => {
        const b = Array.from(document.querySelectorAll("button, .button, [onclick]")).find((e) => /^\s*START( GAME)?\s*$/i.test(e.textContent) && e.getBoundingClientRect().width > 0);
        if (!b) return false;
        b.click();
        return true;
      });
      if (!started) throw new Error("game " + g.id + ": no START GAME button");
      mark("enter");
      await sleep(300);
      // The play area under the caption box (the touch buttons go below the fold).
      await page.addStyleTag({ content: "#gameScreen{padding-top:150px!important}" });
      let held = null;
      const press = async (k) => { if (held === k) return; if (held) await page.keyboard.up(held); held = k; if (k) await page.keyboard.down(k); };
      await hold(g.seconds || 9, async (k) => {
        if (g.input === "move-fire") {
          await press(Math.floor(k / 24) % 3 === 1 ? "ArrowLeft" : "ArrowRight");
          if (k % 8 === 0) { await page.keyboard.press("Space"); mark("key"); }
        } else if (g.input === "jump") {
          if (k % 22 === 0) { await page.keyboard.press("Space"); mark("key"); }
        } else if (g.input === "updown") {
          await press(Math.floor(k / 14) % 2 ? "ArrowUp" : "ArrowDown");
        }
      });
      await press(null);
      return endDoor(page, hold, mark, "BEAT IT.", "/arcade/" + g.id + "/", { hook, sub, caption: "the break room cabinets at the oer facility. can you beat the staff? " + g.name.toLowerCase() + ". #arg #unfiction #retrogaming #arcade #indiegame" });
    }
  },

  // A real day in the watch log (2026-12-07, owner: "logs"): that day's
  // records, gliding to the one that logged a real event, then its details.
  log: {
    async run(page, { hold, mark, opts }) {
      const L = LOGS[(opts.n || 0) % LOGS.length];
      await page.goto(SITE + "/watch/?year=" + L.day.slice(0, 4) + "&date=" + L.day, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => { const l = document.getElementById("recordList"); return l && l.children.length > 3; }, null, { timeout: 45000 });
      await sleep(1500);
      const sub = "OER // WATCH LOG // RECORD COPY";
      await caption(page, L.hook, sub);
      const ok = await page.evaluate((src) => {
        const l = document.getElementById("recordList");
        const re = new RegExp(src, "i");
        const kids = Array.from(l.children);
        const t = kids.find((e) => re.test(e.innerText));
        if (!t) return false;
        l.scrollIntoView({ block: "start" }); window.scrollBy(0, -200);
        window.__clipLog = t;
        const goal = t.offsetTop - l.offsetTop;
        window.__clipLogGoal = Math.max(0, goal - 10);
        l.scrollTop = Math.max(0, goal - 330);
        return true;
      }, L.find.source);
      if (!ok) throw new Error("log " + L.day + ": no record matches " + L.find);
      await sleep(600);
      await hold(1.2, async (k) => { if (k % 10 === 0) mark("tick"); });
      const from = await page.evaluate(() => document.getElementById("recordList").scrollTop);
      const to = await page.evaluate(() => window.__clipLogGoal);
      const steps = 66, e = (x) => x * x * (3 - 2 * x);
      await hold(steps / FPS, async (k) => {
        await page.evaluate((v) => { document.getElementById("recordList").scrollTop = v; }, from + (to - from) * e((k + 1) / steps));
        if (k % 10 === 0) mark("tick");
      });
      await page.evaluate(() => { const t = window.__clipLog; t.style.outline = "2px solid #33ff33"; t.style.outlineOffset = "-2px"; });
      await hold(1.0);
      const opened = await page.evaluate(() => { const b = window.__clipLog.querySelector(".details-button"); if (b) { b.click(); return true; } return false; });
      if (opened) mark("open");
      await sleep(400);
      await hold(4.0);
      return endDoor(page, hold, mark, "READ THE WHOLE DAY.", "/watch/?year=" + L.day.slice(0, 4) + "&date=" + L.day, { hook: L.hook, sub, caption: L.caption });
    }
  },

  // Resources (2026-12-07, owner: "resources"): one page, a slow read down it.
  page: {
    async run(page, { hold, mark, opts }) {
      const R = RESOURCES[(opts.n || 0) % RESOURCES.length];
      const r = await readPage(page, hold, mark, R);
      return endDoor(page, hold, mark, R.door, R.url, r);
    }
  },

  // One item of the weekly Saturday / Sunday pools (SAT_POOL / SUN_POOL).
  pool: {
    async run(page, { hold, mark, opts }) {
      const it = opts.item;
      let r;
      if (it.kind === "page") r = await readPage(page, hold, mark, it);
      else if (it.kind === "doc") r = await docClip(page, hold, mark, it);
      else if (it.kind === "term") {
        await terminalReady(page, it.hook, it.sub);
        // The whole screen below the caption, so no answer scrolls under it.
        await page.addStyleTag({ content: ".oer-term-screen{height:400px!important" + (it.font ? ";font-size:" + it.font + "px!important;line-height:1.3!important" : "") + "}" });
        await page.evaluate(() => { const s = document.querySelector(".oer-term-screen"); if (s) window.scrollBy(0, s.getBoundingClientRect().top - 222); });
        const type = typist(page, hold, mark);
        // Mid-action on frame 1 (2026-12-22): the first command is already
        // typed but its last key, which lands a moment in.
        const [c0, p0] = it.cmds[0];
        // A one-key command is typed whole; then only Enter lands.
        await page.keyboard.type(c0.length > 1 ? c0.slice(0, -1) : c0);
        await hold(0.15);
        mark("clack");
        await type(c0.length > 1 ? c0.slice(-1) : "", p0);
        for (const [cmd, pause] of it.cmds.slice(1)) await type(cmd, pause);
        if (it.hi) {
          await page.evaluate((re) => {
            const scr = document.querySelector(".oer-term-screen"); if (!scr) return;
            const rx = new RegExp(re, "g"), walk = document.createTreeWalker(scr, NodeFilter.SHOW_TEXT), nodes = [];
            while (walk.nextNode()) if (new RegExp(re).test(walk.currentNode.nodeValue)) nodes.push(walk.currentNode);
            for (const n of nodes) {
              const span = document.createElement("span");
              span.innerHTML = n.nodeValue.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c])
                .replace(rx, (m) => '<b style="background:#ffb000;color:#000;outline:2px solid #ffb000">' + m + "</b>");
              n.parentNode.replaceChild(span, n);
            }
          }, it.hi);
          mark("tick");
          await hold(1.2);
        }
        r = { hook: it.hook, sub: it.sub, caption: it.caption };
      } else throw new Error("pool item " + it.id + ": unknown kind " + it.kind);
      if (it.door) await showDoor(page, hold, mark, it.door);
      return it.door ? Object.assign(r, { door: it.door }) : r;
    }
  },

  // One person, every badge (owner, 2026-12-22): the badges in issue order,
  // each with its year, then the door to the file.
  badges: {
    async run(page, { hold, mark, opts }) {
      const HR = hrData(), all = badgePeople(HR);
      const { p, badges } = all.find((x) => x.p.id === opts.arg) || all[((opts.n || 0) % all.length + all.length) % all.length];
      const pic = (id) => "data:image/png;base64," + fs.readFileSync(path.join(RECAP, "..", "hr", "img", "b", id + ".png")).toString("base64");
      const end = (p.sep || "2026-09-26").slice(0, 4), years = Number(end) - Number(p.hire.slice(0, 4));
      const hook = (NUM[badges.length] || String(badges.length)) + " BADGES.<br>" + years + " YEARS.";
      const sub = "OER // PERSONNEL // " + p.id;
      await page.setContent('<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#000;font-family:Courier New,monospace">' +
        '<img id="im" style="position:absolute;left:80px;top:212px;width:200px;height:317px;object-fit:contain">' +
        '<div id="lab" style="position:absolute;left:8px;right:8px;top:540px;text-align:center;color:#33ff33;font-size:19px;font-weight:bold;letter-spacing:1px"></div>' +
        '<div id="txt" style="position:absolute;left:8px;right:8px;top:566px;text-align:center;color:#e8e8e8;font-size:13px"></div></body></html>');
      await caption(page, hook, sub);
      // Fast cuts (2026-12-22: still frames get swiped): the first badge
      // changes at 0.7 s, then one a second, the last held.
      const each = 1.05;
      for (let i = 0; i < badges.length; i++) {
        const b = badges[i];
        await page.evaluate(async ([src, lab, txt]) => {
          const im = document.getElementById("im"); im.src = src; await im.decode();
          document.getElementById("lab").textContent = lab; document.getElementById("txt").textContent = txt;
        }, [pic(b.id), b.issue.slice(0, 4), b.gen + " // " + b.reason.toUpperCase()]);
        mark("chunk");
        await hold(i === 0 ? 0.7 : i === badges.length - 1 ? each + 1.8 : each);
      }
      const name = (p.known || p.name).toLowerCase();
      return endDoor(page, hold, mark, "THE WHOLE FILE.<br>READ IT.", "/hr/?view=file&id=" + p.id, { hook, sub, id: p.id,
        caption: name + ". " + p.title.toLowerCase() + ". every badge, " + p.hire.slice(0, 4) + " to " + end + ". #arg #unfiction #internetmystery #officelife" });
    }
  },

  // Kept for single runs; not in the week set (weakest for strangers).
  records: {
    async run(page, { hold, mark }) {
      await page.goto(SITE + "/watch/?year=1998&date=1998-07-01", { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => { const l = document.getElementById("recordList"); return l && l.children.length > 5; }, null, { timeout: 45000 }).catch(() => {});
      const hook = "01 JULY 1998. THE FIRST WATCH.", sub = "OER // WATCH LOG // RECORD COPY";
      await caption(page, hook, sub);
      await page.evaluate(() => { const l = document.getElementById("recordList"); if (l) { l.scrollIntoView({ block: "start" }); window.scrollBy(0, -70); l.scrollTop = 60; } });
      await sleep(1200);
      await hold(3.0, async (k) => {
        await page.evaluate(() => { const l = document.getElementById("recordList"); if (l) l.scrollTop += 4.6; });
        if (k % 10 === 0) mark("tick");
      });
      await hold(0.4);
      const opened = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("#recordList .details-button")).filter((b) => { const r = b.getBoundingClientRect(); return r.top > 120 && r.bottom < innerHeight - 60; });
        const b = btns[Math.floor(btns.length / 2)];
        if (!b) return false;
        b.click();
        return true;
      });
      if (opened) mark("open");
      await sleep(300);
      await hold(3.0);
      return { hook, sub, caption: "" };
    }
  }
};


// A site page read slowly: R = { url, hook, sub, caption, start?, stop?, then? }.
// start: "h2" or a leaf's exact text (or its start) to bring under the caption;
// stop: text the read never scrolls down to; then: { url, at } a second page
// part-way through (same caption).
async function readPage(page, hold, mark, R) {
  const open = async (url) => {
    await page.goto(SITE + url, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});
    await sleep(2000);
  };
  const place = async () => {
    if (R.start) await page.evaluate((sel) => {
      const e = sel === "h2" ? document.querySelector("main h2, #pane h2, h2") : Array.from(document.querySelectorAll("body *")).find((x) => !x.children.length && x.textContent.trim().indexOf(sel) === 0);
      if (e) { e.scrollIntoView({ block: "start" }); window.scrollBy(0, -228); }
    }, R.start);
    // The lowest scroll that keeps the stop text below the screen.
    return page.evaluate((stop) => {
      if (!stop) return Infinity;
      const e = Array.from(document.querySelectorAll("body *")).find((x) => x.children.length < 3 && x.textContent.trim().indexOf(stop) === 0);
      return e ? e.getBoundingClientRect().top + scrollY - innerHeight - 10 : Infinity;
    }, R.stop || "");
  };
  await open(R.url);
  await caption(page, R.hook, R.sub);
  let limit = await place();
  await sleep(500);
  await hold(1.6);
  const total = Math.round(8.0 * FPS), switchAt = R.then ? Math.round((R.then.at - 1.6) * FPS) : -1;
  await hold(8.0, async (k) => {
    if (k === switchAt) {
      await open(R.then.url);
      await caption(page, R.hook, R.sub);
      limit = await place();
      mark("open");
    }
    await page.evaluate((lim) => { if (scrollY + 1.6 <= lim) window.scrollBy(0, 1.6); }, limit);
    if (k % 30 === 0) mark("tick");
  });
  return { hook: R.hook, sub: R.sub, caption: R.caption };
}

// A register drawing stepping through its revisions, or one form, from the
// pictures in recap/docshots/ (made by the private repo's webtools/clipshots.mjs).
async function docClip(page, hold, mark, it) {
  const isForm = /^HR-/.test(it.doc);
  const reg = JSON.parse(fs.readFileSync(path.join(RECAP, "..", "maintenance", "register.json"), "utf8"));
  const revs = isForm ? [["", "", "", it.doc]] : (reg.documents.find((d) => d.no === it.doc) || { revs: [] }).revs;
  if (!revs.length) throw new Error("doc " + it.doc + ": not in the register");
  const pic = (name) => {
    const f = path.join(RECAP, "docshots", name + ".jpg");
    if (!fs.existsSync(f)) throw new Error("doc " + it.doc + ": no picture " + f + " (run webtools/clipshots.mjs in the private repo)");
    return "data:image/jpeg;base64," + fs.readFileSync(f).toString("base64");
  };
  const when = (iso) => { const d = new Date(iso + "T12:00:00Z"); return String(d.getUTCDate()).padStart(2, "0") + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear(); };
  await page.setContent('<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#000;color:#ddd;font-family:Courier New,monospace">' +
    (isForm
      ? '<div id="box" style="position:absolute;left:8px;right:8px;top:222px;height:404px;overflow:hidden;border:2px solid #33ff33;background:#fff"><img id="im" style="display:block;width:410px"></div>'
      // The drawing area only (left two thirds of the sheet), big enough to
      // read; whole: the full sheet at phone width (small print stays small).
      : (it.whole
        ? '<div style="position:absolute;left:8px;right:8px;top:250px;border:2px solid #33ff33;background:#fff"><img id="im" style="display:block;width:100%"></div>'
        : '<div style="position:absolute;left:8px;right:8px;top:222px;height:310px;overflow:hidden;border:2px solid #33ff33;background:#fff"><img id="im" style="display:block;width:530px;margin:-28px 0 0 -8px"></div>') +
        '<div id="lab" style="position:absolute;left:12px;right:12px;top:544px;color:#33ff33;font-size:19px;font-weight:bold;letter-spacing:1px"></div>' +
        '<div id="txt" style="position:absolute;left:12px;right:12px;top:572px;color:#e8e8e8;font-size:14px;line-height:1.3"></div>') +
    '</body></html>');
  await caption(page, it.hook, it.sub);
  const show = (r) => page.evaluate(async ([src, lab, txt]) => {
    const im = document.getElementById("im");
    im.src = src; await im.decode();
    const l = document.getElementById("lab"); if (l) l.textContent = lab;
    const t = document.getElementById("txt"); if (t) t.textContent = txt;
  }, [pic(r[3]), r[0] ? "REV " + r[0] + " // " + when(r[1]) : "", r[2] || ""]);
  if (isForm) {
    await show(revs[0]);
    await page.evaluate(() => { document.getElementById("box").scrollLeft = 40; });
    await hold(1.8);
    const steps = Math.round(7.6 * FPS), e = (x) => x * x * (3 - 2 * x);
    // Down to the last printed line (the lowest non-white row of the picture), no further.
    const far = await page.evaluate(() => {
      const b = document.getElementById("box"), im = document.getElementById("im");
      const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight;
      const g = c.getContext("2d"); g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let last = 0;
      for (let y = c.height - 1; y > 0 && !last; y -= 2) for (let x = 0; x < c.width; x += 3) { const i = (y * c.width + x) * 4; if (d[i] < 200) { last = y; break; } }
      const bottom = last * (im.clientWidth / c.width) + 24;
      return Math.max(0, Math.min(b.scrollHeight - b.clientHeight, Math.round(bottom - b.clientHeight)));
    });
    await hold(steps / FPS, async (k) => {
      await page.evaluate((v) => { document.getElementById("box").scrollTop = v; }, far * e((k + 1) / steps));
      if (k % 30 === 0) mark("tick");
    });
    await hold(1.0);
  } else {
    const each = Math.max(0.7, Math.min(2.0, 8.4 / revs.length));
    for (let i = 0; i < revs.length; i++) {
      await show(revs[i]);
      mark("tick");
      await hold(i === revs.length - 1 ? each + 1.8 : each);
    }
  }
  return { hook: it.hook, sub: it.sub, caption: it.caption };
}

// ---------------------------------------------------------------- capture
// In the page: every animation paused and moved on by ms; Date.now follows
// the clip clock (countdowns tick at clip speed). Returns the sweep's angle
// (degrees clockwise from 12 o'clock) and each radar contact's angle.
function stepPage(ms) {
  const w = window;
  if (w.__clipT === undefined) {
    w.__clipT = 0;
    w.__clipBase = Date.now();
    Date.now = () => w.__clipBase + w.__clipT;
  }
  for (const a of document.getAnimations()) {
    if (a.__from === undefined) { a.__from = w.__clipT; a.__base = Number(a.currentTime) || 0; a.pause(); }
    a.currentTime = a.__base + (w.__clipT - a.__from);
  }
  w.__clipT += ms;
  // Games (clipClockInit): their frame callbacks run once per clip frame.
  if (w.__clipRaf) {
    if (w.__clipNow === undefined) w.__clipNow = performance.now();
    w.__clipNow += ms;
    for (const cb of w.__clipRaf.splice(0)) { try { cb(w.__clipNow); } catch (e) {} }
  }
  if (typeof w.__clipEachStep === "function") { try { w.__clipEachStep(); } catch (e) {} }
  const sweep = document.querySelector(".radar-sweep");
  let angle = null;
  const contacts = [];
  if (sweep) {
    const an = sweep.getAnimations()[0];
    if (an) {
      const dur = Number(an.effect.getComputedTiming().duration) || 8000;
      angle = ((Number(an.currentTime) || 0) % dur) / dur * 360;
    }
    const box = sweep.parentElement.getBoundingClientRect();
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    for (const c of document.querySelectorAll(".radar-contact")) {
      const r = c.getBoundingClientRect();
      if (!r.width) continue;
      const dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy;
      contacts.push((Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360);
    }
  }
  return { angle, contacts };
}

// Each kind of clip has its own accent colour, so a feed of them stops looking
// like one ad (2026-12-22): terminal green, map/alert red, records amber,
// people white, pages blue.
const ACCENTS = { map: "#ff4d4d", radar: "#ff4d4d", log: "#ffb000", file: "#f2f2f2", badges: "#f2f2f2", personnel: "#f2f2f2", game: "#5ad1ff", page: "#5ad1ff" };
export function accentFor(scene, opts) {
  if (scene === "pool" && opts && opts.item) return opts.item.kind === "term" ? "#33ff33" : opts.item.kind === "doc" ? "#ffb000" : "#5ad1ff";
  return ACCENTS[scene] || "#33ff33";
}
async function record(browser, scene, opts, mp4) {
  CAP_ACCENT = accentFor(scene, opts);
  const tmp = path.join(path.dirname(mp4), ".tmp-" + path.basename(mp4, ".mp4"));
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const ctx = await browser.newContext({ viewport: CSS, deviceScaleFactor: SCALE, isMobile: true, hasTouch: true });
  // Skip the entry notice and the connecting screen, like a returning visitor.
  await ctx.addInitScript(() => { try { sessionStorage.setItem("oerSessionOpen", "1"); } catch (e) {} });
  if (SCENES[scene].init) await ctx.addInitScript(SCENES[scene].init);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);

  let n = 0, last = null;
  const events = [];
  const mark = (kind) => events.push({ kind, at: n / FPS });
  // onFrame(k, count): moves the page on (a scroll step) before frame k.
  const hold = async (seconds, onFrame) => {
    const count = Math.round(seconds * FPS);
    for (let k = 0; k < count; k++) {
      if (onFrame) await onFrame(k, count);
      const st = await page.evaluate(stepPage, 1000 / FPS);
      // A ping each time the radar sweep passes a contact.
      if (st.angle !== null && last !== null) {
        const from = last, to = st.angle >= last ? st.angle : st.angle + 360;
        if (st.contacts.some((c) => (c > from && c <= to) || (c + 360 > from && c + 360 <= to))) mark("ping");
      }
      if (st.angle !== null) last = st.angle;
      const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
      fs.writeFileSync(path.join(tmp, "f" + String(n).padStart(5, "0") + ".jpg"), Buffer.from(shot.data, "base64"));
      n++;
    }
  };
  const info = await SCENES[scene].run(page, { hold, mark, opts: opts || {} });
  await ctx.close();
  if (!n) throw new Error(scene + ": no frames");
  const seconds = n / FPS;

  const wav = path.join(tmp, "sound.wav");
  fs.writeFileSync(wav, soundTrack(seconds, events));
  run(ffmpegPath(), ["-y", "-framerate", String(FPS), "-i", path.join(tmp, "f%05d.jpg"), "-i", wav,
    "-vf", "scale=" + VIDEO.width + ":" + VIDEO.height + ":force_original_aspect_ratio=decrease:flags=lanczos,pad=" + VIDEO.width + ":" + VIDEO.height + ":(ow-iw)/2:(oh-ih)/2:black,fps=" + FPS + ",format=yuv420p",   // no fade out (owner, 2026-12-09)
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-c:a", "aac", "-b:a", "128k", "-t", seconds.toFixed(3), "-movflags", "+faststart", mp4]);
  fs.rmSync(tmp, { recursive: true, force: true });
  return Object.assign({ scene, mp4, seconds: Math.round(seconds * 10) / 10, frames: n }, info);
}

// STRONG DAYS ONLY on YouTube (owner, 2026-12-22: "switch the daily short to
// strong days only"; YouTube stopped testing the every-morning Short in the
// feed from 20 Dec: 139 views, then 14, then ~0). The Short is still built
// every day for the site and the Bluesky / Mastodon daily report; youtube_day.mjs
// uploads it only when the contact it leads with is strong:
//   a CRITICAL contact | an M5.0+ earthquake | a large-hub airport closed.
// Returns the reason, or "" on an ordinary day. lead = the map dot's label
// ("EARTHQUAKE: 1 contact, ELEVATED"), hook = the clip's headline, card = the
// opened card's text.
export const STRONG_HUBS = "ATL DFW DEN ORD LAX JFK LAS MCO MIA CLT SEA PHX EWR SFO IAH BOS FLL MSP LGA DTW PHL SLC BWI DCA SAN IAD TPA BNA AUS MDW HNL DAL PDX STL".split(" ");
export function strongDay(lead, hook, card) {
  const L = UP(lead), H = UP(String(hook || "").replace(/<br>/g, " ")), C = UP(card);
  if (/\bCRITICAL\b/.test(L) || /\/\/ CRITICAL\b/.test(C)) return "CRITICAL CONTACT";
  if (/^EARTHQUAKE/.test(L)) {
    const m = /\bM\s?(\d+(?:\.\d+)?) EARTHQUAKE/.exec(H);
    if (m && Number(m[1]) >= 5) return "M" + m[1] + " EARTHQUAKE";
  }
  if (/^TRANSPORT/.test(L) && /AIRPORT CLOSED/.test(H + " " + C)) {
    const code = /AIRPORT CLOSED\s*\/\/\s*([A-Z]{3})\b/.exec(C);
    if (code && STRONG_HUBS.indexOf(code[1]) >= 0) return "AIRPORT CLOSED " + code[1];
  }
  return "";
}

// Third line (2026-12-16): the clip names where to go (owner: "do everything else you suggested").
export const DAILY_SIGNOFF = "LOGGED.\nNEXT REPORT 04:00\nthegreatdarkness.com/map/";
// The DAILY SHORT's post text: the same title shape as the best clip so far
// ("210 REAL EVENTS. ONE DAY. // OER EVENT MAP, 01 DEC 2026 #Shorts", 515 views).
export function dailyShortText(r, day) {
  const text = facilityDay(new Date(day + "T18:00:00Z")).text;
  // Since 2026-12-15 the hook is the lead contact; the count rides in the title.
  const count = /^ONE OF ([\d,]+) REAL EVENTS/.exec(r.sub || "");
  const tail = count ? " // ONE OF " + count[1] + " REAL EVENTS, " + text + " #Shorts" : " // OER EVENT MAP, " + text + " #Shorts";
  const title = (r.hook.replace(/<br>/g, " ").trim() + tail).slice(0, 100);
  // STRONG first: shortText() reads the title line after TITLE and
  // everything after CAPTION, so this section must come before both.
  const strong = strongDay(r.lead, r.hook, r.card);
  return ["STRONG", strong ? "yes // " + strong : "no", "", "TITLE", title, "", "CAPTION", r.caption, ""].join("\r\n");
}

// ---------------------------------------------------------------- the week set
// Order (owner, 2026-12-02: "maybe we post 8 days worth"): radar on days 1,
// 6, 8 (three different monitors), the rest once each.
const WEEK = [
  ["radar", { n: 1 }], ["countdown"], ["map"], ["personnel"],
  ["sealed"], ["radar", { n: 2 }], ["uptime"], ["radar", { n: 3 }]
];
const TAGS = "#arg #unfiction #radar #earthquake #weather";

// The weekly set (owner, 2026-12-02: "build the weekly job. have it run
// Monday morning"): each day of the week has its kind of clip, so a short
// set (the first one, after the hand-made set) keeps the same mix. Fresh
// data on six days; Thursday rotates the evergreen clips by week number.
//   Tue radar 1 | Wed map (yesterday) | Thu personnel / sealed / uptime
//   Fri radar 2 | Sat map (day before) | Sun countdown | Mon radar 3
const MAP_RPC = "https://lshgovxyhbaznshylzhq.supabase.co/rest/v1/rpc/event_map";
const MAP_KEY = "sb_publishable_gy85z3j_jLrWu1xPluTOrg_n8AJ_fb-"; // public by design (reads only)
// Midnight Central for an ISO day, as a UTC instant.
function centralMidnight(iso) {
  const noon = new Date(iso + "T12:00:00Z");
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", hour12: false }).format(noon));
  return new Date(noon.getTime() + (12 - h) * 3600000 - 12 * 3600000);
}
async function busiestDays(days) {
  const out = [];
  for (const iso of days) {
    const next = new Date(Date.parse(iso + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
    let n = 0;
    try {
      const r = await fetch(MAP_RPC, { method: "POST", headers: { apikey: MAP_KEY, Authorization: "Bearer " + MAP_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ p_from: centralMidnight(iso).toISOString(), p_to: centralMidnight(next).toISOString() }) });
      if (r.ok) { const j = await r.json(); n = Array.isArray(j) ? j.length : (j && Array.isArray(j.contacts) ? j.contacts.length : 0); }
    } catch (e) { n = 0; }
    out.push({ iso, n });
  }
  return out.sort((a, b) => b.n - a.n || (a.iso < b.iso ? -1 : 1)).map((x) => x.iso);
}

// Old plan (Tuesday-to-Monday, live days); kept for --set runs by hand.
function weeklyPlan(d, weekNo) {
  switch (d.getUTCDay()) {
    case 2: return ["radar", { n: 1 }];
    case 3: return ["map", { back: 1 }];
    case 4: return [["personnel", "sealed", "uptime"][weekNo % 3], { offset: (weekNo % 6) * 700 }];
    case 5: return ["radar", { n: 2 }];
    case 6: return ["map", { back: 2 }];
    case 0: return ["countdown"];
    default: return ["radar", { n: 3 }];
  }
}

// The pinned first comment on every post (owner, 2026-12-13): an empty
// thread puts people off. Flat in-world line + the caption's own address.
export function pinComment(caption) {
  const m = /thegreatdarkness\.com\/\S*/.exec(caption || "");
  return "LOGGED BY THE OER WATCH FLOOR. " + (m ? m[0] : "thegreatdarkness.com");
}

// A tape cut is made privately (films/tape_cuts.mjs) and downloaded by the
// weekly job into TAPE_DIR (release tape-cuts); here it is only copied.
const TAPE_DIR = process.env.TAPE_DIR || path.join(RECAP, "out", "tape");
function tapeClip(opts, out) {
  const c = TAPE_CUTS[opts.n], f = path.join(TAPE_DIR, tapeFile(opts.n));
  if (!c || !fs.existsSync(f)) throw new Error("tape cut " + (opts.n + 1) + ": no " + f);
  fs.copyFileSync(f, out);
  return { hook: c.hook, sub: c.sub, caption: c.caption, door: c.door, seconds: Math.round((c.to - c.from + DOOR_SECONDS) * 10) / 10 };
}
// days: [{ date, scene, opts }] -> clips + POSTING.txt / .json in dir.
async function week(browser, first, only, days, dir) {
  const WEEK_OUT = dir || WEEK_OUT_DEFAULT;
  fs.mkdirSync(WEEK_OUT, { recursive: true });
  const plan = days || WEEK.map((w, i) => ({ date: new Date(first.getTime() + i * 86400000), scene: w[0], opts: w[1] }));
  const listFile = path.join(WEEK_OUT, "POSTING.json");
  let posts = {};
  try { posts = JSON.parse(fs.readFileSync(listFile, "utf8")); } catch (e) { posts = {}; }
  for (let i = 0; i < plan.length; i++) {
    if (only && only.indexOf(i + 1) === -1) continue;
    const { scene, opts } = plan[i];
    const d = plan[i].date;
    const tag = scene.toUpperCase() + (opts && opts.tag ? "-" + opts.tag : opts && opts.n ? "-" + opts.n : "");
    const name = String(i + 1).padStart(2, "0") + "-" + DAYS[d.getUTCDay()] + "-" + MONTHS[d.getUTCMonth()] + String(d.getUTCDate()).padStart(2, "0") + "-" + tag + ".mp4";
    for (const f of fs.readdirSync(WEEK_OUT)) if (f.startsWith(String(i + 1).padStart(2, "0") + "-") && f !== name) fs.rmSync(path.join(WEEK_OUT, f));
    const r = scene === "tape" ? tapeClip(opts, path.join(WEEK_OUT, name)) : await record(browser, scene, opts, path.join(WEEK_OUT, name));
    const cap = /#/.test(r.caption) ? r.caption : r.caption + " " + TAGS;
    console.log(name + "  " + r.seconds + " s  // " + r.hook.replace(/<br>/g, " "));
    posts[String(i + 1)] = { name, post: DAYS[d.getUTCDay()] + " " + String(d.getUTCDate()).padStart(2, "0") + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear(), hook: r.hook.replace(/<br>/g, " ") + " / " + r.sub, caption: cap, pin: pinComment(cap), seconds: r.seconds };
    fs.writeFileSync(listFile, JSON.stringify(posts, null, 1));
  }
  const lines = ["OER // SOCIAL CLIPS POSTING LIST", "One video a day, in number order. Same file on TikTok (TikTok Studio, schedules up to 10 days ahead),", "YouTube Shorts (YouTube Studio, schedule) and Instagram Reels (the app's schedule option).", "Copy the caption line as the description. After it posts, add the Pin line as the first comment and pin it.", ""];
  Object.keys(posts).sort((a, b) => a - b).forEach((k) => {
    const p = posts[k];
    lines.push(p.name, "  Post on:   " + p.post, "  On screen: " + p.hook, "  Caption:   " + p.caption, "  Pin:       " + (p.pin || pinComment(p.caption)), "");
  });
  fs.writeFileSync(path.join(WEEK_OUT, "POSTING.txt"), lines.join("\r\n"));
}

if (import.meta.url === "file://" + process.argv[1].replace(/\\/g, "/") || process.argv[1].endsWith("clips.mjs")) {
  const args = process.argv.slice(2);
  const browser = await chromium.launch(process.env.RECAP_BROWSER ? { channel: process.env.RECAP_BROWSER } : {});
  try {
    if (args[0] === "--recap") {
      // --recap MONDAY [OUTDIR] [FROM]: posting days MONDAY..Sunday (or FROM..Sunday),
      // built from the finished facility week before MONDAY (Mon 00:00 - Sun 23:59 Central),
      // like the weekly YouTube summary (owner, 2026-12-02).
      // Evening mix since 2026-12-07 (owner: "a personnel file vid once a week,
      // ... games, logs, resources ... while sprinkling in the topics from the
      // performing vids"; the day's map is now the morning DAILY SHORT):
      //   Mon the week's worst contact (map) | Tue game | Wed resource page
      //   Thu watch log day | Fri personnel file
      //   Sat SAT_POOL item | Sun SUN_POOL item (2026-12-09, owner: no repeats;
      //   replaced the photo wall / sealed / uptime rotation and the radar)
      // Was: week map, radar 1, busiest day's map, evergreen, radar 2,
      // second-busiest day's map, countdown.
      const mon = Date.parse(args[1] + "T12:00:00Z");
      if (!mon || new Date(mon).getUTCDay() !== 1) throw new Error("--recap needs a Monday, got " + args[1]);
      const iso = (t) => new Date(t).toISOString().slice(0, 10);
      const prev = [];
      for (let i = 7; i >= 1; i--) prev.push(iso(mon - i * 86400000));
      const weekNo = Math.floor(mon / (7 * 86400000));
      // Personnel files continue after the hand-scheduled set (files 0 and 1,
      // 13 and 20 Dec 2026): file 2 in the week of 21 Dec, then one a week.
      const fileNo = 2 + Math.max(0, Math.round((mon - Date.parse("2026-12-21T12:00:00Z")) / (7 * 86400000)));
      // Watch log days continue after the hand-scheduled set too (LOGS 0-3 ran
      // 10-21 Dec 2026; 2026-12-16): LOGS 4 in the week of 21 Dec, then one a week.
      const logNo = 4 + Math.max(0, Math.round((mon - Date.parse("2026-12-21T12:00:00Z")) / (7 * 86400000)));
      // Fresh mix from the week of 28 Dec 2026 (owner, 2026-12-22: "I'm bored
      // with it ... do all of them"): Mon FROM THE SERVER | Tue the 1998 tape |
      // Wed one person's badges | Thu log day | Fri personnel file (question
      // hook) | Sat / Sun pools. Was Mon week map | Tue arcade | Wed resource page.
      // A series past its end falls back to the old slot.
      const k = poolWeek(mon) - 1;   // 0 = week of 28 Dec 2026
      // The hand set 27 Dec - 5 Jan (2026-12-26) used server clips and tapes 1-3
      // and badges 0-1; the job starts again on 6 Jan (social.yml FIRST_SET_END),
      // so each series goes on one item further, never a repeat.
      const n1 = k + 1, srv = seriesPick(SERVER_SERIES, n1), tp = seriesPick(TAPE_CUTS, n1);
      const fresh = mon >= Date.parse("2026-12-28T12:00:00Z");
      const plan = [
        fresh && srv ? ["pool", { item: srv, tag: srv.id.toUpperCase() }] : ["map", { week: prev[6], zoom: true }],
        fresh && tp && fs.existsSync(path.join(TAPE_DIR, tapeFile(n1))) ? ["tape", { n: n1, tag: tp.id.toUpperCase() }] : ["game", { n: weekNo }],
        fresh ? ["badges", { n: n1 }] : ["page", { n: weekNo }],
        ["log", { n: logNo }], ["file", { n: fileNo }],
        poolPick(SAT_POOL, mon, 100), poolPick(SUN_POOL, mon, 140)
      ];
      const from = args[3] ? Date.parse(args[3] + "T12:00:00Z") : mon;
      const days = [];
      plan.forEach((w, i) => { const t = mon + i * 86400000; if (t >= from) days.push({ date: new Date(t), scene: w[0], opts: Object.assign({}, w[1] || {}, w[0] === "map" && w[1] && w[1].week ? { tag: "WEEK" } : {}) }); });
      console.log("week " + prev[0] + " to " + prev[6]);
      await week(browser, new Date(mon), null, days, args[2] ? path.resolve(args[2]) : null);
    } else if (args[0] === "--pool") {
      // --pool OUTDIR sat:N sun:N ...: single pool items, by hand (checks).
      const dir = path.resolve(args[1]);
      fs.mkdirSync(dir, { recursive: true });
      for (const a of args.slice(2)) {
        const [which, n] = a.split(":");
        const item = (which === "sat" ? SAT_POOL : which === "srv" ? SERVER_SERIES : SUN_POOL)[Number(n)];
        if (!item) { console.log("no item " + a); continue; }
        const r = await record(browser, "pool", { item }, path.join(dir, String(a).replace(":", "-") + "-" + item.id + ".mp4"));
        console.log(a + " " + item.id + ": " + r.seconds + " s  // " + r.hook.replace(/<br>/g, " "));
      }
    } else if (args[0] === "--daily") {
      // --daily DAY OUTDIR: the DAILY SHORT (brief.yml, after the briefing).
      const day = args[1];
      if (!/^\d{4}-\d\d-\d\d$/.test(day || "")) throw new Error("--daily needs a day");
      const dir = path.resolve(args[2] || OUT);
      fs.mkdirSync(dir, { recursive: true });
      const base = "OER-DAILY-BRIEFING-" + day + "-SHORT";
      const signoff = DAILY_SIGNOFF;
      const r = await record(browser, "map", Object.assign({ day }, signoff ? { signoff } : {}), path.join(dir, base + ".mp4"));
      fs.writeFileSync(path.join(dir, base + ".txt"), dailyShortText(r, day));
      console.log(base + ".mp4: " + r.seconds + " s  // " + r.hook);
    } else if (args[0] === "--list") {
      // --list FIRST OUTDIR scene[:arg] ...: one clip a day from FIRST, in the
      // order given (2026-12-07: the evergreen set, owner: "not date or event related").
      const first = Date.parse(args[1] + "T12:00:00Z");
      if (!first) throw new Error("--list needs a first day");
      const days = args.slice(3).map((a, i) => {
        const [scene, n] = a.split(":"), date = new Date(first + i * 86400000);
        // sat:N, sun:N, srv:N, tape:N (from 0) and mapweek:LASTDAY too (2026-12-26).
        const list = { sat: SAT_POOL, sun: SUN_POOL, srv: SERVER_SERIES, tape: TAPE_CUTS }[scene];
        if (list) {
          const item = list[Number(n)];
          if (!item) throw new Error("no item " + a);
          const tag = item.id.toUpperCase();
          return scene === "tape" ? { date, scene, opts: { n: Number(n), tag } } : { date, scene: "pool", opts: { item, tag } };
        }
        if (scene === "mapweek") return { date, scene: "map", opts: { week: n, zoom: true, tag: "WEEK" } };
        if (!SCENES[scene]) throw new Error("unknown scene " + scene);
        const opts = n ? (/^\d+$/.test(n) ? { n: Number(n) } : { arg: n }) : {};
        opts.tag = n ? String(n).toUpperCase() : "";
        return { date, scene, opts };
      });
      // CLIP_ONLY=1,3: only those numbers of the list (two lanes at once, own folders).
      const only = process.env.CLIP_ONLY ? process.env.CLIP_ONLY.split(",").map(Number) : null;
      await week(browser, new Date(first), only, days, path.resolve(args[2]));
    } else if (args[0] === "--set") {
      // --set FIRST LAST [OUTDIR]: the weekly plan for each day FIRST..LAST.
      const a = new Date(args[1] + "T12:00:00Z"), b = new Date(args[2] + "T12:00:00Z");
      if (!(a <= b) || (b - a) / 86400000 > 13) throw new Error("bad range " + args[1] + " " + args[2]);
      const weekNo = Math.floor(a.getTime() / (7 * 86400000));
      const days = [];
      for (let t = a.getTime(); t <= b.getTime(); t += 86400000) {
        const d = new Date(t);
        const [scene, opts] = weeklyPlan(d, weekNo);
        days.push({ date: d, scene, opts: opts || {} });
      }
      await week(browser, a, null, days, args[3] ? path.resolve(args[3]) : null);
    } else if (args[0] === "--week") {
      // --week [first day] [only n,n,...]
      const first = args[1] && /^\d{4}-\d\d-\d\d$/.test(args[1]) ? new Date(args[1] + "T12:00:00Z") : new Date(Date.parse(facilityDay(new Date()).iso + "T12:00:00Z") + 86400000);
      const only = args.find((a) => /^\d+(,\d+)*$/.test(a));
      await week(browser, first, only ? only.split(",").map(Number) : null);
    } else {
      fs.mkdirSync(OUT, { recursive: true });
      const day = facilityDay(new Date()).iso;
      for (const a of args.length ? args : ["radar"]) {
        const [scene, n] = a.split(":");
        if (!SCENES[scene]) { console.log("unknown scene " + scene); continue; }
        const opts = n ? (/^\d+$/.test(n) ? { n: Number(n) } : { arg: n }) : {};
        const r = await record(browser, scene, opts, path.join(OUT, "OER-CLIP-" + scene.toUpperCase() + (n ? "-" + n : "") + "-" + day + ".mp4"));
        console.log(r.scene + ": " + r.seconds + " s, " + r.frames + " frames  " + r.mp4 + "  // " + r.hook);
      }
    }
  } finally {
    await browser.close();
  }
}
