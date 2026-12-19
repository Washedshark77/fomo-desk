/* chart.js: hand-drawn <canvas> charts (no library). devicePixelRatio aware.
   DeskChart.line(canvas, chart)      Home LIVE balance line + marks
   DeskChart.candles(canvas, coin)    Coin 1-minute OHLC + volume + Risk trailing stop
   DeskChart.ring(canvas, score, min) Analyst score ring 0-100 (green from min)            */
(function () {
  "use strict";
  var C = { green: "#00d35a", red: "#ff453a", orange: "#ff9f0a", blue: "#0a84ff", cyan: "#64d2ff",
    card: "#1c1c1e", card2: "#2c2c2e", text: "#fff", sec: "rgba(235,235,245,0.6)", ter: "rgba(235,235,245,0.3)",
    sep: "rgba(84,84,88,0.55)" };
  var FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif';

  function setup(canvas) {
    var dpr = Math.max(1, window.devicePixelRatio || 1);
    var r = canvas.getBoundingClientRect();
    var w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h };
  }
  function t(ts) { return new Date(ts).getTime(); }
  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function overlaps(a, b) { return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; }
  function fmtPrice(p) {
    if (p == null || !isFinite(p)) return "–";
    if (p >= 1) return "$" + p.toFixed(2);
    if (p >= 0.01) return "$" + p.toFixed(4);
    return "$" + Number(p.toPrecision(3)).toString();
  }

  function line(canvas, data) {
    var s = setup(canvas), ctx = s.ctx, w = s.w, h = s.h;
    var pts = (data && data.points) || [];
    var padT = 34, padB = 14, padL = 16, padR = 16;
    var sv = data && data.start_value != null ? data.start_value : (pts[0] ? pts[0].value : 0);
    if (pts.length < 2) {
      ctx.setLineDash([4, 5]); ctx.strokeStyle = C.ter; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, h / 2); ctx.lineTo(w - padR, h / 2); ctx.stroke(); ctx.setLineDash([]);
      return;
    }
    var t0 = t(pts[0].ts), t1 = t(pts[pts.length - 1].ts); if (t1 <= t0) t1 = t0 + 1;
    var lo = sv, hi = sv;
    pts.forEach(function (p) { lo = Math.min(lo, p.value); hi = Math.max(hi, p.value); });
    var span = hi - lo; if (span < Math.max(0.5, Math.abs(sv) * 0.002)) span = Math.max(0.5, Math.abs(sv) * 0.002);
    lo -= span * 0.12; hi += span * 0.12;
    function X(ts) { return padL + (t(ts) - t0) / (t1 - t0) * (w - padL - padR); }
    function Y(v) { return padT + (1 - (v - lo) / (hi - lo)) * (h - padT - padB); }
    // dashed start line
    ctx.setLineDash([3, 5]); ctx.strokeStyle = C.ter; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, Y(sv)); ctx.lineTo(w - padR, Y(sv)); ctx.stroke(); ctx.setLineDash([]);
    // fill under line (subtle)
    var g = ctx.createLinearGradient(0, padT, 0, h);
    g.addColorStop(0, "rgba(0,211,90,0.20)"); g.addColorStop(1, "rgba(0,211,90,0)");
    ctx.beginPath(); ctx.moveTo(X(pts[0].ts), Y(pts[0].value));
    pts.forEach(function (p) { ctx.lineTo(X(p.ts), Y(p.value)); });
    ctx.lineTo(X(pts[pts.length - 1].ts), h); ctx.lineTo(X(pts[0].ts), h); ctx.closePath();
    ctx.fillStyle = g; ctx.fill();
    // the line
    ctx.beginPath(); ctx.lineJoin = "round"; ctx.lineCap = "round";
    pts.forEach(function (p, i) { if (i) ctx.lineTo(X(p.ts), Y(p.value)); else ctx.moveTo(X(p.ts), Y(p.value)); });
    ctx.strokeStyle = C.green; ctx.lineWidth = 2.25; ctx.stroke();
    // live dot
    var lp = pts[pts.length - 1];
    ctx.beginPath(); ctx.arc(X(lp.ts), Y(lp.value), 4, 0, Math.PI * 2); ctx.fillStyle = C.green; ctx.fill();
    // marks, never overlapping
    var placed = [], marks = (data.marks || []).slice().reverse();
    ctx.font = "600 12px " + FONT; ctx.textBaseline = "middle";
    marks.forEach(function (m) {
      var mt = t(m.ts); if (mt < t0 || mt > t1) return;
      var x = X(m.ts), y = Y(m.value);
      var col = m.kind === "buy" ? C.blue : (m.kind === "profit" ? C.green : C.red);
      var tw = ctx.measureText(m.label).width + 14, th = 22;
      var tries = [-th - 8, 10, -2 * th - 12, th + 14];
      var box = null;
      for (var i = 0; i < tries.length; i++) {
        var b = { x: Math.min(Math.max(x - tw / 2, 2), w - tw - 2), y: y + tries[i], w: tw, h: th };
        if (b.y < 2 || b.y + b.h > h - 2) continue;
        var dotBox = { x: x - 5, y: y - 5, w: 10, h: 10 };
        var hit = overlaps(b, dotBox) || placed.some(function (p) { return overlaps(b, p); });
        if (!hit) { box = b; break; }
      }
      ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = "#000"; ctx.stroke();
      if (!box) return;
      placed.push({ x: box.x - 3, y: box.y - 3, w: box.w + 6, h: box.h + 6 });
      rrect(ctx, box.x, box.y, box.w, box.h, 11); ctx.fillStyle = C.card; ctx.fill();
      ctx.fillStyle = col; ctx.textAlign = "center"; ctx.fillText(m.label, box.x + box.w / 2, box.y + box.h / 2 + 0.5);
    });
  }

  function candles(canvas, coin) {
    var s = setup(canvas), ctx = s.ctx, w = s.w, h = s.h;
    var cs = (coin && coin.candles) || [];
    var ex = coin && coin.exit_lines;
    var linePrice = ex && ex.line_price && coin.position && coin.position.open ? ex.line_price : null;
    var padT = 10, padR = 58, padL = 2, volH = Math.round(h * 0.18), gap = 8;
    var priceH = h - padT - volH - gap;
    if (!cs.length) {
      ctx.fillStyle = C.sec; ctx.font = "15px " + FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("Waiting for 1-minute candles", w / 2, h / 2); return;
    }
    var lo = Infinity, hi = -Infinity, vmax = 0;
    cs.forEach(function (c) { lo = Math.min(lo, c.l); hi = Math.max(hi, c.h); vmax = Math.max(vmax, c.v || 0); });
    if (linePrice) { lo = Math.min(lo, linePrice); hi = Math.max(hi, linePrice); }
    var sp = (hi - lo) || hi * 0.02 || 1; lo -= sp * 0.08; hi += sp * 0.08;
    function Y(p) { return padT + (1 - (p - lo) / (hi - lo)) * priceH; }
    var n = Math.max(cs.length, 30), cw = (w - padL - padR) / n, bw = Math.max(1.5, cw * 0.62);
    // grid + price labels
    ctx.font = "11px " + FONT; ctx.textBaseline = "middle"; ctx.textAlign = "left";
    for (var i = 0; i <= 3; i++) {
      var pv = lo + (hi - lo) * (i / 3), yy = Y(pv);
      ctx.strokeStyle = "rgba(84,84,88,0.35)"; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(w - padR, yy); ctx.stroke();
      ctx.fillStyle = C.ter; ctx.fillText(fmtPrice(pv), w - padR + 6, yy);
    }
    var off = n - cs.length;
    cs.forEach(function (c, i) {
      var x = padL + (i + off) * cw + cw / 2, up = c.c >= c.o, col = up ? C.green : C.red;
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, Y(c.h)); ctx.lineTo(x, Y(c.l)); ctx.stroke();
      var y1 = Y(Math.max(c.o, c.c)), y2 = Y(Math.min(c.o, c.c));
      ctx.fillRect(x - bw / 2, y1, bw, Math.max(1, y2 - y1));
      if (vmax > 0) {
        var vh = (c.v || 0) / vmax * volH;
        ctx.fillStyle = up ? "rgba(0,211,90,0.35)" : "rgba(255,69,58,0.35)";
        ctx.fillRect(x - bw / 2, h - vh, bw, vh);
      }
    });
    if (linePrice) {
      var ly = Y(linePrice);
      ctx.setLineDash([5, 4]); ctx.strokeStyle = C.orange; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(padL, ly); ctx.lineTo(w - padR, ly); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = "600 12px " + FONT; ctx.textAlign = "right"; ctx.textBaseline = "bottom"; ctx.fillStyle = C.orange;
      ctx.fillText("Risk trailing stop", w - padR - 4, ly - 3);
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      rrect(ctx, w - padR + 2, ly - 9, padR - 4, 18, 5); ctx.fillStyle = C.orange; ctx.fill();
      ctx.fillStyle = "#000"; ctx.font = "600 10px " + FONT; ctx.fillText(fmtPrice(linePrice), w - padR + 5, ly + 0.5);
    }
  }

  function ring(canvas, score, min) {
    var s = setup(canvas), ctx = s.ctx, w = s.w, h = s.h;
    var r = Math.min(w, h) / 2 - 8, cx = w / 2, cy = h / 2, lw = Math.max(8, r * 0.16);
    ctx.lineCap = "round"; ctx.lineWidth = lw;
    ctx.strokeStyle = C.card2; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    var has = score != null && isFinite(score);
    var v = has ? Math.max(0, Math.min(100, score)) : 0;
    if (v > 0) {
      ctx.strokeStyle = v >= (min || 70) ? C.green : C.orange;
      ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * v / 100); ctx.stroke();
    }
    ctx.fillStyle = C.text; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "600 " + Math.round(r * 0.62) + "px " + FONT;
    ctx.fillText(has ? String(Math.round(v)) : "–", cx, cy - r * 0.06);
    ctx.fillStyle = C.sec; ctx.font = Math.round(r * 0.2) + "px " + FONT;
    ctx.fillText("of 100", cx, cy + r * 0.42);
  }

  window.DeskChart = { line: line, candles: candles, ring: ring, fmtPrice: fmtPrice };
})();
