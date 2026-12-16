/* Admin: add clients, send invite links, create buying, selling and rental transactions, edit steps, dates and contacts. */
(function () {
  const { h, api, fmtDate } = GS;
  const main = document.getElementById("main");
  const ROLES = ["Lender", "Loan officer", "Title company", "Closing agent", "Home inspector", "Insurance agent", "Appraiser", "Buyer's agent", "Listing agent", "Attorney", "Transaction coordinator", "Surveyor", "HOA contact"];

  document.getElementById("logout").addEventListener("click", async () => {
    try { await api("/api/logout", { method: "POST", body: {} }); } catch (e) {}
    location.href = "/";
  });

  async function boot() {
    try {
      const me = await api("/api/me");
      if (me.user.role !== "admin") { location.href = "/"; return; }
      document.getElementById("user-name").textContent = me.user.name;
    } catch (x) { location.href = "/"; return; }
    route();
  }
  window.addEventListener("hashchange", route);
  function route() {
    const m = location.hash.match(/^#deal\/(.+)$/);
    if (m) editDeal(decodeURIComponent(m[1])); else listClients();
  }

  function msg(text, ok) { return h("p", { class: "msg " + (ok ? "ok" : "err"), role: ok ? "status" : "alert", text }); }

  const GMAIL_ACCOUNT = "ggsmithrealestate@gmail.com";
  function inviteBox(link, name, email) {
    const input = h("input", { type: "text", readonly: true, value: link, "aria-label": "Invite link", onfocus: (e) => e.target.select() });
    const copied = h("span", { class: "hint" });
    const subject = encodeURIComponent("Your client portal with Garrett Smith");
    const body = encodeURIComponent("Hi " + name.split(" ")[0] + ",\n\nHere is your personal link to set up your client portal, where you can see each step of your transaction, your key dates and your team's contact info:\n\n" + link + "\n\nThe link works once and expires in 7 days.\n\nGarrett Smith, REALTOR®\nBlue Marlin Real Estate\n321-497-4898");
    return h("div", { class: "invite-box" },
      h("strong", { text: "Invite link for " + name }), " (works once, expires in 7 days)",
      input,
      h("div", { class: "actions" },
        h("button", { class: "btn small", type: "button", onclick: async () => { try { await navigator.clipboard.writeText(link); copied.textContent = "Copied"; } catch (e) { input.select(); copied.textContent = "Press Ctrl+C or Cmd+C to copy"; } } }, "Copy link"),
        h("a", { class: "btn small ghost", href: "sms:?&body=" + encodeURIComponent("Hi " + name.split(" ")[0] + ", here's your link to set up your client portal with me: " + link) }, "Text it"),
        h("a", { class: "btn small ghost", target: "_blank", rel: "noopener",
          href: "https://mail.google.com/mail/?authuser=" + encodeURIComponent(GMAIL_ACCOUNT) + "&view=cm&fs=1&to=" + encodeURIComponent(email || "") + "&su=" + subject + "&body=" + body }, "Email it with Gmail"),
        copied));
  }

  // ------------------------------------------------------------ client list
  async function listClients() {
    main.replaceChildren(h("p", { text: "Loading..." }));
    let data;
    try { data = await api("/api/admin/clients"); } catch (x) { main.replaceChildren(msg(x.message)); return; }

    const err = h("div");
    const name = h("input", { type: "text", required: true, autocomplete: "off" });
    const email = h("input", { type: "email", required: true, autocomplete: "off" });
    const phone = h("input", { type: "tel", autocomplete: "off" });
    const addOut = h("div");
    const add = h("form", { class: "card", novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); err.replaceChildren();
      try {
        const r = await api("/api/admin/clients", { method: "POST", body: { name: name.value, email: email.value, phone: phone.value } });
        const n = name.value, em = email.value;
        name.value = email.value = phone.value = "";
        await listClients();
        const box = document.getElementById("c-" + r.id);
        if (box) { box.append(inviteBox(r.invite, n, em)); box.scrollIntoView({ block: "center" }); }
      } catch (x) { err.replaceChildren(msg(x.message)); }
    } },
      h("h2", { text: "Add a client" }), err,
      h("div", { class: "row" },
        h("label", { class: "field" }, h("span", { text: "Full name" }), name),
        h("label", { class: "field" }, h("span", { text: "Email" }), email),
        h("label", { class: "field" }, h("span", { text: "Phone (optional)" }), phone)),
      h("button", { class: "btn", type: "submit" }, "Add client and create invite link"), addOut);

    const list = h("ul", { class: "clients" });
    if (!data.clients.length) list.append(h("li", { class: "hint", text: "No clients yet. Add your first one above." }));
    for (const c of data.clients) list.append(clientRow(c));

    main.replaceChildren(
      h("div", { class: "admin-top" }, h("h1", { text: "Your clients" }), h("a", { class: "btn ghost small", href: "https://garrettsmithhomes.com/", text: "View website" })),
      add, h("h2", { style: "margin:26px 0 12px", text: "Clients (" + data.clients.length + ")" }), list);
  }

  function clientRow(c) {
    const box = h("li", { class: "client", id: "c-" + c.id });
    const out = h("div");
    const status = c.active ? h("span", { class: "status on", text: "Active" }) : h("span", { class: "status inv", text: "Invite sent" });
    box.append(
      h("div", { class: "client-head" },
        h("div", null, h("span", { class: "client-name", text: c.name }), status,
          h("div", { class: "client-sub", text: [c.email, c.phone, c.last_login ? "Last sign-in " + new Date(c.last_login).toLocaleDateString() : ""].filter(Boolean).join(" · ") })),
        h("div", { class: "actions" },
          h("button", { class: "btn small", type: "button", onclick: () => newDeal(c.id, "buyer") }, "+ Buying"),
          h("button", { class: "btn small", type: "button", onclick: () => newDeal(c.id, "seller") }, "+ Selling"),
          h("button", { class: "btn small", type: "button", onclick: () => out.replaceChildren(h("div", { class: "invite-box" },
            h("strong", { text: "New rental for " + c.name + ": which side is your client on?" }),
            h("div", { class: "actions", style: "margin-top:8px" },
              h("button", { class: "btn small", type: "button", onclick: () => newDeal(c.id, "landlord") }, "Landlord (renting a home out)"),
              h("button", { class: "btn small", type: "button", onclick: () => newDeal(c.id, "tenant") }, "Tenant (looking to rent)"),
              h("button", { class: "btn small ghost", type: "button", onclick: () => out.replaceChildren() }, "Cancel")))) }, "+ Rental"),
          h("a", { class: "btn small ghost", href: "/?preview=" + encodeURIComponent(c.id) }, "View as client"),
          h("button", { class: "btn small ghost", type: "button", onclick: async () => {
            const reset = c.active && confirm("Reset " + c.name + "'s password? Their current password will stop working and the new link lets them choose a new one.\n\nPress Cancel to just make a fresh link without resetting.");
            try { const r = await api("/api/admin/clients/" + c.id + "/invite", { method: "POST", body: { reset } }); out.replaceChildren(inviteBox(r.invite, c.name, c.email)); } catch (x) { out.replaceChildren(msg(x.message)); }
          } }, c.active ? "New sign-in link" : "New invite link"),
          h("button", { class: "btn small ghost", type: "button", onclick: () => editClient(c, out) }, "Edit"),
          h("button", { class: "btn small danger", type: "button", onclick: async () => {
            if (!confirm("Delete " + c.name + " and all of their transactions from the portal? This can't be undone.")) return;
            try { await api("/api/admin/clients/" + c.id, { method: "DELETE" }); listClients(); } catch (x) { out.replaceChildren(msg(x.message)); }
          } }, "Delete"))));
    for (const d of c.deals) {
      box.append(h("div", { class: "deal-row" },
        h("div", null,
          h("span", { class: "side-badge " + d.side, text: GS.sideLabel(d.side) }), " ",
          h("span", { class: "t", text: d.title }),
          h("span", { class: "side-badge st-" + d.status, style: "margin-left:6px", text: GS.statusLabel(d.side, d.status) }),
          h("div", { class: "s", text: [!GS.isDone(d.status) && d.current_step ? "Now: " + d.current_step : "", d.closing_date ? GS.dateLabels(d.side).event + " " + fmtDate(d.closing_date) : ""].filter(Boolean).join(" · ") })),
        h("a", { class: "btn small", href: "#deal/" + encodeURIComponent(d.id) }, "Update")));
    }
    if (!c.deals.length) box.append(h("p", { class: "hint", text: "No transactions yet. Add a buying or selling transaction. A client can have both." }));
    box.append(out);
    return box;
  }

  function editClient(c, out) {
    const name = h("input", { type: "text", value: c.name }), email = h("input", { type: "email", value: c.email }), phone = h("input", { type: "tel", value: c.phone || "" });
    const err = h("div");
    out.replaceChildren(h("form", { class: "invite-box", onsubmit: async (e) => {
      e.preventDefault();
      try { await api("/api/admin/clients/" + c.id, { method: "PUT", body: { name: name.value, email: email.value, phone: phone.value } }); listClients(); } catch (x) { err.replaceChildren(msg(x.message)); }
    } }, err, h("div", { class: "row" },
      h("label", { class: "field" }, h("span", { text: "Name" }), name),
      h("label", { class: "field" }, h("span", { text: "Email" }), email),
      h("label", { class: "field" }, h("span", { text: "Phone" }), phone)),
      h("button", { class: "btn small", type: "submit" }, "Save")));
  }

  async function newDeal(userId, side) {
    const ask = {
      buyer: ["Name this purchase (for example: Home search, or the address once under contract):", "Home search"],
      seller: ["Address of the home being sold:", ""],
      landlord: ["Address of the rental property:", ""],
      tenant: ["Name this rental (for example: Rental search, or the address once approved):", "Rental search"],
    }[side];
    const title = prompt(ask[0], ask[1]);
    if (title === null) return;
    try {
      const r = await api("/api/admin/deals", { method: "POST", body: { user_id: userId, side, title } });
      location.hash = "#deal/" + encodeURIComponent(r.id);
    } catch (x) { alert(x.message); }
  }

  // ------------------------------------------------------------ deal editor
  async function editDeal(id) {
    main.replaceChildren(h("p", { text: "Loading..." }));
    let deal;
    try { deal = (await api("/api/admin/deals/" + encodeURIComponent(id))).deal; } catch (x) { main.replaceChildren(msg(x.message)); return; }
    let steps = deal.steps.map((s) => ({ ...s }));
    let contacts = deal.contacts.map((c) => ({ ...c }));
    const f = {};
    const inp = (k, type, extra) => (f[k] = h("input", Object.assign({ type: type || "text", value: deal[k] || "" }, extra || {})));
    f.side = h("select", null,
      h("optgroup", { label: "Sale" }, ["buyer", "seller"].map((v) => h("option", { value: v, text: GS.sideLabel(v), selected: deal.side === v }))),
      h("optgroup", { label: "Rental" }, ["landlord", "tenant"].map((v) => h("option", { value: v, text: GS.sideLabel(v), selected: deal.side === v }))));
    f.status = h("select");
    function fillStatus(side, current) {
      const list = GS.STATUSES[side];
      let pick = current;
      const MAP = {
        buyer: { active: "search", prep: "search", applied: "search", lease_pending: "under_contract", leased: "closed" },
        seller: { search: "prep", applied: "active", lease_pending: "under_contract", leased: "closed" },
        landlord: { search: "prep", applied: "active", under_contract: "lease_pending", closed: "leased" },
        tenant: { prep: "search", active: "search", under_contract: "lease_pending", closed: "leased" },
      };
      if (!list.some(([v]) => v === pick)) pick = MAP[side][pick] || list[0][0];
      f.status.replaceChildren(...list.map(([v, label]) => h("option", { value: v, text: label, selected: v === pick })));
    }
    fillStatus(deal.side, deal.status);
    const lblContract = h("span"), lblClosing = h("span");
    function fillDateLabels(side) {
      const L = GS.dateLabels(side);
      lblContract.textContent = GS.isRental(side) ? L.contract : "Contract (effective) date";
      lblClosing.textContent = L.closing;
    }
    fillDateLabels(deal.side);
    f.side.addEventListener("change", () => { fillStatus(f.side.value, f.status.value); fillDateLabels(f.side.value); });
    f.fub = h("input", { type: "text", inputmode: "numeric", placeholder: "Deal number", value: deal.fub_deal_id || "", autocomplete: "off" });
    f.fub.addEventListener("input", () => { f.fub.value = f.fub.value.replace(/\D/g, "").slice(0, 10); });
    const fubNote = deal.fub_synced_at
      ? "Last update from Follow Up Boss: " + (deal.fub_stage || "stage change") + ", " + new Date(deal.fub_synced_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
      : deal.fub_deal_id ? "Linked. The next stage change in Follow Up Boss will update this transaction." : "Not linked yet.";
    f.notify = h("input", { type: "checkbox", checked: deal.notify_client !== 0 });
    f.note = h("textarea", { placeholder: "Optional message shown at the top of the client's page" });
    f.note.value = deal.note || "";
    const stepsBox = h("div");
    const contactsBox = h("div");
    const status = h("span");
    let dirty = false;
    const markDirty = () => { dirty = true; status.replaceChildren(h("span", { class: "hint", text: "Unsaved changes" })); };

    function drawSteps() {
      stepsBox.replaceChildren(...steps.map((s, i) => {
        const title = h("input", { type: "text", value: s.title, "aria-label": "Step title", oninput: (e) => { s.title = e.target.value; markDirty(); } });
        const due = h("input", { type: "date", value: s.due_date || "", "aria-label": "Due date", oninput: (e) => { s.due_date = e.target.value; markDirty(); } });
        const st = h("select", { "aria-label": "Status", onchange: (e) => { setState(i, e.target.value); } },
          ["upcoming", "current", "done"].map((v) => h("option", { value: v, text: v === "upcoming" ? "Upcoming" : v === "current" ? "We are here" : "Done", selected: s.state === v })));
        const detail = h("textarea", { placeholder: "What happens in this step (the client sees this)", oninput: (e) => { s.detail = e.target.value; markDirty(); } }); detail.value = s.detail || "";
        const todo = h("textarea", { placeholder: "Client to-do (optional)", oninput: (e) => { s.client_todo = e.target.value; markDirty(); } }); todo.value = s.client_todo || "";
        return h("div", { class: "step-edit " + s.state },
          h("div", { class: "step-edit-top" }, h("span", { class: "step-num", text: String(i + 1) }), title, due, st,
            h("div", { class: "mini" },
              h("button", { type: "button", title: "Move up", "aria-label": "Move up", onclick: () => move(i, -1) }, "↑"),
              h("button", { type: "button", title: "Move down", "aria-label": "Move down", onclick: () => move(i, 1) }, "↓"),
              h("button", { type: "button", title: "Remove step", "aria-label": "Remove step", onclick: () => { if (confirm("Remove the step \"" + s.title + "\"?")) { steps.splice(i, 1); markDirty(); drawSteps(); } } }, "×"))),
          detail, todo);
      }));
    }
    function setState(i, v) {
      steps[i].state = v;
      if (v === "current") steps.forEach((s, j) => { if (j !== i && s.state === "current") s.state = j < i ? "done" : "upcoming"; if (j < i) s.state = "done"; });
      markDirty(); drawSteps();
    }
    function move(i, d) { const j = i + d; if (j < 0 || j >= steps.length) return; [steps[i], steps[j]] = [steps[j], steps[i]]; markDirty(); drawSteps(); }
    function advance() {
      const c = steps.findIndex((s) => s.state === "current");
      const next = c >= 0 ? c + 1 : steps.findIndex((s) => s.state !== "done");
      if (c >= 0) steps[c].state = "done";
      if (next >= 0 && next < steps.length) steps[next].state = "current";
      markDirty(); drawSteps();
    }

    function drawContacts() {
      contactsBox.replaceChildren(...contacts.map((c, i) => {
        const field = (k, ph, type) => h("input", { type: type || "text", placeholder: ph, value: c[k] || "", "aria-label": ph, list: k === "role" ? "roles" : null, oninput: (e) => { c[k] = e.target.value; markDirty(); } });
        return h("div", { class: "contact-edit" }, field("role", "Role"), field("name", "Name"), field("company", "Company"), field("phone", "Phone", "tel"), field("email", "Email", "email"),
          h("div", { class: "mini" }, h("button", { type: "button", "aria-label": "Remove contact", title: "Remove", onclick: () => { contacts.splice(i, 1); markDirty(); drawContacts(); } }, "×")));
      }));
    }

    async function save() {
      const body = { title: f.title.value, side: f.side.value, status: f.status.value, property_address: f.property_address.value, price: GS.money(f.price.value),
        contract_date: f.contract_date.value, closing_date: f.closing_date.value, note: f.note.value, fub_deal_id: f.fub.value, notify_client: f.notify.checked, steps, contacts };
      status.replaceChildren(h("span", { class: "hint", text: "Saving..." }));
      try {
        await api("/api/admin/deals/" + encodeURIComponent(deal.id), { method: "PUT", body });
        dirty = false; status.replaceChildren(msg("Saved. Your client sees the update right away.", true));
      } catch (x) { status.replaceChildren(msg(x.message)); }
    }

    window.onbeforeunload = () => (dirty ? true : undefined);
    drawSteps(); drawContacts();
    [inp("title"), inp("property_address"), inp("price", "text", { inputmode: "numeric", placeholder: "$0", autocomplete: "off" }), inp("contract_date", "date"), inp("closing_date", "date")].forEach((el) => el.addEventListener("input", markDirty));
    f.price.value = GS.money(f.price.value);
    f.price.addEventListener("input", () => {
      // Keep the cursor in place relative to the digits while reformatting.
      const el = f.price, pos = el.selectionStart, digitsBefore = el.value.slice(0, pos).replace(/\D/g, "").length;
      el.value = GS.money(el.value);
      let i = 0, seen = 0;
      while (i < el.value.length && seen < digitsBefore) { if (/\d/.test(el.value[i])) seen++; i++; }
      if (!digitsBefore) i = el.value ? 1 : 0;
      el.setSelectionRange(i, i);
    });
    const zLink = h("a", { class: "hint", target: "_blank", rel: "noopener", text: "Open on Zillow" });
    const syncZillow = () => { const u = GS.zillowUrl(f.property_address.value || (f.side.value === "seller" || f.side.value === "landlord" ? f.title.value : "")); zLink.hidden = !u; if (u) zLink.href = u; };
    [f.property_address, f.title, f.side].forEach((el) => el.addEventListener("input", syncZillow));
    syncZillow();
    [f.side, f.status, f.note, f.fub].forEach((el) => el.addEventListener("input", markDirty));
    f.notify.addEventListener("change", markDirty);

    main.replaceChildren(
      h("div", { class: "admin-top" }, h("div", null, h("a", { href: "#", text: "← All clients", onclick: (e) => { if (dirty && !confirm("Leave without saving?")) { e.preventDefault(); return; } dirty = false; } }), h("h1", { text: "Update transaction" })),
        h("div", { class: "actions" },
          h("a", { class: "btn small ghost", href: "/?preview=" + encodeURIComponent(deal.user_id) + "#" + deal.id }, "View as client"),
          h("button", { class: "btn small danger", type: "button", onclick: async () => {
            if (!confirm("Delete this transaction and all of its steps and contacts? This can't be undone.")) return;
            try { await api("/api/admin/deals/" + encodeURIComponent(deal.id), { method: "DELETE" }); dirty = false; location.hash = ""; } catch (x) { alert(x.message); }
          } }, "Delete transaction"))),
      h("div", { class: "card editor" }, h("h2", { text: "Details" }),
        h("div", { class: "row" },
          h("label", { class: "field" }, h("span", { text: "Title the client sees" }), f.title),
          h("label", { class: "field" }, h("span", { text: "Type" }), f.side),
          h("label", { class: "field" }, h("span", { text: "Status" }), f.status)),
        h("div", { class: "row" },
          h("div", { class: "field" }, h("label", null, h("span", { text: "Property address" }), f.property_address), zLink),
          h("label", { class: "field" }, h("span", { text: "Price" }), f.price),
          h("label", { class: "field" }, lblContract, f.contract_date),
          h("label", { class: "field" }, lblClosing, f.closing_date)),
        h("label", { class: "field" }, h("span", { text: "Note to client" }), f.note),
        h("div", { class: "fub-link" },
          h("label", { class: "field" }, h("span", { text: "Follow Up Boss deal number" }), f.fub),
          h("p", { class: "hint" }, "Link this transaction to its deal in Follow Up Boss (the number at the end of the deal's web address). When the deal changes stage, the client's status, progress, key dates and price update here automatically. ", h("strong", { text: fubNote }),
            h("label", { class: "check" }, f.notify, " Email the client from my Gmail when Follow Up Boss moves this deal to a new step")))),
      h("div", { class: "card editor" },
        h("div", { class: "admin-top", style: "margin-bottom:10px" }, h("h2", { style: "margin:0", text: "Steps" }),
          h("div", { class: "actions" },
            h("button", { class: "btn small", type: "button", onclick: advance }, "Complete current step and move to next"),
            h("button", { class: "btn small ghost", type: "button", onclick: () => { steps.push({ title: "New step", detail: "", client_todo: "", due_date: "", state: "upcoming" }); markDirty(); drawSteps(); } }, "+ Add step"))),
        h("p", { class: "hint", text: "Set each step to Done, We are here or Upcoming. Dates show as deadlines on the client's page and can be added to their calendar." }),
        stepsBox),
      h("div", { class: "card editor" }, h("h2", { text: "Contacts for this transaction" }),
        h("p", { class: "hint", text: "You always appear first. Add the lender, title company, inspector and anyone else the client should be able to reach." }),
        contactsBox,
        h("datalist", { id: "roles" }, ROLES.map((r) => h("option", { value: r }))),
        h("button", { class: "btn small ghost", type: "button", onclick: () => { contacts.push({ role: "", name: "", company: "", phone: "", email: "" }); markDirty(); drawContacts(); } }, "+ Add contact")),
      h("div", { class: "savebar" }, h("button", { class: "btn", type: "button", onclick: save }, "Save changes"), status));
  }

  boot();
})();
