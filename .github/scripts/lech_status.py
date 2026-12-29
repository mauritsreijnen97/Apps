#!/usr/bin/env python3
"""Reads Ski Arlberg's public live info pages (lifts, ski runs, snow report, webcams)
and writes one status.json for Lech Live. Standard library only.

Usage: python3 -I lech_status.py OUT.json
"""
import html as H
import json
import re
import sys
import time
import urllib.request
from datetime import datetime, timezone

BASE = "https://www.skiarlberg.at"
UA = "LechLive/1.0 (personal ski app; reads public live info)"
REGIONS = {  # regionId values used by Ski Arlberg's own live tables
    "lech": {"id": 4, "name": "Lech Zürs", "path": "lech-zuers"},
    "warth": {"id": 327, "name": "Warth-Schröcken", "path": "warth-schroecken"},
    "stanton": {"id": 164, "name": "St. Anton", "path": "st-anton"},
}


def get(url, post=False):
    req = urllib.request.Request(url, method="POST" if post else "GET", headers={
        "User-Agent": UA, "Accept": "application/json, text/html", "X-Requested-With": "XMLHttpRequest"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read().decode("utf-8", "replace")
        except Exception:
            if attempt == 2:
                raise
            time.sleep(4)


def text(s):
    s = re.sub(r"<script.*?</script>|<style.*?</style>", " ", s, flags=re.S)
    return re.sub(r"\s+", " ", H.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def table_rows(table_html):
    rows = []
    for tr in re.findall(r"<tr>(.*?)</tr>", table_html, re.S):
        cells = {}
        for hdr, body in re.findall(r'<td headers="([^"]+)"[^>]*>(.*?)</td>', tr, re.S):
            cells.setdefault(hdr.replace("liveInfoTable-", ""), body)
        if "name" not in cells or "state" not in cells:
            continue
        focus = re.search(r"focus=([A-Za-z]_\d+(?:_group)?)", tr)
        state = text(cells["state"]).lower()
        row = {"name": text(cells["name"]), "state": state, "focus": focus.group(1) if focus else None}
        if "type" in cells:
            row["type"] = text(cells["type"])
        if "uptime" in cells:
            row["hours"] = text(cells["uptime"])
        if "difficulty" in cells:
            m = re.search(r"difficulty--([a-z-]+)", cells["difficulty"])
            row["difficulty"] = m.group(1) if m else text(cells["difficulty"]).lower()
        rows.append(row)
    return rows


def live_table(kind, region_id):
    extra = "&orderDifficulty=ASC" if kind == "slopes" else ""
    url = f"{BASE}/en/live-info/table/{kind}?regionId={region_id}&loadMore=1&orderState=ASC{extra}"
    data = json.loads(get(url, post=True))
    if not data.get("success"):
        raise RuntimeError(kind + " table not successful")
    rows = table_rows(data.get("html", ""))
    if kind == "slopes":
        for r in rows:
            m = re.match(r"^([0-9]+[a-z]?)\s+(.*)$", r["name"])
            if m:
                r["num"], r["name"] = m.group(1), m.group(2)
    return rows


def snow_report(path):
    t = text(get(f"{BASE}/en/{path}/live-info/snow-avalanche-report"))
    out = {}
    m = re.search(r"Snow depth Valley (\d+) cm Mountain (\d+) cm", t)
    if m:
        out["valley_cm"], out["mountain_cm"] = int(m.group(1)), int(m.group(2))
    m = re.search(r"Last snowfall (.{1,30}?) New snow (\d+) cm", t)
    if m:
        out["last_snowfall"], out["new_cm"] = m.group(1).strip(), int(m.group(2))
    m = re.search(r"Consistency (.{1,40}?) Avalanche warning level", t)
    if m:
        out["condition"] = m.group(1).strip()
    m = re.search(r"Avalanche warning level (.*?) Avalanche warning report", t)
    if m:
        lv = re.search(r"(Low|Moderate|Considerable|High|Very high) avalanche danger aktiv", m.group(1))
        if lv:
            names = ["Low", "Moderate", "Considerable", "High", "Very high"]
            out["avalanche_level"] = names.index(lv.group(1)) + 1
            out["avalanche_name"] = lv.group(1)
    m = re.search(r"Live temperature info (.*?) Well informed", t)
    if m:
        out["temps"] = [{"name": a.strip(), "temp": int(b)} for a, b in re.findall(r"([A-ZÄÖÜ][^°]{2,40}?) (-?\d+) °", m.group(1))]
    m = re.search(r"Lift facilities (\d+)/(\d+) open", t)
    if m:
        out["arlberg_lifts"] = [int(m.group(1)), int(m.group(2))]
    m = re.search(r"Ski runs (\d+)/(\d+) km open", t)
    if m:
        out["arlberg_km"] = [int(m.group(1)), int(m.group(2))]
    return out


def webcams(path):
    w = get(f"{BASE}/en/{path}/live-info/webcams")
    i = w.find('webcam-teaser-grid"')
    cams = []
    if i < 0:
        return cams
    for li in re.findall(r"<li>(.*?)</li>", w[i:i + 20000], re.S):
        img = re.search(r'<img src="(https://[^"]+)"', li)
        if not img:
            continue
        src = H.unescape(img.group(1))
        host = src.split("/")[2]
        if host not in ("wtvpict.feratel.com", "live-image.panomax.com", "www.foto-webcam.eu"):
            continue
        t = text(li).replace("Go to webcam", "").strip()
        alt = re.search(r"([\d.]+) m", t)
        temp = re.search(r"(-?\d+)° C", t)
        name = re.sub(r"^.*?(Lech – Oberlech – Zürs|Warth-Schröcken|St\. Anton – St\. Christoph – Stuben)\s*", "", t).strip()
        cams.append({"name": name or t, "img": src, "alt_m": int(alt.group(1).replace(".", "")) if alt else None,
                     "temp": int(temp.group(1)) if temp else None})
    return cams


def main(out):
    result = {"updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "source": "skiarlberg.at", "regions": {}}
    errors = []
    for key, r in REGIONS.items():
        reg = {"name": r["name"]}
        for kind in ("lifts", "slopes"):
            try:
                reg[kind] = live_table(kind, r["id"])
            except Exception as e:  # keep the other parts
                errors.append(f"{key} {kind}: {e}")
        result["regions"][key] = reg
    for key in ("lech",):
        try:
            result["snow"] = snow_report(REGIONS[key]["path"])
        except Exception as e:
            errors.append(f"snow: {e}")
        try:
            result["webcams"] = webcams(REGIONS[key]["path"])
        except Exception as e:
            errors.append(f"webcams: {e}")
    if errors:
        result["errors"] = errors
    lech = result["regions"]["lech"]
    if not lech.get("lifts"):
        print("No Lech lifts read; keeping the previous file.", errors, file=sys.stderr)
        sys.exit(2)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))
    print("lifts", {k: len(v.get("lifts", [])) for k, v in result["regions"].items()},
          "slopes", {k: len(v.get("slopes", [])) for k, v in result["regions"].items()}, "errors", errors)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "status.json")
