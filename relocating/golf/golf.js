/* Brevard golf guide: category toggle, county map, satellite course maps, search and filters. */
(function () {
  "use strict";
  var KEY = "AIzaSyA0n9zlZVRkiWtcqjv5jFsex960BX2TG9Y";
  var PINS = window.GOLF_PINS || [];
  var ACCESS = { Public: "#1f7a4d", Municipal: "#1f7a4d", "Semi-private": "#189BD7", Private: "#7a4fa3", Military: "#7a4fa3" };
  var CATCOL = { sim: "#d9622b", range: "#0f8a7a", shop: "#4b5a8f" };
  var LEGEND = { sim: "Indoor golf simulators", range: "Stand-alone driving ranges", shop: "Golf shops, club fitting and lessons" };
  var byId = {};
  PINS.forEach(function (p) { byId[p.id] = p; });
  var tab = "course";

  function color(p) { return p.k === "course" ? (ACCESS[p.a] || "#076789") : CATCOL[p.k]; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ---------------------------------------------------------------- Maps loader */
  var mapsReady = null;
  function loadMaps() {
    if (mapsReady) return mapsReady;
    mapsReady = new Promise(function (resolve, reject) {
      if (window.google && google.maps && google.maps.Map) return resolve();
      window.__gcMapsReady = function () { resolve(); };
      var s = document.createElement("script");
      s.src = "https://maps.googleapis.com/maps/api/js?key=" + KEY + "&v=weekly&loading=async&callback=__gcMapsReady";
      s.async = true;
      s.onerror = function () { reject(new Error("maps")); };
      document.head.appendChild(s);
    });
    return mapsReady;
  }

  function pinIcon(p, big) {
    var r = big ? 15 : 12, sz = r * 2 + 4;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + sz + '" height="' + sz + '">' +
      '<circle cx="' + sz / 2 + '" cy="' + sz / 2 + '" r="' + r + '" fill="' + color(p) + '" stroke="#fff" stroke-width="2"/>' +
      '<text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="' + (big ? 13 : 11) + '" fill="#fff">' + p.i + '</text></svg>';
    return { url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg),
      scaledSize: new google.maps.Size(sz, sz), anchor: new google.maps.Point(sz / 2, sz / 2) };
  }

  /* ---------------------------------------------------------------- County map */
  var map, info, markers = {}, active = null;
  var mapEl = document.getElementById("gc-map");

  function initCounty() {
    if (!mapEl || map) return;
    loadMaps().then(function () {
      mapEl.innerHTML = "";
      map = new google.maps.Map(mapEl, {
        center: { lat: 28.25, lng: -80.68 }, zoom: 9, mapTypeId: "roadmap",
        mapTypeControl: true, mapTypeControlOptions: { mapTypeIds: ["roadmap", "hybrid"] },
        streetViewControl: false, fullscreenControl: true, gestureHandling: "cooperative",
        styles: [{ featureType: "poi.business", stylers: [{ visibility: "off" }] }]
      });
      info = new google.maps.InfoWindow();
      PINS.forEach(function (p) {
        var m = new google.maps.Marker({ position: { lat: p.lat, lng: p.lng }, map: map, title: p.i + ". " + p.n, icon: pinIcon(p), zIndex: 10, visible: false });
        m.addListener("click", function () { focusPlace(p.id, false); });
        markers[p.id] = m;
      });
      apply(true);
    }).catch(function () {
      mapEl.innerHTML = '<p class="gc-map-load">The map could not load. Use the list below.</p>';
    });
  }

  function fitVisible() {
    if (!map) return;
    var b = new google.maps.LatLngBounds(), n = 0;
    Object.keys(markers).forEach(function (id) { if (markers[id].getVisible()) { b.extend(markers[id].getPosition()); n++; } });
    if (n > 1) map.fitBounds(b, 40);
    else if (n === 1) { map.setCenter(b.getCenter()); map.setZoom(12); }
  }

  function focusPlace(id, scroll) {
    var p = byId[id];
    if (!p || !map) return;
    if (p.k !== tab) setTab(p.k, false);
    if (active && markers[active]) { markers[active].setIcon(pinIcon(byId[active])); markers[active].setZIndex(10); }
    active = id;
    markers[id].setVisible(true);
    markers[id].setIcon(pinIcon(p, true));
    markers[id].setZIndex(99);
    info.setContent('<div class="gc-iw"><strong>' + p.i + ". " + esc(p.n) + "</strong><br>" + esc(p.c) + " &middot; " + p.d +
      '<br><a href="#' + p.id + '">See details</a></div>');
    info.open({ map: map, anchor: markers[id] });
    map.panTo(markers[id].getPosition());
    if (map.getZoom() < 11) map.setZoom(11);
    document.querySelectorAll("#gc-index button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.id === id); });
    if (scroll) document.getElementById("golf-map").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  document.querySelectorAll("#gc-index button").forEach(function (b) {
    b.addEventListener("click", function () { focusPlace(b.dataset.id, false); });
  });
  document.querySelectorAll(".gc-pin").forEach(function (b) {
    b.addEventListener("click", function () { initCounty(); loadMaps().then(function () { setTimeout(function () { focusPlace(b.dataset.id, true); }, 60); }); });
  });

  if (mapEl) {
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (es) {
        if (es.some(function (x) { return x.isIntersecting; })) { io.disconnect(); initCounty(); }
      }, { rootMargin: "300px" });
      io.observe(mapEl);
    } else initCounty();
  }

  /* ---------------------------------------------------------------- Satellite course maps */
  document.querySelectorAll(".gc-sat").forEach(function (box) {
    var btn = box.querySelector(".gc-sat-btn");
    btn.addEventListener("click", function () {
      btn.disabled = true;
      btn.lastChild.textContent = "Loading...";
      loadMaps().then(function () {
        box.classList.add("is-live");
        box.innerHTML = "";
        var c = { lat: +box.dataset.lat, lng: +box.dataset.lng };
        var m = new google.maps.Map(box, {
          center: c, zoom: 15, mapTypeId: "satellite", tilt: 0,
          streetViewControl: false, mapTypeControl: false, fullscreenControl: true, gestureHandling: "cooperative"
        });
        new google.maps.Marker({ position: c, map: m, title: box.dataset.name + " clubhouse" });
      }).catch(function () {
        btn.disabled = false;
        btn.lastChild.textContent = "Map unavailable, try again";
      });
    });
  });

  /* ---------------------------------------------------------------- Tabs, search and filters */
  var tabs = [].slice.call(document.querySelectorAll(".gt-tab"));
  var panels = [].slice.call(document.querySelectorAll(".gv-panel"));
  var items = [].slice.call(document.querySelectorAll(".gc-card, .gv-card"));
  var q = document.getElementById("gc-q"), count = document.getElementById("gc-count"), empty = document.getElementById("gc-empty");
  var chips = [].slice.call(document.querySelectorAll(".rc-chip[data-f]"));
  var legendCourse = document.querySelector('.gc-legend[data-for="course"]'), legendOther = document.querySelector('.gc-legend[data-for="other"]');
  var NOUN = { course: ["course", "courses"], sim: ["simulator venue", "simulator venues"], range: ["range", "ranges"], shop: ["shop or studio", "shops and studios"] };
  var filt = "all";

  function cat(el) { return el.classList.contains("gc-card") ? "course" : el.dataset.cat; }

  function match(el) {
    if (cat(el) !== tab) return false;
    var d = el.dataset;
    if (filt === "open" && !/^(Public|Municipal|Semi-private)$/.test(d.access)) return false;
    if (filt === "private" && !/^(Private|Military)$/.test(d.access)) return false;
    if (filt === "short" && d.kind !== "short") return false;
    if (/^(North|Central|South)$/.test(filt) && d.region !== filt) return false;
    var t = (q.value || "").trim().toLowerCase();
    return !t || t.split(/\s+/).every(function (w) { return d.search.indexOf(w) > -1; });
  }

  function apply(refit) {
    var n = 0, total = 0, shown = {};
    items.forEach(function (el) {
      if (cat(el) === tab) total++;
      var ok = match(el); el.hidden = !ok; if (ok) { n++; shown[el.id] = 1; }
    });
    var w = NOUN[tab];
    count.textContent = n === total ? "Showing all " + n + " " + (n === 1 ? w[0] : w[1]) : "Showing " + n + " of " + total + " " + w[1];
    empty.hidden = n > 0;
    if (info && active && !shown[active]) info.close();
    Object.keys(markers).forEach(function (id) { markers[id].setVisible(!!shown[id]); });
    document.querySelectorAll("#gc-index li").forEach(function (li) { li.hidden = !shown[li.firstElementChild.dataset.id]; });
    if (refit) fitVisible();
  }

  function setChip(f) {
    filt = f;
    chips.forEach(function (x) { var on = x.dataset.f === f; x.classList.toggle("is-on", on); x.setAttribute("aria-pressed", on); });
  }

  function setTab(k, push) {
    if (!NOUN[k]) k = "course";
    tab = k;
    tabs.forEach(function (t) { var on = t.dataset.tab === k; t.classList.toggle("is-on", on); t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; });
    panels.forEach(function (p) { p.hidden = p.id !== "panel-" + k; });
    chips.forEach(function (c) { c.hidden = !!c.dataset.only && c.dataset.only !== k; });
    if (document.querySelector('.rc-chip[data-f="' + filt + '"]').hidden) setChip("all");
    legendCourse.hidden = k !== "course";
    legendOther.hidden = k === "course";
    if (k !== "course") legendOther.innerHTML = '<span><i style="background:' + CATCOL[k] + '"></i>' + LEGEND[k] + "</span>";
    q.placeholder = k === "course" ? "Search courses, cities, amenities..." : "Search names, cities, features...";
    if (info) info.close();
    active = null;
    if (push && history.replaceState) {
      var h = tabs.filter(function (t) { return t.dataset.tab === k; })[0].dataset.hash;
      history.replaceState(null, "", k === "course" ? location.pathname : "#" + h);
    }
    apply(true);
  }

  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { setTab(t.dataset.tab, true); });
    t.addEventListener("keydown", function (ev) {
      var d = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      ev.preventDefault();
      var nx = tabs[(i + d + tabs.length) % tabs.length]; nx.focus(); nx.click();
    });
  });
  chips.forEach(function (ch) { ch.addEventListener("click", function () { setChip(ch.dataset.f); apply(true); }); });
  if (q) q.addEventListener("input", function () { apply(false); });
  var reset = document.getElementById("gc-reset");
  if (reset) reset.addEventListener("click", function (ev) { ev.preventDefault(); q.value = ""; setChip("all"); apply(true); });

  var start = "course", h = (location.hash || "").slice(1);
  tabs.forEach(function (t) { if (t.dataset.hash === h) start = t.dataset.tab; });
  if (start === "course" && h) { var el = document.getElementById(h); if (el && el.dataset.cat) start = el.dataset.cat; }
  setTab(start, false);
})();
