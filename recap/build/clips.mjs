// SHORT CLIPS (owner, 2026-12-01: silent TikTok clips, "build them so I can
// see them"; 2026-12-02: "build what you think will work, and then name the
// files so I know which ones need posted on what days"): 9:16 recordings of
// the live site with the radar's own sounds. No voice, no music.
//
//   node recap/build/clips.mjs <scene[:n]> ...      one clip per argument
//   node recap/build/clips.mjs --week [YYYY-MM-DD]  the 8-day set, first day
//                                                    = the date (default tomorrow)
//   locally: set RECAP_BROWSER=msedge
//
// Scenes: radar[:n] (n = 1st, 2nd, 3rd worst contact, one per monitor),
// countdown, map, personnel, sealed, uptime, records.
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
const WEEK_OUT = path.join(RECAP, "out", "tiktok");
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
// One mono WAV: the site's radar tone for the whole clip, plus the events.
export function soundTrack(seconds, events) {
  const n = Math.ceil(seconds * RATE);
  const a = new Float32Array(n);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  // The site's radar sound (radar/index.html): a steady 440 Hz sine at the
  // default volume (slider 35 x 0.08) ...
  for (let i = 0; i < n; i++) a[i] = 0.028 * Math.sin(2 * Math.PI * 440 * i / RATE);
  const add = (at, len, f) => {
    const s = Math.floor(at * RATE), e = Math.min(n, s + Math.floor(len * RATE));
    for (let i = Math.max(0, s); i < e; i++) a[i] += f((i - s) / RATE);
  };
  // ... and playRadarPing(): sine 900 -> 300 Hz and gain 0.18 -> 0.001, both
  // exponential over 0.18 s.
  const K = Math.log(300 / 900), D = 0.18;
  const ping = (t) => 0.18 * Math.pow(0.001 / 0.18, t / D) *
    Math.sin(2 * Math.PI * 900 * D / K * (Math.exp(K * t / D) - 1));
  for (const ev of events) {
    if (ev.at < 0 || ev.at > seconds) continue;
    if (ev.kind === "key") add(ev.at, 0.03, (t) => 0.22 * rnd() * Math.exp(-t * 260));
    else if (ev.kind === "enter") add(ev.at, 0.06, (t) => 0.3 * rnd() * Math.exp(-t * 120));
    else if (ev.kind === "clock") add(ev.at, 0.02, (t) => 0.12 * rnd() * Math.exp(-t * 400));
    else add(ev.at, D, ping);
  }
  // fade in / out
  for (let i = 0; i < n; i++) a[i] *= Math.min(1, i / (RATE * 0.4), (n - i) / (RATE * 0.6));
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, a[i])) * 32767), 44 + i * 2);
  return buf;
}

