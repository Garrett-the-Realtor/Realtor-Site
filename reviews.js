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
      list.appendChild(card);
    });
    list.hidden = !list.children.length;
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
