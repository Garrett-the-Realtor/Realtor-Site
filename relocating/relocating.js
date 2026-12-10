/* Relocating page: open and close city guides, search and filter */
(function () {
  var list = document.getElementById("rc-list");
  if (!list) return;
  var cards = Array.prototype.slice.call(list.querySelectorAll(".rc-card"));
  var q = document.getElementById("rc-q");
  var chips = Array.prototype.slice.call(document.querySelectorAll(".rc-chip"));
  var count = document.getElementById("rc-count");
  var empty = document.getElementById("rc-empty");
  var filter = { kind: "all", value: "" };

  function setOpen(card, open) {
    var head = card.querySelector(".rc-head"), body = card.querySelector(".rc-body");
    body.hidden = !open;
    head.setAttribute("aria-expanded", open);
    card.classList.toggle("is-open", open);
    card.querySelector(".rc-more").textContent = open ? "Close" : "See the guide";
  }

  list.addEventListener("click", function (ev) {
    var head = ev.target.closest(".rc-head");
    if (!head) return;
    var card = head.closest(".rc-card");
    var open = head.getAttribute("aria-expanded") !== "true";
    setOpen(card, open);
    if (open && history.replaceState) history.replaceState(null, "", "#" + card.id);
  });

  function apply() {
    var words = (q.value || "").toLowerCase().trim().split(/\s+/).filter(Boolean);
    var shown = 0;
    cards.forEach(function (c) {
      var okFilter = filter.kind === "all" ||
        (filter.kind === "region" && c.dataset.region === filter.value) ||
        (filter.kind === "side" && (filter.value === "Beachside" ? c.dataset.side === "Beachside" : c.dataset.side !== "Beachside"));
      var hay = c.dataset.search;
      var okWords = words.every(function (w) { return hay.indexOf(w) !== -1; });
      var show = okFilter && okWords;
      c.hidden = !show;
      if (show) shown++;
    });
    count.textContent = shown === cards.length ? "Showing all " + shown + " communities" : "Showing " + shown + " of " + cards.length + " communities";
    empty.hidden = shown !== 0;
  }

  q.addEventListener("input", apply);
  chips.forEach(function (chip) {
    chip.addEventListener("click", function () {
      chips.forEach(function (c) { c.classList.remove("is-on"); c.setAttribute("aria-pressed", "false"); });
      chip.classList.add("is-on"); chip.setAttribute("aria-pressed", "true");
      filter = { kind: chip.dataset.filter, value: chip.dataset.value || "" };
      apply();
    });
  });
  document.getElementById("rc-reset").addEventListener("click", function (ev) {
    ev.preventDefault();
    q.value = ""; chips[0].click(); q.focus();
  });

  apply();

  /* A link to /relocating/#cocoa-beach opens that city's guide */
  function openFromHash() {
    var id = location.hash.slice(1);
    var card = id && document.getElementById(id);
    if (card && card.classList.contains("rc-card")) {
      setOpen(card, true);
      card.scrollIntoView({ block: "start" });
    }
  }
  openFromHash();
  window.addEventListener("hashchange", openFromHash);
})();
