/* Mortgage rate bar under the home page hero.
   Data: daily national averages of locked 30-year fixed rates (Optimal Blue Mortgage Market Indices,
   via FRED), served and cached by the client portal at /api/rates. The bar stays hidden if the
   numbers can't be loaded, so the page never shows an empty or broken box. */
(function () {
  var bar = document.getElementById("rates");
  if (!bar) return;
  var API = "https://portal.garrettsmithhomes.com/api/rates";
  var LABELS = { conventional: "Conventional", fha: "FHA", va: "VA" };
  var NS = "http://www.w3.org/2000/svg";

  function day(iso, opts) {
    return new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", Object.assign({ timeZone: "UTC" }, opts));
  }
  function pct(v) { return v.toFixed(2) + "%"; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function svgEl(tag, attrs) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  function spark(points, label) {
    var W = 140, H = 40, P = 5;
    var vals = points.map(function (p) { return p[1]; });
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max - min < 0.1) { var mid = (max + min) / 2; min = mid - 0.05; max = mid + 0.05; }
    var x = function (i) { return P + (i * (W - 2 * P)) / (points.length - 1); };
    var y = function (v) { return P + (1 - (v - min) / (max - min)) * (H - 2 * P); };
    var d = points.map(function (p, i) { return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p[1]).toFixed(1); }).join(" ");
    var first = points[0], last = points[points.length - 1];

    var wrap = el("div", "rt-spark");
    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img",
      "aria-label": label + " rate over the last " + points.length + " market days: " + pct(first[1]) + " on " + day(first[0], { month: "short", day: "numeric" }) + ", " + pct(last[1]) + " on " + day(last[0], { month: "short", day: "numeric" }) + "." });
    svg.appendChild(svgEl("path", { d: d, class: "rt-line" }));
    var lastDot = svgEl("circle", { cx: x(points.length - 1), cy: y(last[1]), r: 4, class: "rt-dot" });
    svg.appendChild(lastDot);
    var hoverDot = svgEl("circle", { cx: 0, cy: 0, r: 4, class: "rt-dot rt-hover" });
    svg.appendChild(hoverDot);
    wrap.appendChild(svg);
    var tip = el("div", "rt-tip");
    wrap.appendChild(tip);

    /* Hover or touch: show the date and rate of the nearest day */
    function show(clientX) {
      var box = svg.getBoundingClientRect();
      var rel = ((clientX - box.left) / box.width) * W;
      var i = Math.max(0, Math.min(points.length - 1, Math.round(((rel - P) / (W - 2 * P)) * (points.length - 1))));
      hoverDot.setAttribute("cx", x(i)); hoverDot.setAttribute("cy", y(points[i][1]));
      wrap.classList.add("is-hover");
      tip.textContent = day(points[i][0], { month: "short", day: "numeric" }) + ": " + pct(points[i][1]);
      tip.style.left = (x(i) / W) * 100 + "%";
    }
    function hide() { wrap.classList.remove("is-hover"); }
    svg.addEventListener("mousemove", function (e) { show(e.clientX); });
    svg.addEventListener("mouseleave", hide);
    svg.addEventListener("touchstart", function (e) { show(e.touches[0].clientX); }, { passive: true });
    svg.addEventListener("touchmove", function (e) { show(e.touches[0].clientX); }, { passive: true });
    svg.addEventListener("touchend", function () { setTimeout(hide, 1200); });
    return wrap;
  }

  function tile(name, points) {
    var last = points[points.length - 1];
    var ref = points[Math.max(0, points.length - 6)]; /* about one week (5 market days) earlier */
    var diff = Math.round((last[1] - ref[1]) * 100) / 100;
    var t = el("div", "rt-tile");
    t.appendChild(el("div", "rt-label", LABELS[name]));
    var row = el("div", "rt-row");
    var nums = el("div", "rt-nums");
    nums.appendChild(el("div", "rt-value", pct(last[1])));
    var delta = el("div", "rt-delta " + (diff < 0 ? "is-down" : diff > 0 ? "is-up" : "is-flat"));
    delta.textContent = diff === 0 ? "No change" : (diff < 0 ? "▼ " : "▲ ") + Math.abs(diff).toFixed(2);
    delta.appendChild(el("span", "rt-vs", " vs last week"));
    nums.appendChild(delta);
    row.appendChild(nums);
    row.appendChild(spark(points, LABELS[name]));
    t.appendChild(row);
    return { node: t, date: last[0] };
  }

  function render(data) {
    var grid = bar.querySelector(".rt-grid");
    var newest = "";
    ["conventional", "fha", "va"].forEach(function (k) {
      var pts = data.series && data.series[k];
      if (!pts || pts.length < 2) return;
      var t = tile(k, pts);
      grid.appendChild(t.node);
      if (t.date > newest) newest = t.date;
    });
    if (!grid.children.length) return;
    bar.querySelector(".rt-asof").textContent = "As of " + day(newest, { month: "long", day: "numeric", year: "numeric" });
    var nd = bar.querySelector(".rt-note-date");
    if (nd) nd.textContent = "Rates as of " + day(newest, { month: "short", day: "numeric", year: "numeric" }) + ". ";
    bar.hidden = false;
  }

  function load() {
    fetch(API, { credentials: "omit" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(render)
      .catch(function () { /* leave the bar hidden */ });
  }
  load();
})();
