/* Monthly newsletter signup: footer form on every page, plus the home page form under Reviews. */
(function () {
  var HOOK = "https://hooks.zapier.com/hooks/catch/29761017/C6966ORybIHTZvjp3/";
  /* Every signup form on the page (the footer one, plus the home page one under Reviews) */
  document.querySelectorAll("form.nl-form").forEach(function (form) {
    var box = form.closest(".ft-nl, .nl") || form.parentNode;
    var status = box.querySelector(".nl-status");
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
      body.append("consent_text", "I agree to be contacted by Blue Marlin Real Estate via call, email, and text for real estate services. To opt out, you can reply 'stop' at any time or reply 'help' for assistance. You can also click the unsubscribe link in the emails. Message and data rates may apply. Message frequency may vary. Privacy Policy: https://bluemarlinre.com/privacy-policy/");
      body.append("signup_spot", form.dataset.spot || "footer");
      body.append("page", location.href);
      btn.disabled = true; btn.textContent = "Subscribing...";
      fetch(HOOK, { method: "POST", body: body })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (j) {
          if (!j || j.status !== "success") throw new Error("not accepted");
          var safe = first.replace(/[<>&"]/g, "");
          var done = '<div class="nl-done"><h3>You&rsquo;re on the list, ' + safe + '!</h3><p>Watch your inbox for a welcome email from Garrett.</p></div>';
          /* Thank them in every signup box on the page, so the other one doesn't ask again */
          document.querySelectorAll("form.nl-form").forEach(function (f) { f.outerHTML = done; });
          document.querySelectorAll(".nl-status").forEach(function (s) { s.textContent = ""; });
        })
        .catch(function () {
          btn.disabled = false; btn.textContent = "Subscribe";
          setStatus("Something went wrong. Please try again in a minute.", true);
        });
    });
  });
})();

/* Hide the floating social tab once the footer, which has its own social links, is on screen */
(function () {
  /* Also tucks it away over the home page signup, so it never covers the agreement text */
  var els = document.querySelectorAll(".site-footer-v2, .nl-home");
  if (!els.length || !("IntersectionObserver" in window)) return;
  var seen = new Set();
  var io = new IntersectionObserver(function (en) {
    en.forEach(function (x) { if (x.isIntersecting) seen.add(x.target); else seen.delete(x.target); });
    document.body.classList.toggle("ft-in-view", seen.size > 0);
  });
  els.forEach(function (el) { io.observe(el); });
})();
