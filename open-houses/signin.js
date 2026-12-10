/* Door sign-in page. Works on a guest's phone (via QR) or a tablet left at the door. */
(function () {
  var o = OH.find(OH.param("id"));
  var body = document.getElementById("signin-body");
  if (!o) {
    body.innerHTML = '<h1>Open house not found</h1><p>Please check the link, or call or text Garrett at <a href="tel:+13214974898">321.497.4898</a>.</p>';
    return;
  }
  document.getElementById("signin-house").textContent = OH.address(o);
  document.title = "Sign In: " + o.street + " | Garrett Smith";

  var form = document.getElementById("signin-form");
  var blank = form.innerHTML;
  var e = OH.esc;

  function status(msg, err) {
    var s = form.querySelector(".vf-status"); s.textContent = msg; s.className = "vf-status" + (err ? " is-error" : "");
  }
  function wire() {
    form.querySelectorAll('input[name="has_agent"]').forEach(function (r) {
      r.addEventListener("change", function () {
        form.querySelector(".signin-agent").hidden = form.querySelector('input[name="has_agent"]:checked').value !== "Yes";
      });
    });
  }
  wire();

  var resetTimer;
  function reset() {
    clearTimeout(resetTimer);
    form.innerHTML = blank; form.hidden = false;
    document.getElementById("signin-done") && document.getElementById("signin-done").remove();
    wire(); window.scrollTo(0, 0);
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var d = Object.fromEntries(new FormData(form));
    var email = (d.email || "").trim(), digits = OH.phoneDigits(d.phone);
    if (!d.first_name.trim() || !d.last_name.trim()) return status("Please enter your first and last name.", true);
    if (!email && !digits) return status("Please enter an email or phone number.", true);
    if (email && !OH.validEmail(email)) return status("Please check your email address.", true);
    if (digits && digits.length !== 10) return status("Please enter a 10-digit phone number.", true);
    if (!d.has_agent) return status("Please tell us if you're working with an agent.", true);
    if (!d.selling) return status("Please tell us if you have a home to sell.", true);
    var btn = form.querySelector('button[type="submit"]'); btn.disabled = true; btn.textContent = "Signing in...";
    OH.send(Object.assign({ lead_type: "oh_signin" }, d, OH.houseFields(o)))
      .then(function () {
        form.hidden = true;
        var done = document.createElement("div");
        done.id = "signin-done"; done.className = "vf-done signin-done";
        done.innerHTML = '<h2>Thanks, ' + e(d.first_name.trim()) + '!</h2><p>Enjoy the tour. Garrett is happy to answer any questions.</p>' +
          '<button type="button" class="btn oh-btn-full" id="next-guest">Next Guest</button>' +
          '<p class="vf-fine">This screen clears itself in 15 seconds.</p>';
        body.appendChild(done);
        document.getElementById("next-guest").addEventListener("click", reset);
        resetTimer = setTimeout(reset, 15000);
      })
      .catch(function () {
        btn.disabled = false; btn.textContent = "Sign In";
        form.querySelector(".vf-status").innerHTML = 'Something went wrong. Please try again, or let Garrett know.';
        form.querySelector(".vf-status").className = "vf-status is-error";
      });
  });
})();
