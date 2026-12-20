/* Liquid Glass · Web Lab
   Lens engine: builds a displacement map for each [data-glass] element and
   feeds it to an SVG filter used as a backdrop-filter. */
(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var root = document.documentElement;
  var body = document.body;

  function $(id) { return document.getElementById(id); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }

  /* ============================================================
     Lens engine
     ============================================================ */

  var Lens = (function () {
    var defs = $("lg-defs");
    var items = new Map();
    var mapCache = new Map();
    var pending = new Set();
    var rafId = 0;
    var nextId = 1;

    var ua = navigator.userAgent || "";
    var isChromium = /Chrome|Chromium|Edg\//.test(ua) && !/Firefox/.test(ua);
    var supported = false;
    try {
      supported = isChromium && !!window.CSS && CSS.supports("backdrop-filter", "url(#lg-x)");
    } catch (e) { supported = false; }

    var params = { thickness: 1, lens: 1, chroma: 0.07, magnify: 0.02 };

    var VARIANTS = {
      regular: { blur: 3, sat: 1.6, bevel: 1 },
      clear: { blur: 0.4, sat: 1.12, bevel: 1.1 },
      tinted: { blur: 2.5, sat: 1.5, bevel: 1 },
      prominent: { opaque: true }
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

    function getMap(w, h, r, bevel, M, mag, Rng) {
      var key = [w, h, r.toFixed(2), bevel.toFixed(2), M.toFixed(2), mag.toFixed(4)].join("|");
      var hit = mapCache.get(key);
      if (hit) return hit;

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
            dx = -(px - hw) * mag;
            dy = -(py - hh) * mag;
            if (inside < bevel) {
              var gx = sdf(px + eps, py) - sdf(px - eps, py);
              var gy = sdf(px, py + eps) - sdf(px, py - eps);
              var gl = Math.sqrt(gx * gx + gy * gy) || 1;
              var t = 1 - inside / bevel;
              var f = t * t;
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
      if (mapCache.size > 240) mapCache.clear();
      mapCache.set(key, url);
      return url;
    }

    function paint(el) {
      var item = items.get(el);
      if (!item) return;
      var w = el.offsetWidth, h = el.offsetHeight;
      if (w < 4 || h < 4) return;

      var variant = VARIANTS[el.dataset.glass] || VARIANTS.regular;
      if (variant.opaque) {
        if (item.lastSig !== "opaque") {
          item.lastSig = "opaque";
          item.filter.setAttribute("width", "0");
          item.filter.setAttribute("height", "0");
          el.style.webkitBackdropFilter = "none";
          el.style.backdropFilter = "none";
        }
        return;
      }

      var cs = getComputedStyle(el);
      var rRaw = cs.borderTopLeftRadius || "0px";
      var r = parseFloat(rRaw) || 0;
      if (rRaw.indexOf("%") !== -1) r = (r / 100) * Math.min(w, h);
      r = clamp(r, 0, Math.min(w, h) / 2);

      var baseBevel = clamp(Math.min(w, h) * 0.30, 7, 32);
      var bevel = baseBevel * params.thickness * variant.bevel;
      bevel = Math.min(bevel, Math.min(w, h) * 0.46);
      var M = bevel * 0.82 * params.lens;
      var blur = Math.max(0.01, variant.blur);
      var mag = params.magnify;

      var sig = [w, h, r, bevel, M, mag, blur, variant.sat, params.chroma].map(function (v) {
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
      pending.forEach(function (el) { paint(el); });
      pending.clear();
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

    var ro = ("ResizeObserver" in window) ? new ResizeObserver(function (entries) {
      entries.forEach(function (entry) { schedule(entry.target); });
    }) : null;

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

    return {
      supported: supported,
      params: params,
      scan: scan,
      paint: paint,
      paintAll: paintAll,
      schedule: schedule
    };
  })();

  /* ============================================================
     Controls, wallpapers, demos
     ============================================================ */

  var params = Lens.params;

  /* Wallpaper */
  var walls = $$(".wall");
  var wallChips = $$("#wallChips .chip");
  function setWall(name) {
    body.dataset.wall = name;
    walls.forEach(function (w) { w.classList.toggle("is-active", w.dataset.wall === name); });
    wallChips.forEach(function (c) {
      var on = c.dataset.wall === name;
      c.classList.toggle("is-active", on);
      c.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  wallChips.forEach(function (c) { c.addEventListener("click", function () { setWall(c.dataset.wall); }); });

  /* Sliders */
  function bindRange(id, outId, fmt, apply) {
    var input = $(id), out = $(outId);
    input.addEventListener("input", function () {
      var v = Number(input.value);
      out.textContent = fmt(v);
      apply(v);
    });
  }
  bindRange("thickness", "thickOut", function (v) { return v.toFixed(2) + "×"; }, function (v) { params.thickness = v; Lens.paintAll(); });
  bindRange("lens", "lensOut", function (v) { return v.toFixed(2) + "×"; }, function (v) { params.lens = v; Lens.paintAll(); });
  bindRange("chroma", "chromaOut", function (v) { return Math.round(v * 100) + "%"; }, function (v) { params.chroma = v; Lens.paintAll(); });
  bindRange("magnify", "magOut", function (v) { return (v * 100).toFixed(1) + "%"; }, function (v) { params.magnify = v; Lens.paintAll(); });
  bindRange("tintAlpha", "tintOut", function (v) { return v + "%"; }, function (v) { root.style.setProperty("--lg-tint-alpha", (v / 100).toFixed(2)); });

  /* Tint swatches */
  var swatches = $$("#swatches .swatch");
  swatches.forEach(function (s) {
    s.addEventListener("click", function () {
      swatches.forEach(function (o) { o.classList.remove("is-active"); o.setAttribute("aria-pressed", "false"); });
      s.classList.add("is-active");
      s.setAttribute("aria-pressed", "true");
      root.style.setProperty("--lg-tint-rgb", s.dataset.rgb);
    });
  });

  /* Reduce transparency */
  $("reduce").addEventListener("change", function (e) { body.classList.toggle("reduce", e.target.checked); });

  /* Pointer light on interactive glass */
  var interactive = $$(".lg-interactive");
  var hovered = new Set();
  interactive.forEach(function (el) {
    el.addEventListener("pointermove", function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty("--mx", (e.clientX - r.left) + "px");
      el.style.setProperty("--my", (e.clientY - r.top) + "px");
    });
    el.addEventListener("pointerenter", function () { hovered.add(el); el.classList.add("is-lit"); });
    el.addEventListener("pointerleave", function () { hovered.delete(el); el.classList.remove("is-lit"); });
    el.addEventListener("pointerdown", function () { illuminateNeighbors(el); });
  });

  function illuminateNeighbors(src) {
    var sr = src.getBoundingClientRect();
    var sx = sr.left + sr.width / 2, sy = sr.top + sr.height / 2;
    interactive.forEach(function (other) {
      if (other === src) return;
      var r = other.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (Math.hypot(cx - sx, cy - sy) > 190) return;
      other.style.setProperty("--mx", (sx - r.left) + "px");
      other.style.setProperty("--my", (sy - r.top) + "px");
      other.classList.add("is-lit");
      clearTimeout(other._litTimer);
      other._litTimer = setTimeout(function () {
        if (!hovered.has(other)) other.classList.remove("is-lit");
      }, 480);
    });
  }

  /* Segmented control */
  var seg = $("segmented");
  var thumb = $("segThumb");
  var segBtns = $$("button[role=tab]", seg);
  function moveThumb(btn) {
    thumb.style.width = btn.offsetWidth + "px";
    thumb.style.transform = "translateX(" + btn.offsetLeft + "px)";
  }
  segBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      segBtns.forEach(function (o) { o.classList.remove("is-active"); o.setAttribute("aria-selected", "false"); });
      b.classList.add("is-active");
      b.setAttribute("aria-selected", "true");
      moveThumb(b);
    });
  });
  function resetThumb() {
    var active = segBtns.filter(function (b) { return b.classList.contains("is-active"); })[0] || segBtns[0];
    moveThumb(active);
  }

  /* Glass slider */
  var gTrack = $("gTrack"), gFill = $("gFill"), gThumb = $("gThumb"), slideOut = $("slideOut");
  var slideVal = 40;
  function setSlide(v) {
    slideVal = clamp(Math.round(v), 0, 100);
    gFill.style.width = slideVal + "%";
    gThumb.style.left = slideVal + "%";
    slideOut.textContent = slideVal + "%";
    gTrack.setAttribute("aria-valuenow", String(slideVal));
  }
  function slideFromEvent(e) {
    var r = gTrack.getBoundingClientRect();
    setSlide(((e.clientX - r.left) / r.width) * 100);
  }
  var sliding = false;
  gTrack.addEventListener("pointerdown", function (e) {
    sliding = true;
    gTrack.setPointerCapture(e.pointerId);
    slideFromEvent(e);
    e.preventDefault();
  });
  gTrack.addEventListener("pointermove", function (e) { if (sliding) slideFromEvent(e); });
  function endSlide(e) {
    sliding = false;
    if (e && gTrack.hasPointerCapture && gTrack.hasPointerCapture(e.pointerId)) gTrack.releasePointerCapture(e.pointerId);
  }
  gTrack.addEventListener("pointerup", endSlide);
  gTrack.addEventListener("pointercancel", endSlide);
  gTrack.addEventListener("keydown", function (e) {
    var step = e.shiftKey ? 10 : 2, next = slideVal;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") next -= step;
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") next += step;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = 100;
    else return;
    e.preventDefault();
    setSlide(next);
  });

  /* Morphing search */
  var morph = $("morphSearch"), morphToggle = $("morphToggle"), morphInput = $("morphInput"), morphClose = $("morphClose");
  var morphRaf = 0;
  function morphLoop(ms) {
    cancelAnimationFrame(morphRaf);
    var t0 = performance.now();
    (function step() {
      Lens.paint(morph);
      if (performance.now() - t0 < ms) morphRaf = requestAnimationFrame(step);
    })();
  }
  function openMorph() {
    morph.classList.add("is-open");
    morphToggle.setAttribute("aria-expanded", "true");
    morphToggle.setAttribute("aria-label", "Close search");
    morphInput.tabIndex = 0;
    morphClose.tabIndex = 0;
    setTimeout(function () { morphInput.focus(); }, 200);
    morphLoop(760);
  }
  function closeMorph() {
    morph.classList.remove("is-open");
    morphToggle.setAttribute("aria-expanded", "false");
    morphToggle.setAttribute("aria-label", "Open search");
    morphInput.tabIndex = -1;
    morphClose.tabIndex = -1;
    morphInput.blur();
    morphLoop(760);
  }
  morphToggle.addEventListener("click", function () {
    if (morph.classList.contains("is-open")) closeMorph(); else openMorph();
  });
  morphClose.addEventListener("click", closeMorph);
  morphInput.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { closeMorph(); morphToggle.focus(); }
    else if (e.key === "Enter") {
      morph.classList.remove("is-flash");
      void morph.offsetWidth;
      morph.classList.add("is-flash");
    }
  });

  /* Action cluster */
  var cluster = $("cluster"), clusterToggle = $("clusterToggle");
  var minis = $$(".mini", cluster);
  function setCluster(open) {
    cluster.classList.toggle("is-open", open);
    clusterToggle.setAttribute("aria-expanded", open ? "true" : "false");
    clusterToggle.setAttribute("aria-label", open ? "Hide actions" : "Show actions");
    minis.forEach(function (m) { m.tabIndex = open ? 0 : -1; });
  }
  minis.forEach(function (m) { m.tabIndex = -1; });
  clusterToggle.addEventListener("click", function () { setCluster(!cluster.classList.contains("is-open")); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && cluster.classList.contains("is-open") && cluster.contains(document.activeElement)) {
      setCluster(false);
      clusterToggle.focus();
    }
  });

  /* Playground drag */
  var stage = $("playStage");
  var pieces = [
    { el: $("lensDisc"), fx: 0.08, fy: 0.16, mx: 0.05, my: 0.10, x: 0, y: 0, placed: false },
    { el: $("pillDisc"), fx: 0.62, fy: 0.20, mx: 0.42, my: 0.30, x: 0, y: 0, placed: false },
    { el: $("tileDisc"), fx: 0.34, fy: 0.62, mx: 0.62, my: 0.55, x: 0, y: 0, placed: false }
  ];
  function placePiece(p) {
    var pad = 10;
    var maxX = Math.max(pad, stage.clientWidth - p.el.offsetWidth - pad);
    var maxY = Math.max(pad, stage.clientHeight - p.el.offsetHeight - pad);
    p.x = clamp(p.x, pad, maxX);
    p.y = clamp(p.y, pad, maxY);
    p.el.style.transform = "translate3d(" + p.x + "px," + p.y + "px,0)";
  }
  function layoutPieces(initial) {
    var narrow = stage.clientWidth < 480;
    pieces.forEach(function (p) {
      if (initial || !p.placed) {
        p.x = stage.clientWidth * (narrow ? p.mx : p.fx);
        p.y = stage.clientHeight * (narrow ? p.my : p.fy);
        p.placed = true;
      }
      placePiece(p);
    });
  }
  pieces.forEach(function (p) {
    var drag = null;
    p.el.addEventListener("pointerdown", function (e) {
      drag = { ox: e.clientX - p.x, oy: e.clientY - p.y };
      p.el.classList.add("dragging");
      p.el.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    p.el.addEventListener("pointermove", function (e) {
      if (!drag) return;
      p.x = e.clientX - drag.ox;
      p.y = e.clientY - drag.oy;
      placePiece(p);
    });
    function end(e) {
      if (!drag) return;
      drag = null;
      p.el.classList.remove("dragging");
      if (e && p.el.hasPointerCapture && p.el.hasPointerCapture(e.pointerId)) p.el.releasePointerCapture(e.pointerId);
    }
    p.el.addEventListener("pointerup", end);
    p.el.addEventListener("pointercancel", end);
    p.el.addEventListener("keydown", function (e) {
      var step = e.shiftKey ? 48 : 20;
      var moved = true;
      if (e.key === "ArrowLeft") p.x -= step;
      else if (e.key === "ArrowRight") p.x += step;
      else if (e.key === "ArrowUp") p.y -= step;
      else if (e.key === "ArrowDown") p.y += step;
      else moved = false;
      if (moved) { e.preventDefault(); placePiece(p); }
    });
  });

  /* Dock: highlight the section in view */
  var dockItems = $$(".dock-item");
  var sections = dockItems.map(function (a) { return $(a.dataset.target); }).filter(Boolean);
  function setActiveDock(id) {
    dockItems.forEach(function (a) { a.classList.toggle("is-active", a.dataset.target === id); });
  }
  if ("IntersectionObserver" in window) {
    var secIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) setActiveDock(entry.target.id);
      });
    }, { rootMargin: "-42% 0px -52% 0px", threshold: 0 });
    sections.forEach(function (s) { secIO.observe(s); });
  }

  /* Hero parallax */
  var hero = document.querySelector(".hero");
  var finePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (hero && finePointer && !reduceMotion) {
    hero.addEventListener("pointermove", function (e) {
      var nx = (e.clientX / window.innerWidth - 0.5) * 2;
      var ny = (e.clientY / window.innerHeight - 0.5) * 2;
      hero.style.setProperty("--px", nx.toFixed(3));
      hero.style.setProperty("--py", ny.toFixed(3));
    });
    hero.addEventListener("pointerleave", function () {
      hero.style.setProperty("--px", "0");
      hero.style.setProperty("--py", "0");
    });
  }

  /* Resize + start */
  var resizeTimer = 0;
  window.addEventListener("resize", function () {
    resetThumb();
    layoutPieces(false);
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { Lens.paintAll(); }, 120);
  });

  Lens.scan();
  resetThumb();
  layoutPieces(true);
  setSlide(40);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { resetThumb(); Lens.paintAll(); });
  }
  window.addEventListener("load", function () { resetThumb(); layoutPieces(false); Lens.paintAll(); });

})();
