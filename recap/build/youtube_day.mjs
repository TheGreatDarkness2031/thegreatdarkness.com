// OER DAILY BRIEFING on YouTube (owner, 2026-12-08: "once the daily brief is
// uploaded, I want the daily briefing page to update with the link to
// youtube and not a local copy").
//
//   node recap/build/youtube_day.mjs 2026-12-07
//
// Since 2026-12-09 (owner) only the Short by default; with YT_LONG=yes it
// also uploads recap/out/OER-DAILY-BRIEFING-<day>.mp4 (title + description from
// recap/data/<day>.json meta, synthetic voice declared) and, when present,
// the event map Short (-SHORT.mp4, title + caption from -SHORT.txt; silent,
// no synthetic voice). Writes the ids into the day file (youtube,
// youtubeShort); a video that already has an id is not uploaded again, so a
// rerun or rerender never makes a second copy. The site's daily page shows
// the YouTube player once the day has an id. Same secrets as youtube.mjs.
// Never prints a token. Exit code 2 = upload failed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { accessToken, upload, thumbnail } from "./youtube.mjs";

const RECAP = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(RECAP, "out");

export function shortText(txt) {
  const t = String(txt || "").replace(/\r/g, "");
  const title = ((t.split("TITLE\n")[1] || "").split("\n")[0] || "").trim();
  const caption = (t.split("CAPTION\n")[1] || "").trim();
  // STRONG (2026-12-22): "yes // reason" or "no"; a file without it (built
  // before 2026-12-22) counts as strong.
  const sm = /(?:^|\n)STRONG\n([^\n]*)/.exec(t);
  const strong = sm ? /^yes\b/i.test(sm[1].trim()) : true;
  return { title, caption, strong, why: sm ? sm[1].trim() : "" };
}

export function dayBody(meta, privacy) {
  return {
    snippet: {
      title: meta.title, description: meta.description + "\n\nhttps://thegreatdarkness.com/recap/?view=daily",
      tags: meta.tags || [], categoryId: "28", defaultLanguage: "en", defaultAudioLanguage: "en"
    },
    status: { privacyStatus: privacy || "public", selfDeclaredMadeForKids: false, containsSyntheticMedia: true, embeddable: true, license: "youtube" }
  };
}

// PUBLISH TIME (owner, 2026-12-09: "randomly between 0400 and 0430ish"):
// the Short is uploaded as soon as it is built (~01:15 Central) and YouTube
// makes it public at a random minute 04:00-04:30 Central the morning after
// the day it shows, so the build time never matters. A run that finishes
// with less than 15 minutes to go publishes at once (null). rnd: 0..1.
export function shortPublishAt(day, now, rnd) {
  const next = new Date(Date.parse(day + "T12:00:00Z") + 86400000);
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", hour12: false }).format(next));
  const four = next.getTime() + (4 - h) * 3600000;   // 04:00 Central that morning
  const at = new Date(four + Math.floor(rnd * 30 * 60) * 1000);
  return at.getTime() - now.getTime() >= 15 * 60000 ? at.toISOString().replace(/\.\d{3}Z$/, "Z") : null;
}

export function shortBody(st, privacy, publishAt) {
  const status = { privacyStatus: privacy || "public", selfDeclaredMadeForKids: false, containsSyntheticMedia: false, embeddable: true, license: "youtube" };
  // YouTube's scheduled publish: private until publishAt, then public.
  if (publishAt && status.privacyStatus === "public") { status.privacyStatus = "private"; status.publishAt = publishAt; }
  return {
    snippet: {
      title: st.title,
      description: st.caption + "\n\nhttps://thegreatdarkness.com/map/\n\nIndependent creative project. Not an official alert service.",
      categoryId: "28", defaultLanguage: "en"
    },
    status
  };
}

async function main() {
  const day = String(process.argv[2] || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) { console.error("usage: youtube_day.mjs 2026-12-07"); process.exit(1); }
  const dataFile = path.join(RECAP, "data", day + ".json");
  const data = JSON.parse(fs.readFileSync(dataFile, "utf8"));
  const base = "OER-DAILY-BRIEFING-" + day;
  const privacy = process.env.YT_PRIVACY || "public";
  const token = await accessToken();
  // Only the Short by default (owner, 2026-12-09); YT_LONG=yes adds the briefing.
  if (!data.youtube && process.env.YT_LONG === "yes") {
    const v = await upload(token, path.join(OUT, base + ".mp4"), dayBody(data.meta, privacy));
    data.youtube = v.id;
    fs.writeFileSync(dataFile, JSON.stringify(data, null, 1) + "\n");
    console.log("briefing uploaded: https://youtu.be/" + v.id + " (" + (v.status && v.status.privacyStatus) + ")");
    const thumb = path.join(OUT, base + "-THUMB.png");
    if (fs.existsSync(thumb)) await thumbnail(token, v.id, thumb);
  }
  const smp4 = path.join(OUT, base + "-SHORT.mp4"), stxt = path.join(OUT, base + "-SHORT.txt");
  if (!data.youtubeShort && fs.existsSync(smp4) && fs.existsSync(stxt)) {
    const st = shortText(fs.readFileSync(stxt, "utf8"));
    // Strong days only (owner, 2026-12-22); YT_SHORT_EVERY_DAY=yes uploads anyway.
    if (st.title && !st.strong && process.env.YT_SHORT_EVERY_DAY !== "yes") console.log("short not uploaded: ordinary day (" + (st.why || "no") + "); YouTube gets strong days only");
    else if (st.title) {
      const at = shortPublishAt(day, new Date(), Math.random());
      const v = await upload(token, smp4, shortBody(st, privacy, at));
      data.youtubeShort = v.id;
      if (at && privacy === "public") data.youtubeShortAt = at; else delete data.youtubeShortAt;
      fs.writeFileSync(dataFile, JSON.stringify(data, null, 1) + "\n");
      console.log("short uploaded: https://youtu.be/" + v.id + " (" + (data.youtubeShortAt ? "goes public " + data.youtubeShortAt : v.status && v.status.privacyStatus) + ")");
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch((e) => { console.error("STOP: " + e.message); process.exit(2); });