// ---------------------------------------------------------------- caption
// Hook at the top (two lines) and the address at the bottom, on every frame.
async function caption(page, top, sub) {
  await page.evaluate(([top, sub]) => {
    const old = document.getElementById("oerClipCap"); if (old) old.remove();
    const d = document.createElement("div");
    d.id = "oerClipCap";
    d.innerHTML =
      '<div style="position:fixed;left:0;right:0;top:0;z-index:2147483646;background:rgba(0,0,0,.88);border-bottom:1px solid #1f7a1f;' +
      'padding:9px 10px 8px;text-align:center;font-family:Courier New,monospace;pointer-events:none">' +
      '<div style="color:#fff;font-size:17px;font-weight:bold;letter-spacing:1px;line-height:1.25">' + top + '</div>' +
      '<div style="color:#33ff33;font-size:12px;letter-spacing:2px;margin-top:4px">' + sub + '</div></div>' +
      '<div style="position:fixed;left:0;right:0;bottom:0;z-index:2147483646;background:rgba(0,0,0,.88);border-top:1px solid #1f7a1f;' +
      'padding:6px 0;text-align:center;font-family:Courier New,monospace;color:#33ff33;font-size:13px;letter-spacing:2px;pointer-events:none">THEGREATDARKNESS.COM</div>';
    document.body.appendChild(d);
  }, [top, sub]);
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
  "NETWORK": ["INTERNET", "#internet #outage"], "GPS": ["GPS", "#gps #space"], "AI INCIDENT": ["AI OUTAGE", "#ai #outage"],
  "SPACE WX": ["SPACE WEATHER", "#spaceweather #sun"], "NEAR-EARTH": ["NEAR-EARTH OBJECT", "#asteroid #space"]
};
const plainTitle = (t) => {
  const parts = t.split("//").map((x) => x.trim());
  const p = PLAIN[parts[0]];
  return { title: (p ? p[0] : parts[0]) + " // " + (parts[1] || ""), tags: p ? p[1] : "#weather" };
};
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
      const hook = plain ? plain.title : "THIS RADAR SHOWS REAL EVENTS.";
      const sub = "REAL CONTACT // " + day;
      await caption(page, hook, sub);
      await sleep(600);
      await hold(4.2);
      const opened = pick && await page.evaluate((i) => {
        const c = document.querySelectorAll(".radar-contact")[i];
        if (!c) return false;
        const r = c.getBoundingClientRect();
        c.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
        return true;
      }, pick.i);
      if (opened) mark("open");
      await hold(3.6);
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
    async run(page, { hold, mark }) {
      const y = facilityDay(new Date(Date.now() - 86400000));
      await page.goto(SITE + "/map/?day=" + y.iso, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#blips .blip", { timeout: 45000 });
      await sleep(2500);
      const total = await page.evaluate(() => {
        const m = /(\d[\d,]*)\s+CONTACTS/.exec(document.body.innerText);
        return m ? m[1] : "";
      });
      const hook = (total ? total + " REAL EVENTS." : "REAL EVENTS.") + " ONE DAY.";
      const sub = "OER // EVENT MAP // " + y.text;
      await caption(page, hook, sub);
      await page.evaluate(() => { const w = document.getElementById("mapWrap") || document.getElementById("mapSvg"); if (w) w.scrollIntoView({ block: "center" }); window.scrollBy(0, 20); });
      await sleep(500);
      // The worst single contact on screen (ELEVATED+ first), else any single.
      const target = await page.evaluate(() => {
        const all = Array.from(document.querySelectorAll("#blips .blip"));
        const one = all.filter((b) => / 1 contact,/.test(b.getAttribute("aria-label") || ""));
        const lab = (b) => b.getAttribute("aria-label") || "";
        const rank = (b) => /CRITICAL/.test(lab(b)) ? 3 : /ELEVATED/.test(lab(b)) ? 2 : /WATCH/.test(lab(b)) ? 1 : 0;
        const svg = document.getElementById("mapSvg").getBoundingClientRect();
        const inside = (b) => { const r = b.getBoundingClientRect(); return r.top > svg.top + 20 && r.bottom < svg.bottom - 20 && r.left > svg.left + 20 && r.right < svg.right - 20; };
        const pool = (one.length ? one : all).filter(inside);
        pool.sort((a, b) => rank(b) - rank(a));
        const b = pool[0];
        if (!b) return false;
        // Map position (a zoom step redraws every dot, so no marker survives).
        const c = b.querySelectorAll("circle")[1];
        window.__clipAt = { cx: c.getAttribute("cx"), cy: c.getAttribute("cy") };
        return true;
      });
      await hold(1.6);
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
        await page.evaluate(() => {
          const at = window.__clipAt;
          const b = Array.from(document.querySelectorAll("#blips .blip")).find((g) => { const c = g.querySelectorAll("circle")[1]; return c && c.getAttribute("cx") === at.cx && c.getAttribute("cy") === at.cy; });
          if (b) b.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });
        mark("open");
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
      return { hook, sub, caption: "every real event one monitoring office logged across the US on " + y.text.toLowerCase() + ". quakes, storms, the power grid. #arg #unfiction #map #earthquake #weather" };
    }
  },

  // Personnel Office photo wall: a steady scroll past the badge photos.
  personnel: {
    async run(page, { hold, mark }) {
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
      await hold(0.4);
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
      await hold(0.4);
      await type("uptime", 1.8);
      await type("date", 1.4);
      await type("ps", 1.6);
      await type("clear", 0.7);
      return { hook, sub, caption: "11,000+ days without a reboot. it's still answering. #arg #unfiction #retrocomputing #terminal" };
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

async function record(browser, scene, opts, mp4) {
  const tmp = path.join(path.dirname(mp4), ".tmp-" + path.basename(mp4, ".mp4"));
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const ctx = await browser.newContext({ viewport: CSS, deviceScaleFactor: SCALE, isMobile: true, hasTouch: true });
  // Skip the entry notice and the connecting screen, like a returning visitor.
  await ctx.addInitScript(() => { try { sessionStorage.setItem("oerSessionOpen", "1"); } catch (e) {} });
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
    "-vf", "scale=" + VIDEO.width + ":" + VIDEO.height + ":force_original_aspect_ratio=decrease:flags=lanczos,pad=" + VIDEO.width + ":" + VIDEO.height + ":(ow-iw)/2:(oh-ih)/2:black,fps=" + FPS + ",fade=t=in:st=0:d=0.35,fade=t=out:st=" + Math.max(0, seconds - 0.45).toFixed(2) + ":d=0.45,format=yuv420p",
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-c:a", "aac", "-b:a", "128k", "-t", seconds.toFixed(3), "-movflags", "+faststart", mp4]);
  fs.rmSync(tmp, { recursive: true, force: true });
  return Object.assign({ scene, mp4, seconds: Math.round(seconds * 10) / 10, frames: n }, info);
}

// ---------------------------------------------------------------- the week set
// Order (owner, 2026-12-02: "maybe we post 8 days worth"): radar on days 1,
// 6, 8 (three different monitors), the rest once each.
const WEEK = [
  ["radar", { n: 1 }], ["countdown"], ["map"], ["personnel"],
  ["sealed"], ["radar", { n: 2 }], ["uptime"], ["radar", { n: 3 }]
];
const TAGS = "#arg #unfiction #radar #earthquake #weather";

async function week(browser, first, only) {
  fs.mkdirSync(WEEK_OUT, { recursive: true });
  const listFile = path.join(WEEK_OUT, "POSTING.json");
  let posts = {};
  try { posts = JSON.parse(fs.readFileSync(listFile, "utf8")); } catch (e) { posts = {}; }
  for (let i = 0; i < WEEK.length; i++) {
    if (only && only.indexOf(i + 1) === -1) continue;
    const [scene, opts] = WEEK[i];
    const d = new Date(first.getTime() + i * 86400000);
    const tag = scene.toUpperCase() + (opts && opts.n ? "-" + opts.n : "");
    const name = String(i + 1).padStart(2, "0") + "-" + DAYS[d.getUTCDay()] + "-" + MONTHS[d.getUTCMonth()] + String(d.getUTCDate()).padStart(2, "0") + "-" + tag + ".mp4";
    for (const f of fs.readdirSync(WEEK_OUT)) if (f.startsWith(String(i + 1).padStart(2, "0") + "-") && f !== name) fs.rmSync(path.join(WEEK_OUT, f));
    const r = await record(browser, scene, opts, path.join(WEEK_OUT, name));
    const cap = /#/.test(r.caption) ? r.caption : r.caption + " " + TAGS;
    console.log(name + "  " + r.seconds + " s  // " + r.hook.replace(/<br>/g, " "));
    posts[String(i + 1)] = { name, post: DAYS[d.getUTCDay()] + " " + String(d.getUTCDate()).padStart(2, "0") + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear(), hook: r.hook.replace(/<br>/g, " ") + " / " + r.sub, caption: cap, seconds: r.seconds };
    fs.writeFileSync(listFile, JSON.stringify(posts, null, 1));
  }
  const lines = ["OER // TIKTOK POSTING LIST", "One video a day, in number order. Upload in TikTok Studio (tiktok.com/tiktokstudio/upload);", "it can schedule each post up to 10 days ahead. Copy the caption line as the video's description.", ""];
  Object.keys(posts).sort((a, b) => a - b).forEach((k) => {
    const p = posts[k];
    lines.push(p.name, "  Post on:   " + p.post, "  On screen: " + p.hook, "  Caption:   " + p.caption, "");
  });
  fs.writeFileSync(path.join(WEEK_OUT, "POSTING.txt"), lines.join("\r\n"));
}

if (import.meta.url === "file://" + process.argv[1].replace(/\\/g, "/") || process.argv[1].endsWith("clips.mjs")) {
  const args = process.argv.slice(2);
  const browser = await chromium.launch(process.env.RECAP_BROWSER ? { channel: process.env.RECAP_BROWSER } : {});
  try {
    if (args[0] === "--week") {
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
        const opts = n ? { n: Number(n) } : {};
        const r = await record(browser, scene, opts, path.join(OUT, "OER-CLIP-" + scene.toUpperCase() + (n ? "-" + n : "") + "-" + day + ".mp4"));
        console.log(r.scene + ": " + r.seconds + " s, " + r.frames + " frames  " + r.mp4 + "  // " + r.hook);
      }
    }
  } finally {
    await browser.close();
  }
}
