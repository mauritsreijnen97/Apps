/* Lech Live: ski map, 3D sun and shade, weather, spots and SOS for Lech Zürs am Arlberg.
   Data is loaded in the visitor's browser: OpenStreetMap (Overpass API), Open-Meteo,
   OpenTopoMap tiles and AWS terrain tiles. Nothing is sent anywhere else. */
(function () {
  "use strict";

  var TZ = "Europe/Vienna";
  var BBOX = { s: 47.10, w: 10.03, n: 47.29, e: 10.32 }; // Lech, Zürs, Warth, Schröcken, Stuben, St. Christoph, St. Anton
  var TOP_ELEV = 2350;
  var PLACES = [
    { id: "lech", name: "Lech", lat: 47.2085, lon: 10.1419, alt: 1444 },
    { id: "oberlech", name: "Oberlech", lat: 47.2128, lon: 10.1326, alt: 1660 },
    { id: "zuers", name: "Zürs", lat: 47.1703, lon: 10.1678, alt: 1717 },
    { id: "warth", name: "Warth", lat: 47.2555, lon: 10.1820, alt: 1495 },
    { id: "schroecken", name: "Schröcken", lat: 47.2581, lon: 10.0928, alt: 1269 },
    { id: "stuben", name: "Stuben", lat: 47.1361, lon: 10.1506, alt: 1407 },
    { id: "stchristoph", name: "St. Christoph", lat: 47.1309, lon: 10.2210, alt: 1800 },
    { id: "stanton", name: "St. Anton", lat: 47.1297, lon: 10.2684, alt: 1304 }
  ];
  var LS = {
    place: "lechlive-place", wx: "lechlive-wx2", osm: "lechlive-osm2", ratings: "lechlive-ratings", status: "lechlive-status1"
  };

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function rad(d) { return d * Math.PI / 180; }
  function deg(r) { return r * 180 / Math.PI; }
  function distM(a, b, c, d) { // lat1, lon1, lat2, lon2
    var R = 6371000, p1 = rad(a), p2 = rad(c), dp = rad(c - a), dl = rad(d - b);
    var x = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  var fmtHM = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  var fmtDay = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
  function partsIn(date) {
    var p = {};
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(date).forEach(function (x) { p[x.type] = x.value; });
    return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
  }
  function tzOffsetMin(date) {
    var p = partsIn(date);
    return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - date.getTime()) / 60000);
  }
  function viennaDate(y, m, d, minutes) { // local Vienna wall time -> Date
    var guess = Date.UTC(y, m - 1, d, 0, minutes);
    var off = tzOffsetMin(new Date(guess));
    var t = guess - off * 60000;
    var off2 = tzOffsetMin(new Date(t));
    if (off2 !== off) t = guess - off2 * 60000;
    return new Date(t);
  }
  function hmFromIso(s) { return s ? s.slice(11, 16) : "–"; } // Open-Meteo returns local time strings
  function compassName(a) { return ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round(((a % 360) + 360) % 360 / 22.5) % 16]; }

  /* ---------- sun position (after SunCalc, V. Agafonkin, BSD) ---------- */
  var SUN = (function () {
    var dayMs = 864e5, J1970 = 2440588, J2000 = 2451545, e = rad(23.4397);
    function toDays(date) { return date.valueOf() / dayMs - 0.5 + J1970 - J2000; }
    function ra(l, b) { return Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)); }
    function dec(l, b) { return Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l)); }
    function pos(date, lat, lng) {
      var lw = rad(-lng), phi = rad(lat), d = toDays(date);
      var M = rad(357.5291 + 0.98560028 * d);
      var C = rad(1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
      var L = M + C + rad(102.9372) + Math.PI;
      var dc = dec(L, 0), r = ra(L, 0);
      var H = rad(280.16 + 360.9856235 * d) - lw - r;
      var az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dc) * Math.cos(phi));
      var alt = Math.asin(Math.sin(phi) * Math.sin(dc) + Math.cos(phi) * Math.cos(dc) * Math.cos(H));
      return { az: (deg(az) + 180 + 360) % 360, alt: deg(alt) }; // az: compass degrees from north
    }
    function times(y, m, d, lat, lng) { // sunrise/sunset in local minutes, flat horizon
      var rise = null, set = null, prev = null;
      for (var mi = 0; mi <= 1440; mi += 2) {
        var a = pos(viennaDate(y, m, d, mi), lat, lng).alt + 0.833;
        if (prev != null) {
          if (prev < 0 && a >= 0 && rise == null) rise = mi - 2 + 2 * (-prev / (a - prev));
          if (prev >= 0 && a < 0) set = mi - 2 + 2 * (prev / (prev - a));
        }
        prev = a;
      }
      return { rise: rise, set: set };
    }
    return { pos: pos, times: times };
  })();
  function minToHM(m) { if (m == null) return "–"; m = Math.round(m); return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }

  /* ---------- tabs ---------- */
  var TABS = ["today", "lifts", "map", "weather", "spots"];
  var current = null;
  function go(name, opts) {
    if (name === "3d") { mapView = "3d"; name = "map"; }
    if (TABS.indexOf(name) < 0) name = "today";
    TABS.forEach(function (t) { $("tab-" + t).hidden = t !== name; });
    Array.prototype.forEach.call(document.querySelectorAll("#tabbar button"), function (b) { b.classList.toggle("on", b.dataset.go === name); });
    if (location.hash.slice(1) !== name) history.replaceState(null, "", name === "today" ? location.pathname + location.search : "#" + name);
    current = name;
    if (name === "map") showMapView(mapView);
    if (!opts || !opts.keepScroll) window.scrollTo(0, 0);
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-go]");
    if (b) { e.preventDefault(); go(b.dataset.go); }
    var c = e.target.closest("[data-close]");
    if (c) closeSheet(c.closest(".sheet-bg"));
  });
  window.addEventListener("hashchange", function () { var h = location.hash.slice(1); if (h && h !== current) go(h); });

  /* map tab: official Intermaps map or our live map */
  var OFFICIAL = "https://skiarlberg.intermaps.com/skiarlberg?lang=en&zoomRegion=lech_zuers";
  var mapView = "official";
  function officialSrc(focus) { return focus ? "https://skiarlberg.intermaps.com/skiarlberg?focus=" + encodeURIComponent(focus) + "&lang=en&ctrlZoom=true&zoomCalculationMode=fit" : OFFICIAL; }
  function showMapView(v, focus) {
    mapView = v;
    Array.prototype.forEach.call(document.querySelectorAll("#mapSeg button"), function (b) { b.classList.toggle("on", b.dataset.mv === v); });
    var off = v === "official";
    $("officialHost").hidden = !off; $("officialBar").hidden = !off;
    $("mapHost").hidden = off; $("liveBar").hidden = v !== "live"; $("sunPanel").hidden = v !== "3d";
    $("tab-map").classList.toggle("sun", v === "3d"); $("tab-map").classList.toggle("official", v === "official");
    if (off) { var f = $("officialMap"), src = officialSrc(focus); if (focus || !f.getAttribute("src")) f.setAttribute("src", src); }
    else if (current === "map") MAP.show(v === "3d" ? "3d" : "map");
  }
  Array.prototype.forEach.call(document.querySelectorAll("#mapSeg button"), function (b) { b.addEventListener("click", function () { showMapView(b.dataset.mv); }); });
  document.addEventListener("click", function (e) { var b = e.target.closest("[data-official]"); if (b) { e.preventDefault(); go("map"); showMapView("official", b.dataset.official); } });

  function openSheet(s) { s.hidden = false; }
  function closeSheet(s) { if (s) s.hidden = true; }
  Array.prototype.forEach.call(document.querySelectorAll(".sheet-bg"), function (bg) {
    bg.addEventListener("click", function (e) { if (e.target === bg) closeSheet(bg); });
  });

  /* ---------- SOS ---------- */
  $("sosOpen").addEventListener("click", function () { openSheet($("sosSheet")); });
  function dms(v, pos, neg) {
    var a = Math.abs(v), d = Math.floor(a), mf = (a - d) * 60, m = Math.floor(mf), s = (mf - m) * 60;
    return d + "°" + String(m).padStart(2, "0") + "'" + s.toFixed(1).padStart(4, "0") + '" ' + (v >= 0 ? pos : neg);
  }
  $("posBtn").addEventListener("click", function () {
    var out = $("posOut");
    if (!navigator.geolocation) { out.textContent = "This phone can't share its position here."; return; }
    out.textContent = "Finding your position…";
    navigator.geolocation.getCurrentPosition(function (p) {
      var c = p.coords;
      out.innerHTML = "<pre>" + c.latitude.toFixed(5) + " N, " + c.longitude.toFixed(5) + " E\n" +
        dms(c.latitude, "N", "S") + "  " + dms(c.longitude, "E", "W") +
        (c.altitude != null ? "\nAltitude about " + Math.round(c.altitude) + " m" : "") +
        "\nAccurate to about " + Math.round(c.accuracy) + " m</pre>";
    }, function (err) {
      out.textContent = err.code === 1 ? "Location is off for this site. Turn it on in Settings to show your position." : "Your position couldn't be found just now. Try again in the open.";
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 });
  });

  /* ---------- places ---------- */
  var place = PLACES[0];
  function setPlace(p, manual) {
    place = p;
    if (manual) lsSet(LS.place, p.id);
    $("placeName").textContent = p.name;
    var img = { lech: "lech", oberlech: "lech", zuers: "zuers", warth: "warth", schroecken: "warth", stuben: "stanton", stchristoph: "stanton", stanton: "stanton" }[p.id] || "lech";
    var hi = $("heroImg"), nsrc = "./img/" + img + ".webp" + (img === "lech" ? "?v=2" : "");
    if (hi.getAttribute("src") !== nsrc) hi.setAttribute("src", nsrc);
    $("placeAlt").textContent = p.alt + " m";
    $("wxSegVillage").textContent = p.name + " " + p.alt + " m";
    loadWeather(false);
  }
  function nearestPlace(lat, lon) {
    var best = null, bd = 1e12;
    PLACES.forEach(function (p) { var d = distM(lat, lon, p.lat, p.lon); if (d < bd) { bd = d; best = p; } });
    return { place: best, dist: bd };
  }
  function renderPlaceList() {
    var list = $("placeList"); list.innerHTML = "";
    PLACES.forEach(function (p) {
      var b = el("button", p.id === place.id ? "on" : "", esc(p.name) + "<span>" + p.alt + " m</span>");
      b.addEventListener("click", function () { setPlace(p, true); closeSheet($("placeSheet")); });
      list.appendChild(b);
    });
  }
  $("placeBtn").addEventListener("click", function () { renderPlaceList(); openSheet($("placeSheet")); });
  $("placeNearest").addEventListener("click", function () {
    var btn = $("placeNearest");
    if (!navigator.geolocation) return;
    btn.textContent = "Finding you…";
    navigator.geolocation.getCurrentPosition(function (pos) {
      var n = nearestPlace(pos.coords.latitude, pos.coords.longitude);
      btn.textContent = "Use my location";
      if (n.dist > 15000) { btn.textContent = "You're outside the Arlberg, so Lech stays"; setPlace(PLACES[0], true); return; }
      setPlace(n.place, true); closeSheet($("placeSheet"));
    }, function () { btn.textContent = "Location is off for this site"; }, { timeout: 15000, maximumAge: 60000 });
  });

  /* ---------- weather (Open-Meteo) ---------- */
  var WX = null, wxView = 0, wxDay = null;
  var WMO = {
    0: ["Clear", "☀️", "🌙"], 1: ["Mostly clear", "🌤️", "🌙"], 2: ["Partly cloudy", "⛅", "☁️"], 3: ["Overcast", "☁️", "☁️"],
    45: ["Fog", "🌫️"], 48: ["Freezing fog", "🌫️"], 51: ["Light drizzle", "🌦️", "🌧️"], 53: ["Drizzle", "🌦️", "🌧️"], 55: ["Heavy drizzle", "🌧️"],
    56: ["Freezing drizzle", "🌧️"], 57: ["Freezing drizzle", "🌧️"], 61: ["Light rain", "🌦️", "🌧️"], 63: ["Rain", "🌧️"], 65: ["Heavy rain", "🌧️"],
    66: ["Freezing rain", "🌧️"], 67: ["Freezing rain", "🌧️"], 71: ["Light snow", "🌨️"], 73: ["Snow", "🌨️"], 75: ["Heavy snow", "❄️"], 77: ["Snow grains", "🌨️"],
    80: ["Rain showers", "🌦️", "🌧️"], 81: ["Rain showers", "🌧️"], 82: ["Heavy showers", "🌧️"], 85: ["Snow showers", "🌨️"], 86: ["Heavy snow showers", "❄️"],
    95: ["Thunderstorm", "⛈️"], 96: ["Thunderstorm with hail", "⛈️"], 99: ["Thunderstorm with hail", "⛈️"]
  };
  var IC = (function () {
    var S = "<svg viewBox='0 0 48 48' fill='none' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'>";
    var sun = "<circle cx='24' cy='24' r='8' fill='#f3b23a' stroke='#e19a14' stroke-width='2'/><g stroke='#e19a14' stroke-width='2.6'><path d='M24 6v5M24 37v5M6 24h5M37 24h5M11.3 11.3l3.5 3.5M33.2 33.2l3.5 3.5M11.3 36.7l3.5-3.5M33.2 14.8l3.5-3.5'/></g>";
    var moon = "<path d='M30 9a14 14 0 1 0 9 22A12 12 0 0 1 30 9z' fill='#e6e2f2' stroke='#8a86a8' stroke-width='2'/>";
    var cloud = function (x, y, c) { return "<path transform='translate(" + (x || 0) + "," + (y || 0) + ")' d='M15 36h19a8 8 0 0 0 .7-16A11 11 0 0 0 13.8 18 9 9 0 0 0 15 36z' fill='" + (c || "#eef1f5") + "' stroke='#8592a3' stroke-width='2'/>"; };
    var drops = "<g stroke='#2f74d0' stroke-width='2.6'><path d='M18 40l-2 5M25 40l-2 5M32 40l-2 5'/></g>";
    var flakes = "<g fill='#2f74d0'><circle cx='17' cy='42' r='2'/><circle cx='25' cy='44' r='2'/><circle cx='33' cy='42' r='2'/></g>";
    var bolt = "<path d='M25 36l-4 7h5l-3 5' stroke='#e19a14' stroke-width='2.6'/>";
    var fog = "<g stroke='#8592a3' stroke-width='2.6'><path d='M9 20h30M6 28h36M11 36h26'/></g>";
    function pick(code, night) {
      var hi = night ? "<g transform='translate(-6,-5) scale(.75)'>" + moon + "</g>" : "<g transform='translate(-5,-5) scale(.75)'>" + sun + "</g>";
      if (code === 0) return night ? moon : sun;
      if (code === 1 || code === 2) return hi + cloud(3, 2);
      if (code === 3) return cloud(0, -2, "#e3e7ed");
      if (code === 45 || code === 48) return fog;
      if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].indexOf(code) >= 0) return cloud(0, -5) + drops;
      if ([71, 73, 75, 77, 85, 86].indexOf(code) >= 0) return cloud(0, -5) + flakes;
      if (code >= 95) return cloud(0, -5) + bolt;
      return cloud(0, -2);
    }
    return function (code, night) { return S + pick(code, night) + "</svg>"; };
  })();
  function wmo(code, isDay) { var w = WMO[code] || ["–", "·"]; return { text: w[0], icon: IC(code, isDay === 0) }; }
  function tC(v) { return String(Math.round(v)).replace("-", "−"); }
  function cm(v) { if (v == null) return "–"; return v < 0.5 ? (v > 0 ? "<1" : "0") : String(Math.round(v)); }

  function wxUrl(lite) {
    var base = "https://api.open-meteo.com/v1/forecast?latitude=" + place.lat + "," + place.lat + "&longitude=" + place.lon + "," + place.lon +
      "&elevation=" + place.alt + "," + TOP_ELEV + "&timezone=" + encodeURIComponent(TZ) + "&forecast_days=7&wind_speed_unit=kmh";
    var cur = "temperature_2m,apparent_temperature,weather_code,cloud_cover,wind_speed_10m,wind_gusts_10m,wind_direction_10m,is_day,snowfall";
    var hr = "temperature_2m,weather_code,snowfall,precipitation_probability,wind_speed_10m,wind_gusts_10m,is_day" + (lite ? "" : ",freezing_level_height,snow_depth");
    var dy = "weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,sunrise,sunset,wind_gusts_10m_max,precipitation_probability_max";
    return base + "&current=" + cur + "&hourly=" + hr + "&daily=" + dy;
  }
  function loadWeather(force) {
    var cached = lsGet(LS.wx);
    if (!force && cached && cached.place === place.id && Date.now() - cached.t < 30 * 60000) { WX = cached.data; renderWeather(); return; }
    if (cached && cached.place === place.id) { WX = cached.data; renderWeather(); }
    fetchJson(wxUrl(false)).catch(function () { return fetchJson(wxUrl(true)); }).then(function (data) {
      if (!Array.isArray(data) || data.length < 2) throw new Error("bad weather");
      WX = data; lsSet(LS.wx, { t: Date.now(), place: place.id, data: data }); renderWeather();
    }).catch(function () {
      if (!WX) {
        $("heroWx").textContent = "Weather unavailable"; $("heroTemp").textContent = ""; $("heroIc").innerHTML = "";
        var msg = "<div class='empty'><p>The weather forecast didn't load.</p><button class='btn small' data-retry='wx'>Try again</button></div>";
        $("todayHours").innerHTML = msg; $("wxNow").innerHTML = msg;
      }
    });
  }
  function fetchJson(url, opts, ms) {
    var ctl = "AbortController" in window ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, ms || 20000) : null;
    var o = opts || {}; if (ctl) o.signal = ctl.signal;
    return fetch(url, o).then(function (r) { clearTimeout(timer); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  }
  function nowIndex(h) { // index of the current local hour in hourly.time
    var p = partsIn(new Date());
    var key = p.y + "-" + String(p.m).padStart(2, "0") + "-" + String(p.d).padStart(2, "0") + "T" + String(p.h).padStart(2, "0") + ":00";
    var i = h.time.indexOf(key); return i < 0 ? 0 : i;
  }
  function sumNext(arr, i, n) { var s = 0; for (var k = i; k < Math.min(arr.length, i + n); k++) s += arr[k] || 0; return s; }
  function hourCell(h, i) {
    var w = wmo(h.weather_code[i], h.is_day ? h.is_day[i] : 1);
    var sn = h.snowfall[i] > 0.05 ? cm(h.snowfall[i]) + " cm" : "";
    return "<div class='hr'><span>" + h.time[i].slice(11, 13) + ":00</span>" + w.icon + "<b>" + tC(h.temperature_2m[i]) + "°</b><span class='sn'>" + sn + "</span></div>";
  }
  function renderWeather() {
    if (!WX) return;
    var v = WX[0], t = WX[1], c = v.current, h = v.hourly, i = nowIndex(h);
    var w = wmo(c.weather_code, c.is_day);
    $("heroTemp").textContent = tC(c.temperature_2m) + "°";
    $("heroIc").innerHTML = w.icon;
    $("heroWx").textContent = w.text + ", feels " + tC(c.apparent_temperature) + "°";
    var hero = $("hero");
    hero.classList.toggle("night", c.is_day === 0);
    hero.classList.toggle("grey", c.is_day !== 0 && (c.weather_code >= 3 || c.cloud_cover > 75));
    hero.classList.toggle("snowing", [71, 73, 75, 77, 85, 86].indexOf(c.weather_code) >= 0);

    var fz = h.freezing_level_height && h.freezing_level_height[i];
    $("wxFacts").innerHTML = "<div>Top 2350 m<b>" + tC(t.current.temperature_2m) + "°</b></div>" +
      "<div>Snow 24 h<b>" + cm(sumNext(t.hourly.snowfall, i, 24)) + " cm</b></div>" +
      "<div>" + (fz != null ? "Freezing level<b>" + (Math.round(fz / 50) * 50) + " m</b>" : "Sunset<b>" + hmFromIso(v.daily.sunset[0]) + "</b>") + "</div>";
    var hs = ""; for (var k = i; k < Math.min(h.time.length, i + 8); k++) hs += hourCell(h, k);
    $("todayHours").innerHTML = hs;
    renderWxTab();
  }
  function renderWxTab() {
    if (!WX) return;
    var v = WX[wxView], c = v.current, h = v.hourly, d = v.daily, i = nowIndex(h);
    var w = wmo(c.weather_code, c.is_day);
    var depth = h.snow_depth && h.snow_depth[i] != null ? Math.round(h.snow_depth[i] * 100) + " cm" : "–";
    var fz = h.freezing_level_height && h.freezing_level_height[i] != null ? (Math.round(h.freezing_level_height[i] / 50) * 50) + " m" : "–";
    $("wxNow").innerHTML =
      "<span class='ic'>" + w.icon + "</span><span class='big'>" + tC(c.temperature_2m) + "°</span>" +
      "<span class='cond'>" + w.text + ", feels " + tC(c.apparent_temperature) + "°</span>" +
      "<div class='wx-grid'>" +
      "<div><span>Wind</span><b>" + Math.round(c.wind_speed_10m) + " km/h " + compassName(c.wind_direction_10m) + "</b></div>" +
      "<div><span>Gusts</span><b>" + Math.round(c.wind_gusts_10m) + " km/h</b></div>" +
      "<div><span>New snow 24 h</span><b>" + cm(sumNext(h.snowfall, i, 24)) + " cm</b></div>" +
      "<div><span>Snow (model)</span><b>" + depth + "</b></div>" +
      "<div><span>Freezing level</span><b>" + fz + "</b></div>" +
      "<div><span>Daylight</span><b>" + hmFromIso(d.sunrise[0]) + "–" + hmFromIso(d.sunset[0]) + "</b></div></div>";
    var start = i, title = "Next 24 hours";
    if (wxDay != null) { start = h.time.indexOf(d.time[wxDay] + "T00:00"); title = fmtDay.format(new Date(d.time[wxDay] + "T12:00:00Z")); if (start < 0) start = i; }
    $("wxHoursTitle").textContent = title;
    var hs = ""; for (var k = start; k < Math.min(h.time.length, start + 24); k++) hs += hourCell(h, k);
    $("wxHours").innerHTML = hs;
    var ds = $("wxDays"); ds.innerHTML = "";
    d.time.forEach(function (day, j) {
      var dw = wmo(d.weather_code[j], 1);
      var b = el("button", "day" + (wxDay === j ? " on" : ""),
        "<span>" + (j === 0 ? "Today" : fmtDay.format(new Date(day + "T12:00:00Z")).replace(",", "")) + "</span>" + dw.icon +
        "<span class='sn'>" + (d.snowfall_sum[j] >= 0.5 ? cm(d.snowfall_sum[j]) + " cm" : "") + "</span>" +
        "<span class='t'>" + tC(d.temperature_2m_max[j]) + "° <span>" + tC(d.temperature_2m_min[j]) + "°</span></span>");
      b.addEventListener("click", function () { wxDay = wxDay === j ? null : j; renderWxTab(); });
      ds.appendChild(b);
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll("#wxSeg button"), function (b) {
    b.addEventListener("click", function () {
      wxView = +b.dataset.wx;
      Array.prototype.forEach.call(document.querySelectorAll("#wxSeg button"), function (x) { x.classList.toggle("on", x === b); });
      renderWxTab();
    });
  });


  /* ---------- live status from Ski Arlberg (read by the GitHub job about every 10 minutes) ---------- */
  var STATUS_URL = "https://raw.githubusercontent.com/mauritsreijnen97/Apps/lech-live-data/status.json";
  var ST = null, stRegion = "lech", stView = "lifts", stFilter = "all", stListeners = [];
  var REGION_OF_PLACE = { lech: "lech", oberlech: "lech", zuers: "lech", warth: "warth", schroecken: "warth", stuben: "stanton", stchristoph: "stanton", stanton: "stanton" };
  var REGION_NAME = { lech: "Lech Zürs", warth: "Warth-Schröcken", stanton: "St. Anton" };
  function onStatus(f) { stListeners.push(f); if (ST) f(); }
  function loadStatus() {
    var c = lsGet(LS.status);
    if (c && c.data && !ST) { ST = c.data; statusReady(); }
    fetchJson(STATUS_URL + "?t=" + Math.floor(Date.now() / 120000), { cache: "no-store" }, 20000).then(function (d) {
      if (!d || !d.regions || !d.regions.lech) throw new Error("bad status");
      if (!ST || d.updated !== ST.updated) { ST = d; lsSet(LS.status, { t: Date.now(), data: d }); statusReady(); } else renderFresh();
    }).catch(function () {
      if (ST) return;
      var m = "The live status didn't load. Ski Arlberg's own page has it.";
      $("fresh").innerHTML = esc(m) + " <a href='https://www.skiarlberg.at/en/lech-zuers/live-info/cable-cars-lifts' target='_blank' rel='noopener'>Open Ski Arlberg</a>";
      $("fresh2").innerHTML = $("fresh").innerHTML; $("liveBadge").textContent = "Offline"; $("liveBadge").className = "live-badge off";
      $("liveList").innerHTML = "<div class='empty'><p>" + esc(m) + "</p><button class='btn small' data-retry='status'>Try again</button></div>";
    });
  }
  function statusReady() { stListeners.forEach(function (f) { f(); }); renderLive(); }
  function ageMin() { return ST ? Math.round((Date.now() - Date.parse(ST.updated)) / 60000) : null; }
  function renderFresh() {
    if (!ST) return;
    var a = ageMin(), t = fmtHM.format(new Date(ST.updated));
    var txt = "Read from Ski Arlberg at " + t + (a != null && a >= 1 ? " (" + (a < 90 ? a + " min" : Math.round(a / 60) + " h") + " ago)" : " (just now)");
    var lp = partsIn(new Date()), lm = lp.h * 60 + lp.mi, up = partsIn(new Date(ST.updated)), um = up.h * 60 + up.mi;
    var sameDay = up.y === lp.y && up.m === lp.m && up.d === lp.d;
    var offHours = lm >= 17 * 60 + 30 || lm < 8 * 60;
    // Ski Arlberg reports during the ski day (about 8:00 to 17:00). In the evening and at night a late-afternoon reading is the latest there is.
    var final = offHours && a < 18 * 60 && (um >= 15 * 60 || !sameDay);
    var state = final ? "final" : a > 40 ? "old" : "";
    if (final) txt = "Today's final report, read at " + t + ". Ski Arlberg updates again in the morning.";
    else if (a > 40) txt += ". That's older than usual, so check Ski Arlberg's live page before you rely on it.";
    ["fresh", "fresh2"].forEach(function (id) { $(id).textContent = txt; $(id).className = "fresh" + (state ? " " + state : ""); });
    var bd = $("liveBadge"); bd.textContent = final ? "Final report" : a > 40 ? "Not current" : "Live"; bd.className = "live-badge" + (state ? " " + state : "");
  }
  function countOpen(arr) { var o = 0; (arr || []).forEach(function (x) { if (x.state === "open") o++; }); return o; }
  var AVAL_COLORS = ["#ccff66", "#ffff00", "#ff9900", "#ff0000", "#8b0000"];
  function renderLive() {
    if (!ST) return;
    var r = ST.regions.lech;
    var nl = (r.lifts || []).length, ns = (r.slopes || []).length, ol = countOpen(r.lifts), os = countOpen(r.slopes);
    $("sLifts").textContent = ol + "/" + nl; $("sRuns").textContent = os + "/" + ns;
    $("barLifts").style.width = (nl ? ol / nl * 100 : 0) + "%"; $("barRuns").style.width = (ns ? os / ns * 100 : 0) + "%";
    var closed = (r.lifts || []).filter(function (l) { return l.state !== "open"; }).map(function (l) { return l.name; });
    $("closedLine").innerHTML = closed.length ? "Closed in Lech Zürs:<br>" + closed.slice(0, 8).map(function (n) { return "<span class='tag'>" + esc(n) + "</span>"; }).join("") + (closed.length > 8 ? " <span class='muted'>and " + (closed.length - 8) + " more</span>" : "") : "<span class='ok'>All Lech Zürs lifts are open.</span>";
    renderFresh();
    var sn = ST.snow;
    if (sn && sn.mountain_cm != null) {
      $("snowCard").hidden = false;
      var av = sn.avalanche_level ? "<span class='aval' style='background:" + AVAL_COLORS[sn.avalanche_level - 1] + "'>" + sn.avalanche_level + "</span>" + esc(sn.avalanche_name) : "–";
      $("snowTop").textContent = sn.mountain_cm + " cm"; $("snowValley").textContent = sn.valley_cm + " cm";
      var cap = function (x) { x = String(x || "–"); return x.charAt(0).toUpperCase() + x.slice(1); };
      var g = "<div><dt>New snow</dt><dd>" + (sn.new_cm != null ? sn.new_cm + " cm" : "–") + "</dd></div><div><dt>Last snowfall</dt><dd>" + esc(cap(sn.last_snowfall)) + "</dd></div>" +
        "<div><dt>Conditions</dt><dd>" + esc(cap(sn.condition)) + "</dd></div><div><dt>Avalanche</dt><dd>" + av + "</dd></div>";
      $("snowFacts").innerHTML = g;
      $("snowTemps").innerHTML = (sn.temps || []).slice(0, 6).map(function (t) { return "<span>" + esc(t.name.split(",")[0]) + "<b>" + String(t.temp).replace("-", "−") + "°</b></span>"; }).join("");
    }
    var cams = ST.webcams || [];
    if (cams.length) {
      $("camCard").hidden = false;
      var box = $("cams"); box.innerHTML = "";
      cams.forEach(function (c) {
        var src = c.img + (c.img.indexOf("?") < 0 ? "?" : "&") + "t=" + Math.floor(Date.now() / 600000);
        var b = el("button", "cam", "<img loading='lazy' alt='' src='" + esc(src) + "'><b>" + esc(c.name) + "</b><span>" + (c.alt_m ? c.alt_m + " m" : "") + (c.temp != null ? " · " + c.temp + "°" : "") + "</span>");
        b.querySelector("img").addEventListener("error", function () { b.hidden = true; if (!box.querySelector(".cam:not([hidden])")) $("camCard").hidden = true; });
        b.addEventListener("click", function () { $("camTitle").textContent = c.name; $("camBig").src = src; $("camInfo").textContent = "Webcam image via Ski Arlberg" + (c.alt_m ? " · " + c.alt_m + " m" : ""); openSheet($("camSheet")); });
        box.appendChild(b);
      });
    }
    renderLiveList();
  }
  function renderLiveList() {
    if (!ST) return;
    var reg = ST.regions[stRegion] || {}, items = (reg[stView] || []).slice();
    var box = $("liveList"); box.innerHTML = "";
    var word = stView === "lifts" ? "lifts" : "pistes";
    $("listSum").textContent = items.length ? countOpen(items) + " of " + items.length + " " + word + " open" : REGION_NAME[stRegion];
    var shown = items.filter(function (x) { return stFilter === "all" || (stFilter === "open" ? x.state === "open" : x.state !== "open"); });
    if (!items.length) { box.innerHTML = "<div class='empty'><p>No " + word + " in Ski Arlberg's live list for " + REGION_NAME[stRegion] + " just now.</p></div>"; return; }
    if (!shown.length) { box.innerHTML = "<div class='empty'><p>" + (stFilter === "closed" ? "Nothing is closed. Every " + word.slice(0, -1) + " in " + REGION_NAME[stRegion] + " is open." : "Nothing is open right now.") + "</p></div>"; return; }
    var byNum = function (a, b) { return (parseInt(a.num, 10) || 999) - (parseInt(b.num, 10) || 999) || a.name.localeCompare(b.name); };
    var byName = function (a, b) { return a.name.localeCompare(b.name, "de"); };
    var notOpen = shown.filter(function (x) { return x.state !== "open"; }).sort(stView === "lifts" ? byName : byNum);
    var open = shown.filter(function (x) { return x.state === "open"; }).sort(stView === "lifts" ? byName : byNum);
    [["Closed or not reported", notOpen], ["Open", open]].forEach(function (grp) {
      if (!grp[1].length) return;
      box.appendChild(el("div", "list-sec", grp[0] + " · " + grp[1].length));
      grp[1].forEach(function (x) {
        var cls = x.state === "open" ? "" : x.state === "closed" ? "closed" : "unknown";
        var title, sub;
        if (stView === "lifts") { title = esc(x.name); sub = esc(x.type || "") + (x.hours ? " · " + esc(String(x.hours).replace(/\s*-\s*/, "–")) : ""); }
        else { title = (x.num ? "<span class='num " + esc(x.difficulty) + "'>" + esc(x.num) + "</span>" : "") + esc(x.name); sub = { easy: "Easy", medium: "Medium", hard: "Difficult", route: "Ski route" }[x.difficulty] || esc(x.type || ""); }
        var label = { open: "Open", closed: "Closed" }[x.state] || "Not reported";
        var b = el("button", "row", "<div><b>" + title + "</b><span class='sub'>" + sub + "</span></div><span class='pill " + cls + "'>" + label + "</span>");
        b.addEventListener("click", function () { mapView = "live"; go("map"); MAP.focusLive(stView, stRegion, x); });
        box.appendChild(b);
      });
    });
  }
  function chipGroup(id, attr, fn) {
    Array.prototype.forEach.call(document.querySelectorAll("#" + id + " button"), function (b) {
      b.addEventListener("click", function () {
        Array.prototype.forEach.call(document.querySelectorAll("#" + id + " button"), function (x) { x.classList.toggle("on", x === b); });
        fn(b.dataset[attr]);
      });
    });
  }
  chipGroup("regionChips", "region", function (v) { stRegion = v; renderLiveList(); });
  chipGroup("lvSeg", "lv", function (v) { stView = v; renderLiveList(); });
  chipGroup("stateChips", "st", function (v) { stFilter = v; renderLiveList(); });
  document.addEventListener("click", function (e) {
    var b = e.target.closest(".stat[data-lv]"); if (!b) return;
    stView = b.dataset.lv; stRegion = "lech";
    Array.prototype.forEach.call(document.querySelectorAll("#lvSeg button"), function (x) { x.classList.toggle("on", x.dataset.lv === stView); });
    Array.prototype.forEach.call(document.querySelectorAll("#regionChips button"), function (x) { x.classList.toggle("on", x.dataset.region === "lech"); });
    renderLiveList();
  });
  /* matching OpenStreetMap lines to the live status, by name for lifts and by number for pistes */
  function norm(s) {
    return String(s || "").toLowerCase().replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss")
      .replace(/\b(i{1,3}|iv)\b/g, function (m) { return { i: "1", ii: "2", iii: "3", iv: "4" }[m]; }).replace(/[^a-z0-9]/g, "");
  }
  function core(s) { return norm(s).replace(/(sesselbahn|sessellift|gondelbahn|seilbahn|schlepplift|bahn|lift|jet)/g, ""); }
  function regionOfPoint(lat, lon) { return REGION_OF_PLACE[nearestPlace(lat, lon).place.id]; }
  function liftStatus(name, lat, lon) {
    if (!ST || !name) return null;
    var n = norm(name), c = core(name), reg = regionOfPoint(lat, lon), best = null;
    ["lech", "warth", "stanton"].sort(function (a, b) { return (a === reg ? -1 : 0) - (b === reg ? -1 : 0); }).some(function (k) {
      var list = (ST.regions[k] || {}).lifts || [];
      for (var i = 0; i < list.length; i++) if (norm(list[i].name) === n) { best = list[i]; return true; }
      for (i = 0; i < list.length; i++) { var lc = core(list[i].name); if (c.length >= 4 && lc === c) { best = list[i]; return true; } }
      return false;
    });
    return best;
  }
  function slopeStatus(ref, lat, lon) {
    if (!ST || !ref) return null;
    var list = ((ST.regions[regionOfPoint(lat, lon)] || {}).slopes) || [], r = String(ref).trim().toLowerCase();
    for (var i = 0; i < list.length; i++) if (String(list[i].num || "").toLowerCase() === r) return list[i];
    return null;
  }

  /* ---------- OpenStreetMap data (Overpass) ---------- */
  var OSM = null, osmListeners = [];
  var OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
  function overpassQuery() {
    var b = "(" + BBOX.s + "," + BBOX.w + "," + BBOX.n + "," + BBOX.e + ")";
    var food = '["amenity"~"^(restaurant|cafe|bar|pub|biergarten|fast_food)$"]';
    var stay = '["tourism"~"^(hotel|guest_house|chalet|apartment|hostel)$"]';
    return "[out:json][timeout:90];(" +
      'way["piste:type"="downhill"]' + b + ";" +
      'way["aerialway"]["aerialway"!~"^(station|pylon|goods)$"]' + b + ";" +
      ");out tags geom;(" +
      "node" + food + b + ";way" + food + b + ";" +
      'node["tourism"="alpine_hut"]' + b + ';way["tourism"="alpine_hut"]' + b + ";" +
      "node" + stay + b + ";way" + stay + b + ";" +
      ");out tags center;";
  }
  function diffOf(t) {
    var d = (t["piste:difficulty"] || "").toLowerCase();
    if (d === "freeride" || t["piste:grooming"] === "backcountry") return "route";
    if (d === "novice" || d === "easy") return "easy";
    if (d === "intermediate") return "inter";
    if (d === "advanced" || d === "expert" || d === "extreme") return "adv";
    return "unk";
  }
  var LIFT_TYPES = { cable_car: "Cable car", gondola: "Gondola", mixed_lift: "Combined lift", chair_lift: "Chairlift", drag_lift: "Drag lift", "t-bar": "T-bar", "j-bar": "J-bar", platter: "Button lift", rope_tow: "Rope tow", magic_carpet: "Magic carpet", zip_line: "Zip line" };
  var CAT_OF = { restaurant: "food", fast_food: "food", cafe: "drink", bar: "drink", pub: "drink", biergarten: "drink" };
  var KIND = { restaurant: "Restaurant", fast_food: "Snack bar", cafe: "Café", bar: "Bar", pub: "Pub", biergarten: "Beer garden", alpine_hut: "Mountain hut",
    hotel: "Hotel", guest_house: "Guest house", chalet: "Chalet", apartment: "Apartments", hostel: "Hostel" };
  var STAY = { hotel: 1, guest_house: 1, chalet: 1, apartment: 1, hostel: 1 };
  var CAT_ICON = {
    food: "<svg viewBox='0 0 24 24'><path d='M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 21V3c-2.2 1.2-3.5 3.7-3.5 7v3H16'/></svg>",
    drink: "<svg viewBox='0 0 24 24'><path d='M6 4h10v6a5 5 0 0 1-10 0zM16 6h1.5a2.5 2.5 0 0 1 0 5H16M11 15v5M7.5 20h7'/></svg>",
    hut: "<svg viewBox='0 0 24 24'><path d='M3 11l9-7 9 7M5.5 9.5V20h13V9.5M10 20v-5h4v5'/></svg>",
    stay: "<svg viewBox='0 0 24 24'><path d='M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6M7 12.5a1.8 1.8 0 1 0 0-.01'/></svg>" };
  function processOsm(json) {
    var pistes = [], lifts = [], spots = [];
    (json.elements || []).forEach(function (x) {
      var t = x.tags || {};
      if (x.type === "way" && x.geometry && t["piste:type"] === "downhill") {
        if (t.area === "yes") return;
        pistes.push({ id: x.id, name: t.name || t["piste:name"] || "", ref: t["piste:ref"] || t.ref || "", diff: diffOf(t),
          c: x.geometry.map(function (g) { return [+g.lon.toFixed(5), +g.lat.toFixed(5)]; }) });
      } else if (x.type === "way" && x.geometry && t.aerialway) {
        lifts.push({ id: x.id, name: t.name || "", ref: t.ref || "", kind: LIFT_TYPES[t.aerialway] || "Lift",
          c: x.geometry.map(function (g) { return [+g.lon.toFixed(5), +g.lat.toFixed(5)]; }) });
      } else {
        var lat = x.lat != null ? x.lat : x.center && x.center.lat, lon = x.lon != null ? x.lon : x.center && x.center.lon;
        if (lat == null || !t.name) return;
        var stayK = STAY[t.tourism] ? t.tourism : "";
        var cat = t.tourism === "alpine_hut" ? "hut" : stayK ? "stay" : CAT_OF[t.amenity];
        if (!cat) return;
        var kind = KIND[t.tourism === "alpine_hut" ? "alpine_hut" : stayK || t.amenity] || "";
        var stars = parseInt(t.stars, 10);
        if (stayK && stars > 0 && stars < 6) kind += " " + new Array(stars + 1).join("★") + (/s$/i.test(t.stars) ? " Superior" : "");
        if (stayK && CAT_OF[t.amenity] === "food") kind += ", restaurant";
        var web = t.website || t["contact:website"] || "", tel = t.phone || t["contact:phone"] || "";
        spots.push({ id: x.type[0] + x.id, name: t.name, cat: cat, kind: kind, food: !!(stayK && CAT_OF[t.amenity] === "food"),
          lat: +lat.toFixed(6), lon: +lon.toFixed(6), ele: t.ele ? parseInt(t.ele, 10) || null : null, hours: t.opening_hours || "",
          web: /^https?:\/\/[^\s"'<>]+$/i.test(web) ? web : "", tel: (tel.split(";")[0] || "").replace(/[^+0-9 ]/g, "").trim() });
      }
    });
    var seen = {}; // one pin per name and spot (node and building often both tagged)
    spots = spots.filter(function (s) { var k = s.name.toLowerCase() + "|" + Math.round(s.lat * 2000) + "|" + Math.round(s.lon * 2000); if (seen[k]) return false; seen[k] = 1; return true; });
    return { pistes: pistes, lifts: lifts, spots: spots };
  }
  function loadOsm() {
    var cached = lsGet(LS.osm);
    if (cached && Date.now() - cached.t < 12 * 3600000 && cached.data && cached.data.pistes.length) { OSM = cached.data; osmReady(); return; }
    if (cached && cached.data) { OSM = cached.data; osmReady(); }
    var q = overpassQuery(), k = 0;
    (function tryNext() {
      if (k >= OVERPASS.length) { osmFailed(); return; }
      var url = OVERPASS[k++];
      fetchJson(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) }, 60000)
        .then(function (json) {
          var data = processOsm(json);
          if (!data.pistes.length) throw new Error("empty");
          OSM = data; lsSet(LS.osm, { t: Date.now(), data: data }); osmReady();
        }).catch(tryNext);
    })();
  }
  function osmReady() { osmListeners.forEach(function (f) { f(); }); renderSpots(); }
  var osmGaveUp = false;
  function osmFailed() {
    osmGaveUp = true;
    if (OSM) return;
    $("spotMeta").textContent = "";
    $("spotList").innerHTML = "<div class='empty'><p>The places from OpenStreetMap didn't load. Its free service is sometimes busy.</p><button class='btn small' data-retry='osm'>Try again</button></div>";
    MAP.message("The piste and lift lines from OpenStreetMap didn't load. The map itself still works.");
  }
  function onOsm(f) { osmListeners.push(f); if (OSM) f(); }

  /* ---------- ratings (on this phone only) ---------- */
  var ratings = lsGet(LS.ratings) || {};
  function setRating(id, patch) {
    var r = ratings[id] || {}; Object.keys(patch).forEach(function (k) { r[k] = patch[k]; }); r.t = Date.now();
    if (!r.s && !r.note) delete ratings[id]; else ratings[id] = r;
    lsSet(LS.ratings, ratings); renderSpots(); MAP.refreshSpots();
  }
  function starsHtml(id) {
    var s = (ratings[id] && ratings[id].s) || 0, h = "<div class='stars' data-spot='" + esc(id) + "'>";
    for (var i = 1; i <= 5; i++) h += "<button data-star='" + i + "' class='" + (i <= s ? "on" : "") + "' aria-label='" + i + " stars'>★</button>";
    return h + "</div>";
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-star]"); if (!b) return;
    var box = b.closest("[data-spot]"), id = box.dataset.spot, n = +b.dataset.star, cur = (ratings[id] && ratings[id].s) || 0;
    setRating(id, { s: cur === n ? 0 : n });
    Array.prototype.forEach.call(box.querySelectorAll("[data-star]"), function (x) { x.classList.toggle("on", +x.dataset.star <= (cur === n ? 0 : n)); });
  });
  document.addEventListener("input", function (e) {
    if (e.target.matches("textarea[data-note]")) setRatingQuiet(e.target.dataset.note, e.target.value.slice(0, 300));
  });
  var noteTimer = null;
  function setRatingQuiet(id, note) { clearTimeout(noteTimer); noteTimer = setTimeout(function () { setRating(id, { note: note }); }, 400); }

  /* ---------- spots list ---------- */
  var spotCat = "all", me = null;
  function areaOf(s) { return nearestPlace(s.lat, s.lon).place.name; }
  function renderSpots() {
    if (!OSM) return;
    var q = $("spotSearch").value.trim().toLowerCase();
    var list = OSM.spots.filter(function (s) {
      if (spotCat === "mine") { if (!ratings[s.id]) return false; } else if (spotCat !== "all" && s.cat !== spotCat && !(spotCat === "food" && s.food)) return false;
      return !q || s.name.toLowerCase().indexOf(q) >= 0 || areaOf(s).toLowerCase().indexOf(q) >= 0;
    });
    list.forEach(function (s) { s._d = me ? distM(me.lat, me.lon, s.lat, s.lon) : null; });
    list.sort(function (a, b) {
      if (me) return a._d - b._d;
      var ra = (ratings[b.id] && ratings[b.id].s || 0) - (ratings[a.id] && ratings[a.id].s || 0);
      return ra || areaOf(a).localeCompare(areaOf(b)) || a.name.localeCompare(b.name);
    });
    $("spotMeta").textContent = list.length + " of " + OSM.spots.length + " places" + (me ? ", nearest first" : "");
    var box = $("spotList"); box.innerHTML = "";
    if (!list.length) box.innerHTML = "<div class='empty'><p>" + (spotCat === "mine" ? "You haven't rated a place yet. Open one on the map and tap the stars." : "No place matches.") + "</p></div>";
    list.slice(0, 200).forEach(function (s) {
      var r = ratings[s.id], my = r && r.s ? "★ " + r.s : (r && r.note ? "note" : "");
      var where = me ? (s._d < 950 ? Math.round(s._d / 10) * 10 + " m" : (s._d / 1000).toFixed(1) + " km") : areaOf(s);
      var b = el("button", "row spot", "<span class='ic " + s.cat + "'>" + CAT_ICON[s.cat] + "</span><div><b>" + esc(s.name) + "</b><span class='sub'>" + esc(s.kind) + " · " + esc(where) + (s.ele ? " · " + s.ele + " m" : "") + "</span></div><span class='my'>" + my + "</span>");
      b.addEventListener("click", function () { mapView = "live"; go("map"); MAP.focusSpot(s); });
      box.appendChild(b);
    });
  }
  $("spotSearch").addEventListener("input", renderSpots);
  Array.prototype.forEach.call(document.querySelectorAll("#spotChips button"), function (b) {
    b.addEventListener("click", function () {
      spotCat = b.dataset.cat;
      Array.prototype.forEach.call(document.querySelectorAll("#spotChips button"), function (x) { x.classList.toggle("on", x === b); });
      if (!me && navigator.permissions) navigator.permissions.query({ name: "geolocation" }).then(function (p) { if (p.state === "granted") locateMe(); }).catch(function () {});
      renderSpots();
    });
  });
  function locateMe() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(function (p) {
      var n = nearestPlace(p.coords.latitude, p.coords.longitude);
      if (n.dist < 20000) { me = { lat: p.coords.latitude, lon: p.coords.longitude }; renderSpots(); }
    }, function () {}, { timeout: 15000, maximumAge: 120000 });
  }

  /* ---------- terrain sampler (AWS terrarium tiles, z12) ---------- */
  var DEM = (function () {
    var Z = 12, N = Math.pow(2, Z), tiles = {}, ready = null;
    function tx(lon) { return (lon + 180) / 360 * N; }
    function ty(lat) { var r = rad(lat); return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * N; }
    function load() {
      if (ready) return ready;
      var x0 = Math.floor(tx(BBOX.w - 0.05)), x1 = Math.floor(tx(BBOX.e + 0.05)), y0 = Math.floor(ty(BBOX.n + 0.04)), y1 = Math.floor(ty(BBOX.s - 0.04));
      var jobs = [];
      for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) jobs.push(loadTile(x, y));
      ready = Promise.all(jobs).then(function (r) { if (r.filter(Boolean).length < jobs.length / 2) throw new Error("terrain"); return true; });
      return ready;
    }
    function loadTile(x, y) {
      return new Promise(function (res) {
        var img = new Image(); img.crossOrigin = "anonymous";
        img.onload = function () {
          try {
            var c = document.createElement("canvas"); c.width = c.height = 256;
            var g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
            var d = g.getImageData(0, 0, 256, 256).data, a = new Float32Array(65536);
            for (var i = 0; i < 65536; i++) a[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
            tiles[x + "/" + y] = a; res(true);
          } catch (e) { res(false); }
        };
        img.onerror = function () { res(false); };
        img.src = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/" + Z + "/" + x + "/" + y + ".png";
      });
    }
    function px(X, Y) {
      var ix = Math.floor(X), iy = Math.floor(Y), t = tiles[Math.floor(ix / 256) + "/" + Math.floor(iy / 256)];
      if (!t) return null;
      return t[(iy & 255) * 256 + (ix & 255)];
    }
    function elev(lat, lon) {
      var X = tx(lon) * 256 - 0.5, Y = ty(lat) * 256 - 0.5, x = Math.floor(X), y = Math.floor(Y), fx = X - x, fy = Y - y;
      var a = px(x, y), b = px(x + 1, y), c = px(x, y + 1), d = px(x + 1, y + 1);
      if (a == null || b == null || c == null || d == null) return null;
      return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
    }
    return { load: load, elev: elev };
  })();

  /* ---------- piste segments for the heatmap ---------- */
  var SEGS = null;
  function buildSegments() {
    if (SEGS || !OSM) return SEGS;
    var out = [], mLat = 111320, mLon = 111320 * Math.cos(rad(47.2));
    OSM.pistes.forEach(function (p) {
      var c = p.c, cur = [c[0]], len = 0;
      for (var i = 1; i < c.length; i++) {
        var dx = (c[i][0] - c[i - 1][0]) * mLon, dy = (c[i][1] - c[i - 1][1]) * mLat;
        len += Math.sqrt(dx * dx + dy * dy); cur.push(c[i]);
        if (len >= 110 || i === c.length - 1) {
          if (cur.length >= 2) out.push({ p: p, c: cur });
          cur = [c[i]]; len = 0;
        }
      }
    });
    var mLonK = mLon, mLatK = mLat, D = 35;
    SEGS = out.map(function (s) {
      var a = s.c[0], b = s.c[s.c.length - 1], lon = (a[0] + b[0]) / 2, lat = (a[1] + b[1]) / 2;
      var z = DEM.elev(lat, lon), zE = DEM.elev(lat, lon + D / mLonK), zW = DEM.elev(lat, lon - D / mLonK), zN = DEM.elev(lat + D / mLatK, lon), zS = DEM.elev(lat - D / mLatK, lon);
      if (z == null || zE == null || zW == null || zN == null || zS == null) return { s: s, lat: lat, lon: lon, z: null };
      var gx = (zE - zW) / (2 * D), gy = (zN - zS) / (2 * D), nrm = Math.sqrt(gx * gx + gy * gy + 1);
      return { s: s, lat: lat, lon: lon, z: z, nx: -gx / nrm, ny: -gy / nrm, nz: 1 / nrm, slope: deg(Math.atan(Math.sqrt(gx * gx + gy * gy))) };
    });
    return SEGS;
  }
  var STEPS = (function () { var a = [], d = 40; while (d < 9000) { a.push(d); d += d < 1000 ? 40 : d < 3000 ? 90 : 180; } return a; })();
  function shaded(seg, az, alt) {
    var tanA = Math.tan(rad(alt)), sa = Math.sin(rad(az)), ca = Math.cos(rad(az)), mLon = 111320 * Math.cos(rad(seg.lat));
    for (var i = 0; i < STEPS.length; i++) {
      var d = STEPS[i], h = DEM.elev(seg.lat + ca * d / 111320, seg.lon + sa * d / mLon);
      if (h == null) return false;
      if (h > seg.z + 3 + d * tanA) return true;
    }
    return false;
  }
  function heatGeojson(sun) {
    var segs = buildSegments(); if (!segs) return null;
    var sx = Math.sin(rad(sun.az)) * Math.cos(rad(sun.alt)), sy = Math.cos(rad(sun.az)) * Math.cos(rad(sun.alt)), sz = Math.sin(rad(sun.alt));
    var feats = [];
    segs.forEach(function (g) {
      if (g.z == null) return;
      var sunv;
      if (sun.alt <= 0.5) sunv = -1;
      else if (shaded(g, sun.az, sun.alt)) sunv = -1;
      else sunv = Math.max(0, g.nx * sx + g.ny * sy + g.nz * sz);
      feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: g.s.c },
        properties: { sun: +sunv.toFixed(3), steep: Math.round(g.slope), name: g.s.p.name, ref: g.s.p.ref, diff: g.s.p.diff, z: Math.round(g.z) } });
    });
    return { type: "FeatureCollection", features: feats };
  }

  /* ---------- map ---------- */
  var MAP = (function () {
    var map = null, failed = null, seen3d = false, mapEl = null, mode = null, heat = "sun", loaded = false, msgEl = null, pending = null, sunNow = null, popup = null;
    var SH = { w: 10.07, e: 10.22, n: 47.245, s: 47.150, W: 200, H: 190 };
    var BLANK_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    var shadeCanvas = null;
    function drawSunshade(sun) {
      if (!shadeCanvas) { shadeCanvas = document.createElement("canvas"); shadeCanvas.width = SH.W; shadeCanvas.height = SH.H; }
      var g = shadeCanvas.getContext("2d"), img = g.createImageData(SH.W, SH.H), d = img.data;
      var mLat = 111320, sx = Math.sin(rad(sun.az)) * Math.cos(rad(sun.alt)), sy = Math.cos(rad(sun.az)) * Math.cos(rad(sun.alt)), sz = Math.sin(rad(sun.alt));
      var tanA = Math.tan(rad(Math.max(0.1, sun.alt))), sa = Math.sin(rad(sun.az)), ca = Math.cos(rad(sun.az)), D = 45;
      for (var j = 0; j < SH.H; j++) {
        var lat = SH.n - (j + 0.5) / SH.H * (SH.n - SH.s), mLon = 111320 * Math.cos(rad(lat));
        for (var i = 0; i < SH.W; i++) {
          var lon = SH.w + (i + 0.5) / SH.W * (SH.e - SH.w), k = (j * SH.W + i) * 4;
          var z = DEM.elev(lat, lon); if (z == null) { d[k + 3] = 0; continue; }
          var shadeA = 0;
          if (sun.alt <= 0.5) shadeA = 110;
          else {
            var zE = DEM.elev(lat, lon + D / mLon), zW = DEM.elev(lat, lon - D / mLon), zN = DEM.elev(lat + D / mLat, lon), zS = DEM.elev(lat - D / mLat, lon);
            var gx = ((zE || z) - (zW || z)) / (2 * D), gy = ((zN || z) - (zS || z)) / (2 * D), nr = Math.sqrt(gx * gx + gy * gy + 1);
            var inc = (-gx * sx - gy * sy + sz) / nr;
            if (inc <= 0.03) shadeA = 92;
            else {
              for (var t = 0; t < STEPS.length; t += 2) {
                var dd = STEPS[t], h = DEM.elev(lat + ca * dd / mLat, lon + sa * dd / mLon);
                if (h == null) break;
                if (h > z + 4 + dd * tanA) { shadeA = 92; break; }
              }
            }
          }
          if (shadeA) { d[k] = 22; d[k + 1] = 36; d[k + 2] = 82; d[k + 3] = shadeA; }
          else { d[k] = 255; d[k + 1] = 196; d[k + 2] = 96; d[k + 3] = Math.round(10 + 30 * Math.min(1, inc)); }
        }
      }
      g.putImageData(img, 0, 0);
      var src = map.getSource("sunshade"); if (src) src.updateImage({ url: shadeCanvas.toDataURL("image/png"), coordinates: [[SH.w, SH.n], [SH.e, SH.n], [SH.e, SH.s], [SH.w, SH.s]] });
    }
    var DIFF_COLOR = ["match", ["get", "diff"], "easy", "#1f6fd1", "inter", "#d81e2c", "adv", "#111111", "route", "#f08c00", "#6b7a90"];
    var PISTE_COLOR = ["case", ["==", ["get", "st"], "closed"], "#9aa4b2", DIFF_COLOR];
    var SUN_COLOR = ["interpolate", ["linear"], ["get", "sun"], -1, "#2c3e6b", -0.01, "#3c5c99", 0, "#7f9ccc", 0.2, "#ffe08a", 0.5, "#ffb000", 0.85, "#ff6d00"];
    var STEEP_COLOR = ["interpolate", ["linear"], ["get", "steep"], 0, "#2fb344", 14, "#a6d83b", 22, "#ffd43b", 30, "#ff922b", 37, "#e03131", 45, "#7b1fa2"];
    function style() {
      return {
        version: 8,
        sources: {
          topo: { type: "raster", tiles: ["https://a.tile.opentopomap.org/{z}/{x}/{y}.png", "https://b.tile.opentopomap.org/{z}/{x}/{y}.png", "https://c.tile.opentopomap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 17,
            attribution: 'Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors, SRTM · style © <a href="https://opentopomap.org" target="_blank">OpenTopoMap</a> (CC-BY-SA)' },
          dem: { type: "raster-dem", tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"], tileSize: 256, encoding: "terrarium", maxzoom: 14, attribution: "Terrain: Mapzen, AWS Terrain Tiles" },
          shade: { type: "raster-dem", tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"], tileSize: 256, encoding: "terrarium", maxzoom: 14 },
          sunshade: { type: "image", url: BLANK_PNG, coordinates: [[SH.w, SH.n], [SH.e, SH.n], [SH.e, SH.s], [SH.w, SH.s]] }
        },
        layers: [
          { id: "bg", type: "background", paint: { "background-color": "#e9eef3" } },
          { id: "topo", type: "raster", source: "topo", paint: { "raster-saturation": -0.15 } },
          { id: "relief", type: "color-relief", source: "shade", layout: { visibility: "none" },
            paint: { "color-relief-color": ["interpolate", ["linear"], ["elevation"], 900, "#55665a", 1400, "#6b7a69", 1700, "#b3bbae", 1950, "#e9eae4", 2200, "#f8f6f1", 3200, "#ffffff"] } },
          { id: "hill", type: "hillshade", source: "shade", layout: { visibility: "none" },
            paint: { "hillshade-method": "basic", "hillshade-exaggeration": 0.8, "hillshade-illumination-anchor": "map", "hillshade-shadow-color": "#34497a", "hillshade-highlight-color": "#fff1da", "hillshade-accent-color": "#5a6b8f" } },
          { id: "sunshade", type: "raster", source: "sunshade", layout: { visibility: "none" }, paint: { "raster-opacity": 1, "raster-fade-duration": 0, "raster-resampling": "linear" } }
        ]
      };
    }
    function message(t) {
      if (!mapEl) { pending = t; return; }
      if (!msgEl) { msgEl = el("div", "map-msg"); mapEl.parentNode && mapEl.parentNode.appendChild(msgEl); }
      msgEl.textContent = t || ""; msgEl.hidden = !t;
      if (mapEl.parentNode && msgEl.parentNode !== mapEl.parentNode) mapEl.parentNode.appendChild(msgEl);
    }
    function init() {
      mapEl = el("div"); mapEl.id = "map";
      try {
        map = new maplibregl.Map({ container: mapEl, style: style(), center: [10.165, 47.195], zoom: 11.4, maxPitch: 78, attributionControl: { compact: true },
          maxBounds: [[BBOX.w - 0.25, BBOX.s - 0.15], [BBOX.e + 0.25, BBOX.n + 0.15]] });
      } catch (err) {
        map = null; failed = String(err && err.message || err);
        return;
      }
      map.on("error", function (ev) { if (window.console) console.warn("map", ev && ev.error && ev.error.message); });
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
      map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), "top-right");
      map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
      map.on("load", function () {
        loaded = true;
        var at = mapEl.querySelector(".maplibregl-ctrl-attrib"); if (at) { at.classList.remove("maplibregl-compact-show"); at.removeAttribute("open"); }
        map.addSource("pistes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addSource("lifts", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addSource("spots", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addSource("heat", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "piste-case", type: "line", source: "pistes", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#fff", "line-opacity": 0.85, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2.5, 15, 7] } });
        map.addLayer({ id: "piste", type: "line", source: "pistes", filter: ["!=", ["get", "diff"], "route"], layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": PISTE_COLOR, "line-opacity": ["case", ["==", ["get", "st"], "closed"], 0.55, 1], "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.4, 15, 4.2] } });
        map.addLayer({ id: "piste-route", type: "line", source: "pistes", filter: ["==", ["get", "diff"], "route"], paint: { "line-color": PISTE_COLOR, "line-opacity": ["case", ["==", ["get", "st"], "closed"], 0.55, 1], "line-dasharray": [2, 1.4], "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.4, 15, 4] } });
        map.addLayer({ id: "heat-case", type: "line", source: "heat", layout: { visibility: "none", "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#fff", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3, 15, 9] } });
        map.addLayer({ id: "heat", type: "line", source: "heat", layout: { visibility: "none", "line-join": "round", "line-cap": "round" }, paint: { "line-color": SUN_COLOR, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2, 15, 6] } });
        map.addLayer({ id: "lift-case", type: "line", source: "lifts", paint: { "line-color": "#fff", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3, 15, 6] } });
        map.addLayer({ id: "lift", type: "line", source: "lifts", filter: ["!=", ["get", "st"], "closed"], paint: { "line-color": "#262b33", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.2, 15, 2.6] } });
        map.addLayer({ id: "lift-closed", type: "line", source: "lifts", filter: ["==", ["get", "st"], "closed"], paint: { "line-color": "#d81e2c", "line-dasharray": [1.6, 1.2], "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.4, 15, 3] } });
        map.addLayer({ id: "lift-end", type: "circle", source: "lifts", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 2.6, "circle-color": "#262b33", "circle-stroke-color": "#fff", "circle-stroke-width": 1.2 } });
        map.addLayer({ id: "spot", type: "circle", source: "spots",
          filter: ["any", ["==", ["get", "cat"], "hut"], [">=", ["zoom"], 12.6], [">", ["get", "mine"], 0]],
          paint: { "circle-color": ["match", ["get", "cat"], "food", "#e8590c", "drink", "#7048e8", "stay", "#9a6a3e", "#2b8a3e"],
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, ["case", [">", ["get", "mine"], 0], 5, 3.2], 15, ["case", [">", ["get", "mine"], 0], 10, 7.5]],
            "circle-stroke-color": ["case", [">", ["get", "mine"], 0], "#f5b301", "#fff"], "circle-stroke-width": ["case", [">", ["get", "mine"], 0], 3, 2],
            "circle-pitch-alignment": "viewport" } });
        onOsm(fill); onStatus(fill);
        setMode(mode);
        map.on("click", onClick);
        map.on("mousemove", function (e) { map.getCanvas().style.cursor = hits(e.point).length ? "pointer" : ""; });
      });
      if (pending) message(pending);
    }
    function hits(pt) {
      var box = [[pt.x - 10, pt.y - 10], [pt.x + 10, pt.y + 10]];
      var layers = ["spot", "lift", "lift-closed", "heat", "piste", "piste-route"].filter(function (l) { return map.getLayer(l) && map.getLayoutProperty(l, "visibility") !== "none"; });
      return map.queryRenderedFeatures(box, { layers: layers });
    }
    function onClick(e) {
      var f = hits(e.point)[0]; if (!f) return;
      var p = f.properties, html;
      if (f.layer.id === "spot") { var s = spotById(p.id); if (s) return openSpot(s); }
      if (f.layer.id === "lift" || f.layer.id === "lift-closed") html = "<div class='pop'><h3>" + esc(p.name || "Lift") + "</h3><div class='t'>" + esc(p.kind) + (p.ref ? " · " + esc(p.ref) : "") + "</div>" + stLine(p) + "</div>";
      else {
        var dn = { easy: "Easy (blue)", inter: "Medium (red)", adv: "Difficult (black)", route: "Ski route", unk: "Piste" }[p.diff] || "Piste";
        var extra = "";
        if (f.layer.id === "heat") extra = "<div class='small'>" + (p.sun < 0 ? "In the shade now" : "Sun on the slope: " + Math.round(p.sun * 100) + "%") + " · about " + p.steep + "° steep · " + p.z + " m</div>";
        html = "<div class='pop'><h3>" + esc((p.ref ? p.ref + " " : "") + (p.name || dn)) + "</h3><div class='t'>" + dn + "</div>" + stLine(p) + extra + "</div>";
      }
      showPopup(e.lngLat, html);
    }
    function stLine(p) {
      if (!ST) return "";
      var t = fmtHM.format(new Date(ST.updated));
      if (!p.st) return "<div class='small muted'>Not matched to Ski Arlberg's live list, so check its live page.</div>";
      var cls = p.st === "open" ? "" : p.st === "closed" ? "closed" : "unknown";
      return "<div><span class='pill " + cls + "'>" + ({ open: "Open", closed: "Closed" }[p.st] || "Not reported") + "</span></div>" +
        "<div class='small muted'>" + (p.hours ? esc(String(p.hours).replace(/\s*-\s*/, "–")) + " · " : "") + "Ski Arlberg, " + t + "</div>" +
        (p.focus ? "<div class='small' style='margin-top:4px'><a href='#' data-official='" + esc(p.focus) + "'>Show on the official map</a></div>" : "");
    }
    function showPopup(ll, html) { if (popup) popup.remove(); popup = new maplibregl.Popup({ closeButton: true, maxWidth: "260px", offset: 10 }).setLngLat(ll).setHTML(html).addTo(map); return popup; }
    function spotById(id) { if (!OSM) return null; for (var i = 0; i < OSM.spots.length; i++) if (OSM.spots[i].id === id) return OSM.spots[i]; return null; }
    function openSpot(s) {
      var r = ratings[s.id] || {};
      var html = "<div class='pop'><h3>" + esc(s.name) + "</h3><div class='t'>" + esc(s.kind) + " · " + esc(areaOf(s)) + (s.ele ? " · " + s.ele + " m" : "") + "</div>" +
        (s.hours ? "<div class='small muted'>Hours (OpenStreetMap): " + esc(s.hours) + "</div>" : "") +
        "<div class='small'>My rating</div>" + starsHtml(s.id) +
        "<textarea class='note' data-note='" + esc(s.id) + "' placeholder='My note, e.g. best cappuccino'>" + esc(r.note || "") + "</textarea>" +
        "<div class='small links'><a target='_blank' rel='noopener' href='https://maps.apple.com/?ll=" + s.lat + "," + s.lon + "&q=" + encodeURIComponent(s.name) + "'>Open in Maps</a>" +
        (s.web ? " · <a target='_blank' rel='noopener' href='" + esc(s.web) + "'>Website</a>" : "") +
        (s.tel ? " · <a href='tel:" + esc(s.tel.replace(/ /g, "")) + "'>Call</a>" : "") + "</div></div>";
      showPopup([s.lon, s.lat], html);
    }
    function spotsFc() {
      return { type: "FeatureCollection", features: OSM.spots.map(function (s) {
        return { type: "Feature", geometry: { type: "Point", coordinates: [s.lon, s.lat] }, properties: { id: s.id, cat: s.cat, mine: (ratings[s.id] && ratings[s.id].s) || 0 } };
      }) };
    }
    function fill() {
      if (!loaded || !OSM) return;
      map.getSource("pistes").setData({ type: "FeatureCollection", features: OSM.pistes.map(function (p) {
        var m = p.c[Math.floor(p.c.length / 2)], st = slopeStatus(p.ref, m[1], m[0]);
        return { type: "Feature", geometry: { type: "LineString", coordinates: p.c }, properties: { name: st ? st.name : p.name, ref: p.ref, diff: p.diff, st: st ? st.state : "", focus: st && st.focus || "" } };
      }) });
      var lf = [];
      OSM.lifts.forEach(function (l) {
        var m = l.c[Math.floor(l.c.length / 2)], st = liftStatus(l.name, m[1], m[0]);
        lf.push({ type: "Feature", geometry: { type: "LineString", coordinates: l.c }, properties: { name: st ? st.name : l.name, ref: l.ref, kind: st && st.type ? st.type : l.kind, st: st ? st.state : "", hours: st && st.hours || "", focus: st && st.focus || "" } });
        lf.push({ type: "Feature", geometry: { type: "Point", coordinates: l.c[0] }, properties: {} });
        lf.push({ type: "Feature", geometry: { type: "Point", coordinates: l.c[l.c.length - 1] }, properties: {} });
      });
      map.getSource("lifts").setData({ type: "FeatureCollection", features: lf });
      map.getSource("spots").setData(spotsFc());
      message("");
      if (mode === "3d") updateHeat();
    }
    function refreshSpots() { if (loaded && OSM) map.getSource("spots").setData(spotsFc()); }
    function vis(id, on) { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none"); }
    function setMode(m) {
      if (!loaded) return;
      if (m === "3d") {
        map.setTerrain({ source: "dem", exaggeration: 1.3 });
        vis("hill", true); vis("relief", true); vis("topo", false);
        if (!seen3d) { seen3d = true; map.jumpTo({ center: [10.142, 47.200], zoom: 12.5, pitch: 58, bearing: 15 }); }
        else map.easeTo({ pitch: 62, bearing: map.getBearing() || -25, duration: 900 });
        applyHeatVisibility();
        updateSunUi(); updateHeat();
      } else {
        map.setTerrain(null);
        vis("hill", false); vis("relief", false); vis("topo", true); vis("sunshade", false); vis("heat", false); vis("heat-case", false);
        ["piste", "piste-route", "piste-case"].forEach(function (l) { vis(l, true); });
        map.easeTo({ pitch: 0, bearing: 0, duration: 600 });
      }
    }
    function applyHeatVisibility() {
      var h = heat !== "diff";
      vis("heat", h); vis("heat-case", h);
      ["piste", "piste-route", "piste-case"].forEach(function (l) { vis(l, !h); });
      if (h) map.setPaintProperty("heat", "line-color", heat === "sun" ? SUN_COLOR : STEEP_COLOR);
      var lg = $("heatLegend");
      if (heat === "sun") lg.innerHTML = "<span class='sw shade'></span>Shade on the terrain <span class='sw'></span>Pistes: shade<span class='bar' style='background:linear-gradient(90deg,#2c3e6b,#7f9ccc,#ffe08a,#ffb000,#ff6d00)'></span>sun";
      else if (heat === "steep") lg.innerHTML = "Flat<span class='bar' style='background:linear-gradient(90deg,#2fb344,#a6d83b,#ffd43b,#ff922b,#e03131,#7b1fa2)'></span>45° and more";
      else lg.innerHTML = "<i class='lg easy'></i>Easy <i class='lg inter'></i>Medium <i class='lg adv'></i>Difficult <i class='lg route'></i>Ski route";
    }
    function show(name, opts) {
      if (!map && !failed) init();
      var host = $("mapHost");
      if (!map) {
        if (mapEl && mapEl.parentNode !== host) host.appendChild(mapEl);
        host.innerHTML = "<div class='map-fail'><h3>The map couldn't start on this device</h3><p class='muted small'>" + esc(failed || "") + "</p><p class='small'>The lift and piste lists on the Lifts tab still work, and Ski Arlberg's official map opens with the button below.</p></div>";
        return;
      }
      if (mapEl.parentNode !== host) { host.appendChild(mapEl); if (msgEl) host.appendChild(msgEl); }
      requestAnimationFrame(function () { map.resize(); });
      if (popup && mode && mode !== name) { popup.remove(); popup = null; }
      mode = name; setMode(name);
    }
    /* sun */
    var slider = $("sunTime");
    function sunAt() {
      var p = partsIn(new Date()), mins = +slider.value;
      var date = viennaDate(p.y, p.m, p.d, mins);
      return { date: date, mins: mins, p: p, s: SUN.pos(date, 47.20, 10.15) };
    }
    function updateSunUi() {
      var x = sunAt(), s = x.s, t = SUN.times(x.p.y, x.p.m, x.p.d, 47.2085, 10.1419);
      $("needle").style.transform = "rotate(" + s.az + "deg)";
      $("compass").classList.toggle("down", s.alt <= 0);
      $("sunLine").textContent = minToHM(x.mins) + " · " + (s.alt > 0 ? "sun " + Math.round(s.alt) + "° high, from " + compassName(s.az) : "sun below the horizon");
      $("sunLine2").textContent = "Sunrise " + minToHM(t.rise) + " · sunset " + minToHM(t.set) + " in Lech";
      if (loaded && map.getLayer("hill")) {
        map.setPaintProperty("hill", "hillshade-illumination-direction", Math.round(s.az) % 360);
        map.setPaintProperty("hill", "hillshade-illumination-altitude", Math.max(2, Math.round(s.alt)));
        map.setPaintProperty("hill", "hillshade-exaggeration", s.alt > 0 ? 0.55 : 0.3);
      }
      return s;
    }
    var heatTimer = null, demFailed = false;
    function updateHeat() {
      if (!loaded || mode !== "3d") return;
      vis("sunshade", heat === "sun");
      if (heat === "sun" && !demFailed) DEM.load().then(function () { drawSunshade(sunAt().s); }).catch(function () {});
      if (!OSM) { message(osmGaveUp ? "The piste lines from OpenStreetMap didn't load, so they're missing here. The terrain still shows sun and shade." : "Loading piste lines…"); return; }
      if (heat === "diff") { message(""); return; }
      clearTimeout(heatTimer);
      heatTimer = setTimeout(function () {
        if (demFailed) return;
        message("Working out sun and shade on the pistes…");
        DEM.load().then(function () {
          var fc = heatGeojson(sunAt().s);
          if (fc) map.getSource("heat").setData(fc);
          message("");
        }).catch(function () { demFailed = true; message("The terrain data couldn't load, so sun and steepness aren't available. Difficulty still works."); });
      }, 120);
    }
    slider.addEventListener("input", function () { updateSunUi(); updateHeat(); });
    $("sunNow").addEventListener("click", function () { setSliderNow(); updateSunUi(); updateHeat(); });
    function setSliderNow() {
      var p = partsIn(new Date()), m = p.h * 60 + p.mi, t = SUN.times(p.y, p.m, p.d, 47.2085, 10.1419);
      if (t.rise != null && t.set != null && (m < t.rise || m > t.set)) m = 12 * 60; // night: show midday
      slider.value = Math.max(+slider.min, Math.min(+slider.max, Math.round(m / 10) * 10));
    }
    setSliderNow();
    Array.prototype.forEach.call(document.querySelectorAll("#heatSeg button"), function (b) {
      b.addEventListener("click", function () {
        heat = b.dataset.heat;
        Array.prototype.forEach.call(document.querySelectorAll("#heatSeg button"), function (x) { x.classList.toggle("on", x === b); });
        if (loaded) { applyHeatVisibility(); updateHeat(); }
      });
    });
    function focusSpot(s) {
      if (!map) return;
      var doIt = function () { map.flyTo({ center: [s.lon, s.lat], zoom: 15, duration: 900 }); openSpot(s); };
      if (loaded) doIt(); else map.once("load", function () { setTimeout(doIt, 50); });
    }
    function focusLive(view, region, item) {
      if (!map) return;
      var doIt = function () {
        if (!OSM) { showMsgOnce(); return; }
        var hit = null;
        if (view === "lifts") OSM.lifts.some(function (l) { var m = l.c[Math.floor(l.c.length / 2)]; if (liftStatus(l.name, m[1], m[0]) === item) { hit = l; return true; } return false; });
        else OSM.pistes.forEach(function (p) { var m = p.c[Math.floor(p.c.length / 2)]; if (!hit && slopeStatus(p.ref, m[1], m[0]) === item) hit = p; });
        if (!hit) {
          var pl = { lech: PLACES[0], warth: PLACES[3], stanton: PLACES[7] }[region];
          map.flyTo({ center: [pl.lon, pl.lat], zoom: 12.5, duration: 800 });
          showPopup([pl.lon, pl.lat], "<div class='pop'><h3>" + esc(item.name) + "</h3><div class='small muted'>It isn't on the OpenStreetMap map under this name or number. Ski Arlberg says it's " + esc(item.state) + ".</div>" + (item.focus ? "<div class='small' style='margin-top:4px'><a href='#' data-official='" + esc(item.focus) + "'>Show on the official map</a></div>" : "") + "</div>");
          return;
        }
        var b = new maplibregl.LngLatBounds(hit.c[0], hit.c[0]); hit.c.forEach(function (c) { b.extend(c); });
        map.fitBounds(b, { padding: 70, maxZoom: 15.5, duration: 900 });
        var m = hit.c[Math.floor(hit.c.length / 2)];
        var props = view === "lifts" ? { name: item.name, kind: item.type, st: item.state, hours: item.hours, focus: item.focus } : { name: item.name, ref: item.num, diff: hit.diff, st: item.state, focus: item.focus };
        var html = "<div class='pop'><h3>" + esc((props.ref ? props.ref + " " : "") + props.name) + "</h3><div class='t'>" + esc(props.kind || ({ easy: "Easy (blue)", inter: "Medium (red)", adv: "Difficult (black)", route: "Ski route" }[props.diff] || "Piste")) + "</div>" + stLine(props) + "</div>";
        setTimeout(function () { showPopup(m, html); }, 950);
      };
      function showMsgOnce() { message("The OpenStreetMap lines are still loading. Try again in a moment."); }
      if (loaded) doIt(); else map.once("load", function () { setTimeout(doIt, 80); });
    }
    return { show: show, message: message, focusSpot: focusSpot, refreshSpots: refreshSpots, focusLive: focusLive };
  })();

  /* ---------- start ---------- */
  var saved = lsGet(LS.place), sp = PLACES.filter(function (p) { return p.id === saved; })[0];
  if (sp) setPlace(sp, false);
  else {
    setPlace(PLACES[0], false);
    if (navigator.permissions && navigator.geolocation) {
      navigator.permissions.query({ name: "geolocation" }).then(function (st) {
        if (st.state !== "granted") return;
        navigator.geolocation.getCurrentPosition(function (pos) {
          var n = nearestPlace(pos.coords.latitude, pos.coords.longitude);
          if (n.dist < 15000 && n.place.id !== place.id) setPlace(n.place, false);
        }, function () {}, { timeout: 15000, maximumAge: 300000 });
      }).catch(function () {});
    }
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-retry]"); if (!b) return;
    b.textContent = "Trying…"; b.disabled = true;
    var k = b.dataset.retry;
    if (k === "wx") loadWeather(true); else if (k === "status") loadStatus(); else if (k === "osm") { try { localStorage.removeItem(LS.osm); } catch (x) {} loadOsm(); }
  });
  go(location.hash.slice(1) || "today");
  loadStatus();
  setTimeout(loadOsm, 300);
  setInterval(function () { if (document.visibilityState === "visible") { loadStatus(); renderFresh(); } }, 3 * 60000);
  setInterval(function () { if (document.visibilityState === "visible") loadWeather(false); }, 10 * 60000);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") { loadWeather(false); loadStatus(); } });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(function () {});
})();
