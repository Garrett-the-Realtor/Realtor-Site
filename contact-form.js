/* Contact form: sends a General Inquiry to Follow Up Boss through the site's Zapier webhook. */
(function () {
  var HOOK = "https://hooks.zapier.com/hooks/catch/29761017/CAfN4Sjg3E9q8YgKC/";
  var form = document.getElementById("contact-form");
  if (!form) return;
  var btn = form.querySelector("button[type=submit]");
  var status = form.querySelector(".vf-status");
  function say(text, isErr) { status.textContent = text; status.className = "vf-status" + (isErr ? " is-error" : ""); }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var data = new FormData(form);
    var get = function (k) { return String(data.get(k) || "").trim(); };
    if (!get("first_name") || !get("last_name")) { say("Please enter your first and last name.", true); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(get("email"))) { say("Please enter a valid email address.", true); form.elements.email.focus(); return; }
    var digits = get("phone").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    if (digits && digits.length !== 10) { say("Please enter a 10-digit phone number, or leave it blank.", true); form.elements.phone.focus(); return; }
    if (!get("interest")) { say("Please choose what you're interested in.", true); form.elements.interest.focus(); return; }
    if (get("message").length < 2) { say("Please add a short message.", true); form.elements.message.focus(); return; }

    var body = new URLSearchParams();
    data.forEach(function (v, k) { body.append(k, String(v).trim()); });
    body.append("page", location.href);
    btn.disabled = true; btn.textContent = "Sending...";
    say("");
    fetch(HOOK, { method: "POST", body: body })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (j) {
        if (!j || j.status !== "success") throw new Error("not accepted");
        form.replaceChildren();
        var done = document.createElement("div");
        done.className = "vf-done";
        var h = document.createElement("h3"); h.textContent = "Thanks, " + get("first_name") + "!";
        var p = document.createElement("p"); p.textContent = "Your message is on its way. Garrett will get back to you within 24 hours.";
        done.append(h, p);
        form.append(done);
      })
      .catch(function () {
        btn.disabled = false; btn.textContent = "Send Message";
        status.innerHTML = 'Something went wrong. Please call or text <a href="tel:+13214974898">321.497.4898</a>.';
        status.className = "vf-status is-error";
      });
  });
})();
