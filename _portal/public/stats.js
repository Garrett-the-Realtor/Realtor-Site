/* Admin only: Brevard County and city market stats, with a slide-style PDF per area to email to clients.
   Data and PDFs are built by _portal/tools/build_market.py and served from /private/ to the admin only. */
(function () {
  const { h, api } = GS;
  const main = document.getElementById("main");
  const AGENT_LINE = "Garrett Smith, REALTOR\u00ae | Blue Marlin Real Estate | 321.497.4898";

  document.getElementById("logout").addEventListener("click", async () => {
    try { await api("/api/logout", { method: "POST", body: {} }); } catch (e) {}
    location.href = "/";
  });

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const mname = (m, short) => { const n = MONTHS[+m.slice(5, 7) - 1]; return (short ? n.slice(0, 3) : n) + " " + m.slice(0, 4); };
  const r0 = (v) => Math.round(v);
  function fmt(k, v) {
    if (v == null) return "n/a";
    if (k === "median_price") return "$" + (v >= 100000 ? Math.round(v / 1000) * 1000 : Math.round(v)).toLocaleString("en-US");
    if (k === "ppsf") return "$" + r0(v).toLocaleString("en-US");
    if (k === "dom") return r0(v) + " days";
    if (k === "cut_share") return r0(v * 100) + "%";
    if (k === "pend_ratio") return String(r0(v * 100));
    return r0(v).toLocaleString("en-US");
  }
  /* Change from last year, in words. dir: +1 up, -1 down, 0 flat (for the small arrow). */
  function change(k, cur, ly) {
    if (cur == null || ly == null || !ly) return null;
    if (k === "cut_share" || k === "pend_ratio") {
      const d = (cur - ly) * 100;
      if (Math.abs(d) < 0.5) return { text: "Same as last year", dir: 0 };
      return { text: (d > 0 ? "Up " : "Down ") + r0(Math.abs(d)) + (k === "cut_share" ? " pts" : "") + " vs last year", dir: Math.sign(d) };
    }
    if (k === "dom") {
      const d = cur - ly;
      if (Math.abs(d) < 1) return { text: "Same as last year", dir: 0 };
      return { text: r0(Math.abs(d)) + " days " + (d > 0 ? "longer" : "faster") + " than last year", dir: Math.sign(d) };
    }
    const p = (cur / ly - 1) * 100;
    if (Math.abs(p) < 0.5) return { text: "Same as last year", dir: 0 };
    return { text: (p > 0 ? "Up " : "Down ") + Math.abs(p).toFixed(1) + "% vs last year", dir: Math.sign(p) };
  }
  const TILES = [["median_price", "Median list price"], ["active", "Homes for sale"], ["dom", "Median days on market"],
    ["ppsf", "Price per sq ft"], ["cut_share", "Listings with a price cut"], ["pend_ratio", "Under contract per 100 listings"]];
  const ZONE = { buyer: "Buyer\u2019s market", balanced: "Balanced market", seller: "Seller\u2019s market" };

  function tiles(s, keys) {
    return h("div", { class: "ms-tiles" }, (keys || TILES).map(([k, label]) => {
      const ch = change(k, s[k], s[k + "_ly"]);
      return h("div", { class: "ms-tile" },
        h("div", { class: "ms-tl", text: label }),
        h("div", { class: "ms-tv", text: fmt(k, s[k]) }),
        ch ? h("div", { class: "ms-tc", text: ch.text }) : null);
    }));
  }

  function summary(a, county) {
    const s = a.stats;
    const src = a.kind === "county" ? "Realtor.com listing data" : "Realtor.com listing data, ZIP " + a.zips.join(", ");
    const lines = [a.name + " real estate market, " + mname(a.month) + " (" + src + "):"];
    TILES.forEach(([k, label]) => {
      if (s[k] == null) return;
      const ch = change(k, s[k], s[k + "_ly"]);
      lines.push("\u2022 " + label + ": " + fmt(k, s[k]) + (ch ? " (" + ch.text.toLowerCase() + ")" : ""));
    });
    if (a.kind === "county" && a.score != null) lines.push("\u2022 Market gauge: " + ZONE[a.zone] + " (" + a.score + " of 100)");
    if (a.kind === "city" && county && s.dom != null && county.stats.dom != null) {
      const d = s.dom - county.stats.dom;
      lines.push("\u2022 Pace: " + (Math.abs(d) < 5 ? "about the same as the county" : r0(Math.abs(d)) + " days " + (d > 0 ? "slower" : "faster") + " than the county"));
    }
    lines.push("", "These figures describe homes listed for sale, not closed sales.", AGENT_LINE);
    return lines.join("\n");
  }

  function buttons(a, county) {
    const note = h("span", { class: "hint" });
    return h("div", { class: "ms-actions" },
      h("a", { class: "btn small", href: "/private/pdf/" + a.slug + ".pdf?name=" + encodeURIComponent(a.pdf_name), download: a.pdf_name }, "Download slides (PDF)"),
      h("button", { class: "btn small ghost", type: "button", onclick: async () => {
        try { await navigator.clipboard.writeText(summary(a, county)); note.textContent = "Copied"; }
        catch (e) { note.textContent = "Couldn't copy on this device"; }
        setTimeout(() => (note.textContent = ""), 2500);
      } }, "Copy summary"), note);
  }

  function spark(vals, months, k, label) {
    const pts = vals.map((v, i) => [i, v]).filter((p) => p[1] != null);
    if (pts.length < 2) return null;
    const W = 260, H = 64, P = 6;
    let lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
    if (hi === lo) { hi += 1; lo -= 1; }
    const X = (i) => P + (i * (W - 2 * P)) / (vals.length - 1), Y = (v) => P + (1 - (v - lo) / (hi - lo)) * (H - 2 * P);
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label + ": " + fmt(k, pts[0][1]) + " in " + mname(months[pts[0][0]]) + ", " + fmt(k, pts[pts.length - 1][1]) + " in " + mname(months[pts[pts.length - 1][0]]));
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", pts.map((p, i) => (i ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join(" "));
    path.setAttribute("class", "ms-line");
    svg.append(path);
    const dot = document.createElementNS(NS, "circle");
    const last = pts[pts.length - 1];
    dot.setAttribute("cx", X(last[0])); dot.setAttribute("cy", Y(last[1])); dot.setAttribute("r", 3.5); dot.setAttribute("class", "ms-dot");
    svg.append(dot);
    /* hover: nearest month */
    const hov = document.createElementNS(NS, "circle"); hov.setAttribute("r", 3.5); hov.setAttribute("class", "ms-dot ms-hov");
    svg.append(hov);
    const tip = h("div", { class: "ms-tip" });
    const wrapEl = h("div", { class: "ms-spark" }, h("div", { class: "ms-sl" }, label, h("span", { text: " 3 years" })), svg, tip);
    function show(cx) {
      const b = svg.getBoundingClientRect();
      const i = Math.max(0, Math.min(vals.length - 1, Math.round((((cx - b.left) / b.width) * W - P) / (W - 2 * P) * (vals.length - 1))));
      if (vals[i] == null) return;
      hov.setAttribute("cx", X(i)); hov.setAttribute("cy", Y(vals[i]));
      tip.textContent = mname(months[i], true) + ": " + fmt(k, vals[i]);
      tip.style.left = (X(i) / W) * 100 + "%";
      wrapEl.classList.add("is-hover");
    }
    svg.addEventListener("mousemove", (e) => show(e.clientX));
    svg.addEventListener("mouseleave", () => wrapEl.classList.remove("is-hover"));
    svg.addEventListener("touchstart", (e) => show(e.touches[0].clientX), { passive: true });
    svg.addEventListener("touchmove", (e) => show(e.touches[0].clientX), { passive: true });
    return wrapEl;
  }

  function countyCard(a) {
    const hist = a.history || {};
    return h("section", { class: "card ms-county" },
      h("div", { class: "ms-head" },
        h("div", null, h("h2", { text: "Brevard County" }), h("p", { class: "hint", text: mname(a.month) + " \u00b7 Realtor.com data via FRED" })),
        a.score != null ? h("div", { class: "ms-zone ms-z-" + a.zone },
          h("strong", { text: ZONE[a.zone] }), h("span", { text: "Gauge " + a.score + " of 100" + (a.prev_score != null && a.prev_score !== a.score ? " (" + (a.score > a.prev_score ? "up " : "down ") + Math.abs(a.score - a.prev_score) + ")" : "") })) : null),
      tiles(a.stats),
      h("div", { class: "ms-sparks" },
        spark(hist.median_price || [], hist.months || [], "median_price", "Median list price"),
        spark(hist.active || [], hist.months || [], "active", "Homes for sale"),
        spark(hist.dom || [], hist.months || [], "dom", "Median days on market")),
      buttons(a));
  }

  const CITY_KEYS = [["median_price", "Median list price"], ["active", "Homes for sale"], ["dom", "Days on market"], ["cut_share", "Price cuts"]];
  function cityCard(a, county) {
    const s = a.stats, cd = county.stats.dom;
    let pace = null;
    if (s.dom != null && cd != null) {
      const d = s.dom - cd;
      pace = Math.abs(d) < 5 ? "Sells at about the county pace" : "Sells " + r0(Math.abs(d)) + " days " + (d > 0 ? "slower" : "faster") + " than the county";
    }
    return h("article", { class: "card ms-city", "data-name": a.name.toLowerCase() + " " + a.zips.join(" ") },
      h("h3", { text: a.name }),
      h("p", { class: "hint", text: "ZIP " + a.zips.join(", ") + (s.low_count ? " \u00b7 few listings, numbers can swing" : "") }),
      tiles(s, CITY_KEYS),
      pace ? h("p", { class: "ms-pace", text: pace }) : null,
      buttons(a, county));
  }

  const COLS = [["name", "Area"], ["median_price", "Median list price"], ["median_price_chg", "vs last year"], ["ppsf", "Per sq ft"], ["active", "For sale"],
    ["dom", "Days on market"], ["cut_share", "Price cuts"], ["pend_ratio", "Under contract per 100"]];
  function table(areas) {
    let sortKey = "median_price", dir = -1;
    const tbody = h("tbody");
    const val = (a, k) => k === "name" ? a.name : k === "median_price_chg" ? (a.stats.median_price && a.stats.median_price_ly ? a.stats.median_price / a.stats.median_price_ly - 1 : null) : a.stats[k];
    const head = h("tr", null, COLS.map(([k, label]) => h("th", { scope: "col" },
      h("button", { type: "button", class: "ms-sort", onclick: () => { if (sortKey === k) dir = -dir; else { sortKey = k; dir = k === "name" ? 1 : -1; } draw(); } }, label))));
    function draw() {
      const rows = areas.slice().sort((x, y) => {
        const a = val(x, sortKey), b = val(y, sortKey);
        if (a == null) return 1; if (b == null) return -1;
        return (typeof a === "string" ? a.localeCompare(b) : a - b) * dir;
      });
      [...head.children].forEach((th, i) => th.setAttribute("aria-sort", COLS[i][0] === sortKey ? (dir > 0 ? "ascending" : "descending") : "none"));
      tbody.replaceChildren(...rows.map((a) => h("tr", { class: a.kind === "county" ? "is-county" : "" }, COLS.map(([k]) => {
        if (k === "name") return h("th", { scope: "row", text: a.name });
        if (k === "median_price_chg") { const v = val(a, k); return h("td", { text: v == null ? "n/a" : (v >= 0 ? "+" : "") + (v * 100).toFixed(1) + "%" }); }
        return h("td", { text: fmt(k, a.stats[k]) });
      }))));
    }
    draw();
    return h("div", { class: "ms-tablewrap" }, h("table", { class: "ms-table" }, h("thead", null, head), tbody));
  }

  async function boot() {
    try {
      const me = await api("/api/me");
      if (me.user.role !== "admin") { location.href = "/"; return; }
      document.getElementById("user-name").textContent = me.user.name;
    } catch (x) { location.href = "/"; return; }
    let data;
    try {
      const r = await fetch("/private/market.json", { credentials: "same-origin", cache: "no-store" });
      if (!r.ok) throw new Error(r.status);
      data = await r.json();
    } catch (e) {
      main.replaceChildren(h("h1", { text: "Market Stats" }), h("div", { class: "card" }, h("p", { text: "The market numbers aren't ready yet. They're rebuilt every time the portal updates and every Monday morning, so check back soon." })));
      return;
    }
    const county = data.areas.find((a) => a.kind === "county");
    const cities = data.areas.filter((a) => a.kind === "city");
    const search = h("input", { type: "search", placeholder: "Find a city or ZIP", "aria-label": "Find a city or ZIP", class: "ms-search", oninput: () => {
      const q = search.value.trim().toLowerCase();
      grid.querySelectorAll(".ms-city").forEach((c) => (c.hidden = q && !c.dataset.name.includes(q)));
    } });
    const grid = h("div", { class: "ms-grid" }, cities.map((a) => cityCard(a, county)));
    main.replaceChildren(
      h("div", { class: "ms-top" },
        h("div", null,
          h("h1", { text: "Space Coast Market Stats" }),
          h("p", { class: "hint", text: "Private to you. Listing data from Realtor.com for " + mname(data.county_month) + ". Download a slide report for any area to email to a client, or copy a short summary for a text or email." })),
      ),
      data.sample ? h("p", { class: "msg err", role: "alert", text: "These are made-up sample numbers for testing the layout. Don't send them to clients." }) : null,
      county ? countyCard(county) : null,
      h("div", { class: "ms-cities-head" }, h("h2", { text: "Cities" }), search),
      grid,
      h("h2", { class: "ms-h2", text: "Compare all areas" }),
      table(data.areas),
      h("p", { class: "hint ms-foot", text: "City areas are built from ZIP codes, so towns that share a ZIP are shown together, and medians for areas with more than one ZIP are averaged by listing count. These numbers describe homes listed for sale, not closed sales. Updated " + data.built.slice(0, 10) + "." }));
  }
  boot();
})();
