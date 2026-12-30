// Garrett Smith client portal: API on Cloudflare Workers with a D1 database.
// Static pages (login, dashboard, admin) are served from ./public by the assets binding.
import { TEMPLATES } from "./templates.js";
import { applyFubDeal } from "./fubsync.js";

const SESSION_COOKIE = "gs_session";
const SESSION_DAYS = 30;
const INVITE_DAYS = 7;
const PBKDF2_ITERATIONS = 100000;
const enc = new TextEncoder();

// ---------------------------------------------------------------- helpers
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
const fail = (status, error) => json({ error }, status);

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const newId = () => randomToken(12);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (text) => hex(await crypto.subtle.digest("SHA-256", enc.encode(text)));

async function hashPassword(password, saltHex) {
  const salt = saltHex ? Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16))) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS }, key, 256);
  return { hash: hex(bits), salt: hex(salt) };
}
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const clean = (v, max = 200) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const cleanText = (v, max = 2000) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim().slice(0, max) : "");
const cleanEmail = (v) => {
  const e = clean(v, 160).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : "";
};
const cleanMoney = (v) => {
  const digits = String(v == null ? "" : v).split(".")[0].replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 12);
  return digits ? "$" + Number(digits).toLocaleString("en-US") : "";
};
const cleanDate = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const now = () => Date.now();

// Transaction statuses, in order, for each side.
const STATUSES = {
  seller: ["prep", "active", "under_contract", "closed"],
  buyer: ["search", "under_contract", "closed"],
  landlord: ["prep", "active", "lease_pending", "leased"],
  tenant: ["search", "applied", "lease_pending", "leased"],
};
const SIDES = Object.keys(STATUSES);
const cleanSide = (v) => (SIDES.includes(v) ? v : "buyer");
function normalizeStatus(side, status) {
  if (STATUSES[side].includes(status)) return status;
  const MAP = {
    buyer: { active: "search", prep: "search", applied: "search", lease_pending: "under_contract", leased: "closed" },
    seller: { search: "prep", applied: "active", lease_pending: "under_contract", leased: "closed" },
    landlord: { search: "prep", applied: "active", under_contract: "lease_pending", closed: "leased" },
    tenant: { prep: "search", active: "search", under_contract: "lease_pending", closed: "leased" },
  };
  if (MAP[side][status]) return MAP[side][status];
  return STATUSES[side][0];
}

function cookie(token, maxAgeSec) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSec}`;
}
function readCookie(req, name) {
  const m = (req.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? m[1] : "";
}

// ---------------------------------------------------------------- auth
async function currentUser(req, env) {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  const row = await env.DB.prepare(
    "SELECT u.id, u.email, u.name, u.phone, u.role, s.expires FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?"
  ).bind(await sha256(token)).first();
  if (!row || row.expires < now()) return null;
  return row;
}

async function rateLimited(env, key, limit, windowMs) {
  const t = now();
  const row = await env.DB.prepare("SELECT count, window_start FROM rate_limits WHERE key = ?").bind(key).first();
  if (!row || t - row.window_start > windowMs) {
    await env.DB.prepare("INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start").bind(key, t).run();
    return false;
  }
  if (row.count >= limit) return true;
  await env.DB.prepare("UPDATE rate_limits SET count = count + 1 WHERE key = ?").bind(key).run();
  return false;
}

async function startSession(env, userId) {
  const token = randomToken(32);
  const expires = now() + SESSION_DAYS * 86400000;
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires, created_at) VALUES (?, ?, ?, ?)").bind(await sha256(token), userId, expires, now()).run();
  await env.DB.prepare("DELETE FROM sessions WHERE expires < ?").bind(now()).run();
  return cookie(token, SESSION_DAYS * 86400);
}

async function newInvite(env, userId, origin) {
  const token = randomToken(32);
  await env.DB.prepare("UPDATE users SET invite_hash = ?, invite_expires = ? WHERE id = ?").bind(await sha256(token), now() + INVITE_DAYS * 86400000, userId).run();
  return `${origin}/welcome#${token}`;
}

