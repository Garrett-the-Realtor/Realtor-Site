/* Shared helpers for the client portal pages. Everything is built with DOM methods, never innerHTML, so client data can't inject markup. */
window.GS = (function () {
  function h(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k === "style") n.style.cssText = v; // CSSOM, allowed by the strict CSP
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : String(k));
    return n;
  }
  async function api(path, opts = {}) {
    const init = { method: opts.method || "GET", headers: {}, credentials: "same-origin" };
    const body = opts.body !== undefined ? opts.body : (init.method !== "GET" ? {} : undefined);
    if (body !== undefined) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
    const r = await fetch(path, init);
    let data = {};
    try { data = await r.json(); } catch (e) {}
    if (!r.ok) { const err = new Error(data.error || "Something went wrong."); err.status = r.status; throw err; }
    return data;
  }
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function parseDate(s) { if (!s) return null; const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
  function fmtDate(s, long) {
    const d = parseDate(s); if (!d) return "";
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()];
    return (long ? day + ", " : "") + MONTHS[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear();
  }
  function daysUntil(s) {
    const d = parseDate(s); if (!d) return null;
    const t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((d - t) / 86400000);
  }
  function relDays(n) {
    if (n == null) return "";
    if (n === 0) return "Today";
    if (n === 1) return "Tomorrow";
    if (n === -1) return "Yesterday";
    return n > 0 ? "In " + n + " days" : Math.abs(n) + " days ago";
  }
  function telHref(p) { const d = (p || "").replace(/[^\d+]/g, ""); return d ? "tel:" + (d.length === 10 ? "+1" + d : d) : null; }
  function ics(title, date, detail) {
    const d = parseDate(date); if (!d) return;
    const pad = (n) => String(n).padStart(2, "0");
    const ymd = (x) => x.getFullYear() + pad(x.getMonth() + 1) + pad(x.getDate());
    const end = new Date(d); end.setDate(end.getDate() + 1);
    const esc = (s) => String(s || "").replace(/[\\;,]/g, (m) => "\\" + m).replace(/\n/g, "\\n");
    const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Garrett Smith//Client Portal//EN", "BEGIN:VEVENT",
      "UID:" + Date.now() + "@portal.garrettsmithhomes.com", "DTSTAMP:" + ymd(new Date()) + "T000000Z",
      "DTSTART;VALUE=DATE:" + ymd(d), "DTEND;VALUE=DATE:" + ymd(end), "SUMMARY:" + esc(title), "DESCRIPTION:" + esc(detail),
      "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const a = h("a", { href: URL.createObjectURL(new Blob([body], { type: "text/calendar" })), download: title.replace(/[^\w ]+/g, "").trim().replace(/\s+/g, "-") + ".ics" });
    document.body.append(a); a.click(); a.remove();
  }
  function initials(name) { return (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join(""); }
  const STATUSES = {
    seller: [["prep", "Listing Prep"], ["active", "Active"], ["under_contract", "Under Contract"], ["closed", "Closed"]],
    buyer: [["search", "Search"], ["under_contract", "Under Contract"], ["closed", "Closed"]],
    landlord: [["prep", "Listing Prep"], ["active", "Active"], ["lease_pending", "Lease Pending"], ["leased", "Leased"]],
    tenant: [["search", "Search"], ["applied", "Applied"], ["lease_pending", "Lease Pending"], ["leased", "Leased"]],
  };
  const SIDES = {
    seller: { label: "Selling", tab: "Selling" },
    buyer: { label: "Buying", tab: "Buying" },
    landlord: { label: "Rental: Landlord", tab: "Renting Out" },
    tenant: { label: "Rental: Tenant", tab: "Renting" },
  };
  const sideLabel = (side) => (SIDES[side] || SIDES.buyer).label;
  const isRental = (side) => side === "landlord" || side === "tenant";
  /* Rentals use "Date applied" and "Move-in date" in place of contract and closing dates. */
  const dateLabels = (side) => isRental(side)
    ? { contract: "Date applied", closing: "Move-in date", event: "Move-in" }
    : { contract: "Contract date", closing: "Closing date", event: "Closing" };
  const sideTab = (side) => (SIDES[side] || SIDES.buyer).tab;
  const isDone = (status) => status === "closed" || status === "leased";
  function statusLabel(side, status) {
    const hit = (STATUSES[side] || []).find(([v]) => v === status) || [].concat(...Object.values(STATUSES)).find(([v]) => v === status);
    return hit ? hit[1] : side === "buyer" ? "Search" : "Active";
  }
  // "$689,000" from anything with digits ("689000", "689,000", "$689k" keeps digits only). Cents are dropped.
  function money(v) {
    const digits = String(v == null ? "" : v).split(".")[0].replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 12);
    return digits ? "$" + Number(digits).toLocaleString("en-US") : "";
  }
  // Zillow address search; an exact address opens that home's page.
  function zillowUrl(address) {
    const a = String(address || "").trim();
    if (!/\d/.test(a)) return "";
    return "https://www.zillow.com/homes/" + encodeURIComponent(a.replace(/\s*,\s*/g, ", ").replace(/\s+/g, "-")).replace(/%2C/g, ",") + "_rb/";
  }
  function dealAddress(d) { return d.property_address || (d.side === "seller" || d.side === "landlord" ? d.title : ""); }
  return { SIDES, sideLabel, isRental, dateLabels, sideTab, isDone, money, zillowUrl, dealAddress, STATUSES, statusLabel, h, api, fmtDate, daysUntil, relDays, telHref, ics, initials, parseDate };
})();
