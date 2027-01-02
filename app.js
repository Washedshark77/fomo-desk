/* app.js: Grok Bot desk iPhone web app. Plain JS, no framework, no build step.
   Plan A: #t={APP_TOKEN} -> /api/* with Authorization: Bearer.
   Plan B: #d={DATA_PATH} -> static JSON under d/{DATA_PATH}/ (GitHub Pages), read-only.
   Every FOMO link comes from the API/JSON (links.py); none is built here. */
(function () {
  "use strict";
  var V = document.getElementById("view");
  var REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var RANGES = ["LIVE", "1H", "4H", "1D", "1W", "ALL"];
  var AG = ["scanner", "auditor", "analyst", "executor", "risk"];
  var cred = { t: null, d: null };
  var S = { range: "LIVE", cache: {}, lastOk: null, fails: 0, retryAt: 0, errTimer: null, pollTimer: null,
    animated: {}, odo: {}, route: "", actRows: null, actNext: null, sse: null };

  // ------------------------------------------------------------------ creds
  function readFragment() {
    var h = location.hash.replace(/^#/, "");
    if (/^(t|d)=/.test(h)) {
      var p = new URLSearchParams(h);
      try {
        if (p.get("t")) { localStorage.setItem("desk_t", p.get("t")); localStorage.removeItem("desk_d"); }
        if (p.get("d")) { localStorage.setItem("desk_d", p.get("d")); localStorage.removeItem("desk_t"); }
      } catch (e) { cred.t = p.get("t"); cred.d = p.get("d"); }
      history.replaceState(null, "", location.pathname + location.search + "#/home");
    }
    try {
      cred.t = cred.t || localStorage.getItem("desk_t");
      cred.d = cred.d || localStorage.getItem("desk_d");
      S.range = localStorage.getItem("desk_range") || "LIVE";
    } catch (e) {}
  }
  function plan() { return cred.t ? "A" : (cred.d ? "B" : null); }
  function readOnly() { return plan() !== "A"; }

  // ------------------------------------------------------------------- data
  function HttpError(status) { this.status = status; this.message = "HTTP " + status; }
  function get(path) {
    var key = path;
    if (plan() === "A") {
      return fetch("api/" + path, { headers: { Authorization: "Bearer " + cred.t }, cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new HttpError(r.status); return r.json(); })
        .then(function (j) { S.cache[key] = j; return j; });
    }
    var parts = path.split("?"), p = parts[0], q = new URLSearchParams(parts[1] || "");
    var file = p === "chart" ? "chart.json" : p === "activity" ? "activity.json"
      : /^agents\//.test(p) ? "agents/" + p.split("/")[1] + ".json" : p + ".json";
    var u = "d/" + encodeURIComponent(cred.d) + "/" + file + "?v=" + Math.floor(Date.now() / 15000);
    return fetch(u, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new HttpError(r.status); return r.json();
    }).then(function (j) {
      if (p === "chart") j = (j.ranges && (j.ranges[q.get("range") || "LIVE"] || j.ranges.LIVE)) || j;
      if (p === "activity") {
        var before = +q.get("before") || 0, rows = j.rows || [];
        if (before) rows = rows.filter(function (r) { return r.id < before; });
        var page = rows.slice(0, 30);
        j = { rows: page, next_before: rows.length > 30 ? page[page.length - 1].id : null };
      }
      S.cache[key] = j; return j;
    });
  }
  function post(path, body) {
    return fetch("api/" + path, { method: "POST", headers: { Authorization: "Bearer " + cred.t, "Content-Type": "application/json" },
      body: JSON.stringify(body || {}) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new HttpError(r.status); e.detail = j.detail; throw e; } return j;
      });
    });
  }

  // ---------------------------------------------------------------- helpers
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function money(v) { v = +v || 0; return (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function short(v) {
    if (v == null || !isFinite(v)) return "–"; v = +v;
    if (Math.abs(v) >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
    if (Math.abs(v) >= 1e3) return "$" + (v / 1e3).toFixed(1) + "K";
    return "$" + v.toFixed(0);
  }
  function pct(v, dp) { if (v == null || !isFinite(v)) return "–"; return (v >= 0 ? "+" : "") + (+v).toFixed(dp == null ? 2 : dp) + "%"; }
  function hhmm(ts) { if (!ts) return ""; var d = new Date(ts); return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  function dur(s) { if (s == null) return "–"; s = Math.max(0, s | 0); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + "h " : "") + m + "m"; }
  function shortMint(m) { return m && m.length > 9 ? m.slice(0, 4) + "…" + m.slice(-4) : (m || ""); }
  function ext(url, label, cls) { return url ? '<a class="' + (cls || "") + '" href="' + esc(url) + '" target="_blank" rel="noopener">' + label + "</a>" : ""; }
  function toast(msg) {
    var t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2600);
  }
  var ICON = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"><path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2H4.5z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5z"/></svg>',
    out: "↗"
  };
  var KIND = { bought: ["B", "blue"], sold: ["$", "green"], stopped: ["−", "red"], rejected: ["×", ""], skipped: ["–", ""], layer8_down: ["!", "orange"] };
  function go(h) { if (location.hash === h) route(); else location.hash = h; }

  // --------------------------------------------------------------- odometer
  function Odo(el) { this.el = el; this.text = null; }
  Odo.prototype.set = function (text) {
    var el = this.el, old = this.text;
    if (old === text) return;
    if (old === null || old.length !== text.length) {
      el.innerHTML = text.split("").map(function (c) {
        if (/\d/.test(c)) {
          var s = ""; for (var i = 0; i < 10; i++) s += "<span>" + i + "</span>";
          return '<span class="col"><span class="strip" style="transform:translateY(-' + (+c * 1.02) + 'em)">' + s + "</span></span>";
        }
        return '<span class="ch">' + esc(c) + "</span>";
      }).join("");
      el.className = (el.className.replace(/\bodo\b/, "") + " odo").trim();
      this.text = text; return;
    }
    var kids = el.children, k = 0;
    for (var i = text.length - 1; i >= 0; i--) {
      var c = text[i], o = old[i], node = kids[i];
      if (c === o) continue;
      if (/\d/.test(c) && /\d/.test(o) && node.classList.contains("col")) {
        var strip = node.firstChild;
        strip.style.transitionDelay = REDUCED ? "0ms" : (k * 30) + "ms";
        strip.style.transform = "translateY(-" + (+c * 1.02) + "em)";
        k++;
      } else { this.text = null; return this.set(text); }
    }
    this.text = text;
  };
  function odo(id, text) {
    var el = document.getElementById(id); if (!el) return;
    if (!S.odo[id] || S.odo[id].el !== el) S.odo[id] = new Odo(el);
    S.odo[id].set(text);
    fit(el);
  }
  function fit(el) {
    var parent = el.parentElement; if (!parent) return;
    el.style.fontSize = "";
    var room = parent.clientWidth - (parent.querySelector(".pill.paper:not(.hidden)") ? 78 : 0);
    var fs = parseFloat(getComputedStyle(el).fontSize), n = 0;
    while (el.scrollWidth > room && fs > 40 && n++ < 30) { fs -= 2; el.style.fontSize = fs + "px"; }
  }

  // ------------------------------------------------------------ error state
  function ok() {
    S.fails = 0; S.lastOk = new Date();
    var b = document.getElementById("errbar"); if (b) b.classList.add("hidden");
    clearInterval(S.errTimer); S.errTimer = null;
  }
  function fail(err) {
    if (err && err.status === 401) { showConnect("This desk link has expired. Open the latest link from Grok Bot."); return; }
    S.fails++;
    var wait = Math.min(60, 5 * Math.pow(2, S.fails - 1));
    S.retryAt = Date.now() + wait * 1000;
    var b = document.getElementById("errbar");
    if (!b) return;
    function paint() {
      var n = Math.max(0, Math.ceil((S.retryAt - Date.now()) / 1000));
      b.textContent = "Desk offline · retrying in " + n + "s · last update " + (S.lastOk ? hhmm(S.lastOk) : "never");
      if (n <= 0) { clearInterval(S.errTimer); S.errTimer = null; refresh(); }
    }
    b.classList.remove("hidden"); clearInterval(S.errTimer); paint(); S.errTimer = setInterval(paint, 1000);
  }
  function errbar() { return '<div id="errbar" class="errbar hidden"></div>'; }
  function showConnect(msg) {
    setTab(null);
    V.innerHTML = '<div class="connect"><h2>Grok Bot desk</h2><p>' +
      esc(msg || "Paste your private desk link (or code) from Grok Bot once to connect this Home Screen app.") +
      '</p><form id="connectForm" style="margin-top:18px;display:flex;flex-direction:column;gap:10px;width:100%;max-width:320px">' +
      '<input id="connectIn" type="text" placeholder="Paste desk link or code" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" ' +
      'style="width:100%;padding:13px 14px;border-radius:12px;border:1px solid rgba(255,255,255,0.16);background:#1c1c1e;color:#fff;font-size:15px">' +
      '<button type="submit" style="width:100%;padding:13px;border-radius:12px;border:0;background:#0a84ff;color:#fff;font-size:16px;font-weight:600">Connect</button>' +
      '</form></div>';
    var f = document.getElementById("connectForm");
    if (f) f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var raw = (document.getElementById("connectIn").value || "").trim();
      if (!raw) return;
      var mT = raw.match(/[#?&]t=([^&#\s]+)/), mD = raw.match(/[#?&]d=([^&#\s]+)/);
      var key = mD ? decodeURIComponent(mD[1]) : (mT ? null : raw.replace(/^.*#/, "").replace(/^d=/, ""));
      var tok = mT ? decodeURIComponent(mT[1]) : null;
      try {
        if (tok) { localStorage.setItem("desk_t", tok); localStorage.removeItem("desk_d"); cred.t = tok; cred.d = null; }
        else if (key) { localStorage.setItem("desk_d", key); localStorage.removeItem("desk_t"); cred.d = key; cred.t = null; }
      } catch (e) { cred.t = tok; cred.d = key; }
      S.route = "";
      route(); schedule(); startSSE();
    });
  }

  // ---------------------------------------------------------------- routing
  function setTab(name) {
    document.querySelectorAll(".tabbar button").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === name); });
  }
  function setAction(html) {
    var a = document.getElementById("action");
    a.innerHTML = html || ""; a.classList.toggle("hidden", !html);
    document.body.classList.toggle("has-action", !!html);
  }
  function route() {
    if (!plan()) { showConnect(); return; }
    var h = location.hash.replace(/^#\/?/, "") || "home";
    var seg = h.split("/");
    var changed = S.route !== h; S.route = h;
    if (changed) { window.scrollTo(0, 0); S.actRows = null; }
    setAction("");
    var screen = seg[0];
    if (screen === "coin" && seg[1]) { setTab(null); return renderCoin(decodeURIComponent(seg[1]), changed); }
    if (screen === "audit" && seg[1]) { setTab(null); return renderAudit(decodeURIComponent(seg[1]), changed); }
    if (screen === "agents") { setTab("agents"); return renderAgents(changed); }
    if (screen === "activity") { setTab("activity"); return renderActivity(changed); }
    if (screen === "account") { setTab("account"); return renderAccount(changed, seg[1]); }
    setTab("home"); return renderHome(changed);
  }
  function refresh() { route(); }
  function schedule() {
    clearTimeout(S.pollTimer);
    S.pollTimer = setTimeout(function () { if (!S.errTimer) refresh(); schedule(); }, 15000);
  }

  // ------------------------------------------------------------------- home
  function homeSkeleton() {
    return errbar() + navbarHome() + '<div class="skel bigl"></div><div class="skel line" style="width:40%"></div><div class="skel chart"></div>' +
      '<div class="skel line"></div><div class="skel line"></div><div class="skel line" style="width:60%"></div>';
  }
  function navbarHome(acct) {
    var initial = acct && acct.fomo_handle ? acct.fomo_handle[0].toUpperCase() : "G";
    return '<div class="navbar"><button class="iconbtn" data-go="#/account" aria-label="Account"><span class="avatar">' + esc(initial) + "</span></button>" +
      '<button class="brand" data-go="#/agents">Grok Bot <span class="chev">›</span></button><div class="grow"></div>' +
      '<button class="iconbtn" id="searchBtn" aria-label="Search">' + ICON.search + "</button>" +
      '<button class="iconbtn" data-go="#/activity" aria-label="Activity">' + ICON.bell + '<i class="dot hidden" id="bellDot"></i></button></div>' +
      '<div id="searchBox" class="hidden"><div class="search">' + ICON.search.replace('stroke="#fff"', 'stroke="rgba(235,235,245,0.6)" width="18" height="18"') +
      '<input id="searchIn" type="search" placeholder="Name, symbol or mint" autocomplete="off" autocapitalize="off"></div><div id="searchRes"></div></div>';
  }
  function renderHome(first) {
    if (first || !document.getElementById("bal")) {
      V.innerHTML = S.cache.state ? homeShell(S.cache.account) : homeSkeleton();
      if (S.cache.state) fillHome(S.cache.state, S.cache["chart?range=" + S.range], S.cache.activity);
    }
    return Promise.all([get("state"), get("chart?range=" + S.range), get("activity"), get("account").catch(function () { return null; })])
      .then(function (r) {
        ok();
        if (!document.getElementById("bal")) V.innerHTML = homeShell(r[3]);
        fillHome(r[0], r[1], r[2]);
      }).catch(fail);
  }
  function homeShell(acct) {
    return errbar() + navbarHome(acct) +
      '<div class="balance-row"><div class="big" id="bal"></div><span class="pill paper" id="paperPill">PAPER</span></div>' +
      '<div class="today"><span id="todayPct" class="num"></span><span class="pill mult" id="mult"></span></div>' +
      '<div class="chart-wrap"><canvas class="line" id="homeChart" aria-label="Balance chart"></canvas></div>' +
      '<div class="ranges" id="ranges">' + RANGES.map(function (r) { return '<button data-range="' + r + '" class="' + (r === S.range ? "on" : "") + '">' + r + "</button>"; }).join("") + "</div>" +
      '<div class="sh"><h2>Agents <span class="ter" id="running"></span></h2></div><div class="carousel" id="car"></div>' +
      '<div class="sh"><h2>Activity</h2><a href="#/activity">See all</a></div><div class="list" id="homeAct"></div>';
  }
  function fillHome(st, ch, act) {
    if (!st) return;
    odo("bal", money(st.balance));
    document.getElementById("paperPill").classList.toggle("hidden", st.mode !== "PAPER");
    var tp = document.getElementById("todayPct");
    tp.textContent = pct(st.today_pct) + " today"; tp.className = "num " + (st.today_pct < 0 ? "red" : "green");
    document.getElementById("mult").textContent = (+st.multiplier || 1).toFixed(2) + "×";
    document.getElementById("running").textContent = "· " + st.running + " running";
    var seen = +(localStorage.getItem("desk_seen") || 0);
    document.getElementById("bellDot").classList.toggle("hidden", !(st.unread_pushes > seen));
    if (ch) DeskChart.line(document.getElementById("homeChart"), ch);
    var car = document.getElementById("car"), sl = car.scrollLeft;
    car.innerHTML = st.agents.map(agentCard).join("");
    car.scrollLeft = sl;
    car.querySelectorAll("canvas.ring").forEach(function (c) { DeskChart.ring(c, c.dataset.score === "" ? null : +c.dataset.score, +c.dataset.min); });
    var rows = (act && act.rows || []).slice(0, 5);
    document.getElementById("homeAct").innerHTML = rows.length ? rows.map(actRow).join("") :
      '<div class="empty">No trades yet tonight.<br>Scanner is watching new graduations.</div>';
    S.coins = st.coins || [];
  }
  function agentCard(a) {
    var vis = "";
    if (a.key === "scanner") {
      var b = a.bars || [], mx = Math.max.apply(null, b.map(function (x) { return x.n; }).concat([1]));
      vis = '<div class="bars">' + b.map(function (x) { return '<i class="' + (x.pass ? "p" : x.n ? "k" : "") + '" style="height:' + Math.max(6, x.n / mx * 100) + '%"></i>'; }).join("") + "</div>";
    } else if (a.key === "auditor") {
      var L = a.layers && a.layers.length ? a.layers : [null, null, null, null, null, null, null, null];
      vis = '<div class="discs">' + L.map(function (p) { return '<i class="' + (p === true ? "ok" : p === false ? "no" : "") + '"></i>'; }).join("") + "</div>";
    } else if (a.key === "analyst") {
      vis = '<canvas class="ring" data-score="' + (a.score == null ? "" : a.score) + '" data-min="' + a.min_score + '"></canvas>';
    } else if (a.key === "executor") {
      var f = a.fill, done = f && f.status === "bought", w = done ? 100 : f && f.status === "sent" ? 60 : 0;
      vis = '<div class="progress"><div class="lbl">' + (done ? '<span class="green">✓ Filled</span>' : f && f.status === "sent" ? "Executing... " + w + "%" : "Waiting for a signal") +
        '</div><div class="track"><div class="fillbar" style="width:' + w + '%"></div></div></div>';
    } else if (a.key === "risk") {
      vis = '<div class="pills" style="align-self:flex-start">' + (a.pills || []).map(pill).join("") + "</div>";
    }
    var foot = a.last ? "Last: " + esc(a.last.name) + (a.last.reason ? " · " + esc(a.last.reason) : "") : "Nothing yet tonight";
    return '<div class="acard" data-go="#/agents"><div class="top"><span class="sdot ' + a.status + '"></span>' + esc(a.title) +
      '<span class="ter">' + esc(a.status === "running" ? a.headline : a.status === "paused" ? "Paused" : "Offline") + "</span></div>" +
      '<div class="metric">' + esc(a.count_label) + '</div><div class="detail">' + esc(a.detail) + "</div>" +
      (a.key === "scanner" ? '<div class="pills" style="margin-top:10px">' + (a.pills || []).map(pill).join("") + "</div>" : "") +
      '<div class="vis">' + vis + '</div><div class="foot">' + foot + "</div></div>";
  }
  function rval(v, tone) {
    var parts = String(v || "").split(" · ");
    return '<span class="rval ' + esc(tone) + '">' + esc(parts[0]) + (parts.length > 1 ? '<small>' + esc(parts.slice(1).join(" · ")) + "</small>" : "") + "</span>";
  }
  function pill(p) { return '<span class="pill mono ' + esc(p.tone) + '">' + esc(p.text) + "</span>"; }
  function actRow(r) {
    var k = KIND[r.kind] || ["•", ""];
    var href = r.target === "coin" ? "#/coin/" + encodeURIComponent(r.mint) : r.target === "audit" ? "#/audit/" + encodeURIComponent(r.mint) : null;
    return '<button class="row" ' + (href ? 'data-go="' + href + '"' : "") + '><span class="ricon ' + k[1] + '">' + k[0] + "</span>" +
      '<span class="rmain"><div class="rtitle">' + esc(r.title) + '</div><div class="rsub">' + esc(r.subtitle) + (/\d:\d\d/.test(r.subtitle || "") ? "" : " · " + hhmm(r.ts)) + "</div></span>" +
      rval(r.value, r.tone) + "</button>";
  }

  // ----------------------------------------------------------------- search
  function doSearch(q) {
    var box = document.getElementById("searchRes"); if (!box) return;
    q = (q || "").trim().toLowerCase();
    if (!q) { box.innerHTML = ""; return; }
    var seen = {}, out = [];
    (S.coins || []).concat(((S.cache.activity || {}).rows || []).map(function (r) { return { mint: r.mint, name: r.name, symbol: r.symbol }; }))
      .forEach(function (c) {
        if (!c.mint || seen[c.mint]) return;
        var hay = [c.name, c.symbol, c.mint].join(" ").toLowerCase();
        if (hay.indexOf(q) >= 0) { seen[c.mint] = 1; out.push(c); }
      });
    box.innerHTML = '<div class="results list plain">' + (out.length ? out.slice(0, 8).map(function (c) {
      return '<button class="row" data-go="#/coin/' + encodeURIComponent(c.mint) + '"><span class="rmain"><div class="rtitle">' + esc(c.name || shortMint(c.mint)) +
        '</div><div class="rsub">' + esc((c.symbol ? c.symbol + " · " : "") + shortMint(c.mint)) + "</div></span></button>";
    }).join("") : '<div class="empty">No coin tonight matches “' + esc(q) + "”</div>") + "</div>";
  }

  // ----------------------------------------------------------------- agents
  function renderAgents(first) {
    if (first) V.innerHTML = errbar() + '<h1 class="large">Agents</h1><div class="skel chart"></div><div class="skel chart"></div>';
    return Promise.all([get("state")].concat(AG.map(function (a) { return get("agents/" + a + "/decisions"); })))
      .then(function (r) {
        ok();
        var st = r[0];
        var html = errbar() + '<h1 class="large">Agents</h1>';
        st.agents.forEach(function (a, i) { html += agentFull(a, r[i + 1]); });
        V.innerHTML = html;
      }).catch(fail);
  }
  function agentFull(a, d) {
    var locked = a.key === "risk" && a.locked, dis = readOnly() || locked;
    var running = a.status !== "paused";
    var note = readOnly() ? "Read-only on GitHub Pages. Say “" + (running ? "pause " : "resume ") + a.title.split(" ")[0] + "” to Grok Bot."
      : locked ? "Locked while a position is open." : "";
    var decs = (d && d.decisions) || [];
    var list = decs.length ? decs.map(function (x) {
      var href = x.target === "coin" ? "#/coin/" + encodeURIComponent(x.mint) : x.target === "audit" ? "#/audit/" + encodeURIComponent(x.mint) : null;
      var main = '<span class="ricon ' + esc(x.tone) + '">' + esc((x.name || "?")[0].toUpperCase()) + '</span><span class="rmain"><div class="rtitle">' + esc(x.name || shortMint(x.mint)) +
        '</div><div class="rsub">' + esc(x.detail) + " · " + hhmm(x.ts) + "</div></span>";
      var fomo = x.coin_url ? '<a class="iconbtn" href="' + esc(x.coin_url) + '" target="_blank" rel="noopener" aria-label="Open on FOMO" style="color:var(--blue)">↗</a>' : "";
      return href ? '<div class="row" data-go="' + href + '">' + main + fomo + "</div>"
        : '<a class="row" href="' + esc(x.coin_url) + '" target="_blank" rel="noopener">' + main + '<span class="rval blue">↗</span></a>';
    }).join("") : '<div class="empty">No decisions yet tonight.</div>';
    return '<section class="fcard" id="ag-' + a.key + '"><div class="head"><span class="sdot ' + a.status + '"></span><span class="name">' + esc(a.title) +
      '</span><span class="cnt">' + esc(a.count_label) + '</span><span class="grow"></span><label class="swwrap"><span class="switch"><input type="checkbox" data-agent="' + a.key + '" ' +
      (running ? "checked" : "") + (dis ? " disabled" : "") + ' aria-label="Run ' + esc(a.title) + '"><span></span></span></label></div>' +
      '<div class="sub">' + esc(a.status === "offline" ? "Offline · " + a.detail : a.detail) + "</div>" +
      ((a.pills || []).length ? '<div class="pills">' + a.pills.map(pill).join("") + "</div>" : "") +
      (note ? '<div class="note">' + esc(note) + "</div>" : "") +
      '<div class="list decs">' + list + '</div><div class="btnrow"><button class="textbtn" data-go="#/account/' + esc(a.title.split(" ")[0]) + '">Settings</button></div></section>';
  }

  // --------------------------------------------------------------- activity
  function renderActivity(first) {
    if (first) V.innerHTML = errbar() + '<h1 class="large">Activity</h1><div class="skel chart"></div>';
    return Promise.all([get("activity"), get("state").catch(function () { return null; })]).then(function (r) {
      ok();
      if (r[1]) try { localStorage.setItem("desk_seen", String(r[1].unread_pushes)); } catch (e) {}
      if (!S.actRows || first) { S.actRows = r[0].rows; S.actNext = r[0].next_before; }
      else {
        var top = S.actRows.length ? S.actRows[0].id : 0;
        S.actRows = r[0].rows.filter(function (x) { return x.id > top; }).concat(S.actRows);
      }
      paintActivity();
    }).catch(fail);
  }
  function paintActivity() {
    V.innerHTML = errbar() + '<h1 class="large">Activity</h1><div class="list">' +
      (S.actRows.length ? S.actRows.map(actRow).join("") : '<div class="empty">Nothing yet tonight.<br>Buys, sells and rejects show up here.</div>') + "</div>" +
      (S.actNext ? '<button class="more" id="moreAct">Load more</button>' : "");
  }

  // ---------------------------------------------------------------- auditor
  function renderAudit(mint, first) {
    if (first) V.innerHTML = errbar() + navBack("Auditor") + '<div class="skel chart"></div>';
    return get("audit/" + encodeURIComponent(mint)).then(function (a) {
      ok();
      var anim = !S.animated[mint] && !REDUCED; S.animated[mint] = true;
      var disc = a.layers.map(function (l) { return '<div class="disc" data-n="' + l.n + '"></div>'; }).join("");
      var banner = a.passed ? '<div class="banner ok">Cleared 8/8<span class="s">' + (a.sent_size_usd ? money(a.sent_size_usd) + " sent to Executor" : "handed to Analyst") + "</span></div>"
        : '<div class="banner no">Rejected at layer ' + esc(a.failed_layer || "?") + '<span class="s">' + esc(a.reason || "") + "</span></div>";
      if (a.passed && a.analyst && !a.analyst.passed) banner += '<div class="banner no">Analyst passed on it<span class="s">score ' + esc(a.analyst.score) + " · " + esc(a.analyst.reason) + "</span></div>";
      var rows = a.layers.map(function (l) {
        var c = l.pass === true ? "ok" : l.pass === false ? "no" : "";
        return '<div class="lrow"><span class="lnum ' + c + '">' + l.n + '</span><span class="lname">' + esc(l.name) + '</span><span class="lval ' + c + '">' + esc(l.value) + "</span></div>";
      }).join("");
      V.innerHTML = errbar() + navBack("Auditor") + '<div class="coinhead"><span class="nm">' + esc(a.name) + '</span><span class="sec">' + esc(a.symbol) + "</span></div>" +
        '<div class="stack" id="stack">' + disc + '<div class="beam" id="beam"></div></div><div id="bannerBox" class="' + (anim ? "hidden" : "") + '">' + banner + "</div>" +
        '<div class="list" style="margin-bottom:22px">' + rows + "</div>" +
        '<div class="group"><div class="list plain"><div class="field"><span class="k">Take apart before buying</span><label class="swwrap"><span class="switch"><input type="checkbox" id="auditToggle" ' +
        (a.auditor_enabled ? "checked" : "") + (readOnly() ? " disabled" : "") + '><span></span></span></label></div></div>' +
        '<div class="note">' + (readOnly() ? "Read-only on GitHub Pages. " : "") + "Auditor checks 8 layers on every coin before Analyst sees it.</div></div>";
      setAction(a.coin_url ? '<a href="' + esc(a.coin_url) + '" target="_blank" rel="noopener">Open on FOMO</a>' : "");
      playStack(a, anim);
    }).catch(function (e) {
      if (e && e.status === 404) { V.innerHTML = errbar() + navBack("Auditor") + '<div class="empty">No audit for this coin yet.</div>'; ok(); return; }
      fail(e);
    });
  }
  function playStack(a, anim) {
    var discs = document.querySelectorAll("#stack .disc"), beam = document.getElementById("beam");
    var stack = document.getElementById("stack");
    function finalState(i) {
      var l = a.layers[i], d = discs[i];
      d.classList.remove("lit");
      d.classList.add(l.pass === true ? "ok" : l.pass === false ? "no" : "skip");
    }
    if (!anim) { a.layers.forEach(function (_, i) { finalState(i); }); beam.style.display = "none"; return; }
    var step = 350 + 150, last = a.layers.length;
    a.layers.forEach(function (l, i) {
      setTimeout(function () {
        var d = discs[i]; if (!d) return;
        var top = stack.getBoundingClientRect().bottom - d.getBoundingClientRect().top - 8;
        beam.style.height = Math.max(0, top) + "px";
        if (l.pass !== null) d.classList.add("lit");
        setTimeout(function () { finalState(i); }, 350);
      }, i * step);
    });
    setTimeout(function () { beam.style.opacity = "0"; var bb = document.getElementById("bannerBox"); if (bb) bb.classList.remove("hidden"); }, last * step);
  }
  function navBack(title, right) {
    return '<div class="navbar"><button class="back" data-back="1">' + ICON.back + 'Back</button><div class="grow navtitle">' + esc(title) + "</div>" +
      '<div style="min-width:64px;text-align:right">' + (right || "") + "</div></div>";
  }

  // ------------------------------------------------------------------- coin
  function renderCoin(mint, first) {
    if (first) V.innerHTML = errbar() + navBack("") + '<div class="skel bigl"></div><div class="skel chart"></div>';
    return get("coin/" + encodeURIComponent(mint)).then(function (c) {
      ok();
      var paper = c.mode === "PAPER" ? '<span class="pill paper" style="margin-top:0">PAPER</span>' : "";
      var p = c.position, ex = c.exit_lines;
      var chg = c.entry_change_pct;
      var html = errbar() + navBack(c.symbol || "", paper) +
        '<div class="coinhead"><span class="nm">' + esc(c.name) + "</span></div>" +
        '<div class="coinmeta"><span>' + esc([c.symbol, c.chain, c.age_text].filter(Boolean).join(" · ")) + '</span><button class="shield" data-go="#/audit/' + encodeURIComponent(c.mint) + '">' + ICON.shield + esc(c.shield.text) + "</button></div>" +
        '<div class="balance-row"><div class="big price" id="coinPrice"></div></div>' +
        (chg != null ? '<div class="chg ' + (chg >= 0 ? "green" : "red") + '">' + (chg >= 0 ? "▲ " : "▼ ") + Math.abs(chg).toFixed(2) + "% since entry</div>" : '<div class="chg sec">No position</div>') +
        '<div class="chart-wrap" style="margin:0"><canvas class="candles" id="candles" aria-label="1-minute candles"></canvas></div>' +
        '<div class="stats">' + stat("Market cap", short(c.stats.market_cap)) + stat("Liquidity", short(c.stats.liquidity)) +
        stat("24h volume", short(c.stats.volume_24h)) + stat("Holders", c.stats.holders != null ? (+c.stats.holders).toLocaleString("en-US") : "–") + "</div>";
      if (p) {
        html += '<div class="excard"><div class="t">' + esc(p.label) + "</div>" +
          kv("Entry", DeskChart.fmtPrice(p.entry_price)) +
          (p.open ? kv('<span class="dash"></span>Stop line', DeskChart.fmtPrice(ex.stop_price) + " · -" + (+ex.stop_pct).toFixed(1).replace(/\.0$/, "") + "%") +
            kv("Trail line", ex.trail_active ? DeskChart.fmtPrice(ex.trail_price) + " · " + ex.trail_pct + "% under peak" : "starts at " + DeskChart.fmtPrice(ex.trail_start_price)) +
            kv("Time left", dur(ex.timeout_left_s) + " to timeout") +
            kv("Open PnL", '<span class="' + (p.pnl_usd >= 0 ? "green" : "red") + '">' + (p.pnl_usd >= 0 ? "+" : "") + money(p.pnl_usd) + "</span>")
            : kv("Exit", esc(p.exit_reason || "") + " · " + DeskChart.fmtPrice(p.exit_price)) +
            kv("PnL", '<span class="' + (p.pnl_usd >= 0 ? "green" : "red") + '">' + (p.pnl_usd >= 0 ? "+" : "") + money(p.pnl_usd) + "</span>")) + "</div>";
      }
      V.innerHTML = html;
      S.odo.coinPrice = null;
      odo("coinPrice", DeskChart.fmtPrice(c.price));
      DeskChart.candles(document.getElementById("candles"), c);
      var sell = p && p.open;
      setAction(c.coin_url ? '<a class="' + (sell ? "sell" : "") + '" href="' + esc(c.coin_url) + '" target="_blank" rel="noopener">' + (sell ? "Sell on FOMO" : "Buy on FOMO") + "</a>" : "");
    }).catch(function (e) {
      if (e && e.status === 404) { V.innerHTML = errbar() + navBack("") + '<div class="empty">No data for this coin yet.</div>'; ok(); return; }
      fail(e);
    });
  }
  function stat(k, v) { return '<div class="stat"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + "</div></div>"; }
  function kv(k, v) { return '<div class="kv"><span>' + k + '</span><span class="v">' + v + "</span></div>"; }

  // ---------------------------------------------------------------- account
  function renderAccount(first, anchor) {
    if (first) V.innerHTML = errbar() + '<h1 class="large">Account</h1><div class="skel chart"></div>';
    if (!first && document.activeElement && document.activeElement.closest && document.activeElement.closest("#view input, #view select")) return Promise.resolve();
    return Promise.all([get("account"), get("settings")]).then(function (r) {
      ok();
      var a = r[0], st = r[1], ro = readOnly() || a.read_only;
      var html = errbar() + '<h1 class="large">Account</h1>';
      html += '<div class="group"><div class="gh">Mode</div><div class="list plain"><div class="field"><div class="seg ' + (ro ? "dis" : "") + '" style="flex:1">' +
        '<button data-mode="PAPER" class="' + (a.mode === "PAPER" ? "on" : "") + '"' + (ro ? " disabled" : "") + ">PAPER</button>" +
        '<button data-mode="LIVE" class="' + (a.mode === "LIVE" ? "on" : "") + '"' + (ro ? " disabled" : "") + ">LIVE</button></div></div>" +
        '<div class="field"><span class="k">Full PAPER nights</span><span class="v">' + a.paper_nights + "</span></div></div>" +
        '<div class="note">' + (ro ? "Read-only on GitHub Pages. Say “paper” or “live” to Grok Bot. " : "") + "LIVE needs 1 full PAPER night first. FOMO has no order API: you tap Buy and Sell on FOMO.</div></div>";
      html += '<div class="group"><div class="gh">Stack</div><div class="list plain">' +
        '<div class="field"><span class="k">Stack (LIVE)</span><input type="number" inputmode="decimal" data-key="desk.live_stack" value="' + esc(a.live_stack) + '"' + (ro ? " disabled" : "") + "></div>" +
        '<div class="field"><span class="k">PAPER start</span><input type="number" inputmode="decimal" data-key="desk.paper_start_stack" value="' + esc(a.paper_start_stack) + '"' + (ro ? " disabled" : "") + "></div></div>" +
        (st.ticket_check && st.ticket_check.message ? '<div class="note orange">' + esc(st.ticket_check.message) + "</div>" : "") + "</div>";
      html += '<div class="group"><div class="gh">FOMO</div><div class="list plain">' +
        '<a class="field link" href="' + esc(a.profile_url) + '" target="_blank" rel="noopener"><span class="k" style="color:#fff">Your FOMO profile</span><span class="v">@' + esc(a.fomo_handle) + "</span></a>" +
        '<button class="field link" id="invite" style="width:100%;border:0;background:none;text-align:left"><span class="k">Invite a friend</span><span class="v">Share</span></button></div></div>';
      Object.keys(st.groups).forEach(function (g) {
        var items = st.groups[g].filter(function (x) { return ["desk.mode", "desk.live_stack", "desk.paper_start_stack", "desk.fomo_handle"].indexOf(x.key) < 0; });
        if (!items.length) return;
        html += '<div class="group" id="g-' + esc(g.split(" ")[0]) + (g.indexOf("(") >= 0 ? "-rules" : "") + '"><div class="gh">' + esc(g) + '</div><div class="list plain">' + items.map(function (x) { return settingField(x, ro); }).join("") + "</div></div>";
      });
      html += '<div class="group"><div class="gh">Notifications</div><div class="list plain">' +
        '<div class="field"><span class="k">Pushes</span><span class="v ' + (a.notifier.connected ? "green" : "red") + '">' + esc(a.notifier.label) + "</span></div>" +
        '<div class="field"><span class="k">Web Push</span><span class="v">' + (a.webpush_supported ? '<button class="textbtn" id="wpush">Turn on</button>' : "Not on Plan B · uses " + esc(a.notifier.kind.charAt(0).toUpperCase() + a.notifier.kind.slice(1))) + "</span></div></div>" +
        '<div class="note">' + (a.webpush_supported ? "Add to Home Screen first, then turn on Web Push." : "GitHub Pages can't take a push subscription, so every trade push goes to " + esc(a.notifier.kind.charAt(0).toUpperCase() + a.notifier.kind.slice(1)) + " with the FOMO link under it.") + "</div></div>";
      html += '<div class="note" style="text-align:center">Plan ' + esc(a.plan) + (a.plan === "B" ? " · GitHub Pages · updates every 15 s" : " · live") + "</div>";
      V.innerHTML = html;
      S.account = a;
      if (anchor && first) { var el = document.getElementById("g-" + anchor); if (el) el.scrollIntoView(); }
    }).catch(fail);
  }
  function settingField(x, ro) {
    var dis = ro ? " disabled" : "", input;
    var label = esc(x.label.replace(/_/g, " ")) + "<small>" + esc(x.key) + "</small>";
    if (x.kind === "bool") {
      input = '<label class="swwrap"><span class="switch"><input type="checkbox" data-key="' + esc(x.key) + '" ' + (x.value ? "checked" : "") + dis + "><span></span></span></label>";
    } else if (x.kind === "enum") {
      input = '<select data-key="' + esc(x.key) + '"' + dis + ">" + x.choices.map(function (c) { return "<option" + (c === x.value ? " selected" : "") + ">" + esc(c) + "</option>"; }).join("") + "</select>";
    } else if (x.kind === "int" || x.kind === "float") {
      var step = x.kind === "int" ? 1 : (x.max <= 1 ? 0.01 : x.max <= 100 ? 0.5 : 1);
      var slider = (x.max - x.min) <= 1000 ? '<input type="range" min="' + x.min + '" max="' + x.max + '" step="' + step + '" value="' + esc(x.value) + '" data-key="' + esc(x.key) + '" data-slider="1"' + dis + ' aria-label="' + esc(x.key) + '">' : "";
      input = '<span style="display:flex;align-items:center;gap:8px">' + slider + '<input type="number" inputmode="decimal" step="' + step + '" min="' + x.min + '" max="' + x.max + '" value="' + esc(x.value) + '" data-key="' + esc(x.key) + '"' + dis + "></span>";
    } else {
      input = '<input type="text" data-key="' + esc(x.key) + '" value="' + esc(x.value) + '"' + dis + ' style="width:150px">';
    }
    return '<div class="field"><span class="k">' + label + "</span>" + input + "</div>";
  }
  function saveSetting(key, value) {
    if (readOnly()) return;
    post("settings", { key: key, value: value }).then(function (r) {
      toast(r.warning || (r.errors && r.errors[0]) || "Saved");
    }).catch(function (e) { toast(e.detail || "Not saved"); refresh(); });
  }

  // ----------------------------------------------------------------- events
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-go],[data-back],[data-range],[data-mode],#searchBtn,#moreAct,#invite,#wpush");
    if (!t) return;
    if (t.closest("a[href]") && t.closest("a[href]") !== t && !t.dataset.go) return;
    if (e.target.closest("a[href]") && t.contains(e.target.closest("a[href]")) && e.target.closest("a[href]") !== t) return;
    if (t.dataset.back) { if (history.length > 1) history.back(); else go("#/home"); return; }
    if (t.dataset.go) { go(t.dataset.go); return; }
    if (t.dataset.range) {
      S.range = t.dataset.range; try { localStorage.setItem("desk_range", S.range); } catch (x) {}
      document.querySelectorAll("#ranges button").forEach(function (b) { b.classList.toggle("on", b === t); });
      get("chart?range=" + S.range).then(function (c) { DeskChart.line(document.getElementById("homeChart"), c); }).catch(fail);
      return;
    }
    if (t.id === "searchBtn") { var sb = document.getElementById("searchBox"); sb.classList.toggle("hidden"); if (!sb.classList.contains("hidden")) document.getElementById("searchIn").focus(); return; }
    if (t.id === "moreAct") {
      get("activity?before=" + S.actNext).then(function (r) { S.actRows = S.actRows.concat(r.rows); S.actNext = r.next_before; paintActivity(); }).catch(fail);
      return;
    }
    if (t.id === "invite") {
      var a = S.account; if (!a) return;
      var data = { title: "FOMO", text: "Trade on FOMO with my link (10% off fees):", url: a.signup_url };
      if (navigator.share) navigator.share(data).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(a.signup_url).then(function () { toast("Invite link copied"); }, function () { toast(a.signup_url); });
      else toast(a.signup_url);
      return;
    }
    if (t.id === "wpush") { enablePush(); return; }
    if (t.dataset.mode && !readOnly()) {
      var m = t.dataset.mode, body = { mode: m };
      if (m === "LIVE") { var c = prompt("Type LIVE to switch to LIVE. FOMO has no order API: you tap every Buy and Sell."); if (c !== "LIVE") return; body.confirm = "LIVE"; }
      post("mode", body).then(function () { toast(m + " on"); refresh(); }).catch(function (x) { toast(x.detail || "Not switched"); });
    }
  });
  document.addEventListener("input", function (e) {
    if (e.target.id === "searchIn") doSearch(e.target.value);
    if (e.target.dataset && e.target.dataset.slider) {
      var n = e.target.parentElement.querySelector('input[type=number]'); if (n) n.value = e.target.value;
    }
  });
  document.addEventListener("change", function (e) {
    var el = e.target;
    if (el.dataset && el.dataset.agent) {
      var name = el.dataset.agent, on = el.checked;
      post("agents/" + name + "/" + (on ? "resume" : "pause")).then(function () { toast((on ? "Resumed " : "Paused ") + name); refresh(); })
        .catch(function (x) { el.checked = !on; toast(x.detail || "Not changed"); });
      return;
    }
    if (el.id === "auditToggle") {
      if (!el.checked) {
        if (!confirm("Turn off the Auditor? Coins go to Analyst without the 8-layer check.") || !confirm("Sure? Every coin skips the take-apart until you turn it back on.")) { el.checked = true; return; }
      }
      saveSetting("auditor.enabled", el.checked); return;
    }
    if (el.dataset && el.dataset.key) {
      var v = el.type === "checkbox" ? el.checked : el.value;
      if (el.dataset.slider) { var n = el.parentElement.querySelector('input[type=number]'); if (n) n.value = v; }
      saveSetting(el.dataset.key, v);
    }
  });
  document.querySelectorAll(".tabbar button").forEach(function (b) {
    b.addEventListener("click", function () { go("#/" + b.dataset.tab); });
  });
  function enablePush() {
    var a = S.account;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !a || !a.vapid_public_key) { toast("Add to Home Screen first"); return; }
    var key = a.vapid_public_key.replace(/-/g, "+").replace(/_/g, "/");
    var raw = atob(key + "===".slice((key.length + 3) % 4)), arr = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
    navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: arr }); })
      .then(function (sub) { return post("push", sub.toJSON()); }).then(function () { toast("Web Push on"); }).catch(function () { toast("Web Push not turned on"); });
  }
  function startSSE() {
    if (plan() !== "A" || !window.EventSource || S.sse) return;
    var t = null;
    S.sse = new EventSource("api/stream?t=" + encodeURIComponent(cred.t));
    ["scan", "audit_layer", "verdict", "signal", "fill", "exit", "balance"].forEach(function (ev) {
      S.sse.addEventListener(ev, function () { clearTimeout(t); t = setTimeout(function () { if (!S.errTimer) refresh(); }, 600); });
    });
  }

  // ------------------------------------------------------------------- boot
  readFragment();
  window.addEventListener("hashchange", route);
  window.addEventListener("resize", function () { if (S.route === "home" || S.route === "") refresh(); });
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(function () {});
  route(); schedule(); startSSE();
})();
