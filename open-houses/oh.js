/* Shared helpers for the open house pages */
(function () {
  var HOOK = "https://hooks.zapier.com/hooks/catch/29761017/CAfN4Sjg3E9q8YgKC/";
  var TZ = "America/New_York";
  var preview = /[?&]preview=1\b/.test(location.search);

  function all() { return (window.OPEN_HOUSES || []).slice(); }
  function visible(list) { return list.filter(function (o) { return !o.sample || preview; }); }

  var OH = {
    preview: preview,
    upcoming: function () {
      var now = Date.now();
      return visible(all())
        .filter(function (o) { return new Date(o.end).getTime() > now; })
        .sort(function (a, b) { return new Date(a.start) - new Date(b.start); });
    },
    find: function (id) {
      return all().filter(function (o) { return o.id === id; })[0] || null;
    },
    param: function (name) {
      var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
      return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
    },
    esc: function (s) {
      return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    },
    address: function (o) { return o.street + ", " + o.city + ", " + o.state + " " + o.zip; },
    price: function (n) { return n ? "$" + Number(n).toLocaleString("en-US") : ""; },
    specs: function (o) {
      return [o.beds && o.beds + " bd", o.baths && o.baths + " ba", o.sqft && Number(o.sqft).toLocaleString("en-US") + " sq ft"]
        .filter(Boolean).join(" · ");
    },
    day: function (o) {
      return new Date(o.start).toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
    },
    shortDay: function (o) {
      var d = new Date(o.start);
      return {
        dow: d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short" }),
        mon: d.toLocaleDateString("en-US", { timeZone: TZ, month: "short" }),
        num: d.toLocaleDateString("en-US", { timeZone: TZ, day: "numeric" })
      };
    },
    time: function (o) {
      var f = function (s) {
        return new Date(s).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).replace(":00", "");
      };
      return f(o.start) + " to " + f(o.end);
    },
    maps: function (o) { return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(OH.address(o)); },
    signInUrl: function (o) { return location.origin + "/open-houses/sign-in/?id=" + encodeURIComponent(o.id); },
    gcal: function (o) {
      var z = function (s) { return new Date(s).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); };
      return "https://calendar.google.com/calendar/render?action=TEMPLATE" +
        "&text=" + encodeURIComponent("Open House: " + o.street) +
        "&dates=" + z(o.start) + "/" + z(o.end) +
        "&location=" + encodeURIComponent(OH.address(o)) +
        "&details=" + encodeURIComponent("Hosted by Garrett Smith, Blue Marlin Real Estate. Questions: 321-497-4898.");
    },
    ics: function (o) {
      var z = function (s) { return new Date(s).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); };
      var lines = [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//garrettsmithhomes.com//Open Houses//EN", "BEGIN:VEVENT",
        "UID:" + o.id + "@garrettsmithhomes.com", "DTSTAMP:" + z(new Date().toISOString()),
        "DTSTART:" + z(o.start), "DTEND:" + z(o.end),
        "SUMMARY:Open House: " + o.street,
        "LOCATION:" + OH.address(o).replace(/,/g, "\\,"),
        "DESCRIPTION:Hosted by Garrett Smith\\, Blue Marlin Real Estate. Questions: 321-497-4898.",
        "END:VEVENT", "END:VCALENDAR"
      ];
      var blob = new Blob([lines.join("\r\n")], { type: "text/calendar" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "open-house-" + o.id + ".ics";
      document.body.appendChild(a); a.click(); a.remove();
    },
    /* Fields every open house submission carries so Follow Up Boss knows which home */
    houseFields: function (o) {
      return {
        open_house_id: o.id, oh_street: o.street, oh_city: o.city, oh_state: o.state, oh_zip: o.zip,
        oh_price: o.price || "", oh_when: OH.day(o) + ", " + OH.time(o)
      };
    },
    validEmail: function (e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e); },
    phoneDigits: function (p) { return String(p || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""); },
    send: function (fields) {
      var body = new URLSearchParams();
      Object.keys(fields).forEach(function (k) { body.append(k, String(fields[k] == null ? "" : fields[k]).trim()); });
      body.append("page", location.href);
      return fetch(HOOK, { method: "POST", body: body })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (j) { if (!j || j.status !== "success") throw new Error("not accepted"); return j; });
    }
  };
  window.OH = OH;
})();
