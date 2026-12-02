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
  // Frame-stepped (owner, 2026-12-02: "choppy ... start with it spinning,
  // then open a contact card"): the sweep turns from the first frame, a ping
  // each time it passes a contact, then the biggest stack's card opens, then
  // closes, and the scope spins on into the loop.
  radar: {
    stepped: true,
    async run(page, { hold, mark }) {
      await page.goto(SITE + "/radar/", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".radar-contact", { timeout: 45000 }).catch(() => {});
      await caption(page, "THIS RADAR SHOWS REAL EVENTS.", "QUAKES // STORMS // POWER GRID");
      await sleep(2500);
      await hold(4.2);
      const opened = await page.evaluate(() => {
        const list = Array.from(document.querySelectorAll(".radar-contact"));
        const pick = list.sort((a, b) => (parseFloat(b.style.width) || 0) - (parseFloat(a.style.width) || 0))[0];
        if (!pick) return false;
        pick.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        return true;
      });
      if (opened) mark("open");
      await hold(3.6);
      await page.evaluate(() => {
        const x = Array.from(document.querySelectorAll("button")).find((b) => /^\s*X\s*$/.test(b.textContent) && b.offsetParent);
        if (x) x.click(); else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      mark("tick");
      await hold(2.2);
    }
  },

  // Frame-stepped like the radar (owner, 2026-12-02: "redo the terminal and
  // records clips the same way"): each key is a frame step, the cursor blink
  // moves with the clip clock.
  terminal: {
    stepped: true,
    async run(page, { hold, mark }) {
      await page.goto(SITE + "/terminal/", { waitUntil: "domcontentloaded" });
      const input = page.locator("input").first();
      await input.waitFor({ timeout: 30000 });
      // Bigger screen text, the screen filling the space under the caption.
      await page.addStyleTag({ content: ".oer-term-screen{height:calc(100vh - 150px)!important;font-size:15px!important;line-height:1.35!important}" });
      await caption(page, "UPTIME: 30 YEARS.", "NEXUS // GUEST ACCESS OPEN");
      await sleep(800);
      await input.click();
      // Log in as guest off camera (a fresh browser starts at the login
      // prompt), then start from an empty screen.
      const quiet = async (text, wait) => { await page.keyboard.type(text, { delay: 20 }); await page.keyboard.press("Enter"); await sleep(wait); };
      await quiet("guest", 1500);
      await quiet("clear", 400);
      await page.evaluate(() => { const s = document.querySelector(".oer-term-screen"); if (s) s.scrollIntoView({ block: "center" }); });
      await sleep(400);
      // Seeded key timing: the same rhythm every run.
      let seed = 11;
      const gap = () => 0.06 + ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 80) / 1000;
      const type = async (text, pause) => {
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
      await hold(0.4);
      await type("uptime", 1.5);
      await type("ps", 1.6);
      await type("date", 1.4);
      await type("whoami", 1.3);
      await type("clear", 0.7);
    }
  },

  // Frame-stepped: the scroll is moved a few pixels each frame (the browser's
  // own smooth scroll runs on real time and would jump).
  records: {
    stepped: true,
    async run(page, { hold, mark }) {
      await page.goto(SITE + "/watch/?year=1998&date=1998-07-01", { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => { const l = document.getElementById("recordList"); return l && l.children.length > 5; }, null, { timeout: 45000 }).catch(() => {});
      await caption(page, "01 JULY 1998. THE FIRST WATCH.", "OER // WATCH LOG // RECORD COPY");
      await page.evaluate(() => { const l = document.getElementById("recordList"); if (l) { l.scrollIntoView({ block: "start" }); window.scrollBy(0, -70); l.scrollTop = 60; } });
      await sleep(1200);
      // Already moving: a steady slow scroll, a tick every third of a second.
      const PX = 4.6;
      await hold(3.0, async (k) => {
        await page.evaluate((px) => { const l = document.getElementById("recordList"); if (l) l.scrollTop += px; }, PX);
        if (k % 10 === 0) mark("tick");
      });
      await hold(0.4);
      // Open one record with its own [ DETAILS ] button (never a name link).
      const opened = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("#recordList .details-button")).filter((b) => { const r = b.getBoundingClientRect(); return r.top > 120 && r.bottom < innerHeight - 60; });
        const b = btns[Math.floor(btns.length / 2)];
        if (!b) return false;
        b.click();
        return true;
      });
      if (opened) mark("open");
      await sleep(300);
      await hold(0.7);
      // Bring the details into view over half a second, if they are below.
      const need = await page.evaluate(() => { const d = document.getElementById("selectedDetailsBody"); if (!d) return 0; const top = d.getBoundingClientRect().top; return top > innerHeight - 80 ? top - 80 : 0; });
      if (need > 0) {
        const steps = 15;
        await hold(steps / 30, async (k) => {
          const e = (x) => x * x * (3 - 2 * x);
          await page.evaluate((dy) => window.scrollBy(0, dy), need * (e((k + 1) / steps) - e(k / steps)));
        });
      }
      await hold(4.0);
    }
  }
};

