#!/usr/bin/env python3
"""Builds the private market stats for the client portal (/stats).

Runs in GitHub Actions before each portal deploy and once a week. It downloads:
  * Realtor.com ZIP-level Housing Inventory Core Metrics (current month, with year-over-year changes)
  * Brevard County monthly history from FRED (Realtor.com data, no API key needed)
and writes, into _portal/public/private/ (served only to the signed-in admin by the Worker):
  * market.json            numbers for the stats page
  * pdf/<slug>.pdf         a 4-slide, 16:9 report per area, ready to email to a client

Usage:  python3 build_market.py            (live data)
        python3 build_market.py --sample   (made-up numbers, for testing the layout only)
"""
import csv, io, json, math, os, random, re, sys, urllib.request, datetime as dt

HERE = os.path.dirname(os.path.abspath(__file__))
PORTAL = os.path.dirname(HERE)
REPO = os.path.dirname(PORTAL)
OUT = os.path.join(PORTAL, "public", "private")

ZIP_URL = "https://econdata.s3-us-west-2.amazonaws.com/Reports/Core/RDC_Inventory_Core_Metrics_Zip.csv"
FRED_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id="
COUNTY_SERIES = {
    "median_price": "MEDLISPRI12009", "active": "ACTLISCOU12009", "new": "NEWLISCOU12009",
    "pending": "PENLISCOU12009", "dom": "MEDDAYONMAR12009", "reduced": "PRIREDCOU12009",
    "ppsf": "MEDLISPRIPERSQUFEE12009",
}

# Areas are built from ZIP codes, so a few towns that share a ZIP are grouped.
AREAS = [
    ("titusville", "Titusville", ["32780", "32796"]),
    ("mims", "Mims", ["32754"]),
    ("port-st-john", "Port St. John", ["32927"]),
    ("cocoa", "Cocoa", ["32922", "32926"]),
    ("rockledge", "Rockledge", ["32955"]),
    ("merritt-island", "Merritt Island", ["32952", "32953"]),
    ("cape-canaveral", "Cape Canaveral", ["32920"]),
    ("cocoa-beach", "Cocoa Beach", ["32931"]),
    ("satellite-beach", "Satellite Beach & Indian Harbour Beach", ["32937"]),
    ("indialantic", "Indialantic", ["32903"]),
    ("melbourne-beach", "Melbourne Beach", ["32951"]),
    ("viera", "Viera & Suntree", ["32940"]),
    ("melbourne", "Melbourne", ["32901", "32934", "32935"]),
    ("west-melbourne", "West Melbourne", ["32904"]),
    ("palm-bay", "Palm Bay", ["32905", "32907", "32908", "32909"]),
    ("malabar-grant", "Malabar & Grant-Valkaria", ["32950", "32949"]),
]


def log(*a):
    print("[market]", *a, flush=True)


