/* Live Google rating and reviews for Garrett's Google Business Profile (Places API New). */
(function () {
  var PLACE = "ChIJec3_oLhvBSMRZOS1IvLyhdU";
  var KEY = "AIzaSyA0n9zlZVRkiWtcqjv5jFsex960BX2TG9Y";
  var sec = document.getElementById("reviews");
  if (!sec) return;
  var box = sec.querySelector("[data-rv-summary]");
  var list = sec.querySelector("[data-rv-list]");
  var empty = sec.querySelector("[data-rv-empty]");
  var all = sec.querySelector("[data-rv-all]");
  var loaded = false;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function stars(value) {
    var s = el("span", "rv-stars");
    s.setAttribute("role", "img");
    s.setAttribute("aria-label", value.toFixed(1) + " out of 5 stars");
    var fill = el("span", "rv-stars-fill");
    fill.style.width = Math.max(0, Math.min(100, value / 5 * 100)) + "%";
    s.appendChild(fill);
    return s;
  }
  function showEmpty() {
    box.hidden = true; list.hidden = true; empty.hidden = false;
  }
  function render(d) {
    if (d.googleMapsUri && all) all.href = d.googleMapsUri;
    var count = d.userRatingCount || 0;
    if (!count || !d.rating) return showEmpty();
    box.textContent = "";
    box.appendChild(el("strong", "rv-score", d.rating.toFixed(1)));
    box.appendChild(stars(d.rating));
    box.appendChild(el("span", "rv-count", count + " Google review" + (count === 1 ? "" : "s")));
    box.hidden = false; empty.hidden = true;
    list.textContent = "";
    var viewport = el("div", "rv-viewport");
    var track = el("div", "rv-track");
    viewport.appendChild(track);
    list.appendChild(viewport);
    (d.reviews || []).forEach(function (r) {
      var text = (r.originalText && r.originalText.text) || (r.text && r.text.text) || "";
      var a = r.authorAttribution || {};
      var card = el("article", "rv-card");
      var head = el("div", "rv-head");
      if (a.photoUri) {
        var img = el("img", "rv-photo");
        img.src = a.photoUri; img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer";
        head.appendChild(img);
      }
      var who = el("div", "rv-who");
      if (a.uri) {
        var link = el("a", "rv-name", a.displayName || "Google user");
        link.href = a.uri; link.target = "_blank"; link.rel = "noopener";
        who.appendChild(link);
      } else {
        who.appendChild(el("span", "rv-name", a.displayName || "Google user"));
      }
      who.appendChild(el("span", "rv-when", r.relativePublishTimeDescription || ""));
      head.appendChild(who);
      card.appendChild(head);
      card.appendChild(stars(r.rating || 0));
      if (text) {
        var p = el("p", "rv-text", text);
        card.appendChild(p);
        if (text.length > 320) {
          p.classList.add("is-clamped");
          var more = el("button", "rv-toggle", "Read more");
          more.type = "button";
          more.addEventListener("click", function () {
            var c = p.classList.toggle("is-clamped");
            more.textContent = c ? "Read more" : "Show less";
          });
          card.appendChild(more);
        }
      }
      track.appendChild(card);
    });
    list.hidden = !track.children.length;
    if (track.children.length) carousel(list, viewport, track);
  }

  /* Shows 3 reviews at a time (fewer on small screens) and slides one card every 5 seconds. */
  function carousel(wrap, viewport, track) {
    var DELAY = 5000, timer = null, busy = false, paused = false;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function perView() { return window.innerWidth < 700 ? 1 : window.innerWidth < 1000 ? 2 : 3; }
    function step() {
      var c = track.children[0], n = track.children[1];
      return n ? n.offsetLeft - c.offsetLeft : c.offsetWidth;
    }
    function canMove() { return track.children.length > perView(); }
    function slide(dir) {
      if (busy || !canMove()) return;
      busy = true;
      var w = step();
      if (dir > 0) {
        track.style.transition = reduce ? "none" : "transform .6s ease";
        track.style.transform = "translateX(" + (-w) + "px)";
        var done = function () {
          track.removeEventListener("transitionend", done);
          track.style.transition = "none";
          track.appendChild(track.firstElementChild);
          track.style.transform = "translateX(0)";
          busy = false;
        };
        if (reduce) done(); else track.addEventListener("transitionend", done);
      } else {
        track.style.transition = "none";
        track.insertBefore(track.lastElementChild, track.firstElementChild);
        track.style.transform = "translateX(" + (-w) + "px)";
        void track.offsetWidth;
        track.style.transition = reduce ? "none" : "transform .6s ease";
        track.style.transform = "translateX(0)";
        var done2 = function () { track.removeEventListener("transitionend", done2); busy = false; };
        if (reduce) done2(); else track.addEventListener("transitionend", done2);
      }
    }
    function start() { stop(); if (!paused && canMove()) timer = setInterval(function () { slide(1); }, DELAY); }
    function stop() { if (timer) clearInterval(timer); timer = null; }
    var nav = el("div", "rv-nav");
    var prev = el("button", "rv-arrow", "\u2039"); prev.type = "button"; prev.setAttribute("aria-label", "Previous review");
    var next = el("button", "rv-arrow", "\u203A"); next.type = "button"; next.setAttribute("aria-label", "Next review");
    var pause = el("button", "rv-pause", "Pause"); pause.type = "button";
    prev.addEventListener("click", function () { slide(-1); start(); });
    next.addEventListener("click", function () { slide(1); start(); });
    pause.addEventListener("click", function () {
      paused = !paused; pause.textContent = paused ? "Play" : "Pause";
      pause.setAttribute("aria-pressed", paused ? "true" : "false");
      if (paused) stop(); else start();
    });
    nav.appendChild(prev); nav.appendChild(pause); nav.appendChild(next);
    wrap.appendChild(nav);
    viewport.addEventListener("mouseenter", stop);
    viewport.addEventListener("mouseleave", start);
    viewport.addEventListener("focusin", stop);
    viewport.addEventListener("focusout", start);
    document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else start(); });
    var sx = null;
    viewport.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; stop(); }, { passive: true });
    viewport.addEventListener("touchend", function (e) {
      if (sx != null) { var dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 40) slide(dx < 0 ? 1 : -1); }
      sx = null; start();
    });
    function update() { nav.hidden = !canMove(); track.style.transition = "none"; track.style.transform = "translateX(0)"; start(); }
    window.addEventListener("resize", update);
    update();
  }
  function load() {
    if (loaded) return;
    loaded = true;
    fetch("https://places.googleapis.com/v1/places/" + PLACE, {
      headers: { "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": "rating,userRatingCount,reviews,googleMapsUri" }
    }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(render)
      .catch(showEmpty);
  }
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) {
      if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); load(); }
    }, { rootMargin: "400px 0px" });
    io.observe(sec);
  } else {
    load();
  }
})();
