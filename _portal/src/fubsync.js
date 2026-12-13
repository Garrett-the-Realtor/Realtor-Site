import { stageEmail } from "./emails.js";

// Applies a Follow Up Boss deal (sent by Zapier when a deal changes stage) to the linked portal transaction.

// Follow Up Boss stage -> portal status and the step the client is on.
const STAGE_MAP = {
  buyer: {
    "buyer contract": { status: "search", step: "home search and showings" },
    "offer": { status: "search", step: "offer accepted" },
    "pending": { status: "under_contract", step: "escrow deposit" },
    "closed": { status: "closed", step: "after closing" },
  },
  seller: {
    "pre-listing": { status: "prep", step: "prepare the home" },
    "listed": { status: "active", step: "showings and open houses" },
    "offer": { status: "active", step: "offer accepted" },
    "pending": { status: "under_contract", step: "buyer inspections" },
    "closed": { status: "closed", step: "after closing" },
  },
};

// Follow Up Boss deal dates -> due date on the matching step.
const DATE_STEPS = {
  buyer: { mutualAcceptanceDate: "offer accepted", earnestMoneyDueDate: "escrow deposit", dueDiligenceDate: "inspection period ends", finalWalkThroughDate: "final walkthrough", projectedCloseDate: "closing day" },
  seller: { mutualAcceptanceDate: "offer accepted", dueDiligenceDate: "repair negotiations", finalWalkThroughDate: "final walkthrough", projectedCloseDate: "closing day" },
};

const dateOnly = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const norm = (t) => String(t || "").toLowerCase().replace(/\s+/g, " ").trim();

function sideFor(pipelineName) {
  const p = norm(pipelineName);
  if (p.startsWith("buyer")) return "buyer";
  if (p.startsWith("seller") || p.startsWith("listing")) return "seller";
  return null;
}

export async function applyFubDeal(env, payload, h) {
  const fd = payload.deal || {};
  const fubId = Number(String(fd.id || "").replace(/\D/g, "")) || 0;
  if (!fubId) return { ok: false, reason: "no-deal-id" };
  const side = sideFor(fd.pipelineName);
  if (!side) return { ok: true, skipped: "pipeline-not-synced", pipeline: fd.pipelineName || "" };

  // 1. Find the linked portal transaction.
  let deal = await env.DB.prepare("SELECT * FROM deals WHERE fub_deal_id = ?").bind(fubId).first();
  let linkedNow = false;

  // 2. Not linked yet: match by the deal contacts' email to exactly one open portal transaction on the same side.
  if (!deal) {
    const emails = (Array.isArray(payload.emails) ? payload.emails : []).map((e) => String(e || "").toLowerCase().trim()).filter((e) => /@/.test(e)).slice(0, 10);
    if (!emails.length) return { ok: true, matched: false, reason: "not-linked-and-no-contact-email", fubDealId: fubId };
    const marks = emails.map(() => "?").join(",");
    const rows = (await env.DB.prepare(
      `SELECT d.* FROM deals d JOIN users u ON u.id = d.user_id WHERE u.email IN (${marks}) AND d.side = ? AND d.fub_deal_id IS NULL AND d.status NOT IN ('closed', 'leased')`
    ).bind(...emails, side).all()).results;
    if (rows.length !== 1) return { ok: true, matched: false, reason: rows.length ? "several-possible-matches" : "no-matching-client", fubDealId: fubId };
    deal = rows[0];
    linkedNow = true;
  }
  if (deal.side !== side) return { ok: true, matched: true, skipped: "side-mismatch", portalSide: deal.side, fubSide: side };

  const steps = (await env.DB.prepare("SELECT * FROM steps WHERE deal_id = ? ORDER BY pos").bind(deal.id).all()).results;
  const findStep = (title) => steps.findIndex((s) => norm(s.title) === title || norm(s.title).startsWith(title));
  const changes = [];

  // 3. Status and progress. Steps only move forward, so manual progress is never undone.
  const target = STAGE_MAP[side][norm(fd.stageName)];
  let movedTo = -1;
  let status = deal.status;
  if (target) {
    if (status !== target.status) { changes.push(`status ${status} -> ${target.status}`); status = target.status; }
    const t = findStep(target.step);
    let c = steps.findIndex((s) => s.state === "current");
    if (c < 0) c = steps.findIndex((s) => s.state !== "done");
    if (c < 0) c = steps.length;
    if (t >= 0 && t > c) {
      steps.forEach((s, i) => { s.state = i < t ? "done" : i === t ? "current" : s.state === "done" ? "upcoming" : s.state === "current" ? "upcoming" : s.state; });
      changes.push(`now on "${steps[t].title}"`);
      movedTo = t;
    }
  }

  // 4. Dates and price. Only filled in when Follow Up Boss has a value, never cleared.
  for (const [field, stepTitle] of Object.entries(DATE_STEPS[side])) {
    const d = dateOnly(fd[field]);
    if (!d) continue;
    const i = findStep(stepTitle);
    if (i >= 0 && steps[i].due_date !== d) { steps[i].due_date = d; changes.push(`${steps[i].title} date ${d}`); }
  }
  const contract = dateOnly(fd.mutualAcceptanceDate) || deal.contract_date;
  const closing = dateOnly(fd.projectedCloseDate) || deal.closing_date;
  const price = fd.price ? h.cleanMoney(String(fd.price)) : deal.price;
  if (contract !== deal.contract_date) changes.push(`contract date ${contract}`);
  if (closing !== deal.closing_date) changes.push(`closing date ${closing}`);
  if (price !== deal.price) changes.push(`price ${price}`);

  const stmts = [env.DB.prepare(
    "UPDATE deals SET status = ?, contract_date = ?, closing_date = ?, price = ?, fub_deal_id = ?, fub_stage = ?, fub_synced_at = ?, updated_at = ? WHERE id = ?"
  ).bind(status, contract, closing, price, fubId, h.clean(fd.stageName || "", 60), h.now(), h.now(), deal.id)];
  for (const s of steps) stmts.push(env.DB.prepare("UPDATE steps SET state = ?, due_date = ? WHERE id = ?").bind(s.state, s.due_date, s.id));
  await env.DB.batch(stmts);

  // 5. Email the client when they reach a new step (and the transaction allows it).
  let notify = null;
  if (movedTo >= 0 && deal.notify_client !== 0) {
    const user = await env.DB.prepare("SELECT name, email, pw_hash IS NOT NULL AS active FROM users WHERE id = ?").bind(deal.user_id).first();
    if (user && user.email) {
      const msg = stageEmail({
        firstName: (user.name || "").split(" ")[0] || "there",
        deal: { ...deal, status, contract_date: contract, closing_date: closing, price },
        step: steps[movedTo],
        next: steps[movedTo + 1] || null,
        portalUrl: `https://portal.garrettsmithhomes.com/#${deal.id}`,
        accountActive: !!user.active,
        agent: { name: env.AGENT_NAME || "Garrett Smith", phone: env.AGENT_PHONE || "321-497-4898" },
      });
      notify = { to: user.email, ...msg };
    }
  }
  return { ok: true, matched: true, linkedNow, portalDealId: deal.id, stage: fd.stageName, changes, notify };
}
