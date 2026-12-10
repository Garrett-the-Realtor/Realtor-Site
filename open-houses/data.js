/*
  Open house list for garrettsmithhomes.com/open-houses
  ----------------------------------------------------
  One entry per open house. Past open houses hide themselves automatically
  once their end time passes, so old entries can stay or be removed.

  id        short unique name, letters, numbers and dashes only (used in links and QR codes)
  start/end Eastern time. Use -05:00 from November to mid-March, -04:00 the rest of the year.
  photo     a photo you have the rights to use, saved in /assets/open-houses/
  listing   link to the full listing (optional)
  sample    true = only shown when the page is opened with ?preview=1 (never to the public)
*/
window.OPEN_HOUSES = [
  {
    id: "sample-123-ocean-breeze",
    sample: true,
    street: "123 Ocean Breeze Dr",
    city: "Satellite Beach",
    state: "FL",
    zip: "32937",
    price: 849000,
    beds: 4,
    baths: 3,
    sqft: 2450,
    start: "2026-12-20T12:00:00-05:00",
    end: "2026-12-20T15:00:00-05:00",
    photo: "",
    listing: "",
    blurb: "SAMPLE LISTING. Beachside pool home a short walk to the ocean, renovated kitchen and a big screened lanai."
  }
];
