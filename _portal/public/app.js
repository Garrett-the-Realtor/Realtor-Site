/* Client dashboard: sign in, buying/selling/rental toggle, step-by-step tracker, key dates and contacts. */
(function () {
  const { h, api, fmtDate, daysUntil, relDays, telHref, ics, initials } = GS;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const previewId = params.get("preview");
  let data = null;
  let active = 0;

  function showLogin() { $("app").hidden = true; $("login").hidden = false; $("email").focus(); }

  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("login-err"), btn = $("login-btn");
    err.hidden = true; btn.disabled = true; btn.textContent = "Signing in...";
    try {
      await api("/api/login", { method: "POST", body: { email: $("email").value, password: $("password").value } });
      $("password").value = "";
      await load();
    } catch (x) { err.textContent = x.message; err.hidden = false; }
    btn.disabled = false; btn.textContent = "Sign In";
  });

  $("logout").addEventListener("click", async () => {
    try { await api("/api/logout", { method: "POST", body: {} }); } catch (e) {}
    location.href = "/";
  });

  async function load() {
    try {
      data = previewId ? await api("/api/admin/clients/" + encodeURIComponent(previewId) + "/view") : await api("/api/me");
    } catch (x) {
      if (x.status === 401) return showLogin();
      $("main").replaceChildren(h("p", { class: "msg err", text: x.message }));
      $("app").hidden = false; return;
    }
    if (!previewId && data.user.role === "admin" && !data.deals.length) { location.href = "/admin"; return; }
    $("login").hidden = true; $("app").hidden = false;
    $("user-name").textContent = data.user.name;
    $("admin-link").hidden = !(previewId || data.user.role === "admin");
    const want = (location.hash || "").slice(1);
    const idx = data.deals.findIndex((d) => d.id === want);
    active = idx >= 0 ? idx : Math.max(0, data.deals.findIndex((d) => !GS.isDone(d.status)));
    render();
  }

  function currentIndex(steps) {
    const c = steps.findIndex((s) => s.state === "current");
    if (c >= 0) return c;
    const u = steps.findIndex((s) => s.state !== "done");
    return u >= 0 ? u : steps.length - 1;
  }

  function dueTag(s) {
    if (!s.due_date) return null;
    if (s.state === "done") return h("span", { class: "tag ok", text: fmtDate(s.due_date) });
    const n = daysUntil(s.due_date);
    const cls = n < 0 ? "tag late" : n <= 3 ? "tag soon" : "tag";
    return h("span", { class: cls, text: fmtDate(s.due_date) + " · " + relDays(n) });
  }

  function stepItem(s, i, deal, openIdx) {
    const id = "step-" + s.id;
    const open = i === openIdx;
    const body = h("div", { class: "step-body", id: id + "-b" },
      s.detail ? h("p", { text: s.detail }) : null,
      s.client_todo && s.state !== "done" ? h("div", { class: "todo" }, h("b", { text: "Your to-do" }), s.client_todo) : null,
      s.due_date && s.state !== "done" ? h("button", { class: "linkbtn cal", type: "button", onclick: () => ics(s.title + " (" + deal.title + ")", s.due_date, s.detail || "") }, "Add to my calendar") : null
    );
    body.hidden = !open;
    const btn = h("button", { class: "step-btn", type: "button", "aria-expanded": String(open), "aria-controls": id + "-b",
      onclick: () => { const o = body.hidden; body.hidden = !o; btn.setAttribute("aria-expanded", String(o)); } },
      h("span", { class: "step-title", text: s.title }),
      h("span", { class: "step-tags" },
        s.state === "current" ? h("span", { class: "tag now", text: "We are here" }) : null,
        s.state === "done" && !s.due_date ? h("span", { class: "tag ok", text: "Done" }) : null,
        dueTag(s)));
    return h("li", { class: "step " + s.state },
      h("span", { class: "dot", "aria-hidden": "true", text: s.state === "done" ? "✓" : String(i + 1) }),
      h("span", { class: "sr-only", text: s.state === "done" ? "Completed: " : s.state === "current" ? "Current step: " : "Upcoming: " }),
      btn, body);
  }

  function contactCard(c, photo) {
    const tel = telHref(c.phone);
    return h("div", { class: "contact" },
      h("div", { class: "avatar" }, photo ? h("img", { src: photo, alt: "" }) : initials(c.name || c.company)),
      h("div", null,
        c.role ? h("div", { class: "contact-role", text: c.role }) : null,
        h("div", { class: "contact-name", text: c.name || c.company }),
        c.name && c.company ? h("div", { class: "contact-co", text: c.company }) : null,
        h("div", { class: "contact-links" },
          tel ? h("a", { href: tel, text: "Call " + c.phone }) : null,
          tel ? h("a", { href: tel.replace("tel:", "sms:"), text: "Text" }) : null,
          c.email ? h("a", { href: "mailto:" + c.email, text: "Email" }) : null)));
  }

  function render() {
    const main = $("main");
    const first = (data.user.name || "").split(" ")[0];
    const kids = [];
    if (previewId) kids.push(h("p", { class: "preview-bar" }, "Preview: this is what " + data.user.name + " sees. ", h("a", { href: "/admin", text: "Back to admin" })));
    kids.push(h("div", { class: "hello" }, h("div", null,
      h("h1", { text: "Welcome back, " + first }),
      h("p", { text: data.deals.length ? "Here is where everything stands. Tap any step for details." : "Your transaction details will appear here once Garrett sets them up." }))));

    if (!data.deals.length) {
      kids.push(h("div", { class: "card empty" }, h("h2", { text: "Nothing here yet" }), h("p", null, "Garrett will add your sale or purchase soon. Questions? Call or text ", h("a", { href: "tel:+13214974898", text: "321-497-4898" }), ".")));
      kids.push(sidebar(null));
      main.replaceChildren(...kids); return;
    }

    if (data.deals.length > 1) {
      const tabs = h("div", { class: "toggle", role: "tablist", "aria-label": "Your transactions" });
      data.deals.forEach((d, i) => tabs.append(h("button", { type: "button", role: "tab", "aria-selected": String(i === active), id: "tab-" + d.id,
        onclick: () => { active = i; history.replaceState(null, "", (previewId ? "?preview=" + encodeURIComponent(previewId) : location.pathname) + "#" + d.id); render(); } },
        GS.sideTab(d.side), h("small", { text: d.title }))));
      kids.push(tabs);
    }

    const deal = data.deals[active];
    const steps = deal.steps || [];
    const cur = currentIndex(steps);
    const done = steps.filter((s) => s.state === "done").length;
    const pct = steps.length ? Math.round(done / steps.length * 100) : 0;

    const dates = [];
    const DL = GS.dateLabels(deal.side);
    if (deal.contract_date) dates.push([DL.contract, deal.contract_date]);
    if (deal.closing_date) dates.push([DL.closing, deal.closing_date]);
    const nextDated = steps.find((s) => s.state !== "done" && s.due_date && daysUntil(s.due_date) >= 0);
    if (nextDated) dates.push(["Next deadline: " + nextDated.title, nextDated.due_date]);

    const head = h("div", { class: "card", role: data.deals.length > 1 ? "tabpanel" : null, "aria-labelledby": data.deals.length > 1 ? "tab-" + deal.id : null },
      h("div", { class: "deal-head" }, h("div", null,
        h("span", { class: "side-badge " + deal.side, text: GS.sideLabel(deal.side) }),
        h("span", { class: "side-badge st-" + deal.status, style: "margin-left:6px", text: GS.statusLabel(deal.side, deal.status) }),
        h("h2", { text: deal.title }),
        dealMeta(deal))),
      h("div", { class: "progress" },
        h("div", { class: "progress-top" }, h("span", null, "Step ", h("strong", { text: String(Math.min(cur + 1, steps.length)) }), " of " + steps.length + ": " + (steps[cur] ? steps[cur].title : "")), h("span", { text: pct + "% complete" })),
        h("div", { class: "bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct), "aria-label": "Progress" }, h("span", { style: "width:" + pct + "%" }))),
      dates.length ? h("div", { class: "keydates" }, dates.map(([label, d]) => {
        const n = daysUntil(d);
        return h("div", { class: "kd" }, h("span", { text: label }), h("strong", { text: fmtDate(d) }), n >= 0 ? h("em", { text: relDays(n) }) : null);
      })) : null,
      deal.note ? h("div", { class: "note" }, h("b", { text: "Note from Garrett" }), deal.note) : null);

    const timeline = h("div", { class: "card" }, h("h2", { text: "Your step-by-step guide" }),
      h("ol", { class: "steps" }, steps.map((s, i) => stepItem(s, i, deal, cur))));

    kids.push(h("div", { class: "grid" }, h("div", null, head, timeline), sidebar(deal)));
    main.replaceChildren(...kids);
  }

  function dealMeta(deal) {
    const addr = GS.dealAddress(deal);
    const zurl = GS.zillowUrl(addr);
    const showAddr = addr && addr !== deal.title;
    const price = GS.money(deal.price);
    const bits = [];
    if (showAddr) bits.push(zurl ? h("a", { href: zurl, target: "_blank", rel: "noopener", text: addr }) : addr);
    if (price) bits.push(h("span", { class: "deal-price", text: price }));
    if (zurl && !showAddr) bits.push(h("a", { href: zurl, target: "_blank", rel: "noopener", text: "View on Zillow" }));
    const out = h("div", { class: "deal-meta" });
    bits.forEach((b, i) => { if (i) out.append(" · "); out.append(b); });
    return out;
  }

  function sidebar(deal) {
    const a = data.agent;
    const team = h("div", { class: "card" }, h("h2", { text: "Your team" }),
      contactCard({ role: "Your REALTOR®", name: a.name, company: "Blue Marlin Real Estate", phone: a.phone, email: a.email }, "/garrett-smith-circle.jpg"),
      deal ? (deal.contacts || []).map((c) => contactCard(c)) : null);
    const out = [team];
    if (deal) {
      const up = (deal.steps || []).filter((s) => s.state !== "done" && s.due_date).sort((x, y) => x.due_date.localeCompare(y.due_date)).slice(0, 6);
      if (deal.closing_date && !up.some((s) => s.due_date === deal.closing_date && /clos|move/i.test(s.title))) up.push({ title: GS.dateLabels(deal.side).event, due_date: deal.closing_date });
      if (up.length) out.push(h("div", { class: "card" }, h("h2", { text: "Upcoming dates" }),
        h("ul", { class: "upcoming-list" }, up.map((s) => h("li", null, h("span", { text: s.title }), h("time", { datetime: s.due_date, text: fmtDate(s.due_date) }))))));
    }
    const rental = deal && (deal.side === "tenant" || deal.side === "landlord");
    out.push(rental
      ? h("div", { class: "card warn-card" }, h("h3", { text: "Protect yourself from rental scams" }),
          h("p", { text: deal.side === "tenant"
            ? "Garrett and this portal will never ask you to wire money or pay with gift cards or payment apps. Before you pay an application fee, deposit or rent, confirm the payment details with Garrett by phone. Listings priced far below similar homes, or landlords who can't meet you or show the home, are common scams."
            : "Garrett and this portal will never ask you to wire money. Confirm any request to change where rent or a deposit is sent with Garrett by phone. Be wary of applicants who overpay and ask for a refund, or who want to rent without seeing the home." }))
      : h("div", { class: "card warn-card" }, h("h3", { text: "Protect yourself from wire fraud" }),
          h("p", { text: "Garrett and this portal will never send you wiring instructions. Before you wire any money, call the title company at a phone number you looked up yourself to confirm the instructions. Emails asking you to wire money or change wiring details are a common scam." })));
    out.push(h("p", { class: "foot", text: "Garrett Smith, REALTOR® · Blue Marlin Real Estate · Equal Housing Opportunity" }));
    return h("aside", null, out);
  }

  load();
})();
