/* Open Houses page: cards, RSVP, calendar, alerts signup, search markup */
(function () {
  var list = document.getElementById("oh-list");
  var empty = document.getElementById("oh-empty");
  var houses = OH.upcoming();
  var e = OH.esc;

  if (OH.preview) document.querySelector(".oh-preview-note").hidden = false;

  if (!houses.length) {
    empty.hidden = false;
  } else {
    list.innerHTML = houses.map(function (o, i) {
      var d = OH.shortDay(o);
      var photo = o.photo
        ? '<img src="' + e(o.photo) + '" alt="' + e(o.street) + ', ' + e(o.city) + '" loading="lazy">'
        : '<div class="oh-photo-ph" aria-hidden="true"><img src="/assets/marlin-white.png" alt=""></div>';
      var host = OH.preview
        ? '<p class="oh-host">Host tools: <a href="/open-houses/sign/?id=' + encodeURIComponent(o.id) + '" target="_blank">Print door sign</a> &middot; ' +
          '<a href="/open-houses/sign-in/?id=' + encodeURIComponent(o.id) + '" target="_blank">Open sign-in page</a></p>'
        : "";
      return '<article class="oh-card" id="oh-' + e(o.id) + '" data-i="' + i + '">' +
        '<div class="oh-photo">' + photo +
          '<div class="oh-date"><span>' + e(d.dow) + '</span><strong>' + e(d.num) + '</strong><span>' + e(d.mon) + '</span></div>' +
          (o.sample ? '<span class="oh-sample">Sample</span>' : '') +
        '</div>' +
        '<div class="oh-body">' +
          (o.price ? '<p class="oh-price">' + e(OH.price(o.price)) + '</p>' : '') +
          '<h3 class="oh-street">' + e(o.street) + '</h3>' +
          '<p class="oh-city">' + e(o.city + ", " + o.state + " " + o.zip) + '</p>' +
          (OH.specs(o) ? '<p class="oh-specs">' + e(OH.specs(o)) + '</p>' : '') +
          '<p class="oh-when"><strong>' + e(OH.day(o)) + '</strong><br>' + e(OH.time(o)) + '</p>' +
          (o.blurb ? '<p class="oh-blurb">' + e(o.blurb) + '</p>' : '') +
          '<div class="oh-actions">' +
            '<button type="button" class="btn oh-rsvp-btn" aria-expanded="false">RSVP</button>' +
            '<div class="oh-cal">' +
              '<button type="button" class="btn outline oh-cal-btn" aria-haspopup="true" aria-expanded="false">Add to Calendar</button>' +
              '<div class="oh-cal-menu" hidden>' +
                '<button type="button" data-cal="ics">Apple / Outlook</button>' +
                '<a href="' + e(OH.gcal(o)) + '" target="_blank" rel="noopener">Google Calendar</a>' +
              '</div>' +
            '</div>' +
            '<a class="btn outline" href="' + e(OH.maps(o)) + '" target="_blank" rel="noopener">Directions</a>' +
            (o.listing ? '<a class="btn outline" href="' + e(o.listing) + '" target="_blank" rel="noopener">Details</a>' : '') +
          '</div>' +
          '<form class="oh-rsvp" novalidate hidden>' +
            '<p class="oh-rsvp-title">Let Garrett know you&rsquo;re coming</p>' +
            '<div class="vf-fields">' +
              '<label>First Name <input type="text" name="first_name" autocomplete="given-name" required></label>' +
              '<label>Last Name <input type="text" name="last_name" autocomplete="family-name" required></label>' +
              '<label class="vf-wide">Email Address <input type="email" name="email" autocomplete="email" required></label>' +
              '<label class="vf-wide"><span>Phone Number <span class="vf-opt">(optional)</span></span> <input type="tel" name="phone" autocomplete="tel" inputmode="tel" placeholder="(321) 555-0123"></label>' +
              '<div class="vf-hp" aria-hidden="true"><label>Company <input type="text" name="company" tabindex="-1" autocomplete="off"></label></div>' +
            '</div>' +
            '<button type="submit" class="btn oh-btn-full">I&rsquo;m Coming</button>' +
            '<p class="vf-status" role="status" aria-live="polite"></p>' +
          '</form>' +
          host +
        '</div>' +
      '</article>';
    }).join("");

    /* Links from the home page point at one card: scroll to it once the cards exist */
    var target = location.hash && document.getElementById(location.hash.slice(1));
    if (target && target.classList.contains("oh-card")) setTimeout(function () { target.scrollIntoView({ block: "start" }); }, 0);

    /* Search markup (public listings only) */
    var events = houses.filter(function (o) { return !o.sample; }).map(function (o) {
      var ev = {
        "@type": "Event",
        name: "Open House: " + o.street + ", " + o.city,
        startDate: o.start, endDate: o.end,
        eventStatus: "https://schema.org/EventScheduled",
        eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
        isAccessibleForFree: true,
        description: o.blurb || ("Open house at " + OH.address(o) + " hosted by Garrett Smith, REALTOR®."),
        location: { "@type": "Place", name: o.street, address: { "@type": "PostalAddress",
          streetAddress: o.street, addressLocality: o.city, addressRegion: o.state, postalCode: o.zip, addressCountry: "US" } },
        organizer: { "@type": "RealEstateAgent", name: "Garrett Smith", url: "https://garrettsmithhomes.com/", telephone: "+1-321-497-4898" },
        url: "https://garrettsmithhomes.com/open-houses/"
      };
      if (o.photo) ev.image = [location.origin + o.photo];
      return ev;
    });
    if (events.length) {
      var s = document.createElement("script");
      s.type = "application/ld+json";
      s.textContent = JSON.stringify({ "@context": "https://schema.org", "@graph": events });
      document.head.appendChild(s);
    }
  }

  /* Card interactions */
  list.addEventListener("click", function (ev) {
    var card = ev.target.closest(".oh-card"); if (!card) return;
    var o = houses[+card.dataset.i];
    if (ev.target.closest(".oh-rsvp-btn")) {
      var f = card.querySelector(".oh-rsvp"), b = card.querySelector(".oh-rsvp-btn");
      f.hidden = !f.hidden; b.setAttribute("aria-expanded", !f.hidden);
      if (!f.hidden) f.querySelector("input").focus();
    } else if (ev.target.closest(".oh-cal-btn")) {
      var m = card.querySelector(".oh-cal-menu"), cb = card.querySelector(".oh-cal-btn");
      m.hidden = !m.hidden; cb.setAttribute("aria-expanded", !m.hidden);
    } else if (ev.target.closest('[data-cal="ics"]')) {
      OH.ics(o); card.querySelector(".oh-cal-menu").hidden = true;
    }
  });
  document.addEventListener("click", function (ev) {
    if (!ev.target.closest(".oh-cal")) document.querySelectorAll(".oh-cal-menu").forEach(function (m) { m.hidden = true; });
  });

  function status(form, msg, err) {
    var s = form.querySelector(".vf-status"); s.textContent = msg; s.className = "vf-status" + (err ? " is-error" : "");
  }

  /* RSVP */
  list.addEventListener("submit", function (ev) {
    var form = ev.target.closest(".oh-rsvp"); if (!form) return;
    ev.preventDefault();
    var o = houses[+form.closest(".oh-card").dataset.i];
    var d = Object.fromEntries(new FormData(form));
    if (!d.first_name.trim() || !d.last_name.trim() || !d.email.trim()) return status(form, "Please fill in your name and email.", true);
    if (!OH.validEmail(d.email.trim())) return status(form, "Please enter a valid email address.", true);
    var digits = OH.phoneDigits(d.phone);
    if (digits && digits.length !== 10) return status(form, "Please enter a 10-digit phone number, or leave it blank.", true);
    var btn = form.querySelector("button"); btn.disabled = true; btn.textContent = "Sending...";
    OH.send(Object.assign({ lead_type: "oh_rsvp" }, d, OH.houseFields(o)))
      .then(function () {
        form.innerHTML = '<div class="vf-done"><h3>See you there, ' + e(d.first_name.trim()) + '!</h3>' +
          '<p>' + e(OH.day(o)) + ', ' + e(OH.time(o)) + '</p>' +
          '<p>Questions? Call or text <a href="tel:+13214974898">321.497.4898</a>.</p></div>';
      })
      .catch(function () {
        btn.disabled = false; btn.textContent = "I’m Coming";
        form.querySelector(".vf-status").innerHTML = 'Something went wrong. Please call or text <a href="tel:+13214974898">321.497.4898</a>.';
        form.querySelector(".vf-status").className = "vf-status is-error";
      });
  });

  /* Alerts signup */
  var alerts = document.getElementById("oh-alerts");
  var any = alerts.querySelector(".oh-any input"), boxes = alerts.querySelectorAll(".oh-city-grid input");
  any.addEventListener("change", function () { if (any.checked) boxes.forEach(function (b) { b.checked = false; }); });
  boxes.forEach(function (b) { b.addEventListener("change", function () { if (b.checked) any.checked = false; }); });
  alerts.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var d = Object.fromEntries(new FormData(alerts));
    var cities = any.checked ? ["Anywhere in Brevard"] :
      Array.prototype.filter.call(boxes, function (b) { return b.checked; }).map(function (b) { return b.value; });
    if (!d.first_name.trim() || !d.last_name.trim() || !d.email.trim()) return status(alerts, "Please fill in your name and email.", true);
    if (!OH.validEmail(d.email.trim())) return status(alerts, "Please enter a valid email address.", true);
    if (!cities.length) return status(alerts, "Please choose at least one city.", true);
    var btn = alerts.querySelector('button[type="submit"]'); btn.disabled = true; btn.textContent = "Sending...";
    OH.send({ lead_type: "oh_alerts", first_name: d.first_name, last_name: d.last_name, email: d.email, company: d.company, cities: cities.join("; ") })
      .then(function () {
        alerts.innerHTML = '<div class="vf-done"><h2>You&rsquo;re on the list, ' + e(d.first_name.trim()) + '!</h2>' +
          '<p>Garrett will email you when open houses are scheduled in ' + e(cities.join(", ")) + '.</p></div>';
      })
      .catch(function () {
        btn.disabled = false; btn.textContent = "Send Me Alerts";
        alerts.querySelector(".vf-status").innerHTML = 'Something went wrong. Please call or text <a href="tel:+13214974898">321.497.4898</a>.';
        alerts.querySelector(".vf-status").className = "vf-status is-error";
      });
  });
})();
