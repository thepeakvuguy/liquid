/* Liquid Glass · System Lab — lens engine
   Builds a displacement map for each [data-glass] element and feeds it to an
   SVG filter that is applied with backdrop-filter.

   The lens uses independent device measurements as targets: rim band about
   0.47 x the corner radius, dispersion 0.018, a falloff of t^2.2 and a rim
   displacement estimated for a glass slab with IOR 1.5. Apple does not
   publish its private shader values.

   Exposes window.Lens = { supported, params, scan, paint, paintAll }. */
(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var body = document.body;

  function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }
  function $(id) { return document.getElementById(id); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

  /* Chromium is the only engine that renders url() inside backdrop-filter. */
  var ua = navigator.userAgent || "";
  var isChromium = /Chrome|Chromium|Edg\//.test(ua) && !/Firefox/.test(ua);
  var supported = false;
  try {
    supported = isChromium && !!window.CSS && CSS.supports("backdrop-filter", "url(#lg-x)");
  } catch (e) { supported = false; }

  var defs = $("lg-defs");
  var items = new Map();
  var mapCache = new Map();
  var pending = new Set();
  var rafId = 0;
  var nextId = 1;
  var CACHE_LIMIT = 96;

  /* Defaults match the sliders in the Glass section. */
  var params = { thickness: 1, lens: 1, chroma: 0.018, magnify: 0.012 };

  /* blur = frost in px; sat = saturation; gain = rim displacement / rim band.
     Clear glass bends more than regular glass (about 11 dp vs 9 dp). */
  var VARIANTS = {
    regular: { blur: 3, sat: 1.6, gain: 0.82 },
    clear: { blur: 0.4, sat: 1.12, gain: 0.96 },
    tinted: { blur: 2.5, sat: 1.5, gain: 0.82 },
    prominent: { blur: 1.8, sat: 1.45, gain: 0.82 }
  };

  function svgEl(name, attrs) {
    var node = document.createElementNS(SVG_NS, name);
    if (attrs) {
      for (var k in attrs) node.setAttribute(k, attrs[k]);
    }
    return node;
  }

  function satMatrix(s) {
    var m = [
      0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s,
      0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s,
      0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s
    ].map(function (v) { return v.toFixed(4); });
    return m[0] + " " + m[1] + " " + m[2] + " 0 0  " +
           m[3] + " " + m[4] + " " + m[5] + " 0 0  " +
           m[6] + " " + m[7] + " " + m[8] + " 0 0  0 0 0 1 0";
  }

  var CH_R = "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0";
  var CH_G = "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0";
  var CH_B = "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0";

  function register(el) {
    if (!supported || items.has(el)) return;
    var id = "lg-" + (nextId++);
    var filter = svgEl("filter", {
      id: id, x: "0", y: "0", width: "0", height: "0",
      filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse",
      "color-interpolation-filters": "sRGB"
    });
    var blur = svgEl("feGaussianBlur", { "in": "SourceGraphic", stdDeviation: "3", result: "soft" });
    var sat = svgEl("feColorMatrix", { "in": "soft", type: "matrix", values: satMatrix(1.6), result: "src" });
    var img = svgEl("feImage", { x: "0", y: "0", width: "0", height: "0", preserveAspectRatio: "none", result: "map" });
    var dR = svgEl("feDisplacementMap", { "in": "src", in2: "map", scale: "10", xChannelSelector: "R", yChannelSelector: "G", result: "dR" });
    var dG = svgEl("feDisplacementMap", { "in": "src", in2: "map", scale: "10", xChannelSelector: "R", yChannelSelector: "G", result: "dG" });
    var dB = svgEl("feDisplacementMap", { "in": "src", in2: "map", scale: "10", xChannelSelector: "R", yChannelSelector: "G", result: "dB" });
    var mR = svgEl("feColorMatrix", { "in": "dR", type: "matrix", values: CH_R, result: "chR" });
    var mG = svgEl("feColorMatrix", { "in": "dG", type: "matrix", values: CH_G, result: "chG" });
    var mB = svgEl("feColorMatrix", { "in": "dB", type: "matrix", values: CH_B, result: "chB" });
    var b1 = svgEl("feBlend", { "in": "chR", in2: "chG", mode: "screen", result: "rg" });
    var b2 = svgEl("feBlend", { "in": "rg", in2: "chB", mode: "screen" });
    [blur, sat, img, dR, dG, dB, mR, mG, mB, b1, b2].forEach(function (n) { filter.appendChild(n); });
    defs.appendChild(filter);

    items.set(el, {
      el: el, id: id, filter: filter, blur: blur, sat: sat, img: img,
      dR: dR, dG: dG, dB: dB, lastSig: ""
    });
  }

  /* Signed distance to a rounded rectangle; negative inside. */
  function getMap(w, h, r, bevel, M, mag, Rng) {
    var key = [w, h, r.toFixed(2), bevel.toFixed(2), M.toFixed(2), mag.toFixed(4)].join("|");
    var hit = mapCache.get(key);
    if (hit) {
      mapCache.delete(key);
      mapCache.set(key, hit);
      return hit;
    }

    var res = clamp(Math.sqrt(120000 / Math.max(w * h, 1)), 0.25, 1);
    var mw = Math.max(2, Math.round(w * res));
    var mh = Math.max(2, Math.round(h * res));
    var sx = w / mw, sy = h / mh;
    var canvas = document.createElement("canvas");
    canvas.width = mw;
    canvas.height = mh;
    var ctx = canvas.getContext("2d");
    var img = ctx.createImageData(mw, mh);
    var data = img.data;

    var hw = w / 2, hh = h / 2, ix = hw - r, iy = hh - r;
    function sdf(x, y) {
      var qx = Math.abs(x - hw) - ix;
      var qy = Math.abs(y - hh) - iy;
      var ax = qx > 0 ? qx : 0;
      var ay = qy > 0 ? qy : 0;
      return Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(qx, qy), 0) - r;
    }

    var eps = 0.6;
    var inv = 127.5 / (Rng || 1);
    var o = 0;
    for (var j = 0; j < mh; j++) {
      var py = (j + 0.5) * sy;
      for (var i = 0; i < mw; i++, o += 4) {
        var px = (i + 0.5) * sx;
        var inside = -sdf(px, py);
        var dx = 0, dy = 0;
        if (inside > 0) {
          /* gentle magnification toward the centre */
          dx = -(px - hw) * mag;
          dy = -(py - hh) * mag;
          /* rim lens: displacement along the inward normal, strongest at the edge */
          if (inside < bevel) {
            var gx = sdf(px + eps, py) - sdf(px - eps, py);
            var gy = sdf(px, py + eps) - sdf(px, py - eps);
            var gl = Math.sqrt(gx * gx + gy * gy) || 1;
            var t = 1 - inside / bevel;
            var f = Math.pow(t, 2.2);
            dx -= (gx / gl) * M * f;
            dy -= (gy / gl) * M * f;
          }
        }
        data[o] = 127.5 + dx * inv;
        data[o + 1] = 127.5 + dy * inv;
        data[o + 2] = 128;
        data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    var url = canvas.toDataURL("image/png");
    if (mapCache.size >= CACHE_LIMIT) mapCache.delete(mapCache.keys().next().value);
    mapCache.set(key, url);
    return url;
  }

  function paint(el) {
    var item = items.get(el);
    if (!item) return;
    var w = el.offsetWidth, h = el.offsetHeight;
    if (w < 4 || h < 4) return;

    var variant = VARIANTS[el.dataset.glass] || VARIANTS.regular;
    var cs = getComputedStyle(el);
    var rRaw = cs.borderTopLeftRadius || "0px";
    var r = parseFloat(rRaw) || 0;
    if (rRaw.indexOf("%") !== -1) r = (r / 100) * Math.min(w, h);
    r = clamp(r, 0, Math.min(w, h) / 2);

    /* Rim band ~ 0.47 x corner radius R. Capsules and circles clamp R to half
       the short side, so their band is about 0.235 x the short side. */
    var baseBevel = clamp(0.47 * r, 5, 30);
    var bevel = Math.min(baseBevel * params.thickness, Math.min(w, h) * 0.46);
    var M = bevel * variant.gain * params.lens;
    var blur = Math.max(0.01, variant.blur);
    var mag = params.magnify;

    var sig = [w, h, r, bevel, M, mag, blur, variant.sat, params.chroma, variant.gain].map(function (v) {
      return typeof v === "number" ? v.toFixed(3) : v;
    }).join("|");
    if (sig === item.lastSig) return;
    item.lastSig = sig;

    var Rng = M + Math.hypot(w / 2, h / 2) * mag;
    var url = getMap(w, h, r, bevel, M, mag, Rng);

    item.filter.setAttribute("width", w);
    item.filter.setAttribute("height", h);
    item.blur.setAttribute("stdDeviation", blur.toFixed(2));
    item.sat.setAttribute("values", satMatrix(variant.sat));
    item.img.setAttribute("href", url);
    item.img.setAttribute("width", w);
    item.img.setAttribute("height", h);
    var sG = 2 * Rng;
    item.dR.setAttribute("scale", (sG * (1 + params.chroma)).toFixed(2));
    item.dG.setAttribute("scale", sG.toFixed(2));
    item.dB.setAttribute("scale", (sG * (1 - params.chroma)).toFixed(2));

    var bf = "url(#" + item.id + ")";
    el.style.webkitBackdropFilter = bf;
    el.style.backdropFilter = bf;
  }

  function flush() {
    rafId = 0;
    var queue = Array.from(pending);
    pending.clear();
    queue.forEach(function (el) { paint(el); });
  }

  function schedule(el) {
    pending.add(el);
    if (!rafId) rafId = requestAnimationFrame(flush);
  }

  function paintAll() {
    items.forEach(function (item, el) {
      if (item.visible !== false) schedule(el);
    });
  }

  /* Repaint when an element changes size (ResizeObserver fires every frame of a
     CSS width transition), so morphing glass stays in sync. */
  var ro = ("ResizeObserver" in window) ? new ResizeObserver(function (entries) {
    entries.forEach(function (entry) { schedule(entry.target); });
  }) : null;

  /* Skip work for glass that is far outside the viewport. */
  var io = ("IntersectionObserver" in window) ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      var item = items.get(entry.target);
      if (!item) return;
      item.visible = entry.isIntersecting;
      if (entry.isIntersecting) schedule(entry.target);
    });
  }, { rootMargin: "240px 0px" }) : null;

  function scan() {
    if (!supported) {
      body.classList.add("no-lens");
      return;
    }
    $$("[data-glass]").forEach(function (el) {
      if (items.has(el)) return;
      register(el);
      if (ro) ro.observe(el);
      if (io) io.observe(el);
      paint(el);
    });
  }

  window.Lens = {
    supported: supported,
    params: params,
    scan: scan,
    paint: paint,
    paintAll: paintAll
  };
})();
