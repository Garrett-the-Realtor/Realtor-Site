/* Brevard market gauge in the site footer.
   Data: Realtor.com Housing Inventory Core Metrics for Brevard County (via FRED), scored and cached by the
   client portal at /api/market. The score (0 to 100) compares the latest month with the same time of year
   in earlier years. The panel stays hidden if the data can't be loaded. */
(function () {
  var box = document.getElementById("market");
  if (!box) return;
  var API = "https://portal.garrettsmithhomes.com/api/market";
  var NS = "http://www.w3.org/2000/svg";
  var CX = 130, CY = 140, R = 100, SW = 20;
  var ZONES = [
    { key: "buyer", from: 0, to: 35, label: "Buyer\u2019s", cls: "mk-z-buyer", tip: "0 to 35: buyer\u2019s market" },
    { key: "balanced", from: 35, to: 65, label: "Balanced", cls: "mk-z-bal", tip: "35 to 65: balanced market" },
    { key: "seller", from: 65, to: 100, label: "Seller\u2019s", cls: "mk-z-seller", tip: "65 to 100: seller\u2019s market" }
  ];
  var NAMES = { buyer: "Buyer\u2019s Market", balanced: "Balanced Market", seller: "Seller\u2019s Market" };
  var BLURB = {
    buyer: "More homes for sale, longer market times and more price cuts than usual for this time of year. Buyers have room to negotiate.",
    balanced: "Listings, sales pace and price cuts are close to normal for this time of year. Neither side has a clear edge.",
    seller: "Fewer homes for sale, faster sales and fewer price cuts than usual for this time of year. Sellers have the edge."
  };

  function svgEl(tag, attrs) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }
  function pt(v, r) {
    var a = Math.PI * (1 - v / 100);
    return [CX + r * Math.cos(a), CY - r * Math.sin(a)];
  }
  function arc(from, to) {
    var a = pt(from, R), b = pt(to, R);
    return "M" + a[0].toFixed(2) + " " + a[1].toFixed(2) + " A" + R + " " + R + " 0 0 1 " + b[0].toFixed(2) + " " + b[1].toFixed(2);
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function monthName(iso, opts) {
    return new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", Object.assign({ timeZone: "UTC" }, opts || { month: "long", year: "numeric" }));
  }

  function gauge(d) {
    var svg = svgEl("svg", { viewBox: "0 0 260 166", class: "mk-gauge", role: "img",
      "aria-label": "Market gauge reading " + d.score + " out of 100, a " + NAMES[d.zone].toLowerCase() + ". 0 to 35 is a buyer\u2019s market, 35 to 65 balanced, 65 to 100 a seller\u2019s market." });
    ZONES.forEach(function (z, i) {
      var g = svgEl("g", { class: "mk-zone-g" });
      var t = svgEl("title", {}); t.textContent = z.tip; g.appendChild(t);
      var gap = 0.9;
      g.appendChild(svgEl("path", { d: arc(z.from + (i ? gap : 0), z.to - (i < 2 ? gap : 0)), class: "mk-arc " + z.cls + (z.key === d.zone ? " is-on" : ""), "stroke-width": SW }));
      svg.appendChild(g);
    });
    /* tick marks at the zone edges */
    [35, 65].forEach(function (v) {
      var a = pt(v, R - SW / 2 - 4), b = pt(v, R - SW / 2 - 11);
      svg.appendChild(svgEl("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: "mk-tick" }));
    });
    var lb = [["Buyer\u2019s", 30, 162, "middle"], ["Balanced", CX, 18, "middle"], ["Seller\u2019s", 230, 162, "middle"]];
    lb.forEach(function (l) {
      var t = svgEl("text", { x: l[1], y: l[2], "text-anchor": l[3], class: "mk-lbl" });
      t.textContent = l[0];
      svg.appendChild(t);
    });
    var needle = svgEl("g", { class: "mk-needle" });
    needle.appendChild(svgEl("path", { d: "M" + (CX - 82) + " " + CY + " L" + CX + " " + (CY - 5) + " L" + CX + " " + (CY + 5) + " Z" }));
    needle.appendChild(svgEl("circle", { cx: CX, cy: CY, r: 9 }));
    needle.appendChild(svgEl("circle", { cx: CX, cy: CY, r: 3.5, class: "mk-hub" }));
    svg.appendChild(needle);
    var deg = Math.max(0, Math.min(100, d.score)) * 1.8;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    needle.style.transform = "rotate(" + (reduce ? deg : 0) + "deg)";
    if (!reduce && "IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (es) {
        if (!es[0].isIntersecting) return;
        io.disconnect();
        requestAnimationFrame(function () { needle.style.transform = "rotate(" + deg + "deg)"; });
      }, { threshold: 0.5 });
      io.observe(svg);
    } else {
      needle.style.transform = "rotate(" + deg + "deg)";
    }
    return svg;
  }

  function stat(value, label) {
    var s = el("div", "mk-stat");
    s.appendChild(el("div", "mk-stat-v", value));
    s.appendChild(el("div", "mk-stat-l", label));
    return s;
  }

  function render(d) {
    var body = box.querySelector(".mk-body");
    body.replaceChildren();
    var g = el("div", "mk-dial");
    g.appendChild(gauge(d));
    body.appendChild(g);

    var read = el("div", "mk-read");
    read.appendChild(el("p", "mk-name mk-is-" + d.zone, NAMES[d.zone]));
    var line = "Score " + d.score + " of 100";
    if (d.prevScore != null && d.prevScore !== d.score) {
      var diff = d.score - d.prevScore;
      line += ", " + (diff > 0 ? "up " : "down ") + Math.abs(diff) + " from " + monthName(prevMonth(d.asOf), { month: "long" });
    }
    read.appendChild(el("p", "mk-score", line));
    read.appendChild(el("p", "mk-blurb", BLURB[d.zone]));
    var m = d.metrics || {};
    var stats = el("div", "mk-stats");
    if (m.dom != null) stats.appendChild(stat(Math.round(m.dom) + " days", "Median time on market"));
    if (m.cutShare != null) stats.appendChild(stat(Math.round(m.cutShare * 100) + "%", "Listings with a price cut"));
    if (m.pendRatio != null) stats.appendChild(stat(String(Math.round(m.pendRatio * 100)), "Under contract per 100 listings"));
    if (m.active != null) stats.appendChild(stat(Number(m.active).toLocaleString("en-US"), "Active listings"));
    body.appendChild(read);
    body.appendChild(stats);

    box.querySelector(".mk-asof").textContent = "Brevard County, " + monthName(d.asOf);
    box.hidden = false;
  }
  function prevMonth(iso) {
    var y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1;
    if (m === 0) { y--; m = 12; }
    return y + "-" + (m < 10 ? "0" : "") + m + "-01";
  }

  fetch(API, { credentials: "omit" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { if (d && typeof d.score === "number" && NAMES[d.zone]) render(d); })
    .catch(function () { /* stays hidden */ });
})();
