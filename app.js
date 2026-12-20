/* Liquid Glass · Web Lab — page controls and demos
   Uses window.Lens (lens.js) for all glass rendering. */
(function () {
  "use strict";

  var Lens = window.Lens;
  var params = Lens.params;
  var root = document.documentElement;
  var body = document.body;

  function $(id) { return document.getElementById(id); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }

  /* Fallback notice + disabled sliders when the lens cannot run */
  if (!Lens.supported) {
    var note = $("fallbackNote");
    if (note) note.hidden = false;
    ["thickness", "lens", "chroma", "magnify"].forEach(function (id) {
      var input = $(id);
      if (!input) return;
      input.disabled = true;
      var label = input.closest(".ctl");
      if (label) label.classList.add("is-disabled");
    });
  }

  /* Wallpaper */
  var walls = $$(".wall");
  var wallChips = $$("#wallChips .chip");
  function setWall(name) {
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
  var segBtns = $$("button", seg);
  function moveThumb(btn) {
    thumb.style.width = btn.offsetWidth + "px";
    thumb.style.translate = btn.offsetLeft + "px 0px";
  }
  segBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      segBtns.forEach(function (o) { o.classList.remove("is-active"); o.setAttribute("aria-pressed", "false"); });
      b.classList.add("is-active");
      b.setAttribute("aria-pressed", "true");
      moveThumb(b);
      if (window.Jelly) Jelly.poke(thumb, 1);
    });
  });
  function resetThumb() {
    var active = segBtns.filter(function (b) { return b.classList.contains("is-active"); })[0] || segBtns[0];
    moveThumb(active);
  }

  /* Glass slider — initial value comes from the markup */
  var gTrack = $("gTrack"), gFill = $("gFill"), gThumb = $("gThumb"), slideOut = $("slideOut");
  var slideVal = clamp(Number(gTrack.getAttribute("aria-valuenow")) || 40, 0, 100);
  function setSlide(v, pulse) {
    slideVal = clamp(Math.round(v), 0, 100);
    gFill.style.width = slideVal + "%";
    gThumb.style.left = slideVal + "%";
    slideOut.textContent = slideVal + "%";
    gTrack.setAttribute("aria-valuenow", String(slideVal));
    if (pulse && window.Jelly) Jelly.poke(gThumb, 1);
  }
  function slideFromEvent(e, pulse) {
    var r = gTrack.getBoundingClientRect();
    setSlide(((e.clientX - r.left) / r.width) * 100, pulse);
  }
  var sliding = false;
  gTrack.addEventListener("pointerdown", function (e) {
    sliding = true;
    gTrack.setPointerCapture(e.pointerId);
    slideFromEvent(e, !gThumb.contains(e.target));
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
    setSlide(next, true);
  });

  /* Morphing search: ResizeObserver in lens.js rebuilds the map as the width changes */
  var morph = $("morphSearch"), morphToggle = $("morphToggle"), morphInput = $("morphInput"), morphClose = $("morphClose");
  function openMorph() {
    morph.classList.add("is-open");
    morphToggle.setAttribute("aria-expanded", "true");
    morphToggle.setAttribute("aria-label", "Close search");
    morphInput.tabIndex = 0;
    morphClose.tabIndex = 0;
    if (window.Jelly) Jelly.poke(morph, 1);
    setTimeout(function () { morphInput.focus(); }, 200);
  }
  function closeMorph() {
    morph.classList.remove("is-open");
    morphToggle.setAttribute("aria-expanded", "false");
    morphToggle.setAttribute("aria-label", "Open search");
    morphInput.tabIndex = -1;
    morphClose.tabIndex = -1;
    morphInput.blur();
    if (window.Jelly) Jelly.poke(morph, -1);
  }
  morphToggle.addEventListener("click", function () {
    if (morph.classList.contains("is-open")) closeMorph(); else openMorph();
  });
  morphClose.addEventListener("click", function () { closeMorph(); morphToggle.focus(); });
  morph.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && morph.classList.contains("is-open")) {
      e.stopPropagation();
      closeMorph();
      morphToggle.focus();
    } else if (e.key === "Enter" && e.target === morphInput) {
      morph.classList.remove("is-flash");
      void morph.offsetWidth;
      morph.classList.add("is-flash");
      if (window.Jelly) Jelly.poke(morph, 1);
    }
  });

  /* Action cluster */
  var cluster = $("cluster"), clusterToggle = $("clusterToggle");
  var minis = $$(".mini", cluster);
  var clusterTimers = [];
  function setCluster(open) {
    clusterTimers.forEach(clearTimeout);
    clusterTimers = [];
    cluster.classList.toggle("is-open", open);
    clusterToggle.setAttribute("aria-expanded", open ? "true" : "false");
    clusterToggle.setAttribute("aria-label", open ? "Hide actions" : "Show actions");
    minis.forEach(function (m) { m.tabIndex = open ? 0 : -1; });
    if (open && window.Jelly) {
      minis.forEach(function (m, i) {
        clusterTimers.push(setTimeout(function () {
          if (cluster.classList.contains("is-open")) Jelly.poke(m, 1);
        }, 90 + i * 34));
      });
    }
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
    p.el.style.translate = p.x + "px " + p.y + "px";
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
      if (moved) {
        e.preventDefault();
        placePiece(p);
        if (window.Jelly) Jelly.poke(p.el, 1);
      }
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

  /* Hero parallax (fine pointers only) */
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
  setSlide(slideVal);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { resetThumb(); Lens.paintAll(); });
  }
  window.addEventListener("load", function () { resetThumb(); layoutPieces(false); Lens.paintAll(); });
})();