// ---------------------------------------------------------------- data
async function dealsFor(env, userId) {
  const deals = (await env.DB.prepare("SELECT * FROM deals WHERE user_id = ? ORDER BY status IN ('closed', 'leased'), CASE side WHEN 'seller' THEN 0 WHEN 'buyer' THEN 1 WHEN 'landlord' THEN 2 ELSE 3 END, created_at").bind(userId).all()).results;
  for (const d of deals) {
    d.steps = (await env.DB.prepare("SELECT id, pos, title, detail, client_todo, due_date, state FROM steps WHERE deal_id = ? ORDER BY pos").bind(d.id).all()).results;
    d.contacts = (await env.DB.prepare("SELECT id, pos, role, name, company, phone, email FROM contacts WHERE deal_id = ? ORDER BY pos").bind(d.id).all()).results;
    delete d.user_id; delete d.fub_deal_id; delete d.fub_stage; delete d.fub_synced_at; delete d.notify_client;
  }
  return deals;
}

function agentInfo(env) {
  return {
    name: env.AGENT_NAME || "Garrett Smith",
    title: "REALTOR®, Blue Marlin Real Estate",
    phone: env.AGENT_PHONE || "321-497-4898",
    email: env.AGENT_EMAIL || "ggsmithrealestate@gmail.com",
  };
}

