// Stage-change email the client receives when Follow Up Boss moves their deal forward.
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = (d) => {
  if (!d) return "";
  const [y, m, day] = d.split("-").map(Number);
  const dow = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(Date.UTC(y, m - 1, day)).getUTCDay()];
  return `${dow}, ${MONTHS[m - 1]} ${day}, ${y}`;
};
const GS_CLOSE = (deal) => (deal.side === "landlord" || deal.side === "tenant" ? "Move-in date" : "Closing date");
const STATUS_LABELS = { prep: "Listing Prep", active: "Active", search: "Search", under_contract: "Under Contract", closed: "Closed" };

export function stageEmail({ firstName, deal, step, next, portalUrl, accountActive, agent }) {
  const closed = deal.status === "closed";
  const what = deal.side === "seller" ? "sale" : "purchase";
  const statusLabel = STATUS_LABELS[deal.status] || "";
  // Name the home only when we have a real address (a title like "Home search" isn't one).
  const place = [deal.property_address, deal.title].find((t) => /\d/.test(String(t || ""))) || "";
  const subject = closed
    ? `Congratulations! Your home ${what} is closed`
    : `Your home ${what} update: ${statusLabel}${place ? ` (${place})` : ""}`;
  const intro = closed
    ? `Congratulations! Your ${what}${place ? ` of ${place}` : ""} is closed. Thank you for trusting me with it.`
    : `Your home ${what}${place ? ` of ${place}` : ""} just moved forward. Here is where things stand.`;

  const rows = [];
  if (step.detail) rows.push(`<p style="margin:0 0 10px;color:#333">${esc(step.detail)}</p>`);
  if (step.client_todo) rows.push(`<p style="margin:0 0 10px;padding:10px 12px;background:#fff8e6;border:1px solid #f3dfa6;border-radius:6px;color:#333"><strong style="color:#a86a12">Your to-do:</strong> ${esc(step.client_todo)}</p>`);
  if (step.due_date) rows.push(`<p style="margin:0;color:#333"><strong>Date:</strong> ${esc(longDate(step.due_date))}</p>`);
  const extras = [];
  if (next) extras.push(`<p style="margin:0 0 6px;color:#333"><strong>Next up:</strong> ${esc(next.title)}${next.due_date ? ` (${esc(longDate(next.due_date))})` : ""}</p>`);
  if (deal.closing_date && !closed) extras.push(`<p style="margin:0 0 6px;color:#333"><strong>${GS_CLOSE(deal)}:</strong> ${esc(longDate(deal.closing_date))}</p>`);

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#111;max-width:560px">
<p style="margin:0 0 14px">Hi ${esc(firstName)},</p>
<p style="margin:0 0 16px">${esc(intro)}</p>
<div style="border:1px solid #e0dedb;border-left:4px solid #00AEEF;border-radius:6px;padding:16px 18px;margin:0 0 16px">
<p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#076789;font-weight:bold">Where we are now</p>
<p style="margin:0 0 10px;font-size:18px;font-weight:bold;color:#111">${esc(step.title)}</p>
${rows.join("\n")}
</div>
${extras.join("\n")}
<p style="margin:18px 0"><a href="${esc(portalUrl)}" style="display:inline-block;background:#00AEEF;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:4px">View Your Client Portal</a></p>
${accountActive ? "" : `<p style="margin:0 0 14px;color:#555;font-size:13px">Haven't set up your portal yet? Reply to this email and I'll send your personal invite link.</p>`}
<p style="margin:0 0 16px">Questions? Just reply here, or call or text me at <a href="tel:+1${esc(agent.phone.replace(/\D/g, ""))}" style="color:#076789">${esc(agent.phone)}</a>.</p>
<p style="margin:0">${esc(agent.name)}<br>REALTOR&reg;, Blue Marlin Real Estate</p>
${closed ? "" : `<p style="margin:22px 0 0;padding-top:12px;border-top:1px solid #e0dedb;color:#777;font-size:12px">Protect yourself from wire fraud: I will never email you wiring instructions. Before sending any money, call the title company at a number you looked up yourself.</p>`}
</div>`;

  const text = [
    `Hi ${firstName},`, "", intro, "",
    `WHERE WE ARE NOW: ${step.title}`,
    step.detail || "",
    step.client_todo ? `Your to-do: ${step.client_todo}` : "",
    step.due_date ? `Date: ${longDate(step.due_date)}` : "",
    next ? `Next up: ${next.title}${next.due_date ? ` (${longDate(next.due_date)})` : ""}` : "",
    deal.closing_date && !closed ? `${GS_CLOSE(deal)}: ${longDate(deal.closing_date)}` : "",
    "", `Your client portal: ${portalUrl}`, "",
    `Questions? Reply here or call/text ${agent.phone}.`, "", agent.name, "REALTOR®, Blue Marlin Real Estate",
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");

  return { subject, html, text };
}