// Frame-stepped capture (every scene since 2026-12-02): every page animation is paused and moved on
// exactly 1/30 s per frame, and each frame is a screenshot, so the motion is
// even however slow the capture is. Returns the sweep's angle (degrees
// clockwise from 12 o'clock) and each contact's angle, for the pings.
function stepPage(ms) {
  const w = window;
  if (w.__clipT === undefined) w.__clipT = 0;
  for (const a of document.getAnimations()) {
    if (a.__from === undefined) { a.__from = w.__clipT; a.__base = Number(a.currentTime) || 0; a.pause(); }
    a.currentTime = a.__base + (w.__clipT - a.__from);
  }
  w.__clipT += ms;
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

async function recordStepped(page, cdp, tmp, scene) {
  const FPS = 30;
  let n = 0, last = null;
  const events = [];
  const now = () => n / FPS;
  const mark = (kind) => events.push({ kind, at: now() });
  // onFrame(k): moves the page on (a scroll step) before frame k is taken.
  const hold = async (seconds, onFrame) => {
    const count = Math.round(seconds * FPS);
    for (let k = 0; k < count; k++) {
      if (onFrame) await onFrame(k, count);
      const st = await page.evaluate(stepPage, 1000 / FPS);
      // A ping each time the sweep passes a contact.
      if (st.angle !== null && last !== null) {
        const from = last, to = st.angle >= last ? st.angle : st.angle + 360;
        for (const c of st.contacts) {
          if ((c > from && c <= to) || (c + 360 > from && c + 360 <= to)) { mark("ping"); break; }
        }
      }
      if (st.angle !== null) last = st.angle;
      const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
      fs.writeFileSync(path.join(tmp, "f" + String(n).padStart(5, "0") + ".jpg"), Buffer.from(shot.data, "base64"));
      n++;
    }
  };
  await SCENES[scene].run(page, { hold, mark });
  return { seconds: n / FPS, events, frames: n };
}

async function record(browser, scene) {
  const tmp = path.join(OUT, ".tmp-" + scene);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const ctx = await browser.newContext({ viewport: CSS, deviceScaleFactor: SCALE, isMobile: true, hasTouch: true });
  // Skip the entry notice and the connecting screen, like a returning visitor.
  await ctx.addInitScript(() => { try { sessionStorage.setItem("oerSessionOpen", "1"); } catch (e) {} });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  let seconds, events, frameCount, input;

  if (SCENES[scene].stepped) {
    const r = await recordStepped(page, cdp, tmp, scene);
    await ctx.close();
    seconds = r.seconds; events = r.events; frameCount = r.frames;
    input = ["-framerate", "30", "-i", path.join(tmp, "f%05d.jpg")];
  } else {
    const t0 = Date.now();
    const now = () => (Date.now() - t0) / 1000;
    const marks = [];
    const mark = (kind) => marks.push({ kind, at: now() });
    // Chromium's own screen capture: a frame each time the page changes.
    const frames = [];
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
    seconds = end - start; frameCount = use.length;
    events = marks.map((e) => ({ kind: e.kind, at: e.at - start }));
    input = ["-f", "concat", "-safe", "0", "-i", list];
  }

  const wav = path.join(tmp, "sound.wav");
  fs.writeFileSync(wav, soundTrack(seconds, events));
  const day = new Date().toISOString().slice(0, 10);
  const mp4 = path.join(OUT, "OER-CLIP-" + scene.toUpperCase() + "-" + day + ".mp4");
  run(ffmpegPath(), ["-y", ...input, "-i", wav,
    "-vf", "scale=" + VIDEO.width + ":" + VIDEO.height + ":force_original_aspect_ratio=decrease:flags=lanczos,pad=" + VIDEO.width + ":" + VIDEO.height + ":(ow-iw)/2:(oh-ih)/2:black,fps=30,fade=t=in:st=0:d=0.35,fade=t=out:st=" + Math.max(0, seconds - 0.45).toFixed(2) + ":d=0.45,format=yuv420p",
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-c:a", "aac", "-b:a", "128k", "-t", seconds.toFixed(3), "-movflags", "+faststart", mp4]);
  fs.rmSync(tmp, { recursive: true, force: true });
  return { scene, mp4, seconds: Math.round(seconds * 10) / 10, frames: frameCount };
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
