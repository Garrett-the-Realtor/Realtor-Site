/* Monthly newsletter signup in the site footer. */
(function () {
  var form = document.getElementById("nl-form");
  if (!form) return;
  var HOOK = "https://hooks.zapier.com/hooks/catch/29761017/C6966ORybIHTZvjp3/";
  var status = document.querySelector(".nl-status");
  var btn = form.querySelector(".nl-submit");
  function setStatus(msg, isErr) { status.textContent = msg; status.className = "nl-status" + (isErr ? " is-error" : ""); }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var data = new FormData(form);
    var first = String(data.get("first_name") || "").trim();
    var email = String(data.get("email") || "").trim();
    if (!first || !email) { setStatus("Please enter your first name and email.", true); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setStatus("Please enter a valid email address.", true); return; }
    if (!form.elements.consent || !form.elements.consent.checked) { setStatus("Please check the box to agree to receive the newsletter.", true); form.elements.consent && form.elements.consent.focus(); return; }
    var body = new URLSearchParams();
    body.append("first_name", first);
    body.append("email", email);
    body.append("company", String(data.get("company") || "").trim());
    body.append("lead_type", "newsletter");
    body.append("consent", "yes");
    body.append("consent_text", "I agree to receive Garrett Smith's monthly email newsletter. I can unsubscribe at any time using the link in any email.");
    body.append("page", location.href);
    btn.disabled = true; btn.textContent = "Subscribing...";
    fetch(HOOK, { method: "POST", body: body })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (j) {
        if (!j || j.status !== "success") throw new Error("not accepted");
        var safe = first.replace(/[<>&"]/g, "");
        form.outerHTML = '<div class="nl-done"><h3>You&rsquo;re on the list, ' + safe + '!</h3><p>Watch your inbox for a welcome email from Garrett.</p></div>';
        setStatus("", false);
      })
      .catch(function () {
        btn.disabled = false; btn.textContent = "Subscribe";
        setStatus("Something went wrong. Please try again in a minute.", true);
      });
  });
})();

/* Hide the floating social tab once the footer, which has its own social links, is on screen */
(function () {
  var ft = document.querySelector(".site-footer-v2");
  if (!ft || !("IntersectionObserver" in window)) return;
  new IntersectionObserver(function (en) { document.body.classList.toggle("ft-in-view", en[0].isIntersecting); }).observe(ft);
})();