// ---------------------------------------------------------------- routes
async function api(req, env, url) {
  const path = url.pathname;
  const method = req.method;

  // Follow Up Boss deal updates, sent by Zapier with a private key (not from a browser).
  if (path === "/api/hooks/fub-deal" && method === "POST") {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'fub_hook_key'").first();
    const given = req.headers.get("X-Portal-Key") || "";
    if (!row || !safeEqual(await sha256(given), await sha256(row.value))) return fail(401, "Bad key");
    const payload = await req.json().catch(() => null);
    if (!payload || !payload.deal) return fail(400, "Missing deal");
    return json(await applyFubDeal(env, payload, { clean, cleanMoney, newId, now }));
  }

  // Requests that change data must come from this site (blocks cross-site form posts).
  if (method !== "GET") {
    const origin = req.headers.get("Origin");
    if (!origin || origin !== url.origin) return fail(403, "Bad origin");
    if (!(req.headers.get("Content-Type") || "").includes("application/json")) return fail(415, "JSON required");
  }
  const body = method === "GET" || method === "DELETE" ? {} : await req.json().catch(() => ({}));
  const ip = req.headers.get("CF-Connecting-IP") || "unknown";

  // --- public
  if (path === "/api/login" && method === "POST") {
    const email = cleanEmail(body.email);
    const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
    if (await rateLimited(env, `login:${ip}`, 20, 15 * 60000) || (email && await rateLimited(env, `login:${email}`, 8, 15 * 60000))) {
      return fail(429, "Too many attempts. Please wait 15 minutes and try again.");
    }
    const user = email && await env.DB.prepare("SELECT id, pw_hash, pw_salt FROM users WHERE email = ?").bind(email).first();
    if (!user || !user.pw_hash) {
      await hashPassword(password || "x"); // keep timing similar
      return fail(401, "That email and password don't match. If you haven't set up your account yet, use the invite link Garrett sent you.");
    }
    const { hash } = await hashPassword(password, user.pw_salt);
    if (!safeEqual(hash, user.pw_hash)) return fail(401, "That email and password don't match.");
    await env.DB.prepare("UPDATE users SET last_login = ? WHERE id = ?").bind(now(), user.id).run();
    return json({ ok: true }, 200, { "Set-Cookie": await startSession(env, user.id) });
  }

  if (path === "/api/logout" && method === "POST") {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
    return json({ ok: true }, 200, { "Set-Cookie": cookie("", 0) });
  }

  if (path === "/api/invite" && method === "POST") {
    if (await rateLimited(env, `invite:${ip}`, 20, 15 * 60000)) return fail(429, "Too many attempts. Please wait a few minutes.");
    const token = clean(body.token, 100);
    const user = token && await env.DB.prepare("SELECT id, name, email, invite_expires FROM users WHERE invite_hash = ?").bind(await sha256(token)).first();
    if (!user || user.invite_expires < now()) return fail(400, "This invite link has expired or was already used. Ask Garrett for a new one.");
    if (!body.password) return json({ name: user.name, email: user.email });
    const password = typeof body.password === "string" ? body.password : "";
    if (password.length < 10 || password.length > 200) return fail(400, "Please choose a password with at least 10 characters.");
    const { hash, salt } = await hashPassword(password);
    await env.DB.prepare("UPDATE users SET pw_hash = ?, pw_salt = ?, invite_hash = NULL, invite_expires = NULL, last_login = ? WHERE id = ?").bind(hash, salt, now(), user.id).run();
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id).run();
    return json({ ok: true }, 200, { "Set-Cookie": await startSession(env, user.id) });
  }

  // --- signed in
  const me = await currentUser(req, env);
  if (!me) return fail(401, "Please sign in.");

  if (path === "/api/me" && method === "GET") {
    return json({ user: { name: me.name, email: me.email, role: me.role }, agent: agentInfo(env), deals: await dealsFor(env, me.id) });
  }

  if (path === "/api/password" && method === "POST") {
    const row = await env.DB.prepare("SELECT pw_hash, pw_salt FROM users WHERE id = ?").bind(me.id).first();
    const { hash } = await hashPassword(String(body.current || ""), row.pw_salt);
    if (!safeEqual(hash, row.pw_hash)) return fail(400, "Your current password is not right.");
    const next = typeof body.next === "string" ? body.next : "";
    if (next.length < 10 || next.length > 200) return fail(400, "Please choose a password with at least 10 characters.");
    const n = await hashPassword(next);
    await env.DB.prepare("UPDATE users SET pw_hash = ?, pw_salt = ? WHERE id = ?").bind(n.hash, n.salt, me.id).run();
    return json({ ok: true });
  }

  // --- admin only
  if (!path.startsWith("/api/admin/")) return fail(404, "Not found");
  if (me.role !== "admin") return fail(403, "Not allowed");
  const parts = path.split("/").slice(3); // e.g. ["clients", "<id>", "invite"]

  if (parts[0] === "clients" && parts.length === 1 && method === "GET") {
    const users = (await env.DB.prepare("SELECT id, name, email, phone, role, pw_hash IS NOT NULL AS active, invite_expires, last_login, created_at FROM users WHERE role = 'client' ORDER BY name").all()).results;
    const deals = (await env.DB.prepare("SELECT d.id, d.user_id, d.side, d.title, d.status, d.closing_date, d.updated_at, (SELECT title FROM steps WHERE deal_id = d.id AND state = 'current' ORDER BY pos LIMIT 1) AS current_step FROM deals d").all()).results;
    for (const u of users) u.deals = deals.filter((d) => d.user_id === u.id);
    return json({ clients: users });
  }

  if (parts[0] === "clients" && parts.length === 1 && method === "POST") {
    const name = clean(body.name, 100), email = cleanEmail(body.email), phone = clean(body.phone, 30);
    if (!name || !email) return fail(400, "Name and a valid email are required.");
    if (await env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(email).first()) return fail(409, "A client with that email already exists.");
    const id = newId();
    await env.DB.prepare("INSERT INTO users (id, email, name, phone, role, created_at) VALUES (?, ?, ?, ?, 'client', ?)").bind(id, email, name, phone, now()).run();
    return json({ id, invite: await newInvite(env, id, url.origin) });
  }

  if (parts[0] === "clients" && parts[1]) {
    const target = await env.DB.prepare("SELECT id, name, email, phone, role FROM users WHERE id = ?").bind(parts[1]).first();
    if (!target) return fail(404, "Client not found");
    if (parts[2] === "invite" && method === "POST") {
      if (target.role === "admin" && target.id !== me.id) return fail(400, "Not allowed");
      await env.DB.prepare("UPDATE users SET pw_hash = NULL, pw_salt = NULL WHERE id = ? AND ? = 1").bind(target.id, body.reset ? 1 : 0).run();
      if (body.reset) await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(target.id).run();
      return json({ invite: await newInvite(env, target.id, url.origin) });
    }
    if (parts[2] === "view" && method === "GET") {
      return json({ user: { name: target.name, email: target.email, role: "client" }, agent: agentInfo(env), deals: await dealsFor(env, target.id), preview: true });
    }
    if (!parts[2] && method === "PUT") {
      const name = clean(body.name, 100), email = cleanEmail(body.email), phone = clean(body.phone, 30);
      if (!name || !email) return fail(400, "Name and a valid email are required.");
      const clash = await env.DB.prepare("SELECT 1 FROM users WHERE email = ? AND id != ?").bind(email, target.id).first();
      if (clash) return fail(409, "Another client already uses that email.");
      await env.DB.prepare("UPDATE users SET name = ?, email = ?, phone = ? WHERE id = ?").bind(name, email, phone, target.id).run();
      return json({ ok: true });
    }
    if (!parts[2] && method === "DELETE") {
      if (target.role === "admin") return fail(400, "The admin account can't be deleted here.");
      const dealIds = (await env.DB.prepare("SELECT id FROM deals WHERE user_id = ?").bind(target.id).all()).results.map((r) => r.id);
      const stmts = [];
      for (const d of dealIds) {
        stmts.push(env.DB.prepare("DELETE FROM steps WHERE deal_id = ?").bind(d), env.DB.prepare("DELETE FROM contacts WHERE deal_id = ?").bind(d));
      }
      stmts.push(env.DB.prepare("DELETE FROM deals WHERE user_id = ?").bind(target.id), env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(target.id), env.DB.prepare("DELETE FROM users WHERE id = ?").bind(target.id));
      await env.DB.batch(stmts);
      return json({ ok: true });
    }
  }

  if (parts[0] === "deals" && parts.length === 1 && method === "POST") {
    const side = cleanSide(body.side);
    const user = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'client'").bind(clean(body.user_id, 40)).first();
    if (!user) return fail(400, "Pick a client first.");
    const id = newId();
    const title = clean(body.title, 160) || ({ buyer: "Home search", seller: "Selling your home", tenant: "Rental search", landlord: "Your rental property" })[side];
    const stmts = [env.DB.prepare("INSERT INTO deals (id, user_id, side, title, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, user.id, side, title, STATUSES[side][0], now(), now())];
    TEMPLATES[side].forEach(([t, detail, todo], i) => {
      stmts.push(env.DB.prepare("INSERT INTO steps (id, deal_id, pos, title, detail, client_todo, due_date, state) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)").bind(newId(), id, i, t, detail, todo, i === 0 ? "current" : "upcoming"));
    });
    await env.DB.batch(stmts);
    return json({ id });
  }

  if (parts[0] === "deals" && parts[1]) {
    const deal = await env.DB.prepare("SELECT * FROM deals WHERE id = ?").bind(parts[1]).first();
    if (!deal) return fail(404, "Deal not found");
    if (!parts[2] && method === "GET") {
      deal.steps = (await env.DB.prepare("SELECT * FROM steps WHERE deal_id = ? ORDER BY pos").bind(deal.id).all()).results;
      deal.contacts = (await env.DB.prepare("SELECT * FROM contacts WHERE deal_id = ? ORDER BY pos").bind(deal.id).all()).results;
      return json({ deal });
    }
    if (!parts[2] && method === "PUT") {
      // Full save of the deal: details, steps and contacts in one batch.
      const side = cleanSide(body.side);
      const status = normalizeStatus(side, clean(body.status, 20));
      const fubRaw = String(body.fub_deal_id == null ? "" : body.fub_deal_id).replace(/\D/g, "").slice(0, 10);
      const fubId = fubRaw ? Number(fubRaw) : null;
      if (fubId) {
        const taken = await env.DB.prepare("SELECT id FROM deals WHERE fub_deal_id = ? AND id != ?").bind(fubId, deal.id).first();
        if (taken) return fail(409, "That Follow Up Boss deal is already linked to another portal transaction.");
      }
      const stmts = [env.DB.prepare(
        "UPDATE deals SET title = ?, side = ?, status = ?, property_address = ?, price = ?, contract_date = ?, closing_date = ?, note = ?, fub_deal_id = ?, notify_client = ?, updated_at = ? WHERE id = ?"
      ).bind(clean(body.title, 160) || deal.title, side, status, clean(body.property_address, 200), cleanMoney(body.price),
        cleanDate(body.contract_date), cleanDate(body.closing_date), cleanText(body.note, 2000), fubId, body.notify_client === false ? 0 : 1, now(), deal.id)];
      stmts.push(env.DB.prepare("DELETE FROM steps WHERE deal_id = ?").bind(deal.id));
      const steps = Array.isArray(body.steps) ? body.steps.slice(0, 60) : [];
      steps.forEach((s, i) => {
        const state = ["done", "current", "upcoming"].includes(s.state) ? s.state : "upcoming";
        const title = clean(s.title, 120);
        if (!title) return;
        stmts.push(env.DB.prepare("INSERT INTO steps (id, deal_id, pos, title, detail, client_todo, due_date, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(newId(), deal.id, i, title, cleanText(s.detail, 1500), cleanText(s.client_todo, 800), cleanDate(s.due_date), state));
      });
      stmts.push(env.DB.prepare("DELETE FROM contacts WHERE deal_id = ?").bind(deal.id));
      const contacts = Array.isArray(body.contacts) ? body.contacts.slice(0, 30) : [];
      contacts.forEach((c, i) => {
        const name = clean(c.name, 100), role = clean(c.role, 60);
        if (!name && !clean(c.company, 120)) return;
        stmts.push(env.DB.prepare("INSERT INTO contacts (id, deal_id, pos, role, name, company, phone, email) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(newId(), deal.id, i, role, name, clean(c.company, 120), clean(c.phone, 30), cleanEmail(c.email)));
      });
      await env.DB.batch(stmts);
      return json({ ok: true });
    }
    if (!parts[2] && method === "DELETE") {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM steps WHERE deal_id = ?").bind(deal.id),
        env.DB.prepare("DELETE FROM contacts WHERE deal_id = ?").bind(deal.id),
        env.DB.prepare("DELETE FROM deals WHERE id = ?").bind(deal.id),
      ]);
      return json({ ok: true });
    }
  }

  return fail(404, "Not found");
}

// ---------------------------------------------------------------- mortgage rates (public, for garrettsmithhomes.com)
// Daily national averages of locked 30-year fixed rates from the Optimal Blue Mortgage Market Indices,
// published on FRED (Federal Reserve Bank of St. Louis). Cached for 6 hours; the last good copy is kept
// in D1 so the home page still has numbers if FRED is briefly unavailable.
const RATE_SERIES = { conventional: "OBMMIC30YF", fha: "OBMMIFHA30YF", va: "OBMMIVA30YF" };
const RATE_ORIGINS = ["https://garrettsmithhomes.com", "https://www.garrettsmithhomes.com"];

// Uses FRED's official API. The free API key is stored as the Cloudflare secret FRED_API_KEY, never in the code.
async function loadRates(env) {
  const key = env.FRED_API_KEY || "";
  const since = new Date(Date.now() - 75 * 86400000).toISOString().slice(0, 10);
  const out = {};
  for (const [name, id] of Object.entries(RATE_SERIES)) {
    const r = await fetch(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${encodeURIComponent(key)}&file_type=json&observation_start=${since}`);
    if (!r.ok) throw new Error(`FRED API returned ${r.status} for ${id}${key ? "" : " (FRED_API_KEY is not set)"}`);
    const j = await r.json();
    const pts = [];
    for (const o of j.observations || []) {
      const v = parseFloat(o.value);
      if (/^\d{4}-\d{2}-\d{2}$/.test(o.date) && Number.isFinite(v) && v > 0 && v < 25) pts.push([o.date, Math.round(v * 1000) / 1000]);
    }
    out[name] = pts.slice(-30);
    if (out[name].length < 2) throw new Error(`Not enough ${name} data`);
  }
  return { source: "Optimal Blue Mortgage Market Indices, via FRED (Federal Reserve Bank of St. Louis)", fetched: new Date().toISOString(), series: out };
}

async function ratesRoute(req, env, ctx) {
  const cache = caches.default;
  const key = new Request("https://portal.garrettsmithhomes.com/api/rates?cache=v1");
  let res = await cache.match(key);
  if (!res) {
    let body;
    try {
      body = JSON.stringify(await loadRates(env));
      ctx.waitUntil(env.DB.prepare("INSERT INTO settings (key, value) VALUES ('rates_json', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(body).run());
    } catch (err) {
      console.error("rates", err);
      const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'rates_json'").first();
      if (!row) return json({ error: "Rates are unavailable right now.", detail: String(err && err.message || err).slice(0, 200) }, 502);
      body = row.value;
    }
    res = new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=21600" } });
    ctx.waitUntil(cache.put(key, res.clone()));
  }
  const out = withHeaders(res);
  const origin = req.headers.get("Origin");
  if (origin && RATE_ORIGINS.includes(origin)) { out.headers.set("Access-Control-Allow-Origin", origin); out.headers.set("Vary", "Origin"); }
  out.headers.set("Cache-Control", "public, max-age=3600");
  return out;
}

// ---------------------------------------------------------------- market gauge (public, for garrettsmithhomes.com)
// Brevard County listing data from Realtor.com's Housing Inventory Core Metrics, published monthly on FRED.
// The score compares the latest month with the same time of year (that month and the ones on each side)
// in every earlier year: more homes under contract per listing, fewer days on market and fewer price cuts
// all point toward a seller's market. 0 is the most buyer-friendly reading on record, 100 the most seller-friendly.
const MARKET_SERIES = { active: "ACTLISCOU12009", pending: "PENLISCOU12009", dom: "MEDDAYONMAR12009", reduced: "PRIREDCOU12009" };

async function fredSeries(env, id, since) {
  const key = env.FRED_API_KEY || "";
  const r = await fetch(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${encodeURIComponent(key)}&file_type=json&observation_start=${since}`);
  if (!r.ok) throw new Error(`FRED API returned ${r.status} for ${id}${key ? "" : " (FRED_API_KEY is not set)"}`);
  const j = await r.json();
  const m = new Map();
  for (const o of j.observations || []) {
    const v = parseFloat(o.value);
    if (/^\d{4}-\d{2}-01$/.test(o.date) && Number.isFinite(v) && v >= 0) m.set(o.date, v);
  }
  return m;
}

export function marketScore(s) {
  const months = [...s.active.keys()].filter((d) => s.pending.has(d) && s.active.get(d) > 0).sort();
  if (months.length < 25) throw new Error("Not enough listing history");
  const metric = {
    pendRatio: (d) => s.pending.get(d) / s.active.get(d),
    dom: (d) => (s.dom.has(d) ? s.dom.get(d) : null),
    cutShare: (d) => (s.reduced.has(d) ? s.reduced.get(d) / s.active.get(d) : null),
  };
  const sellerHigh = { pendRatio: true, dom: false, cutShare: false };
  const mon = (d) => +d.slice(5, 7);
  const near = (a, b) => { const x = Math.abs(a - b); return Math.min(x, 12 - x) <= 1; };
  function scoreAt(d) {
    const parts = [];
    for (const k of Object.keys(metric)) {
      const v = metric[k](d);
      if (v == null) continue;
      const past = months.filter((p) => p < d && near(mon(p), mon(d))).map(metric[k]).filter((x) => x != null);
      if (past.length < 6) continue;
      let below = 0, eq = 0;
      for (const x of past) { if (x < v) below++; else if (x === v) eq++; }
      const pct = (below + eq / 2) / past.length;
      parts.push(sellerHigh[k] ? pct : 1 - pct);
    }
    if (parts.length < 2) return null;
    return Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100);
  }
  const last = months[months.length - 1], prev = months[months.length - 2];
  const score = scoreAt(last);
  if (score == null) throw new Error("Not enough data to score the market");
  const zone = score < 35 ? "buyer" : score > 65 ? "seller" : "balanced";
  const r2 = (x, n) => (x == null ? null : Math.round(x * 10 ** n) / 10 ** n);
  return {
    asOf: last, score, prevScore: scoreAt(prev), zone, since: months[0],
    metrics: { active: s.active.get(last), pending: s.pending.get(last), pendRatio: r2(metric.pendRatio(last), 3), dom: metric.dom(last), cutShare: r2(metric.cutShare(last), 3) },
  };
}

async function loadMarket(env) {
  const s = {};
  for (const [k, id] of Object.entries(MARKET_SERIES)) s[k] = await fredSeries(env, id, "2016-07-01");
  return { source: "Realtor.com Housing Inventory Core Metrics for Brevard County, FL, via FRED (Federal Reserve Bank of St. Louis)", fetched: new Date().toISOString(), ...marketScore(s) };
}

async function marketRoute(req, env, ctx) {
  const cache = caches.default;
  const key = new Request("https://portal.garrettsmithhomes.com/api/market?cache=v1");
  let res = await cache.match(key);
  if (!res) {
    let body;
    try {
      body = JSON.stringify(await loadMarket(env));
      ctx.waitUntil(env.DB.prepare("INSERT INTO settings (key, value) VALUES ('market_json', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(body).run());
    } catch (err) {
      console.error("market", err);
      const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'market_json'").first();
      if (!row) return json({ error: "Market data is unavailable right now.", detail: String(err && err.message || err).slice(0, 200) }, 502);
      body = row.value;
    }
    res = new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=43200" } });
    ctx.waitUntil(cache.put(key, res.clone()));
  }
  const out = withHeaders(res);
  const origin = req.headers.get("Origin");
  if (origin && RATE_ORIGINS.includes(origin)) { out.headers.set("Access-Control-Allow-Origin", origin); out.headers.set("Vary", "Origin"); }
  out.headers.set("Cache-Control", "public, max-age=3600");
  return out;
}

const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};
function withHeaders(res) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  out.headers.set("X-Robots-Tag", "noindex, nofollow");
  return out;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    try {
      if (url.pathname === "/api/rates" && req.method === "GET") return await ratesRoute(req, env, ctx);
      if (url.pathname === "/api/market" && req.method === "GET") return await marketRoute(req, env, ctx);
      if (url.pathname.startsWith("/api/")) return withHeaders(await api(req, env, url));
      // Clean page URLs map to the static pages.
      // Market stats files: the signed-in admin only. Anyone else gets a plain "not found".
      if (url.pathname.startsWith("/private/")) {
        const me = await currentUser(req, env);
        if (!me || me.role !== "admin") return withHeaders(fail(404, "Not found"));
        const r = await env.ASSETS.fetch(new Request(url.origin + url.pathname, req));
        const out = withHeaders(r);
        out.headers.set("Cache-Control", "private, no-store");
        if (url.pathname.endsWith(".pdf") && r.ok) {
          const name = (url.searchParams.get("name") || "Market-Report.pdf").replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 120);
          out.headers.set("Content-Disposition", `attachment; filename="${name.endsWith(".pdf") ? name : name + ".pdf"}"`);
        }
        return out;
      }
      const pages = { "/": "/index.html", "/welcome": "/welcome.html", "/admin": "/admin.html", "/stats": "/stats.html" };
      if (pages[url.pathname]) {
        const r = await env.ASSETS.fetch(new Request(new URL(pages[url.pathname], url), req));
        const out = withHeaders(r);
        out.headers.set("Cache-Control", "no-store");
        return out;
      }
      return withHeaders(await env.ASSETS.fetch(req));
    } catch (err) {
      console.error(err);
      return withHeaders(fail(500, "Something went wrong. Please try again."));
    }
  },
};
