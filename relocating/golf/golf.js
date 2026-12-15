/* Brevard golf guide: county map, satellite course maps, search and filters. */
(function () {
  "use strict";
  var KEY = "AIzaSyA0n9zlZVRkiWtcqjv5jFsex960BX2TG9Y";
  var PINS = window.GOLF_PINS || [];
  var COLORS = { Public: "#1f7a4d", Municipal: "#1f7a4d", "Semi-private": "#189BD7", Private: "#7a4fa3", Military: "#7a4fa3" };
  var byId = {};
  PINS.forEach(function (p, i) { p.i = i + 1; byId[p.id] = p; });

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
    var c = COLORS[p.a] || "#076789", r = big ? 15 : 12, sz = r * 2 + 4;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + sz + '" height="' + sz + '">' +
      '<circle cx="' + sz / 2 + '" cy="' + sz / 2 + '" r="' + r + '" fill="' + c + '" stroke="#fff" stroke-width="2"/>' +
      '<text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="' + (big ? 13 : 11) + '" fill="#fff">' + p.i + '</text></svg>';
    return { url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg),
      scaledSize: new google.maps.Size(sz, sz), anchor: new google.maps.Point(sz / 2, sz / 2) };
  }

  /* ---------------------------------------------------------------- County map */
  var map, info, markers = {}, active = null;
  var mapEl = document.getElementById("gc-map");

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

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
      var bounds = new google.maps.LatLngBounds();
      PINS.forEach(function (p) {
        var m = new google.maps.Marker({ position: { lat: p.lat, lng: p.lng }, map: map, title: p.i + ". " + p.n, icon: pinIcon(p), zIndex: 10 });
        m.addListener("click", function () { focusCourse(p.id, false); });
        markers[p.id] = m;
        bounds.extend(m.getPosition());
      });
      map.fitBounds(bounds, 24);
      apply();
    }).catch(function () {
      mapEl.innerHTML = '<p class="gc-map-load">The map could not load. Use the course list below.</p>';
    });
  }

  function focusCourse(id, scroll) {
    var p = byId[id];
    if (!p || !map) return;
    if (active && markers[active]) { markers[active].setIcon(pinIcon(byId[active])); markers[active].setZIndex(10); }
    active = id;
    markers[id].setIcon(pinIcon(p, true));
    markers[id].setZIndex(99);
    info.setContent('<div class="gc-iw"><strong>' + p.i + ". " + esc(p.n) + "</strong><br>" + esc(p.c) + " &middot; " + esc(p.a) +
      " &middot; " + esc(p.h) + " holes, par " + esc(p.p) + '<br><a href="#' + p.id + '">Course details</a></div>');
    info.open({ map: map, anchor: markers[id] });
    map.panTo(markers[id].getPosition());
    if (map.getZoom() < 11) map.setZoom(11);
    document.querySelectorAll("#gc-index button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.id === id); });
    if (scroll) document.getElementById("golf-map").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  document.querySelectorAll("#gc-index button").forEach(function (b) {
    b.addEventListener("click", function () { focusCourse(b.dataset.id, false); });
  });
  document.querySelectorAll(".gc-pin").forEach(function (b) {
    b.addEventListener("click", function () { initCounty(); loadMaps().then(function () { setTimeout(function () { focusCourse(b.dataset.id, true); }, 50); }); });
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

  /* ---------------------------------------------------------------- Search and filters */
  var cards = [].slice.call(document.querySelectorAll(".gc-card"));
  var q = document.getElementById("gc-q"), count = document.getElementById("gc-count"), empty = document.getElementById("gc-empty");
  var chips = [].slice.call(document.querySelectorAll(".rc-chip[data-f]"));
  var filt = "all";

  function match(card) {
    var d = card.dataset;
    if (filt === "open" && !/^(Public|Municipal|Semi-private)$/.test(d.access)) return false;
    if (filt === "private" && !/^(Private|Military)$/.test(d.access)) return false;
    if (filt === "short" && d.kind !== "short") return false;
    if (/^(North|Central|South)$/.test(filt) && d.region !== filt) return false;
    var t = (q.value || "").trim().toLowerCase();
    return !t || t.split(/\s+/).every(function (w) { return d.search.indexOf(w) > -1; });
  }

  function apply() {
    var n = 0, shown = {};
    cards.forEach(function (c) { var ok = match(c); c.hidden = !ok; if (ok) { n++; shown[c.id] = 1; } });
    count.textContent = n === cards.length ? "Showing all " + n + " courses" : "Showing " + n + " of " + cards.length + " courses";
    empty.hidden = n > 0;
    Object.keys(markers).forEach(function (id) { markers[id].setVisible(!!shown[id]); });
    document.querySelectorAll("#gc-index li").forEach(function (li) { li.hidden = !shown[li.firstElementChild.dataset.id]; });
  }

  chips.forEach(function (ch) {
    ch.addEventListener("click", function () {
      filt = ch.dataset.f;
      chips.forEach(function (x) { var on = x === ch; x.classList.toggle("is-on", on); x.setAttribute("aria-pressed", on); });
      apply();
    });
  });
  if (q) q.addEventListener("input", apply);
  var reset = document.getElementById("gc-reset");
  if (reset) reset.addEventListener("click", function (ev) { ev.preventDefault(); q.value = ""; chips[0].click(); });
  apply();
})();
