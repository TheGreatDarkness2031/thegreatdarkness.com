/* SURVIVAL page (design section 7-8): screens, saving, away time.
   The engine decides everything; this file only shows it and passes choices in.
   Save: localStorage "survival.save.v1" = { game, savedAt } after every action. */
(function () {
  "use strict";
  var S = window.SURVIVAL, G = S.game, SS = S.session, P = S.parser, W = S.world, K = S.clock, R = S.recipes;
  var SAVE_KEY = "survival.save.v1", BEST_KEY = "survival.best.v1", DAILY_KEY = "survival.daily.v1", D = S.daily;
  var $ = function (id) { return document.getElementById(id); };
  var game = null, sc = null, suggestions = [], places = [], abandonArmed = false, playStartedAt = Date.now(), feedMark = 0;
  // Season (seasons.js, 2026-12-10): "" = the scenario's own autumn.
  var SEASON_KEY = "survival.season.v1", SEASON_NAMES = { "": "AUTUMN", midwinter: "MIDWINTER", summer: "HIGH SUMMER" };
  var season = (function () { try { var v = localStorage.getItem(SEASON_KEY) || ""; return SEASON_NAMES[v] ? v : ""; } catch (e) { return ""; } })();
  var SCEN_KEY = "survival.scenario.v1", ORDER = ["treeline", "highbasin", "wrackline"];
  var picked = (function () { try { var v = localStorage.getItem(SCEN_KEY); return ORDER.indexOf(v) >= 0 ? v : "treeline"; } catch (e) { return "treeline"; } })();
  var TREELINE_INTRO = "You wake in leaf litter at the edge of a clearing in a hardwood forest, late October. A T-shirt, a hoodie, jeans, sneakers, a wool blanket. Nothing in your pockets. Someone will report you missing. Stay alive until they find you, or find your own way out.";

  // The world outside: /data/signals.json (built by the Publish site workflow).
  // Read now and then; folded into the game without a word about where it came from.
  var signals = null;
  function fetchSignals(then) {
    if (!window.fetch || !S.frictions) { if (then) then(); return; }
    fetch("/data/signals.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { signals = j; if (then) then(); }, function () { if (then) then(); });
  }
  function useSignals() {
    if (!game || game.over || !signals || !S.frictions) return;
    if (S.frictions.apply(game, sc, signals, Date.now()).length) save();
  }

  // Grave markers (owner, 2026-12-10): the 3 newest at each place, read once per
  // scenario from Supabase (publishable key, public by design). Display only:
  // never part of the game state. Any failure = no markers, the game plays on.
  var MK_URL = "https://lshgovxyhbaznshylzhq.supabase.co/rest/v1/rpc/";
  var MK_KEY = "sb_publishable_gy85z3j_jLrWu1xPluTOrg_n8AJ_fb-";
  var markers = {}, markersAsked = {};
  function mkHeaders() { return { apikey: MK_KEY, Authorization: "Bearer " + MK_KEY, "content-type": "application/json" }; }
  function askMarkers() {
    if (!sc || markersAsked[sc.id] || !window.fetch || !S.markers) return;
    var id = sc.id; markersAsked[id] = true;
    fetch(MK_URL + "survival_markers_read?p_scenario=" + encodeURIComponent(id), { headers: mkHeaders(), cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && typeof j === "object") { markers[id] = j; if (game && !game.over && sc && sc.id === id) renderMarkers(); } }, function () { /* none */ });
  }
  function renderMarkers() {
    var el = $("markers"); if (!el || !S.markers) return;
    var list = S.markers.here(markers[sc.id], sc, game.zone);
    el.hidden = !list.length;
    el.innerHTML = list.map(function (t) { return "<p>" + esc(t) + "</p>"; }).join("");
  }
  function markerToken() { var t = ""; for (var i = 0; i < 16; i++) t += Math.floor(Math.random() * 16).toString(16); return t; }
  // After a death: pick last words (or none); sent once, whatever the network does.
  function renderEndMarker() {
    var box = $("endMarker"); if (!box) return;
    var can = S.markers && S.markers.payload(game, sc, null, "0000000000000000");
    if (!can) { box.innerHTML = ""; return; }
    if (game.markerSent) { box.innerHTML = "<p class='tag'>A marker stands at the " + esc(sc.zones[game.zone].name.toLowerCase()) + ".</p>"; return; }
    box.innerHTML = "<h2>LEAVE A MARKER</h2><p class='tag'>Others who come this way will find it. Choose the words scratched under it.</p><div class='phrases'>" +
      S.markers.PHRASES.map(function (p, i) { return "<button class='quiet' data-ph='" + i + "'>" + esc(p) + "</button>"; }).join("") +
      "<button class='quiet' data-ph='-1'>NO WORDS</button></div>";
  }
  function leaveMarker(phrase) {
    if (!game || game.markerSent) return;
    game.markerToken = game.markerToken || markerToken();
    var body = S.markers.payload(game, sc, phrase >= 0 ? phrase : null, game.markerToken);
    game.markerSent = true; game.markerPhrase = phrase >= 0 ? phrase : -1; save();
    if (body && window.fetch) fetch(MK_URL + "survival_marker_add", { method: "POST", headers: mkHeaders(), body: JSON.stringify(body) }).then(function () {}, function () {});
    var id = sc.id; markersAsked[id] = false;   // read again next time, so your own shows
    renderEndMarker();
    renderCard();
  }

  // ---- the ending card (card.js): a picture to save and a link that shows it ----
  function cardFacts() { return S.card ? S.card.fromGame(game, sc, SS.epilogue(game, sc).score) : null; }
  function cardUrl(c) { return location.origin + "/survival/?card=" + S.card.encode(c); }
  function drawCardOn(canvas, c) { var ctx = canvas.getContext && canvas.getContext("2d"); if (ctx) S.card.draw(ctx, S.card.texts(c, S.scenarios)); }
  function renderCard() {
    var c = cardFacts(); $("endCard").hidden = !c; if (!c) return;
    drawCardOn($("cardCanvas"), c);
    $("cardMsg").textContent = ""; $("cardLinkRow").hidden = true;
  }
  function saveCard() {
    var c = cardFacts(), cv = $("cardCanvas"); if (!c || !cv.toBlob) return;
    cv.toBlob(function (blob) {
      if (!blob) return;
      var el = document.createElement("a");
      el.href = URL.createObjectURL(blob);
      el.download = "survival-" + c.scenario + "-" + (c.how === "D" ? "dead" : c.how === "W" ? "walked-out" : "rescued") + "-" + c.hours + "h.png";
      document.body.appendChild(el); el.click(); el.remove();
      setTimeout(function () { URL.revokeObjectURL(el.href); }, 4000);
    }, "image/png");
  }
  function shareCard() {
    var c = cardFacts(); if (!c) return;
    var url = cardUrl(c), t = S.card.texts(c, S.scenarios);
    var shown = function (msg) { $("cardLink").value = url; $("cardLinkRow").hidden = false; $("cardMsg").textContent = msg; };
    if (navigator.share) { navigator.share({ title: "SURVIVAL", text: t.result + " // " + t.detail, url: url }).then(function () {}, function () { shown(""); }); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { shown("LINK COPIED."); }, function () { shown(""); });
    else shown("");
  }
  // Opened from a shared link: show that card, then the game.
  function sharedCard() {
    var m = /[?&]card=([^&#]*)/.exec(location.search), c = m && S.card ? S.card.decode(decodeURIComponent(m[1])) : null;
    if (!c) return false;
    show("cardScreen");
    drawCardOn($("sharedCanvas"), c);
    var t = S.card.texts(c, S.scenarios);
    $("sharedCanvas").setAttribute("aria-label", [t.head, t.result, t.detail, t.marker, t.daily, t.score].filter(Boolean).join(". "));
    return true;
  }

  function scenarioOf(id) { return S.scenarios[id] || S.scenarios.treeline; }
  // The scenario this game plays: the base changed by its seed (variety.js,
  // 2026-12-10); games saved before keep the base.
  function scenarioFor(g) { var b = scenarioOf(g.scenario); return g.vary && S.variety ? S.variety.forGame(b, g.seed, { season: g.season || null }) : b; }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // ---- saving ----
  function save() {
    if (!game) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ game: game, savedAt: Date.now() })); } catch (e) { /* storage full or blocked: play on */ }
  }
  function load() {
    try { var s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null"); return s && s.game && s.game.v === 1 ? s : null; } catch (e) { return null; }
  }
  function bestRuns() { try { return JSON.parse(localStorage.getItem(BEST_KEY) || "[]"); } catch (e) { return []; } }
  function recordRun(ep) {
    var runs = bestRuns();
    runs.push({ at: Date.now(), scenario: game.scenario, level: game.level, result: ep.title, hours: ep.hours, score: ep.score });
    runs.sort(function (a, b) { return b.score - a.score; });
    try { localStorage.setItem(BEST_KEY, JSON.stringify(runs.slice(0, 20))); } catch (e) { /* ignore */ }
  }

  // ---- the daily challenge (daily.js; board = Scores sheet column survival_daily) ----
  // One try a day in this browser, counted from the start.
  function dailyMine() { try { var d = JSON.parse(localStorage.getItem(DAILY_KEY) || "null"); return d && d.day ? d : null; } catch (e) { return null; } }
  function setDailyMine(d) { try { localStorage.setItem(DAILY_KEY, JSON.stringify(d)); } catch (e) { /* ignore */ } }
  function scoresApi() { return window.google && google.script && google.script.run ? google.script.run : null; }
  function boardRows(rows) {
    return rows.length ? "<tr><th>#</th><th>NAME</th><th>SCORE</th></tr>" + rows.slice(0, 10).map(function (r, i) {
      return "<tr><td>" + (i + 1) + "</td><td>" + esc(r.name) + "</td><td>" + r.points + "</td></tr>";
    }).join("") : "<tr><td>NO SCORES YET TODAY.</td></tr>";
  }
  function readBoard(day, el) {
    var run = scoresApi(); if (!run || !D) { el.innerHTML = ""; return; }
    el.innerHTML = "<tr><td>READING THE BOARD...</td></tr>";
    run.withSuccessHandler(function (rows) { el.innerHTML = boardRows(D.dayRows(rows, day)); })
      .withFailureHandler(function () { el.innerHTML = "<tr><td>THE BOARD CAN'T BE READ RIGHT NOW.</td></tr>"; })
      .getGameBoardScores(D.GAME);
  }
  function dailyOpen(g) { return !!(D && g && g.daily && g.over && !g.dailySent && (g.daily === D.dayOf() || g.daily === D.dayOf(new Date(Date.now() - 86400000)))); }
  function renderDailyPanel() {
    if (!D || !S.variety) { $("dailyPanel").hidden = true; return; }
    var p = D.pick(), base = scenarioOf(p.scenario), mine = dailyMine(), done = mine && mine.day === p.day;
    if (done && mine.points == null && game && game.daily === p.day && game.over) { mine.points = SS.epilogue(game, sc).score; setDailyMine(mine); }
    $("dailyPanel").hidden = false;
    $("dailyInfo").textContent = base.name + (p.season ? " // " + SEASON_NAMES[p.season] : "") + " // STANDARD // THE SAME GAME FOR EVERYONE TODAY (UTC). ONE TRY.";
    $("dailyBtn").hidden = !!done;
    $("dailyNote").textContent = done ? (mine.points != null ? "YOUR TRY TODAY: " + mine.points + "." : "YOUR TRY TODAY IS UNDER WAY.") + " A NEW ONE AT 00:00 UTC." : "";
    readBoard(p.day, $("dailyBoard"));
  }
  function startDaily() {
    var saved = load();
    if (saved && !saved.game.over && !abandonArmed) { abandonArmed = true; $("dailyNote").textContent = "TAP AGAIN TO ABANDON YOUR CURRENT GAME"; return; }
    abandonArmed = false;
    var p = D.pick();
    sc = S.variety.forGame(scenarioOf(p.scenario), p.seed, { season: p.season });
    game = G.newGame(sc, p.seed, p.level);
    game.vary = 1; game.season = p.season; game.daily = p.day;
    game.flags.signalsAt = Date.now() - S.frictions.MIN_REAL_GAP_MS + 30 * 60 * 1000;
    game.flags.signalsMin = 0;
    setDailyMine({ day: p.day });
    save();
    play();
  }
  function endDaily(ep) {
    var box = $("endDaily"); box.hidden = !game.daily;
    if (!game.daily) return;
    var mine = dailyMine();
    if (mine && mine.day === game.daily && mine.points == null) { mine.points = ep.score; setDailyMine(mine); }
    $("endDailySend").hidden = !!game.dailySent || !scoresApi();
    $("endDailyMsg").textContent = game.dailySent ? "SENT AS " + game.dailySent + "." : "";
    readBoard(game.daily, $("endDailyBoard"));
  }
  function sendDaily() {
    var run = scoresApi(), name = $("dailyName").value.trim();
    if (!run || !game || !game.daily || game.dailySent) return;
    if (!name) { $("endDailyMsg").textContent = "A NAME FIRST."; $("dailyName").focus(); return; }
    var ep = SS.epilogue(game, sc);
    $("dailySendBtn").disabled = true; $("endDailyMsg").textContent = "SENDING...";
    run.withSuccessHandler(function () {
      game.dailySent = name.toUpperCase(); save();
      $("endDailySend").hidden = true; $("endDailyMsg").textContent = "SENT AS " + game.dailySent + ".";
      readBoard(game.daily, $("endDailyBoard"));
    }).withFailureHandler(function (err) {
      $("dailySendBtn").disabled = false;
      $("endDailyMsg").textContent = /name cannot be used/i.test(String(err && err.message)) ? "THAT NAME CAN'T BE USED." : "THE BOARD DIDN'T TAKE IT. THAT DAY'S BOARD MAY HAVE CLOSED.";
    }).submitHighScore(D.GAME, D.boardScore(game.daily, ep.score), name);
  }

  // ---- screens ----
  function show(id) {
    ["titleScreen", "playScreen", "endScreen", "cardScreen"].forEach(function (s) { $(s).hidden = s !== id; });
    document.body.classList.toggle("playing", id === "playScreen");
    if (id !== "playScreen") closeDrawer();
  }

  function titleScreen() {
    show("titleScreen");
    var saved = load();
    var live = saved && !saved.game.over;
    $("continueBox").hidden = !live;
    $("abandonNote").hidden = !live;
    if (live) {
      var s2 = scenarioOf(saved.game.scenario);
      $("continueInfo").textContent = "  " + (saved.game.daily ? "TODAY'S CHALLENGE // " : "") + s2.name + " // " + (s2.levels[saved.game.level] || s2.levels.standard).name + " // " + K.label(s2, saved.game.min);
    }
    var sbox = $("scenarios");
    sbox.innerHTML = "";
    ORDER.forEach(function (id) {
      var s1 = S.scenarios[id]; if (!s1) return;
      var b = document.createElement("button");
      b.textContent = (s1.number || 1) + " // " + s1.name;
      b.setAttribute("aria-pressed", id === picked ? "true" : "false");
      b.addEventListener("click", function () { picked = id; try { localStorage.setItem(SCEN_KEY, id); } catch (e) { /* ignore */ } abandonArmed = false; titleScreen(); });
      sbox.appendChild(b);
    });
    var sc1 = scenarioOf(picked), box = $("levels");
    if (season && S.variety) sc1 = S.variety.forGame(sc1, 1, { season: season });   // the season's intro and date
    var sbx = $("seasons"); sbx.innerHTML = "";
    Object.keys(SEASON_NAMES).forEach(function (k) {
      var b = document.createElement("button");
      b.textContent = SEASON_NAMES[k];
      b.setAttribute("aria-pressed", k === season ? "true" : "false");
      b.addEventListener("click", function () { season = k; try { localStorage.setItem(SEASON_KEY, k); } catch (e) { /* ignore */ } abandonArmed = false; titleScreen(); });
      sbx.appendChild(b);
    });
    $("scenTitle").textContent = "SCENARIO " + (sc1.number || 1) + " // " + sc1.name + (sc1.seasonName ? " // " + sc1.seasonName : "");
    $("scenIntro").textContent = (sc1.intro || TREELINE_INTRO) + (sc1.intro ? " Someone will report you missing. Stay alive until they find you, or find your own way out." : "");
    box.innerHTML = "";
    Object.keys(sc1.levels).forEach(function (k) {
      var L = sc1.levels[k], b = document.createElement("button");
      b.innerHTML = "<b>" + esc(L.name) + "</b><span class='time'>" + (L.hidden ? "RESCUE: UNKNOWN" : "RESCUE BY HOUR " + L.rescueH) + "</span>" + esc(L.blurb);
      b.addEventListener("click", function () { newGame(picked, k, b); });
      box.appendChild(b);
    });
    renderDailyPanel();
    var runs = bestRuns();
    $("bestPanel").hidden = !runs.length;
    $("bestTable").innerHTML = "<tr><th>SCORE</th><th>RESULT</th><th>SCENARIO</th><th>LEVEL</th><th>HOURS</th></tr>" + runs.slice(0, 10).map(function (r) {
      var s3 = scenarioOf(r.scenario);
      return "<tr><td>" + r.score + "</td><td>" + esc(r.result) + "</td><td>" + esc(s3.name) + "</td><td>" + esc(s3.levels[r.level] ? s3.levels[r.level].name : r.level) + "</td><td>" + r.hours + "</td></tr>";
    }).join("");
  }

  function newGame(scenarioId, level, btn) {
    var saved = load();
    if (saved && !saved.game.over && !abandonArmed) {
      abandonArmed = true;
      btn.querySelector(".time").textContent = "TAP AGAIN TO ABANDON YOUR CURRENT GAME";
      return;
    }
    abandonArmed = false;
    var seed = W.newSeed();
    sc = S.variety ? S.variety.forGame(scenarioOf(scenarioId), seed, { season: season || null }) : scenarioOf(scenarioId);
    game = G.newGame(sc, seed, level);
    game.vary = S.variety ? 1 : 0;
    game.season = S.variety && season ? season : null;
    game.flags.signalsAt = Date.now() - S.frictions.MIN_REAL_GAP_MS + 30 * 60 * 1000;   // first look half an hour in
    game.flags.signalsMin = 0;
    save();
    play();
  }

  function play(awayResult) {
    show("playScreen");
    $("awayBox").hidden = true;
    if (awayResult && awayResult.minutes > 0) showAway(awayResult);
    render();
    if (window.matchMedia && window.matchMedia("(pointer: fine)").matches) $("cmd").focus();
  }

  function showAway(r) {
    $("awayBox").hidden = false;
    $("awayTitle").textContent = "WHILE YOU WERE AWAY: " + Math.round(r.minutes / 6) / 10 + " HOURS PASSED OUT THERE";
    $("awaySummary").textContent = r.summary || "";
    $("awayLines").innerHTML = (r.journal || []).map(function (j) {
      return "<div><span class='t'>" + esc(K.label(sc, j.min)) + "</span>" + esc(j.text) + "</div>";
    }).join("") || "<div>Nothing happened.</div>";
  }

  // ---- drawing ----
  function wordClass(w) { return /^(OK|DRY|RESTED|NONE)$/.test(w) ? "ok" : /SEVERE|HYPOTHERMI|SOAKED|STARVING|WASTING|SPENT|DEHYDRATED/.test(w) ? "bad" : "warn"; }

  function render() {
    if (game.over) return endScreen();
    var world = W.newWorld(sc, game.seed);
    $("topLine").textContent = W.topLine(world, game.zone, game.min) + " // " + SS.lightLine(game, sc);
    renderDayBar();
    $("searchLine").textContent = sc.name + " // " + G.levelOf(game, sc).name + " // " + SS.searchLine(game, sc);
    var st = G.status(game, sc), tr = G.trend(game);
    // Trend arrows: which way it has been going over the last hour or so (red = worse).
    var arrow = function (dir, worseDir, what) { return dir ? " <span class='" + (dir === worseDir ? "bad" : "ok") + "' title='" + what + "'>" + (dir > 0 ? "&uarr;" : "&darr;") + "</span>" : ""; };
    var rows = [["WATER", st.water, arrow(tr.water, -1, tr.water < 0 ? "drying out" : "rehydrating")], ["FOOD", st.food], ["BODY TEMP", st.temp + " (" + st.bodyF + ")", arrow(tr.temp, -1, tr.temp < 0 ? "falling" : "rising")],
      ["WET", st.wet, arrow(tr.wet, 1, tr.wet > 0 ? "getting wetter" : "drying")], ["FATIGUE", st.sleep],
      ["INJURIES", st.injuries.length ? st.injuries.join(", ") : "NONE"], ["FIRE", st.fire], ["CARRYING", st.carrying]];
    $("status").innerHTML = rows.map(function (r) {
      var cls = r[0] === "CARRYING" || r[0] === "FIRE" ? "" : wordClass(r[1].split(" (")[0]);
      return "<span><span class='k'>" + r[0] + "</span><span class='" + cls + "'>" + esc(r[1]) + "</span>" + (r[2] || "") + "</span>";
    }).join("");
    $("situation").textContent = SS.situation(game, sc);
    askMarkers(); renderMarkers();
    suggestions = SS.suggestions(game, sc);
    var grp = null;
    // Drawn group by group (a group's slots added later, like the 2026-12-10
    // projects, join their group); every slot keeps its own number.
    var firstAt = {};
    suggestions.forEach(function (s, i) { if (firstAt[s.group] == null) firstAt[s.group] = i; });
    var order = suggestions.map(function (s, i) { return i; }).sort(function (a, b) { return (firstAt[suggestions[a].group] - firstAt[suggestions[b].group]) || (a - b); });
    $("acts").innerHTML = order.map(function (i) { var s = suggestions[i];
      var head = s.group !== grp ? "<li class='grp'>" + esc(s.group) + "</li>" : "";
      grp = s.group;
      var rep = s.repeat && s.enabled, wt = s.wait && s.enabled;
      return head + "<li" + (rep || wt ? " class='rep'" : "") + "><button data-i='" + i + "'" + (s.enabled ? "" : " class='dim'") + (s.afterDark ? " title='" + AFTER_DARK + "'" : "") + "><span class='n'>" + s.n + "</span>" + esc(s.label) +
        (s.wait ? "<span class='m'>" + (s.enabled ? "UNTIL" : "") + "</span>" : s.minutes ? "<span class='m'>" + darkMark(s) + fmtShort(s.minutes) + "</span>" : "") + "</button>" +
        (wt ? "<button class='x3' data-i='" + i + "' data-wait='60' title='Wait 1 hour (stops early if something needs you)' aria-label='Wait 1 hour'>1h</button>" +
              "<button class='x3' data-i='" + i + "' data-wait='180' title='Wait 3 hours (stops early if something needs you)' aria-label='Wait 3 hours'>3h</button>" : "") +
        (rep ? "<button class='x3' data-i='" + i + "' data-rep='3' title='Do it 3 times (stops early if something happens)' aria-label='" + esc(s.label) + " three times'>x3</button>" : "") + "</li>";
    }).join("");
    places = SS.places(game, sc);
    $("places").innerHTML = "<span class='k'>GO TO:</span>" + (places.length ? places.map(function (p, i) {
      return "<button data-p='" + i + "'" + (p.enabled ? "" : " class='dim'") + (p.afterDark ? " title='" + AFTER_DARK + "'" : "") + ">" + esc(p.label) + " <span class='m'>" + darkMark(p) + fmtShort(p.minutes) + "</span></button>";
    }).join("") : "<span class='tag'>no other places known yet</span>");
    renderOrder();
    renderStanding();
    renderFeed();
    renderJournal($("tab-journal"), 100000);
    $("tab-inventory").innerHTML = "<ul class='plain'>" + SS.inventory(game).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>";
    $("tab-map").innerHTML = "<ul class='plain'>" + SS.map(game, sc).map(function (m) {
      return "<li>" + (m.here ? "<span class='ok'>YOU ARE HERE: </span>" : "") + esc(m.name) + (m.here ? "" : " (" + fmtMin(m.minutes) + ")") + (m.notes ? " // " + esc(m.notes) : "") + "</li>";
    }).join("") + "</ul><p class='tag'>You only know the places you have seen or found. Look around and explore to find more.</p>";
    renderNotes();
    $("tab-help").innerHTML = "<ul class='plain'>" + P.HELP.map(function (h) { return "<li>" + esc(h) + "</li>"; }).join("") + "</ul>";
  }

  // "After dark": doing it now would end after dark (a mark only; nothing is blocked).
  var AFTER_DARK = "Ends after dark if you start it now";
  function darkMark(s) { return s.afterDark ? "<span class='ad' aria-hidden='true'>&#9790;</span><span class='sr'> ends after dark, </span>" : ""; }

  // The day bar: sunrise to sunset with a mark at now; amber in the last 2 hours; dim at night.
  function renderDayBar() {
    var d = SS.dayBar(game, sc), el = $("dayBar"), pct = Math.round(d.pos * 1000) / 10 + "%";
    el.className = "daybar" + (d.night ? " night" : d.late ? " late" : "");
    var say = d.night ? "Night. Sunrise " + d.sunrise + ", in " + d.right.replace(/^SUNRISE IN /, "").toLowerCase() + "."
      : "Daylight: sunrise " + d.sunrise + ", sunset " + d.sunset + (d.late ? ". Under 2 hours of daylight left." : ".");
    el.setAttribute("aria-label", say);
    el.title = say;
    el.innerHTML = "<span class='db-l'>" + esc(d.left) + "</span><span class='db-track' aria-hidden='true'><span class='db-fill' style='width:" + pct + "'></span><span class='db-mark' style='left:" + pct + "'></span></span><span class='db-r'>" + esc(d.right) + "</span>";
  }

  // FIELD NOTES: what each project needs, ticked against what you have or have here.
  function renderNotes() {
    $("tab-notes").innerHTML = R.notes(game, sc).map(function (r) {
      return "<div class='recipe'><b>" + esc(r.title) + "</b><ul class='plain'>" + r.steps.map(function (st) {
        return "<li class='" + (st.have ? "ok" : "") + "'>" + (st.have ? "[X] " : "[ ] ") + esc(st.text) + (st.optional ? " <span class='tag'>(helps)</span>" : "") + "</li>";
      }).join("") + "</ul>" + (r.note ? "<div class='tag'>" + esc(r.note) + "</div>" : "") + "</div>";
    }).join("") + "<p class='tag'>[X] = you have it, or it is here. Ask for a project and anything missing that you can do right here is done first.</p>";
  }

  // The story: the journal's last lines, newest at the bottom; what the last action brought is bright.
  function renderFeed() {
    var el = $("feed"), from = Math.max(0, game.journal.length - 40);
    if (feedMark > game.journal.length) feedMark = 0;
    el.innerHTML = game.journal.slice(from).map(function (e, i) {
      var cls = from + i >= feedMark ? "new" : e.away ? "away" : "old";
      return "<div class='" + cls + "'><span class='t'>" + esc(K.label(sc, e.min).replace(/^DAY (\d+) /, "D$1 ")) + "</span>" + esc(e.text) + "</div>";
    }).join("");
    el.scrollTop = el.scrollHeight;
  }

  function renderJournal(el, n) {
    var j = game.journal.slice(-n);
    el.innerHTML = j.map(function (e) {
      return "<div class='" + (e.away ? "away" : "") + "'><span class='t'>" + esc(K.label(sc, e.min)) + "</span>" + esc(e.text) + "</div>";
    }).join("");
    el.scrollTop = el.scrollHeight;
  }

  // ---- the journal as found pages (2026-12-10): opened from the ending ----
  var book = [], bookAt = 0;
  function openBook() { book = SS.pages(game, sc); bookAt = 0; $("endJournal").hidden = false; renderBook(); }
  function turnPage(d) { var n = bookAt + d; if (n >= 0 && n < book.length) { bookAt = n; renderBook(); } }
  function renderBook() {
    var pg = book[bookAt], el = $("endJournal");
    if (!pg) { el.innerHTML = ""; return; }
    var last = bookAt === book.length - 1;
    el.innerHTML = "<div class='page' aria-live='polite'><div class='ph'><b>" + esc(pg.title) + "</b><span>" + esc(pg.date) + "</span></div>" +
      pg.lines.map(function (l) { return "<p" + (l.away ? " class='away'" : "") + "><span class='t'>" + esc(l.time) + "</span>" + esc(l.text) + "</p>"; }).join("") +
      (last ? "<p class='blank'>The pages after this one are blank.</p>" : "") +
      "<div class='pf'>PAGE " + pg.n + " OF " + pg.of + "</div></div>" +
      "<p class='turn'><button class='quiet' id='pgPrev'" + (bookAt ? "" : " disabled") + ">&lt; EARLIER</button><button class='quiet' id='pgNext'" + (last ? " disabled" : "") + ">LATER &gt;</button></p>";
    $("pgPrev").addEventListener("click", function () { turnPage(-1); });
    $("pgNext").addEventListener("click", function () { turnPage(1); });
  }

  // ORDERS: standing orders, on/off. They run while you WAIT and while you are away.
  function renderStanding() {
    var on = SS.ordersOf(game), list = SS.standingFor(sc);
    $("ordersBtn").textContent = "ORDERS " + list.filter(function (o) { return on[o.key]; }).length + "/" + list.length;
    $("tab-orders").innerHTML = "<ul class='plain orders'>" + list.map(function (o) {
      return "<li><label><input type='checkbox' data-stand='" + o.key + "'" + (on[o.key] ? " checked" : "") + "> <b>" + esc(o.name) + "</b></label><div class='tag'>" + esc(o.blurb) + "</div></li>";
    }).join("") + "</ul><p class='tag'>Standing orders run while you WAIT and while you are away, using the same actions and time as doing it by hand. WAIT stops and hands back to you when something needs a choice.</p>";
  }

  function renderOrder() {
    var sel = $("order");
    if (!sel.options.length) Object.keys(SS.ORDERS).forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = SS.ORDERS[k].name; sel.appendChild(o); });
    sel.value = game.order || "REST";
    $("orderBlurb").textContent = SS.orderNote(game, sc).replace(/^IF YOU LEAVE: [^(]*/, "") + " " + SS.ORDERS[sel.value].blurb;
  }

  function fmtShort(m) { return m >= 60 ? Math.floor(m / 60) + "h" + (m % 60 ? ("0" + m % 60).slice(-2) : "") : m + "m"; }
  function fmtMin(m) { if (!m) return "NO TIME"; return m >= 60 ? Math.floor(m / 60) + " H" + (m % 60 ? " " + (m % 60) + " MIN" : "") : m + " MIN"; }

  function endScreen() {
    show("endScreen");
    var ep = SS.epilogue(game, sc);
    if (!game.recorded) { game.recorded = true; recordRun(ep); save(); }
    $("endTitle").textContent = ep.title + " // " + sc.name + " // " + ep.level;
    $("endTitle").className = ep.title === "RESCUED" ? "ok" : "bad";
    $("endLines").innerHTML = ep.lines.map(function (l) { return "<p>" + esc(l) + "</p>"; }).join("");
    $("endScore").textContent = "SCORE " + ep.score;
    var list = function (title, items) { return items.length ? "<h2>" + title + "</h2><ul class='plain'>" + items.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + "</ul>" : ""; };
    $("endRight").innerHTML = list("WHAT WENT RIGHT", ep.right);
    $("endWrong").innerHTML = list("WHAT WENT WRONG", ep.wrong);
    $("endAfter").innerHTML = list("AFTERWARDS", ep.after);
    renderEndMarker();
    renderCard();
    endDaily(ep);
    $("endJournal").hidden = true;
  }

  // ---- acting ----
  function say(text, err) { var r = $("reply"); r.textContent = text || ""; r.className = "reply" + (err ? " err" : ""); }

  function doAction(id, arg, times) {
    useSignals();
    var mark = game.journal.length;
    var res = id === "wait" ? SS.wait(game, sc, arg) : times != null ? SS.repeat(game, sc, id, arg, times) : R.byTarget[id] ? R.make(game, sc, id, arg) : G.perform(game, sc, id, arg);
    save();
    if (!res.ok) { say(res.text, true); return; }
    feedMark = mark;
    // Phones: the actions sit under the story; bring the story back into view to read what happened.
    if (window.matchMedia && window.matchMedia("(max-width: 760px)").matches) setTimeout(function () { $("feed").parentNode.scrollIntoView({ block: "start" }); }, 0);
    // Several steps or repeats: say what was done in one line (the journal has each).
    say(res.chained ? "Done in " + fmtMin(res.minutes) + ": " + res.steps.map(function (x) { return S.actions.byId[x.id].name.toLowerCase(); }).join(", then ") + "." : times != null && res.count > 1 ? res.text : "");
    render();
  }

  function onCommand(text) {
    var p = P.parse(text, game, sc);
    if (p.pick) { var s = suggestions[p.pick - 1]; if (s) doAction(s.id, s.arg); else say("There's no action " + p.pick + ".", true); return; }
    if (p.stand) { var nm = SS.STANDING.filter(function (o) { return o.key === p.stand; })[0];
      if (!SS.standingFor(sc).some(function (o) { return o.key === p.stand; })) { say("You have nothing to follow that order with.", true); return; }
      SS.setStanding(game, p.stand, p.on); save(); render(); say(nm.name + ": " + (p.on ? "ON" : "OFF") + "."); return; }
    if (p.cmd) { if (p.cmd === "status") say(SS.situation(game, sc)); else openTab(p.cmd); return; }
    if (p.error) { say(p.error + (p.hint ? " " + p.hint : ""), true); return; }
    doAction(p.id, p.arg, p.repeat);
  }

  // CARRYING / MAP / FIELD NOTES / JOURNAL / HELP open in a drawer over the screen.
  var TAB_TITLES = { orders: "STANDING ORDERS", inventory: "CARRYING", map: "MAP", notes: "FIELD NOTES", journal: "JOURNAL", help: "HELP" };
  function openTab(name) {
    if (!TAB_TITLES[name]) return;
    if (!$("drawer").hidden && $("drawerTitle").textContent === TAB_TITLES[name]) { closeDrawer(); return; }
    $("drawer").hidden = false;
    $("drawerTitle").textContent = TAB_TITLES[name];
    document.querySelectorAll(".bottombar button[data-tab]").forEach(function (b) { b.setAttribute("aria-selected", b.dataset.tab === name ? "true" : "false"); });
    Object.keys(TAB_TITLES).forEach(function (t) { $("tab-" + t).hidden = t !== name; });
    if (name === "journal") $("tab-journal").scrollTop = $("tab-journal").scrollHeight;
  }
  function closeDrawer() {
    $("drawer").hidden = true;
    document.querySelectorAll(".bottombar button[data-tab]").forEach(function (b) { b.setAttribute("aria-selected", "false"); });
  }

  // ---- away time ----
  function catchUp() {
    var saved = load();
    if (!saved || saved.game.over) return null;
    game = saved.game; sc = scenarioFor(game);
    var r = SS.applyAway(game, sc, saved.savedAt, Date.now());
    useSignals();
    save();
    return r;
  }

  // ---- wiring ----
  $("acts").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-i]"); if (!b) return;
    var s = suggestions[+b.dataset.i]; if (!s) return;
    if (b.dataset.wait) doAction("wait", +b.dataset.wait); else doAction(s.id, s.arg, b.dataset.rep ? +b.dataset.rep : undefined);
  });
  $("endMarker").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-ph]"); if (b) leaveMarker(Number(b.dataset.ph));
  });
  $("places").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-p]"); if (!b) return;
    var p = places[+b.dataset.p]; if (p) doAction("go", p.arg);
  });
  $("prompt").addEventListener("submit", function (e) { e.preventDefault(); var v = $("cmd").value; $("cmd").value = ""; if (v.trim()) onCommand(v); });
  $("order").addEventListener("change", function () { SS.setOrder(game, $("order").value); save(); renderOrder(); });
  document.querySelectorAll(".bottombar button[data-tab]").forEach(function (b) { b.addEventListener("click", function () { openTab(b.dataset.tab); }); });
  $("drawerClose").addEventListener("click", closeDrawer);
  $("tab-orders").addEventListener("change", function (e) {
    var c = e.target.closest("input[data-stand]"); if (!c || !game) return;
    SS.setStanding(game, c.dataset.stand, c.checked); save(); render();
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("drawer").hidden) { closeDrawer(); $("cmd").focus(); } });
  $("awayClose").addEventListener("click", function () { $("awayBox").hidden = true; });
  $("newGameBtn").addEventListener("click", function () { save(); titleScreen(); });
  $("againBtn").addEventListener("click", function () { titleScreen(); });
  $("dailyBtn").addEventListener("click", startDaily);
  $("cardSaveBtn").addEventListener("click", saveCard);
  $("cardLinkBtn").addEventListener("click", shareCard);
  $("cardPlayBtn").addEventListener("click", function () { history.replaceState(null, "", "/survival/"); var sv = load(); if (sv && !sv.game.over) { var r = catchUp(); play(r); } else titleScreen(); });
  $("dailySendBtn").addEventListener("click", sendDaily);
  $("dailyName").addEventListener("keydown", function (e) { if (e.key === "Enter") sendDaily(); });
  $("continueBtn").addEventListener("click", function () { var r = catchUp(); play(r); });
  $("endJournalBtn").addEventListener("click", function () { if ($("endJournal").hidden) openBook(); else $("endJournal").hidden = true; });
  document.addEventListener("keydown", function (e) {
    if ($("endScreen").hidden || $("endJournal").hidden || /INPUT|TEXTAREA/.test((e.target || {}).tagName || "")) return;
    if (e.key === "ArrowLeft") turnPage(-1); else if (e.key === "ArrowRight") turnPage(1);
  });
  $("helpLink").addEventListener("click", function (e) { e.preventDefault(); if (!$("playScreen").hidden) openTab("help"); else $("titleScreen").scrollIntoView(); });

  // Coming back to the tab after a while counts as away time.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") { save(); return; }
    if (!game || game.over || $("playScreen").hidden) return;
    var r = catchUp();
    play(r);
  });

  // Start: straight back into a game in progress, else the title screen.
  fetchSignals(useSignals);
  setInterval(function () { fetchSignals(useSignals); }, S.frictions ? S.frictions.MIN_REAL_GAP_MS / 3 : 3600000);
  var saved = load();
  if (sharedCard()) { if (saved && saved.game.over) { game = saved.game; sc = scenarioFor(game); } }
  else if (saved && !saved.game.over) { var r = catchUp(); play(r); }
  // A daily game that ended but was never sent opens on its ending (the board takes today and yesterday).
  else if (saved && saved.game.over) { game = saved.game; sc = scenarioFor(game); if (dailyOpen(game)) endScreen(); else titleScreen(); }
  else titleScreen();
})();
