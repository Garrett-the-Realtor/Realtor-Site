/* Space Coast drive time map: tabs, home address search, drive times and routes (Google Maps JS, Places and Routes). */
(function () {
  "use strict";
  var KEY = "AIzaSyA0n9zlZVRkiWtcqjv5jFsex960BX2TG9Y";
  var PINS = window.CM_PINS || [];
  var COL = { corp: "#076789", hosp: "#c0392b", beach: "#189BD7", attr: "#7a4fa3" };
  var byId = {};
  PINS.forEach(function (p) { byId[p.id] = p; });

  var $ = function (id) { return document.getElementById(id); };
  var form = $("cm-form"), input = $("cm-addr"), sugg = $("cm-sugg"), status = $("cm-status");
  var shareBtn = $("cm-share"), clearBtn = $("cm-clear"), cta = $("cm-cta"), tip = $("cm-tip");
  var tabs = [].slice.call(document.querySelectorAll(".gt-tab"));
  var list = $("cm-index"), mapEl = $("cm-map");
  var tab = "corp", home = null, times = {}, mapsLib, placesLib, routesLib, map, info, markers = {}, homeMarker, routeLine, active = null;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function when() { var r = form.querySelector('input[name="when"]:checked'); return r ? r.value : "typical"; }
  function fmtTime(ms) { var m = Math.round(ms / 60000); if (m < 60) return m + " min"; var h = Math.floor(m / 60), r = m % 60; return h + " hr" + (r ? " " + r + " min" : ""); }
  function fmtMiles(m) { var mi = m / 1609.344; return (mi < 10 ? mi.toFixed(1) : Math.round(mi)) + " mi"; }
  function setStatus(t, bad) { status.textContent = t || ""; status.classList.toggle("is-bad", !!bad); }

  /* Next weekday at 8:00 AM Eastern, as a Date */
  function rushDate() {
    var d = new Date();
    for (var i = 1; i <= 7; i++) {
      var c = new Date(d.getTime() + i * 86400000);
      var wd = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }).format(c);
      if (wd !== "Sat" && wd !== "Sun") {
        var ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(c).split("-");
        for (var off = 4; off <= 5; off++) {
          var t = new Date(Date.UTC(+ymd[0], +ymd[1] - 1, +ymd[2], 8 + off, 0, 0));
          var hr = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hour12: false }).format(t);
          if (+hr === 8) return t;
        }
      }
    }
    return null;
  }

  /* ---------------------------------------------------------------- Google Maps loader */
  (function (g) { var h, a, k, p = "The Google Maps JavaScript API", c = "google", l = "importLibrary", q = "__ib__", m = document, b = window; b = b[c] || (b[c] = {}); var d = b.maps || (b.maps = {}), r = new Set, e = new URLSearchParams, u = function () { return h || (h = new Promise(function (f, n) { a = m.createElement("script"); e.set("libraries", [].concat(Array.from(r)) + ""); for (k in g) e.set(k.replace(/[A-Z]/g, function (t) { return "_" + t[0].toLowerCase(); }), g[k]); e.set("callback", c + ".maps." + q); a.src = "https://maps." + c + "apis.com/maps/api/js?" + e; d[q] = f; a.onerror = function () { h = n(Error(p + " could not load.")); }; m.head.append(a); })); }; d[l] ? console.warn(p + " only loads once.") : d[l] = function (f) { var n = [].slice.call(arguments, 1); r.add(f); return u().then(function () { return d[l].apply(d, [f].concat(n)); }); }; })({ key: KEY, v: "weekly" });

  var ready = Promise.all([google.maps.importLibrary("maps"), google.maps.importLibrary("places"), google.maps.importLibrary("routes")])
    .then(function (libs) { mapsLib = libs[0]; placesLib = libs[1]; routesLib = libs[2]; initMap(); });
  ready.catch(function () { mapEl.innerHTML = '<p class="gc-map-load">The map could not load. Please refresh the page.</p>'; });

  function pinIcon(p, big) {
    var r = big ? 15 : 12, sz = r * 2 + 4;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + sz + '" height="' + sz + '"><circle cx="' + sz / 2 + '" cy="' + sz / 2 + '" r="' + r + '" fill="' + COL[p.k] + '" stroke="#fff" stroke-width="2"/>' +
      '<text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="' + (big ? 13 : 11) + '" fill="#fff">' + p.i + "</text></svg>";
    return { url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg), scaledSize: new google.maps.Size(sz, sz), anchor: new google.maps.Point(sz / 2, sz / 2) };
  }
  function homeIcon() {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="52" viewBox="0 0 44 52"><path d="M22 51s19-17.5 19-30A19 19 0 0 0 3 21c0 12.5 19 30 19 30z" fill="#e8742c" stroke="#fff" stroke-width="2.5"/>' +
      '<path d="M13 23.5 22 15l9 8.5M15.5 21.5V30h13v-8.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/></svg>';
    return { url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg), scaledSize: new google.maps.Size(44, 52), anchor: new google.maps.Point(22, 51) };
  }

  function initMap() {
    mapEl.innerHTML = "";
    map = new mapsLib.Map(mapEl, {
      center: { lat: 28.3, lng: -80.9 }, zoom: 8, mapTypeControl: true, mapTypeControlOptions: { mapTypeIds: ["roadmap", "hybrid"] },
      streetViewControl: false, fullscreenControl: true, gestureHandling: "cooperative",
      styles: [{ featureType: "poi.business", stylers: [{ visibility: "off" }] }]
    });
    info = new google.maps.InfoWindow();
    PINS.forEach(function (p) {
      var m = new google.maps.Marker({ position: { lat: p.lat, lng: p.lng }, map: map, title: p.i + ". " + p.n, icon: pinIcon(p), zIndex: 10, visible: p.k === tab });
      m.addListener("click", function () { select(p.id); });
      markers[p.id] = m;
    });
    fit();
    var q = new URLSearchParams(location.search).get("home");
    if (q) { input.value = q; if (new URLSearchParams(location.search).get("when") === "rush") form.querySelector('input[value="rush"]').checked = true; findTyped(q); }
  }

  function fit() {
    if (!map) return;
    var b = new google.maps.LatLngBounds();
    PINS.forEach(function (p) { if (p.k === tab) b.extend({ lat: p.lat, lng: p.lng }); });
    if (home) b.extend(home.loc);
    map.fitBounds(b, 40);
  }

  /* ---------------------------------------------------------------- Tabs */
  function setTab(k, push) {
    tab = k;
    tabs.forEach(function (t) { var on = t.dataset.tab === k; t.classList.toggle("is-on", on); t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; });
    [].forEach.call(list.children, function (li) { li.hidden = li.dataset.cat !== k; });
    Object.keys(markers).forEach(function (id) { markers[id].setVisible(byId[id].k === k); });
    clearRoute();
    if (push && history.replaceState) updateUrl();
    fit();
    if (home) loadTimes();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { setTab(t.dataset.tab, true); });
    t.addEventListener("keydown", function (ev) {
      var d = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
      if (!d) return; ev.preventDefault();
      var nx = tabs[(i + d + tabs.length) % tabs.length]; nx.focus(); nx.click();
    });
  });
  var h0 = (location.hash || "").slice(1);
  tabs.forEach(function (t) { if (t.dataset.hash === h0) tab = t.dataset.tab; });
  if (tab !== "corp") setTab(tab, false);

  function updateUrl() {
    var h = tabs.filter(function (t) { return t.dataset.tab === tab; })[0].dataset.hash;
    var qs = home ? "?home=" + encodeURIComponent(home.label) + (when() === "rush" ? "&when=rush" : "") : "";
    history.replaceState(null, "", location.pathname + qs + (tab === "corp" ? "" : "#" + h));
  }

  /* ---------------------------------------------------------------- Address autocomplete */
  var token = null, items = [], cur = -1, timer = null, seq = 0;
  function closeSugg() { sugg.hidden = true; sugg.innerHTML = ""; items = []; cur = -1; input.setAttribute("aria-expanded", "false"); }
  input.addEventListener("input", function () {
    clearTimeout(timer);
    var v = input.value.trim();
    if (v.length < 3) { closeSugg(); return; }
    timer = setTimeout(function () {
      ready.then(function () {
        if (!token) token = new placesLib.AutocompleteSessionToken();
        var my = ++seq;
        placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: v, sessionToken: token, includedRegionCodes: ["us"],
          locationBias: { center: { lat: 28.25, lng: -80.7 }, radius: 50000 }
        }).then(function (res) {
          if (my !== seq) return;
          items = (res.suggestions || []).filter(function (s) { return s.placePrediction; }).slice(0, 5);
          if (!items.length) { closeSugg(); return; }
          sugg.innerHTML = items.map(function (s, i) {
            var pp = s.placePrediction;
            return '<li role="option" id="cm-s' + i + '" data-i="' + i + '"><strong>' + esc(pp.mainText ? pp.mainText.text : pp.text.text) + "</strong> <span>" + esc(pp.secondaryText ? pp.secondaryText.text : "") + "</span></li>";
          }).join("");
          sugg.hidden = false; cur = -1; input.setAttribute("aria-expanded", "true");
        }).catch(function () { closeSugg(); });
      });
    }, 220);
  });
  input.addEventListener("keydown", function (ev) {
    if (sugg.hidden || !items.length) return;
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      cur = (cur + (ev.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      [].forEach.call(sugg.children, function (li, i) { li.classList.toggle("is-on", i === cur); });
      input.setAttribute("aria-activedescendant", "cm-s" + cur);
    } else if (ev.key === "Enter" && cur > -1) { ev.preventDefault(); pick(cur); }
    else if (ev.key === "Escape") closeSugg();
  });
  sugg.addEventListener("mousedown", function (ev) { var li = ev.target.closest("li"); if (li) { ev.preventDefault(); pick(+li.dataset.i); } });
  input.addEventListener("blur", function () { setTimeout(closeSugg, 150); });

  function pick(i) {
    var pp = items[i] && items[i].placePrediction;
    closeSugg();
    if (!pp) return;
    input.value = pp.text.text;
    var place = pp.toPlace();
    token = null;
    setStatus("Finding that address...");
    place.fetchFields({ fields: ["location", "formattedAddress"] }).then(function () {
      setHome(place.location, place.formattedAddress || pp.text.text);
    }).catch(function () { setStatus("We could not find that address. Please try again.", true); });
  }

  function findTyped(q) {
    setStatus("Finding that address...");
    ready.then(function () {
      return placesLib.Place.searchByText({ textQuery: q, fields: ["location", "formattedAddress"], maxResultCount: 1,
        locationBias: { center: { lat: 28.25, lng: -80.7 }, radius: 50000 } });
    }).then(function (res) {
      var p = res.places && res.places[0];
      if (!p) { setStatus("We could not find that address. Check the spelling and try again.", true); return; }
      input.value = p.formattedAddress;
      setHome(p.location, p.formattedAddress);
    }).catch(function () { setStatus("We could not find that address. Please try again.", true); });
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var v = input.value.trim();
    if (cur > -1 && items.length) { pick(cur); return; }
    closeSugg();
    if (v.length < 5) { setStatus("Enter a street address to see drive times.", true); input.focus(); return; }
    findTyped(v);
  });
  [].forEach.call(form.querySelectorAll('input[name="when"]'), function (r) {
    r.addEventListener("change", function () { times = {}; if (home) { updateUrl(); loadTimes(); if (active) select(active); } });
  });

  function setHome(loc, label) {
    var ll = { lat: typeof loc.lat === "function" ? loc.lat() : loc.lat, lng: typeof loc.lng === "function" ? loc.lng() : loc.lng };
    home = { loc: ll, label: label };
    times = {};
    if (homeMarker) homeMarker.setMap(null);
    homeMarker = new google.maps.Marker({ position: ll, map: map, title: "Your home: " + label, icon: homeIcon(), zIndex: 200 });
    homeMarker.addListener("click", function () { info.setContent('<div class="gc-iw"><strong>Home</strong><br>' + esc(label) + "</div>"); info.open({ map: map, anchor: homeMarker }); });
    clearRoute();
    shareBtn.hidden = false; clearBtn.hidden = false; cta.hidden = false;
    tip.textContent = "Tap any place to see the route from your home.";
    updateUrl();
    fit();
    loadTimes();
  }

  clearBtn.addEventListener("click", function () {
    home = null; times = {}; input.value = "";
    if (homeMarker) homeMarker.setMap(null);
    clearRoute();
    [].forEach.call(list.querySelectorAll(".cm-time"), function (s) { s.textContent = ""; s.className = "cm-time"; });
    sortList(false);
    shareBtn.hidden = true; clearBtn.hidden = true; cta.hidden = true;
    tip.textContent = "Enter an address above, then tap any place to see the route.";
    setStatus("");
    updateUrl(); fit(); input.focus();
  });

  shareBtn.addEventListener("click", function () {
    var u = location.href;
    var done = function () { shareBtn.textContent = "Link copied"; setTimeout(function () { shareBtn.textContent = "Copy a link to these results"; }, 2200); };
    if (navigator.clipboard) navigator.clipboard.writeText(u).then(done, function () { window.prompt("Copy this link:", u); });
    else window.prompt("Copy this link:", u);
  });

  /* ---------------------------------------------------------------- Drive times */
  function loadTimes() {
    var dests = PINS.filter(function (p) { return p.k === tab; });
    var key = tab + "|" + when() + "|" + home.loc.lat + "," + home.loc.lng;
    if (times[key]) { paint(dests, times[key]); return; }
    [].forEach.call(list.querySelectorAll('li[data-cat="' + tab + '"] .cm-time'), function (s) { s.textContent = "..."; s.className = "cm-time is-loading"; });
    setStatus("Calculating drive times...");
    var req = {
      origins: [home.loc],
      destinations: dests.map(function (p) { return { lat: p.lat, lng: p.lng }; }),
      travelMode: "DRIVING", routingPreference: "TRAFFIC_AWARE",
      fields: ["durationMillis", "distanceMeters", "condition"]
    };
    if (when() === "rush") req.departureTime = rushDate();
    var my = key;
    routesLib.RouteMatrix.computeRouteMatrix(req).then(function (res) {
      var row = res.matrix.rows[0].items, out = {};
      dests.forEach(function (p, i) { var it = row[i]; out[p.id] = it && it.condition === "ROUTE_EXISTS" ? { ms: it.durationMillis, m: it.distanceMeters } : null; });
      times[my] = out;
      if (home && my === tab + "|" + when() + "|" + home.loc.lat + "," + home.loc.lng) paint(dests, out);
    }).catch(function () {
      setStatus("Drive times are not available right now. Please try again in a moment.", true);
      [].forEach.call(list.querySelectorAll(".cm-time.is-loading"), function (s) { s.textContent = ""; s.className = "cm-time"; });
    });
  }

  function paint(dests, out) {
    dests.forEach(function (p) {
      var s = list.querySelector('[data-time="' + p.id + '"]'), t = out[p.id];
      s.className = "cm-time" + (t ? (t.ms <= 1200000 ? " is-near" : t.ms <= 2700000 ? " is-mid" : " is-far") : "");
      s.innerHTML = t ? "<b>" + fmtTime(t.ms) + "</b><small>" + fmtMiles(t.m) + "</small>" : "<small>No route</small>";
    });
    sortList(true, out);
    var label = when() === "rush" ? "weekday 8 AM rush" : "current traffic";
    var near = dests.filter(function (p) { return out[p.id]; }).sort(function (a, b) { return out[a.id].ms - out[b.id].ms; })[0];
    setStatus(near ? "Drive times with " + label + ". Closest: " + near.n + ", " + fmtTime(out[near.id].ms) + "." : "");
  }

  function sortList(byTime, out) {
    var lis = [].slice.call(list.children);
    lis.sort(function (a, b) {
      var pa = byId[a.firstElementChild.dataset.id], pb = byId[b.firstElementChild.dataset.id];
      if (pa.k !== pb.k) return 0;
      if (byTime && out && pa.k === tab) {
        var ta = out[pa.id] ? out[pa.id].ms : 1e12, tb = out[pb.id] ? out[pb.id].ms : 1e12;
        return ta - tb;
      }
      return pa.i - pb.i;
    });
    lis.forEach(function (li) { list.appendChild(li); });
  }

  /* ---------------------------------------------------------------- Selecting a place and drawing the route */
  function clearRoute() {
    if (routeLine) { routeLine.setMap(null); routeLine = null; }
    if (active && markers[active]) { markers[active].setIcon(pinIcon(byId[active])); markers[active].setZIndex(10); }
    active = null;
    if (info) info.close();
    [].forEach.call(list.querySelectorAll("button.is-on"), function (b) { b.classList.remove("is-on"); });
  }

  function select(id) {
    var p = byId[id];
    if (!p || !map) return;
    if (p.k !== tab) setTab(p.k, true);
    clearRoute();
    active = id;
    markers[id].setIcon(pinIcon(p, true)); markers[id].setZIndex(99);
    var btn = list.querySelector('button[data-id="' + id + '"]'); if (btn) btn.classList.add("is-on");
    var base = '<div class="gc-iw"><strong>' + esc(p.n) + "</strong><br>" + esc(p.c) + " &middot; " + esc(p.d);
    if (!home) {
      info.setContent(base + "<br><em>Enter a home address above to see the drive time.</em></div>");
      info.open({ map: map, anchor: markers[id] });
      map.panTo(markers[id].getPosition());
      return;
    }
    info.setContent(base + "<br>Finding the route...</div>");
    info.open({ map: map, anchor: markers[id] });
    var req = { origin: home.loc, destination: { lat: p.lat, lng: p.lng }, travelMode: "DRIVING", routingPreference: "TRAFFIC_AWARE", fields: ["durationMillis", "distanceMeters", "path"] };
    if (when() === "rush") req.departureTime = rushDate();
    routesLib.Route.computeRoutes(req).then(function (res) {
      if (active !== id) return;
      var r = res.routes && res.routes[0];
      if (!r) throw new Error("none");
      var path = r.path.map(function (pt) { return { lat: pt.lat, lng: pt.lng }; });
      routeLine = new google.maps.Polyline({ path: path, map: map, strokeColor: "#e8742c", strokeOpacity: .9, strokeWeight: 5, zIndex: 50 });
      var b = new google.maps.LatLngBounds(); path.forEach(function (pt) { b.extend(pt); });
      map.fitBounds(b, 60);
      var dir = "https://www.google.com/maps/dir/?api=1&origin=" + encodeURIComponent(home.label) + "&destination=" + p.lat + "," + p.lng + "&travelmode=driving";
      info.setContent(base + '<br><span class="cm-iw-t">' + fmtTime(r.durationMillis) + " &middot; " + fmtMiles(r.distanceMeters) + "</span>" +
        (when() === "rush" ? " <small>(weekday 8 AM)</small>" : "") + '<br><a href="' + dir + '" target="_blank" rel="noopener">Open in Google Maps</a></div>');
    }).catch(function () {
      if (active === id) info.setContent(base + "<br>The route could not be found.</div>");
    });
  }

  list.addEventListener("click", function (ev) { var b = ev.target.closest("button[data-id]"); if (b) select(b.dataset.id); });
})();
