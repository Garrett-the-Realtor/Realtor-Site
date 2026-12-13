/* Home page: preview of the next three upcoming open houses from /open-houses/data.js */
(function () {
  var box = document.getElementById("home-oh-list");
  var empty = document.getElementById("home-oh-empty");
  var more = document.getElementById("home-oh-more");
  if (!box || !window.OH) return;
  var houses = OH.upcoming();
  var e = OH.esc;
  if (!houses.length) { empty.hidden = false; return; }
  box.innerHTML = houses.slice(0, 3).map(function (o) {
    var d = OH.shortDay(o);
    var link = "/open-houses/" + (OH.preview ? "?preview=1" : "") + "#oh-" + encodeURIComponent(o.id);
    var photo = o.photo
      ? '<img src="' + e(o.photo) + '" alt="' + e(o.street) + ', ' + e(o.city) + '" loading="lazy">'
      : '<div class="oh-photo-ph" aria-hidden="true"><img src="/assets/marlin-white.png" alt=""></div>';
    return '<article class="oh-card home-oh-card">' +
      '<a class="oh-photo" href="' + link + '" tabindex="-1" aria-hidden="true">' + photo +
        '<div class="oh-date"><span>' + e(d.dow) + '</span><strong>' + e(d.num) + '</strong><span>' + e(d.mon) + '</span></div>' +
        (o.sample ? '<span class="oh-sample">Sample</span>' : '') +
      '</a>' +
      '<div class="oh-body">' +
        (o.price ? '<p class="oh-price">' + e(OH.price(o.price)) + '</p>' : '') +
        '<h3 class="oh-street"><a href="' + link + '">' + e(o.street) + '</a></h3>' +
        '<p class="oh-city">' + e(o.city + ", " + o.state + " " + o.zip) + '</p>' +
        (OH.specs(o) ? '<p class="oh-specs">' + e(OH.specs(o)) + '</p>' : '') +
        '<p class="oh-when"><strong>' + e(OH.day(o)) + '</strong><br>' + e(OH.time(o)) + '</p>' +
        '<div class="oh-actions"><a class="btn" href="' + link + '">RSVP</a>' +
        '<a class="btn outline" href="' + e(OH.maps(o)) + '" target="_blank" rel="noopener">Directions</a></div>' +
      '</div>' +
    '</article>';
  }).join("");
  box.hidden = false;
  more.textContent = houses.length > 3 ? "See All " + houses.length + " Open Houses" : "See All Open Houses";
})();
