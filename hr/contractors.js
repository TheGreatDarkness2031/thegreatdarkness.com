/* Personnel Office: CONTRACTORS tab (2026-11-29). The list is read from
   the contractors table (publishable key, public by design; hidden rows are
   never sent). Each entry opens its contractor badge, drawn here in the
   OER-5 style of the staff badges. A visitor holding a contractor form
   (left in the pass by the NEXUS host) completes it here; the badge office
   is the clearance server, which numbers the badge. */
(function () {
  var SB = "https://lshgovxyhbaznshylzhq.supabase.co";
  var KEY = "sb_publishable_gy85z3j_jLrWu1xPluTOrg_n8AJ_fb-";
  var CLEARANCE_URL = SB + "/functions/v1/clearance";
  var MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  var seal = null;

  function pad(n, w) { n = String(n); while (n.length < (w || 2)) n = "0" + n; return n; }
  function ctNo(no) { return "CT-" + pad(no, 4); }
  function day(iso) {
    var d = new Date(iso);
    return isNaN(d) ? "" : pad(d.getUTCDate()) + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear();
  }
  function readPass() {
    try { return JSON.parse(localStorage.getItem("oerVisitorPass") || "null") || {}; } catch (e) { return {}; }
  }
  function savePass(p) { try { localStorage.setItem("oerVisitorPass", JSON.stringify(p)); } catch (e) {} }

  function fetchList() {
    return fetch(SB + "/rest/v1/contractors?select=no,handle,issued_at&order=no", {
      headers: { apikey: KEY, Authorization: "Bearer " + KEY }, cache: "no-store"
    }).then(function (r) { if (!r.ok) throw new Error("list"); return r.json(); });
  }

  // ---------------- the badge (270 x 428, like the staff badges) ----------------
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { var x = seed || 1; return function () { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; }
  function rounded(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function spaced(c, text, x, y, sp) {
    if ("letterSpacing" in c) { c.letterSpacing = sp + "px"; c.fillText(text, x, y); c.letterSpacing = "0px"; return; }
    for (var i = 0; i < text.length; i++) { c.fillText(text[i], x, y); x += c.measureText(text[i]).width + sp; }
  }
  function drawBadge(canvas, k) {
    var S = 2, c = canvas.getContext("2d");
    canvas.width = 270 * S; canvas.height = 428 * S;
    c.setTransform(S, 0, 0, S, 0, 0);
    c.clearRect(0, 0, 270, 428);
    rounded(c, 0, 0, 270, 428, 14); c.fillStyle = "#0c0f0d"; c.fill();
    c.save(); rounded(c, 0, 0, 270, 428, 14); c.clip();
    rounded(c, 108, 12, 54, 9, 5); c.fillStyle = "#2a2a2a"; c.fill();
    if (seal && seal.complete && seal.naturalWidth) c.drawImage(seal, 20, 30, 40, 40);
    c.textBaseline = "top";
    c.fillStyle = "#9fb3a5"; c.font = "600 11px 'Segoe UI', Arial, sans-serif"; spaced(c, "OER", 70, 36, 2);
    c.fillStyle = "#6f8375"; c.font = "9px 'Segoe UI', Arial, sans-serif"; spaced(c, "OPERATIONAL EVENT REGISTER", 70, 52, 1);
    rounded(c, 20, 88, 230, 190, 8); c.fillStyle = "#1a1f1c"; c.fill();
    c.strokeStyle = "#2c3530"; c.lineWidth = 1; c.stroke();
    c.fillStyle = "#e8efe9"; c.font = "600 22px 'Segoe UI', Arial, sans-serif";
    var name = k.handle, size = 22;
    while (c.measureText(name).width > 238 && size > 12) { size--; c.font = "600 " + size + "px 'Segoe UI', Arial, sans-serif"; }
    c.fillText(name, 20, 292 + (22 - size) / 2);
    c.fillStyle = "#9fb3a5"; c.font = "12px 'Segoe UI', Arial, sans-serif"; c.fillText("Contractor", 20, 322);
    c.font = "bold 11px 'Segoe UI', Arial, sans-serif";
    var tw = c.measureText("CONTRACTOR").width + 10 * 2 + 18;
    rounded(c, 20, 354, tw, 22, 4); c.fillStyle = "#d9904a"; c.fill();
    c.fillStyle = "#0c0f0d"; spaced(c, "CONTRACTOR", 30, 359, 2);
    c.fillStyle = "#9fb3a5"; c.font = "9px 'Courier New', monospace";
    c.fillText("ISSUED " + day(k.issued_at) + " // SYSTEM", 20, 385);
    c.font = "10px 'Courier New', monospace"; c.fillText(ctNo(k.no), 20, 398);
    // 2-D code look from the badge number, as on the staff badges.
    var r = rng(hash(ctNo(k.no) + "q")), cell = 50 / 21, ox = 270 - 18 - 50, oy = 428 - 18 - 50;
    function sq(x, y, w, col) { c.fillStyle = col; c.fillRect(ox + x * cell, oy + y * cell, w * cell, w * cell); }
    function finder(x, y) { sq(x, y, 7, "#e8efe9"); sq(x + 1, y + 1, 5, "#0c0f0d"); sq(x + 2, y + 2, 3, "#e8efe9"); }
    for (var y = 0; y < 21; y++) for (var x = 0; x < 21; x++) {
      if ((x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)) continue;
      if (r() < 0.5) sq(x, y, 1, "#e8efe9");
    }
    finder(0, 0); finder(14, 0); finder(0, 14);
    c.restore();
  }

  function showBadge(box, k, h) {
    box.textContent = "";
    var canvas = h.el("canvas", "ct-card");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Contractor badge " + ctNo(k.no) + ", " + k.handle);
    box.appendChild(canvas);
    var draw = function () { drawBadge(canvas, k); };
    if (!seal) { seal = new Image(); seal.src = "/assets/img/oer-seal-300.png"; }
    if (seal.complete) draw(); else { draw(); seal.addEventListener("load", draw); }
    var cap = h.el("div", "ct-cap");
    cap.appendChild(h.el("b", null, ctNo(k.no)));
    cap.appendChild(document.createTextNode(" // CONTRACTOR // ISSUED " + day(k.issued_at)));
    box.appendChild(cap);
    var save = h.el("button", "ct-save", "[ SAVE BADGE ]");
    save.type = "button";
    save.addEventListener("click", function () {
      canvas.toBlob(function (blob) {
        if (!blob) return;
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = ctNo(k.no) + ".png";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      }, "image/png");
    });
    box.appendChild(save);
  }

  // ---------------- the form (only with a token from the NEXUS host) ----------------
  function form(pane, h, done) {
    var pass = readPass();
    if (!pass.ctToken) return;
    var f = h.el("form", "ct-form");
    f.appendChild(h.el("h3", null, "CONTRACTOR FORM CT-1"));
    var lab = h.el("label", null, "HANDLE");
    var inp = h.el("input");
    inp.type = "text"; inp.maxLength = 20; inp.autocomplete = "off"; inp.spellcheck = false;
    inp.id = "ctHandle"; lab.htmlFor = "ctHandle";
    var btn = h.el("button", null, "[ SUBMIT ]");
    btn.type = "submit";
    var msg = h.el("p", "note");
    f.appendChild(lab); f.appendChild(inp); f.appendChild(btn); f.appendChild(msg);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      btn.disabled = true;
      msg.textContent = "PROCESSING...";
      fetch(CLEARANCE_URL, { method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ action: "enlist", token: pass.ctToken, handle: inp.value }) })
        .then(function (r) { return r.json(); })
        .then(function (a) {
          if (a && a.ok) {
            var p = readPass();
            delete p.ctToken;
            p.ct = { no: a.no, cred: a.cred, handle: a.handle, at: Date.now() };
            savePass(p);
            done(a.no);
            return;
          }
          btn.disabled = false;
          if (a && a.error === "FORM NOT VALID") {
            var p2 = readPass(); delete p2.ctToken; savePass(p2);
            msg.textContent = "FORM NOT VALID.";
            return;
          }
          msg.textContent = "HANDLE REFUSED.";
        })
        .catch(function () { btn.disabled = false; msg.textContent = "BADGE OFFICE UNAVAILABLE. TRY AGAIN LATER."; });
    });
    pane.appendChild(f);
  }

  function contractors(pane, h) {
    pane.appendChild(h.el("h2", null, "CONTRACTORS"));
    pane.appendChild(h.el("p", "note", "CONTRACT PERSONNEL ON FILE. BADGES ISSUED BY: SYSTEM."));
    var listBox = h.el("div", "ct-list");
    var card = h.el("div", "ct-badge");
    function load(openNo) {
      listBox.textContent = "";
      listBox.appendChild(h.el("p", "note", "RETRIEVING..."));
      fetchList().then(function (rows) {
        listBox.textContent = "";
        if (!rows.length) { listBox.appendChild(h.el("p", "note ct-empty", "NO CONTRACTORS ON FILE.")); return; }
        var t = h.el("table", "dir");
        var head = h.el("tr");
        ["NO", "HANDLE", "CLEARED", "ISSUED BY"].forEach(function (x) { head.appendChild(h.el("th", null, x)); });
        t.appendChild(head);
        rows.forEach(function (k) {
          var tr = h.el("tr", "row");
          [ctNo(k.no), k.handle, day(k.issued_at), "SYSTEM"].forEach(function (x) { tr.appendChild(h.el("td", null, x)); });
          tr.tabIndex = 0;
          var open = function () { showBadge(card, k, h); };
          tr.addEventListener("click", open);
          tr.addEventListener("keydown", function (e) { if (e.key === "Enter") open(); });
          t.appendChild(tr);
          if (openNo === k.no) open();
        });
        listBox.appendChild(t);
      }).catch(function () {
        listBox.textContent = "";
        listBox.appendChild(h.el("p", "note", "CONTRACTOR RECORDS UNAVAILABLE."));
      });
    }
    form(pane, h, function (no) {
      var f = pane.querySelector(".ct-form");
      if (f) f.remove();
      load(no);
    });
    pane.appendChild(listBox);
    pane.appendChild(card);
    var mine = readPass().ct;
    load(mine && mine.no);
  }

  window.HR_VIEWS = window.HR_VIEWS || {};
  window.HR_VIEWS.contractors = contractors;
})();
