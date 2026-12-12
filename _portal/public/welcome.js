/* Invite link: the token lives in the URL fragment, so it is never sent to servers or logs as part of the address. */
(function () {
  const $ = (id) => document.getElementById(id);
  const token = (location.hash || "").slice(1);
  history.replaceState(null, "", "/welcome");
  const err = (m) => { $("w-err").textContent = m; $("w-err").hidden = false; };

  if (!token) { $("w-lead").textContent = ""; err("This link is missing its invite code. Ask Garrett for a new link."); return; }

  GS.api("/api/invite", { method: "POST", body: { token } }).then((d) => {
    $("w-title").textContent = "Welcome, " + d.name.split(" ")[0];
    $("w-lead").textContent = "Create a password to open your client portal. You'll use your email and this password to sign in from now on.";
    $("w-email").value = d.email;
    $("w-fields").hidden = false;
    $("w-pass").focus();
  }).catch((x) => { $("w-lead").textContent = ""; err(x.message); });

  $("welcome-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("w-err").hidden = true;
    const p = $("w-pass").value, p2 = $("w-pass2").value;
    if (p.length < 10) return err("Please choose a password with at least 10 characters.");
    if (p !== p2) return err("The two passwords don't match.");
    const btn = $("w-btn"); btn.disabled = true; btn.textContent = "Setting up...";
    try {
      await GS.api("/api/invite", { method: "POST", body: { token, password: p } });
      location.href = "/";
    } catch (x) { err(x.message); btn.disabled = false; btn.textContent = "Create My Account"; }
  });
})();
