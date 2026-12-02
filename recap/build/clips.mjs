// SHORT CLIPS (owner, 2026-12-01: silent TikTok clips, "build them so I can
// see them"): 9:16 screen recordings of the live site with generated sounds
// (hum, blips, key clicks), ending on the address. No voice, no music.
//
//   node recap/build/clips.mjs [radar|terminal|records ...]   (default: all)
//   locally: set RECAP_BROWSER=msedge
//
// Writes recap/out/clips/OER-CLIP-<scene>-<yyyy-mm-dd>.mp4 (1080x1920, 30 fps).
// Each scene opens the real page (thegreatdarkness.com, real data), skips the
// entry notice, plays a short script of waits / clicks / typing, and notes the
// moments that get a sound. Never shows a puzzle answer or explains the story.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const RECAP = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(RECAP, "out", "clips");
const SITE = process.env.CLIP_SITE || "https://thegreatdarkness.com";
const CSS = { width: 360, height: 640 };          // smallest phone page (bigger text) ...
const SCALE = 3;                                   // ... recorded at 1080x1920
const VIDEO = { width: CSS.width * SCALE, height: CSS.height * SCALE };
const RATE = 44100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ffmpegPath() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  try { return require("ffmpeg-static"); } catch (e) { return "ffmpeg"; }
}
function run(bin, a) {
  const r = spawnSync(bin, a, { stdio: ["ignore", "ignore", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(path.basename(bin) + " failed: " + String(r.stderr || "").split("\n").slice(-6).join(" | "));
}

// ---------------------------------------------------------------- sound
// One mono WAV: low hum + faint hiss for the whole clip, plus the events.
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

// ---------------------------------------------------------------- scenes
// Each gets (page, mark, now) and returns { start, end } in seconds. The clip
// fades in from black and out to black, so its end runs into its start when
// TikTok loops it. mark(kind) notes a sound at the current moment.
const SCENES = {
  async radar(page, mark, now) {
    await page.goto(SITE + "/radar/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".radar-contact", { timeout: 45000 }).catch(() => {});
    await caption(page, "THIS RADAR SHOWS REAL EVENTS.", "QUAKES // STORMS // POWER GRID");
    await sleep(1200);
    const start = now();
    mark("ping");
    const count = await page.locator(".radar-contact").count();
    await sleep(300);
    for (let i = 0; i < Math.min(count, 5); i++) { mark("blip"); await sleep(180); }
    await sleep(900);
    // The biggest stack's card, right away.
    const opened = await page.evaluate(() => {
      const list = Array.from(document.querySelectorAll(".radar-contact"));
      const pick = list.sort((a, b) => (parseFloat(b.style.width) || 0) - (parseFloat(a.style.width) || 0))[0];
      if (!pick) return false;
      pick.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      return true;
    });
    if (opened) mark("open");
    await sleep(1500); mark("ping");
    await sleep(1500); mark("ping");
    await sleep(1500);
    // Close it: the scope looks as it did at the start, ready for the loop.
    const closed = await page.evaluate(() => {
      const x = Array.from(document.querySelectorAll("button")).find((b) => /^\s*X\s*$/.test(b.textContent) && b.offsetParent);
      if (x) { x.click(); return true; }
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return false;
    });
    mark("tick");
    await sleep(600); mark("ping");
    await sleep(1400);
    return { start, end: now() };
  },

  async terminal(page, mark, now) {
    await page.goto(SITE + "/terminal/", { waitUntil: "domcontentloaded" });
    const input = page.locator("input").first();
    await input.waitFor({ timeout: 30000 });
    // Bigger screen text, the screen filling the space under the caption.
    await page.addStyleTag({ content: ".oer-term-screen{height:calc(100vh - 150px)!important;font-size:15px!important;line-height:1.35!important}" });
    await caption(page, "UPTIME: 30 YEARS.", "NEXUS // GUEST ACCESS OPEN");
    await sleep(800);
    await input.click();
    const type = async (text, pause, quiet) => {
      for (const ch of text) {
        await page.keyboard.type(ch);
        if (!quiet) mark("key");
        await sleep(quiet ? 20 : 60 + Math.floor(Math.random() * 80));
      }
      await sleep(quiet ? 50 : 180);
      await page.keyboard.press("Enter");
      if (!quiet) mark("enter");
      await sleep(pause);
    };
    // Log in as guest off camera (a fresh browser starts at the login
    // prompt), then start from an empty screen.
    await type("guest", 1500, true);
    await type("clear", 400, true);
    await page.evaluate(() => { const s = document.querySelector(".oer-term-screen"); if (s) s.scrollIntoView({ block: "center" }); });
    await sleep(400);
    const start = now();
    await type("uptime", 1500);
    await type("ps", 1600);
    await type("date", 1400);
    await type("whoami", 1300);
    await type("clear", 700);
    return { start, end: now() };
  },

  async records(page, mark, now) {
    await page.goto(SITE + "/watch/?year=1998&date=1998-07-01", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => { const l = document.getElementById("recordList"); return l && l.children.length > 5; }, null, { timeout: 45000 }).catch(() => {});
    await caption(page, "01 JULY 1998. THE FIRST WATCH.", "OER // WATCH LOG // RECORD COPY");
    await page.evaluate(() => { const l = document.getElementById("recordList"); if (l) { l.scrollIntoView({ block: "start" }); window.scrollBy(0, -70); l.scrollTop = 60; } });
    await sleep(1200);
    const start = now();
    // Already moving: a slow scroll, a tick per step.
    for (let i = 0; i < 9; i++) {
      await page.evaluate(() => { const l = document.getElementById("recordList"); if (l) l.scrollBy({ top: 46, behavior: "smooth" }); });
      mark("tick");
      await sleep(330);
    }
    await sleep(400);
    // Open one record with its own [ DETAILS ] button (never a name link).
    const opened = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("#recordList .details-button")).filter((b) => { const r = b.getBoundingClientRect(); return r.top > 120 && r.bottom < innerHeight - 60; });
      const b = btns[Math.floor(btns.length / 2)];
      if (!b) return false;
      b.click();
      return true;
    });
    if (opened) mark("open");
    await sleep(700);
    await page.evaluate(() => { const d = document.getElementById("selectedDetailsBody"); if (d && d.getBoundingClientRect().top > innerHeight - 80) { d.scrollIntoView({ behavior: "smooth", block: "start" }); window.scrollBy(0, -80); } });
    await sleep(4200);
    return { start, end: now() };
  }
};

async function record(browser, scene) {
  const tmp = path.join(OUT, ".tmp-" + scene);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const ctx = await browser.newContext({ viewport: CSS, deviceScaleFactor: SCALE, isMobile: true, hasTouch: true });
  // Skip the entry notice and the connecting screen, like a returning visitor.
  await ctx.addInitScript(() => { try { sessionStorage.setItem("oerSessionOpen", "1"); } catch (e) {} });
  const page = await ctx.newPage();
  const t0 = Date.now();
  const now = () => (Date.now() - t0) / 1000;
  const events = [];
  const mark = (kind) => events.push({ kind, at: now() });

  // Chromium's own screen capture: a frame each time the page changes.
  const frames = [];
  const cdp = await ctx.newCDPSession(page);
  cdp.on("Page.screencastFrame", (f) => {
    const file = path.join(tmp, "f" + String(frames.length).padStart(5, "0") + ".jpg");
    fs.writeFileSync(file, Buffer.from(f.data, "base64"));
    frames.push({ file, at: now() });
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: VIDEO.width, maxHeight: VIDEO.height, everyNthFrame: 1 });

  const { start, end } = await SCENES[scene](page, mark, now);
  await cdp.send("Page.stopScreencast").catch(() => {});
  await ctx.close();

  // Frames from the start mark on; the one showing at the start begins the clip.
  let first = 0;
  frames.forEach((f, i) => { if (f.at <= start) first = i; });
  const use = frames.slice(first);
  if (!use.length) throw new Error(scene + ": no frames captured");
  const lines = [];
  use.forEach((f, i) => {
    const from = Math.max(f.at, start);
    const to = i + 1 < use.length ? use[i + 1].at : end;
    lines.push("file '" + f.file.split(path.sep).join("/") + "'", "duration " + Math.max(0.001, to - from).toFixed(3));
  });
  lines.push("file '" + use[use.length - 1].file.split(path.sep).join("/") + "'");
  const list = path.join(tmp, "frames.txt");
  fs.writeFileSync(list, lines.join(String.fromCharCode(10)) + String.fromCharCode(10));

  const seconds = end - start;
  const wav = path.join(tmp, "sound.wav");
  fs.writeFileSync(wav, soundTrack(seconds, events.map((e) => ({ kind: e.kind, at: e.at - start }))));
  const day = new Date().toISOString().slice(0, 10);
  const mp4 = path.join(OUT, "OER-CLIP-" + scene.toUpperCase() + "-" + day + ".mp4");
  run(ffmpegPath(), ["-y", "-f", "concat", "-safe", "0", "-i", list, "-i", wav,
    "-vf", "scale=" + VIDEO.width + ":" + VIDEO.height + ":force_original_aspect_ratio=decrease:flags=lanczos,pad=" + VIDEO.width + ":" + VIDEO.height + ":(ow-iw)/2:(oh-ih)/2:black,fps=30,fade=t=in:st=0:d=0.35,fade=t=out:st=" + Math.max(0, seconds - 0.45).toFixed(2) + ":d=0.45,format=yuv420p",
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-c:a", "aac", "-b:a", "128k", "-t", seconds.toFixed(3), "-movflags", "+faststart", mp4]);
  fs.rmSync(tmp, { recursive: true, force: true });
  return { scene, mp4, seconds: Math.round(seconds * 10) / 10, frames: use.length };
}

if (import.meta.url === "file://" + process.argv[1].replace(/\\/g, "/") || process.argv[1].endsWith("clips.mjs")) {
  const want = process.argv.slice(2).filter((s) => SCENES[s]);
  const list = want.length ? want : Object.keys(SCENES);
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch(process.env.RECAP_BROWSER ? { channel: process.env.RECAP_BROWSER } : {});
  try {
    for (const s of list) {
      const r = await record(browser, s);
      console.log(r.scene + ": " + r.seconds + " s, " + r.frames + " frames  " + r.mp4);
    }
  } finally {
    await browser.close();
  }
}