def fetch(url, timeout=120):
    req = urllib.request.Request(url, headers={"User-Agent": "garrettsmithhomes.com market stats (GitHub Actions)"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def num(v):
    try:
        x = float(str(v).replace(",", "").strip())
        return x if math.isfinite(x) else None
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------- data: county history (FRED)
def county_history():
    text = fetch(FRED_URL + ",".join(COUNTY_SERIES.values()))
    rows = list(csv.reader(io.StringIO(text)))
    head = [h.strip() for h in rows[0]]
    idx = {k: head.index(sid) for k, sid in COUNTY_SERIES.items() if sid in head}
    if "active" not in idx:
        raise RuntimeError("FRED file is missing the active listing series (header: %s)" % ",".join(head)[:300])
    hist = {}
    for r in rows[1:]:
        if not r or not re.match(r"^\d{4}-\d{2}-01$", r[0].strip()):
            continue
        d = r[0].strip()[:7]
        hist[d] = {k: num(r[i]) if i < len(r) else None for k, i in idx.items()}
    return hist


# ---------------------------------------------------------------- data: ZIPs (Realtor.com)
ZIP_COLS = {
    "median_price": "median_listing_price", "active": "active_listing_count", "new": "new_listing_count",
    "pending": "pending_listing_count", "dom": "median_days_on_market", "reduced": "price_reduced_count",
    "ppsf": "median_listing_price_per_square_foot", "sqft": "median_square_feet", "total": "total_listing_count",
}


def zip_rows(wanted):
    text = fetch(ZIP_URL, timeout=300)
    rdr = csv.DictReader(io.StringIO(text))
    out, month = {}, None
    for r in rdr:
        z = (r.get("postal_code") or "").strip().zfill(5)
        if z not in wanted:
            continue
        rec = {}
        for k, col in ZIP_COLS.items():
            rec[k] = num(r.get(col))
            rec[k + "_yy"] = num(r.get(col + "_yy"))
        rec["quality"] = (r.get("quality_flag") or "").strip()
        m = (r.get("month_date_yyyymm") or "").strip()
        if re.match(r"^\d{6}$", m):
            month = m[:4] + "-" + m[4:]
        out[z] = rec
    if not out:
        raise RuntimeError("No Brevard ZIP codes found in the Realtor.com file (columns: %s)" % ",".join(rdr.fieldnames or [])[:300])
    return out, month


def last_year(cur, yy):
    """Realtor.com _yy fields are changes as decimals (0.05 = +5%)."""
    if cur is None or yy is None or yy <= -0.95 or yy > 20:
        return None
    return cur / (1 + yy)


def combine(zips, recs):
    """Adds counts across ZIPs; medians are averaged, weighted by each ZIP's active listings."""
    rs = [recs[z] for z in zips if z in recs and (recs[z].get("active") or 0) > 0]
    if not rs:
        return None
    cur, ly = {}, {}
    for k in ("active", "new", "pending", "reduced", "total"):
        vals = [r[k] for r in rs if r[k] is not None]
        cur[k] = sum(vals) if vals else None
        lys = [last_year(r[k], r[k + "_yy"]) for r in rs if r[k] is not None]
        ly[k] = sum(lys) if lys and None not in lys else None
    for k in ("median_price", "dom", "ppsf", "sqft"):
        w = [(r[k], r["active"]) for r in rs if r[k] is not None]
        cur[k] = sum(v * a for v, a in w) / sum(a for _, a in w) if w else None
        wl = [(last_year(r[k], r[k + "_yy"]), r["active"]) for r in rs if r[k] is not None]
        wl = [(v, a) for v, a in wl if v is not None]
        ly[k] = sum(v * a for v, a in wl) / sum(a for _, a in wl) if wl and len(wl) == len(w) else None
    return finish(cur, ly, flag=any(r["quality"] not in ("", "0") for r in rs))


def finish(cur, ly, flag=False):
    s = dict(cur)
    for k in ("median_price", "active", "new", "pending", "dom", "ppsf"):
        s[k + "_ly"] = ly.get(k)
    a, p, red = cur.get("active"), cur.get("pending"), cur.get("reduced")
    s["pend_ratio"] = p / a if a and p is not None else None
    s["cut_share"] = red / a if a and red is not None else None
    al, pl, rl = ly.get("active"), ly.get("pending"), ly.get("reduced")
    s["pend_ratio_ly"] = pl / al if al and pl is not None else None
    s["cut_share_ly"] = rl / al if al and rl is not None else None
    s["low_count"] = bool(flag or (a or 0) < 25)
    return s


# ---------------------------------------------------------------- county market score (same method as the site footer gauge)
def market_score(hist, at):
    months = sorted(d for d, v in hist.items() if v.get("active") and v.get("pending") is not None)
    metric = {
        "pr": lambda d: hist[d]["pending"] / hist[d]["active"],
        "dom": lambda d: hist[d].get("dom"),
        "cut": lambda d: hist[d]["reduced"] / hist[d]["active"] if hist[d].get("reduced") is not None else None,
    }
    up = {"pr": True, "dom": False, "cut": False}

    def near(a, b):
        x = abs(int(a[5:7]) - int(b[5:7]))
        return min(x, 12 - x) <= 1
    parts = []
    for k, f in metric.items():
        if at not in hist or not hist[at].get("active") or hist[at].get("pending") is None:
            return None
        v = f(at)
        if v is None:
            continue
        past = [f(p) for p in months if p < at and near(p, at)]
        past = [x for x in past if x is not None]
        if len(past) < 6:
            continue
        below = sum(1 for x in past if x < v) + sum(0.5 for x in past if x == v)
        pct = below / len(past)
        parts.append(pct if up[k] else 1 - pct)
    if len(parts) < 2:
        return None
    return round(sum(parts) / len(parts) * 100)


def zone(score):
    return None if score is None else "buyer" if score < 35 else "seller" if score > 65 else "balanced"


# ---------------------------------------------------------------- sample data (layout testing only)
def sample():
    random.seed(7)
    hist, d = {}, dt.date(2016, 7, 1)
    while d <= dt.date(2026, 11, 1):
        t = (d.year - 2016) + d.month / 12
        hot = 1 if 2020.4 <= t + 2016 <= 2022.6 else 0
        season = math.sin((d.month - 3) / 12 * 2 * math.pi)
        act = 3800 - hot * 2600 + max(0, (t - 6.5)) * 300 + season * 150 + random.uniform(-60, 60)
        hist[d.strftime("%Y-%m")] = {
            "median_price": 260000 + t * 17000 + random.uniform(-4000, 4000), "active": act,
            "new": 1100 + season * 120 + random.uniform(-50, 50), "pending": 1000 + hot * 300 - max(0, t - 6.5) * 40,
            "dom": 62 - hot * 32 + max(0, t - 6.5) * 6 - season * 6, "reduced": act * (0.32 - hot * 0.2 + max(0, t - 7) * 0.02),
            "ppsf": 150 + t * 11,
        }
        d = (d.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
    recs = {}
    for _, _, zips in AREAS:
        for z in zips:
            base = random.uniform(240000, 1100000)
            act = random.uniform(30, 320)
            recs[z] = {"median_price": base, "median_price_yy": random.uniform(-0.08, 0.05), "active": act, "active_yy": random.uniform(-0.05, 0.3),
                       "new": act * 0.3, "new_yy": random.uniform(-0.2, 0.1), "pending": act * random.uniform(0.18, 0.45), "pending_yy": random.uniform(-0.2, 0.1),
                       "dom": random.uniform(45, 110), "dom_yy": random.uniform(-0.1, 0.3), "reduced": act * random.uniform(0.2, 0.4), "reduced_yy": random.uniform(-0.1, 0.3),
                       "ppsf": base / random.uniform(1500, 2300), "ppsf_yy": random.uniform(-0.06, 0.04), "sqft": random.uniform(1300, 2300), "sqft_yy": 0,
                       "total": act * 1.3, "total_yy": 0.05, "quality": ""}
    return hist, recs, "2026-11"


# ---------------------------------------------------------------- assemble
def build(sample_mode=False):
    wanted = {z for _, _, zs in AREAS for z in zs}
    if sample_mode:
        hist, recs, zmonth = sample()
    else:
        hist = county_history()
        recs, zmonth = zip_rows(wanted)
    months = sorted(d for d, v in hist.items() if v.get("active"))
    at = months[-1]
    ly_m = "%d-%s" % (int(at[:4]) - 1, at[5:])
    c, cl = hist[at], hist.get(ly_m, {})
    county = finish({k: c.get(k) for k in COUNTY_SERIES}, {k: cl.get(k) for k in COUNTY_SERIES})
    score = market_score(hist, at)
    prev = market_score(hist, months[-2])
    last36 = months[-36:]
    history = {"months": last36}
    for k in ("median_price", "active", "new", "pending", "dom", "ppsf"):
        history[k] = [hist[m].get(k) for m in last36]
    history["cut_share"] = [(hist[m]["reduced"] / hist[m]["active"]) if hist[m].get("reduced") is not None else None for m in last36]
    areas = [{"slug": "brevard-county", "name": "Brevard County", "kind": "county", "month": at, "zips": [],
              "stats": county, "score": score, "prev_score": prev, "zone": zone(score), "history": history}]
    for slug, name, zips in AREAS:
        s = combine(zips, recs)
        if s:
            areas.append({"slug": slug, "name": name, "kind": "city", "month": zmonth or at, "zips": [z for z in zips if z in recs], "stats": s})
        else:
            log("no data for", name)
    return {"built": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "sample": sample_mode, "county_month": at,
            "zip_month": zmonth, "areas": areas}


# ================================================================ PDF slides (reportlab)
from reportlab.pdfgen import canvas as pdfcanvas
from reportlab.lib.colors import HexColor, white
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth

W, H = 960, 540
NAVY, DEEP, CYAN = HexColor("#0b2a3c"), HexColor("#0e3a52"), HexColor("#00AEEF")
INK, MUTED, LINE, PAPER = HexColor("#1b2a33"), HexColor("#5b6b74"), HexColor("#dfe6ea"), HexColor("#f4f7f9")
CITY_C, COUNTY_C = HexColor("#1F8FCB"), HexColor("#9AA7AF")
Z_COL = {"buyer": HexColor("#3E9FD6"), "balanced": HexColor("#6B7C86"), "seller": HexColor("#D9802F")}
AGENT = {"name": "Garrett Smith", "title": "REALTOR\u00ae  |  Blue Marlin Real Estate", "phone": "321.497.4898",
         "web": "garrettsmithhomes.com"}


def mname(m, short=False):
    d = dt.date(int(m[:4]), int(m[5:7]), 1)
    return d.strftime("%b %Y" if short else "%B %Y")


def money(v):
    return "" if v is None else "$" + format(int(round(v, -3 if v >= 100000 else 0)), ",")


def fmt(k, v):
    if v is None:
        return "n/a"
    if k == "median_price":
        return money(v)
    if k == "ppsf":
        return "$" + format(int(round(v)), ",")
    if k == "dom":
        return "%d days" % round(v)
    if k == "cut_share":
        return "%d%%" % round(v * 100)
    if k == "pend_ratio":
        return "%d" % round(v * 100)
    return format(int(round(v)), ",")


def change(k, cur, ly):
    """Text for the change from last year."""
    if cur is None or ly is None or ly == 0:
        return None
    if k in ("cut_share", "pend_ratio"):
        d = (cur - ly) * 100
        if abs(d) < 0.5:
            return "about the same as last year"
        return ("up " if d > 0 else "down ") + ("%d points" % round(abs(d)) if k == "cut_share" else "%d" % round(abs(d))) + " from last year"
    if k == "dom":
        d = cur - ly
        if abs(d) < 1:
            return "about the same as last year"
        return "%d %s %s than last year" % (round(abs(d)), "day" if round(abs(d)) == 1 else "days", "longer" if d > 0 else "faster")
    p = (cur / ly - 1) * 100
    if abs(p) < 0.5:
        return "about the same as last year"
    return "%s %.1f%% from last year" % ("up" if p > 0 else "down", abs(p))


def wrap(text, font, size, width):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if stringWidth(t, font, size) <= width:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def text_block(c, x, y, text, font, size, width, color, lead=1.35):
    c.setFont(font, size)
    c.setFillColor(color)
    for ln in wrap(text, font, size, width):
        c.drawString(x, y, ln)
        y -= size * lead
    return y


def img(name):
    for p in (os.path.join(REPO, "assets", name), os.path.join(PORTAL, "public", name)):
        if os.path.exists(p):
            return ImageReader(p)
    return None


def footer(c, area, n, total):
    c.setStrokeColor(LINE)
    c.setLineWidth(1)
    c.line(48, 40, W - 48, 40)
    c.setFont("Helvetica", 7.5)
    c.setFillColor(MUTED)
    src = "Source: Realtor.com listing data for %s%s." % (mname(area["month"]), ", via FRED" if area["kind"] == "county" else ", ZIP " + ", ".join(area["zips"]))
    c.drawString(48, 26, src + " Figures describe homes listed for sale, not closed sales, and are not an appraisal.")
    c.drawRightString(W - 48, 26, "Garrett Smith, REALTOR\u00ae  |  %s  |  %d / %d" % (AGENT["phone"], n, total))


def heading(c, eyebrow, title):
    c.setFillColor(CYAN)
    c.setFont("Helvetica-Bold", 10)
    c.drawString(48, H - 58, eyebrow.upper())
    c.setFillColor(INK)
    size = 26
    while stringWidth(title, "Helvetica-Bold", size) > W - 96 and size > 16:
        size -= 1
    c.setFont("Helvetica-Bold", size)
    c.drawString(48, H - 92, title)


# ---- slide 1: cover
def slide_cover(c, area):
    c.setFillColor(NAVY)
    c.rect(0, 0, W, H, stroke=0, fill=1)
    c.setFillColor(DEEP)
    c.rect(600, 0, W - 600, H, stroke=0, fill=1)
    c.setFillColor(CYAN)
    c.rect(48, 340, 56, 4, stroke=0, fill=1)
    c.setFont("Helvetica-Bold", 12)
    c.drawString(48, 360, "MARKET REPORT")
    size = 44 if stringWidth(area["name"], "Helvetica-Bold", 44) < 500 else 36
    y = 296
    c.setFillColor(white)
    for ln in wrap(area["name"], "Helvetica-Bold", size, 510):
        c.setFont("Helvetica-Bold", size)
        c.drawString(48, y, ln)
        y -= size * 1.12
    c.setFont("Helvetica", 16)
    c.setFillColor(HexColor("#cfe0e7"))
    c.drawString(48, y - 6, ("Brevard County, Florida  |  " if area["kind"] == "city" else "Florida\u2019s Space Coast  |  ") + mname(area["month"]))
    if area["kind"] == "city":
        c.setFont("Helvetica", 11)
        c.setFillColor(HexColor("#8fb2c2"))
        c.drawString(48, y - 28, "ZIP code%s %s" % ("s" if len(area["zips"]) > 1 else "", ", ".join(area["zips"])))
    logo = img("gs-logo-light.png")
    if logo:
        c.drawImage(logo, 48, 52, width=143, height=80, mask="auto")
    photo = img("garrett-smith-circle.jpg")
    cx, cy, r = 780, 372, 78
    if photo:
        c.saveState()
        p = c.beginPath()
        p.circle(cx, cy, r)
        c.clipPath(p, stroke=0, fill=0)
        c.drawImage(photo, cx - r, cy - r, width=2 * r, height=2 * r)
        c.restoreState()
        c.setStrokeColor(CYAN)
        c.setLineWidth(3)
        c.circle(cx, cy, r, stroke=1, fill=0)
    c.setFillColor(white)
    c.setFont("Helvetica-Bold", 20)
    c.drawCentredString(cx, 262, AGENT["name"])
    c.setFont("Helvetica", 11)
    c.setFillColor(HexColor("#cfe0e7"))
    c.drawCentredString(cx, 243, AGENT["title"])
    c.setFont("Helvetica", 13)
    c.setFillColor(white)
    c.drawCentredString(cx, 206, AGENT["phone"])
    c.drawCentredString(cx, 185, AGENT["web"])
    bm = img("logo-white.png")
    if bm:
        iw, ih = bm.getSize()
        w = 120
        c.drawImage(bm, cx - w / 2, 62, width=w, height=w * ih / iw, mask="auto")


# ---- slide 2: at a glance
TILES = [
    ("median_price", "Median list price"), ("active", "Homes for sale"), ("dom", "Median days on market"),
    ("ppsf", "Median price per sq ft"), ("cut_share", "Listings with a price cut"), ("pend_ratio", "Under contract per 100 listings"),
]


def slide_glance(c, area):
    s = area["stats"]
    heading(c, "Market at a glance", "%s, %s" % (area["name"], mname(area["month"])))
    tw, th, gx, gy = 272, 150, 20, 20
    x0, y0 = 48, H - 130 - th
    for i, (k, label) in enumerate(TILES):
        x = x0 + (i % 3) * (tw + gx)
        y = y0 - (i // 3) * (th + gy)
        c.setFillColor(PAPER)
        c.roundRect(x, y, tw, th, 8, stroke=0, fill=1)
        c.setFillColor(CYAN)
        c.rect(x, y + th - 4, tw, 4, stroke=0, fill=1)
        c.setFillColor(MUTED)
        c.setFont("Helvetica-Bold", 9.5)
        c.drawString(x + 20, y + th - 30, label.upper())
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 30)
        c.drawString(x + 20, y + th - 74, fmt(k, s.get(k)))
        ch = change(k, s.get(k), s.get(k + "_ly"))
        if ch:
            text_block(c, x + 20, y + 30, ch[0].upper() + ch[1:], "Helvetica", 11, tw - 40, MUTED)
    if s.get("low_count"):
        c.setFont("Helvetica-Oblique", 9)
        c.setFillColor(MUTED)
        c.drawString(48, 50, "Small number of listings this month, so these figures can swing from month to month.")


# ---- slide 3a: county trends (small multiples)
def line_chart(c, x, y, w, h, months, vals, title, kind):
    c.setFillColor(INK)
    c.setFont("Helvetica-Bold", 12)
    c.drawString(x, y + h + 26, title)
    pts = [(i, v) for i, v in enumerate(vals) if v is not None]
    if len(pts) < 2:
        return
    lo, hi = min(v for _, v in pts), max(v for _, v in pts)
    pad = (hi - lo) * 0.12 or hi * 0.05 or 1
    lo, hi = lo - pad, hi + pad
    X = lambda i: x + i * w / (len(vals) - 1)
    Y = lambda v: y + (v - lo) / (hi - lo) * h
    c.setStrokeColor(LINE)
    c.setLineWidth(0.6)
    c.setFont("Helvetica", 7.5)
    c.setFillColor(MUTED)
    for t in range(3):
        v = lo + (hi - lo) * (t + 0.5) / 3
        c.line(x, Y(v), x + w, Y(v))
        c.drawRightString(x - 6, Y(v) - 2.5, fmt(kind, v) if kind != "dom" else "%d" % round(v))
    for i in (0, len(vals) // 2, len(vals) - 1):
        c.drawCentredString(X(i), y - 14, mname(months[i], True))
    p = c.beginPath()
    p.moveTo(X(pts[0][0]), Y(pts[0][1]))
    for i, v in pts[1:]:
        p.lineTo(X(i), Y(v))
    c.setStrokeColor(CITY_C)
    c.setLineWidth(2)
    c.setLineJoin(1)
    c.drawPath(p, stroke=1, fill=0)
    li, lv = pts[-1]
    c.setFillColor(CITY_C)
    c.circle(X(li), Y(lv), 3.5, stroke=0, fill=1)
    c.setFillColor(INK)
    c.setFont("Helvetica-Bold", 10)
    c.drawRightString(X(li), Y(lv) + 9, fmt(kind, lv))


def slide_trends(c, area):
    h = area["history"]
    heading(c, "Three-year trends", "How Brevard County\u2019s market has moved")
    charts = [("median_price", "Median list price"), ("active", "Homes for sale"), ("dom", "Median days on market"),
              ("cut_share", "Share of listings with a price cut")]
    cw, ch = 360, 120
    for i, (k, t) in enumerate(charts):
        x = 110 + (i % 2) * (cw + 90)
        y = 268 - (i // 2) * (ch + 78)
        line_chart(c, x, y, cw, ch, h["months"], h[k], t, k)


# ---- slide 3b: city vs county (paired bars)
def slide_compare(c, area, county):
    s, cs = area["stats"], county["stats"]
    heading(c, "Compared with the county", "%s vs. Brevard County" % area["name"])
    rows = [("median_price", "Median list price"), ("ppsf", "Median price per sq ft"), ("dom", "Median days on market"),
            ("cut_share", "Listings with a price cut"), ("pend_ratio", "Under contract per 100 listings")]
    lx, bx, bw = 48, 300, 470
    y = H - 150
    c.setFont("Helvetica", 10)
    c.setFillColor(CITY_C); c.roundRect(bx, y + 18, 12, 12, 2, stroke=0, fill=1)
    c.setFillColor(INK); c.drawString(bx + 18, y + 20, area["name"])
    off = bx + 40 + stringWidth(area["name"], "Helvetica", 10)
    c.setFillColor(COUNTY_C); c.roundRect(off, y + 18, 12, 12, 2, stroke=0, fill=1)
    c.setFillColor(INK); c.drawString(off + 18, y + 20, "Brevard County")
    y -= 24
    for k, label in rows:
        a, b = s.get(k), cs.get(k)
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 12)
        c.drawString(lx, y - 8, label)
        if a is not None and b:
            diff = (a / b - 1) * 100
            word = {"dom": ("longer", "shorter"), "cut_share": ("more", "fewer"), "pend_ratio": ("more", "fewer")}.get(k, ("higher", "lower"))
            note = "About the same as the county" if abs(diff) < 3 else "%d%% %s than the county" % (round(abs(diff)), word[0] if diff > 0 else word[1])
            c.setFont("Helvetica", 9.5)
            c.setFillColor(MUTED)
            c.drawString(lx, y - 24, note)
        vals = [v for v in (a, b) if v is not None]
        mx = max(vals) if vals else 1
        for j, (v, col) in enumerate(((a, CITY_C), (b, COUNTY_C))):
            yy = y - 4 - j * 17
            if v is None:
                continue
            ln = max(4, v / mx * bw)
            c.setFillColor(col)
            c.roundRect(bx, yy - 10, ln, 13, 3, stroke=0, fill=1)
            c.setFillColor(INK)
            c.setFont("Helvetica-Bold" if j == 0 else "Helvetica", 10)
            c.drawString(bx + ln + 8, yy - 7, fmt(k, v))
        c.setStrokeColor(LINE)
        c.setLineWidth(0.6)
        c.line(lx, y - 38, W - 48, y - 38)
        y -= 66


# ---- slide 4: what it means
def gauge(c, cx, cy, r, score, zn):
    zones = [(0, 35, "buyer"), (35, 65, "balanced"), (65, 100, "seller")]
    c.setLineWidth(18)
    c.setLineCap(0)
    for a, b, z in zones:
        c.setStrokeColor(Z_COL[z])
        c.setStrokeAlpha(1 if z == zn else 0.35)
        start = 180 - b * 1.8 + (0.8 if b < 100 else 0)
        extent = (b - a) * 1.8 - (0.8 if a > 0 else 0) - (0.8 if b < 100 else 0)
        c.arc(cx - r, cy - r, cx + r, cy + r, startAng=start, extent=extent)
    c.setStrokeAlpha(1)
    ang = math.radians(180 - score * 1.8)
    tip = (cx + (r - 16) * math.cos(ang), cy + (r - 16) * math.sin(ang))
    perp = (math.cos(ang + math.pi / 2) * 5, math.sin(ang + math.pi / 2) * 5)
    p = c.beginPath()
    p.moveTo(*tip)
    p.lineTo(cx + perp[0], cy + perp[1])
    p.lineTo(cx - perp[0], cy - perp[1])
    p.close()
    c.setFillColor(INK)
    c.drawPath(p, stroke=0, fill=1)
    c.circle(cx, cy, 8, stroke=0, fill=1)
    c.setFont("Helvetica", 9)
    c.setFillColor(MUTED)
    c.drawCentredString(cx - r, cy - 22, "BUYER\u2019S")
    c.drawCentredString(cx, cy + r + 16, "BALANCED")
    c.drawCentredString(cx + r, cy - 22, "SELLER\u2019S")


def takeaways(area, county):
    s = area["stats"]
    pts = []
    a, al = s.get("active"), s.get("active_ly")
    if a and al:
        p = (a / al - 1) * 100
        if p > 5:
            pts.append("There are %d%% more homes for sale than a year ago, so buyers have more choices." % round(p))
        elif p < -5:
            pts.append("There are %d%% fewer homes for sale than a year ago, so good homes face more competition." % round(abs(p)))
        else:
            pts.append("The number of homes for sale is close to where it was a year ago.")
    d, dl = s.get("dom"), s.get("dom_ly")
    if d and dl:
        if d - dl >= 5:
            pts.append("Homes are taking about %d days longer to sell than last year, which gives buyers time to negotiate." % round(d - dl))
        elif dl - d >= 5:
            pts.append("Homes are selling about %d days faster than last year, so buyers should be ready to act." % round(dl - d))
        else:
            pts.append("Time on market is about the same as last year: %d days at the median." % round(d))
    cs = s.get("cut_share")
    if cs is not None:
        pts.append("%d%% of listings have had a price cut. Pricing right from day one matters for sellers." % round(cs * 100))
    if area["kind"] == "city":
        cd = county["stats"].get("dom")
        if d and cd:
            diff = d - cd
            if abs(diff) < 5:
                pts.append("Homes here sell at about the same pace as the county overall.")
            else:
                pts.append("Homes here sell about %d days %s than the county overall." % (round(abs(diff)), "slower" if diff > 0 else "faster"))
    return pts


def slide_means(c, area, county):
    heading(c, "What it means", "What this market means for you")
    x = 48
    if area["kind"] == "county" and area.get("score") is not None:
        gauge(c, 230, 260, 120, area["score"], area["zone"])
        nm = {"buyer": "Buyer\u2019s market", "balanced": "Balanced market", "seller": "Seller\u2019s market"}[area["zone"]]
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 20)
        c.drawCentredString(230, 200, nm)
        c.setFont("Helvetica", 10)
        c.setFillColor(MUTED)
        c.drawCentredString(230, 183, "Score %d of 100, compared with the same" % area["score"])
        c.drawCentredString(230, 169, "time of year in every year since 2016")
        x = 430
    y = H - 140
    width = W - 48 - x
    for t in takeaways(area, county):
        c.setFillColor(CYAN)
        c.circle(x + 5, y + 4, 4, stroke=0, fill=1)
        y = text_block(c, x + 20, y, t, "Helvetica", 14, width - 20, INK, 1.4) - 12
    c.setFillColor(NAVY)
    c.roundRect(x, 58, width, 78, 10, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont("Helvetica-Bold", 15)
    c.drawString(x + 22, 108, "Questions about your home or your next move?")
    c.setFont("Helvetica", 12)
    c.setFillColor(HexColor("#cfe0e7"))
    c.drawString(x + 22, 84, "Call or text Garrett at %s  |  %s" % (AGENT["phone"], AGENT["web"]))


def pdf_for(area, county, path):
    c = pdfcanvas.Canvas(path, pagesize=(W, H))
    c.setTitle("%s Market Report, %s" % (area["name"], mname(area["month"])))
    c.setAuthor("Garrett Smith, REALTOR\u00ae, Blue Marlin Real Estate")
    slide_cover(c, area); c.showPage()
    slide_glance(c, area); footer(c, area, 2, 4); c.showPage()
    if area["kind"] == "county":
        slide_trends(c, area)
    else:
        slide_compare(c, area, county)
    footer(c, area, 3, 4); c.showPage()
    slide_means(c, area, county); footer(c, area, 4, 4); c.showPage()
    c.save()


def main():
    sample_mode = "--sample" in sys.argv
    data = build(sample_mode)
    os.makedirs(os.path.join(OUT, "pdf"), exist_ok=True)
    county = data["areas"][0]
    for a in data["areas"]:
        mon = dt.date(int(a["month"][:4]), int(a["month"][5:7]), 1).strftime("%b-%Y")
        a["pdf_name"] = re.sub(r"[^A-Za-z0-9]+", "-", a["name"].replace("&", "and")).strip("-") + "-Market-Report-" + mon + ".pdf"
        pdf_for(a, county, os.path.join(OUT, "pdf", a["slug"] + ".pdf"))
    with open(os.path.join(OUT, "market.json"), "w") as f:
        json.dump(data, f, separators=(",", ":"))
    log("built %d areas, county %s, ZIPs %s%s" % (len(data["areas"]), data["county_month"], data["zip_month"], " (SAMPLE DATA)" if sample_mode else ""))


if __name__ == "__main__":
    main()
