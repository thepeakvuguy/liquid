/* Liquid Glass · System Lab — jelly motion engine
   Controls stay still at rest. Nothing moves on hover, on focus or when it
   scrolls into view. A control only moves when a person presses, drags, taps
   or activates it with a key. Cards, tiles and bars never wobble.

   Each control sits on two damped springs: one for overall size and one for
   the squash between width and height. Width = s * e^w and height = s / e^w,
   so the area s^2 stays constant while the shape wobbles.
   Exposes window.Jelly = { scan, attach, poke, setForcedReduced, isReduced }. */
(function () {
  "use strict";

  var KS = 230, CS = 11;    // size spring: stiffness, damping
  var KW = 330, CW = 10;    // wobble spring: stiffness, damping
  var PRESS = 0.08;         // squash while held
  var STEP = 1 / 120;
  /* Only real controls and the draggable pieces. Glass cards, tiles, bars and
     decorative pieces are left out on purpose. */
  var SELECTOR = ".btn, .bar-btn, .brand, .swatch-btn, .color-cell, " +
    ".segmented button, .switch, .stepper-btn, .tab-item, .tab-search-btn, .alert-btn, " +
    ".morph-toggle, .morph-close, .cluster-toggle, .mini, .seg-thumb, .slider-thumb, .drag-piece";
  var MANUAL = ".seg-thumb, .slider-thumb";

  var items = new Map();
  var active = new Set();
  var pressed = new Set();
  var rafId = 0;
  var lastTime = 0;
  var reduceQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var osReduced = !!(reduceQuery && reduceQuery.matches);
  var forcedReduced = false;
  var reduced = osReduced || forcedReduced;

  function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }

  /* Small controls wobble more; heavy surfaces stay calm so text stays legible. */
  function energyFor(el) {
    var r = el.getBoundingClientRect();
    var w = r.width, h = r.height;
    if (w < 2 || h < 2) return 0.7;
    var diag = Math.hypot(w, h);
    var e = 1.1 - 0.46 * Math.log10(Math.max(diag, 36) / 72);
    e = clamp(e, 0.28, 1.15);
    if (w * h > 64000) e = Math.min(e, 0.36);
    return e;
  }

  function getItem(el) {
    var it = items.get(el);
    if (!it) {
      it = {
        el: el, s: 1, vs: 0, w: 0, vw: 0, target: 1, e: 0.7,
        isPressed: false, pid: null, rect: null, dir: 1
      };
      items.set(el, it);
    }
    return it;
  }

  function baseTarget(it) {
    if (it.isPressed) return 1 - PRESS * it.e;
    return 1;
  }

  /* width = s * e^w, height = s * e^-w: area stays s^2 while the shape wobbles. */
  function apply(it) {
    var ex = Math.exp(it.w);
    var sx = it.s * ex;
    var sy = it.s / ex;
    if (Math.abs(sx - 1) < 0.0005 && Math.abs(sy - 1) < 0.0005) {
      it.el.style.removeProperty("scale");
    } else {
      it.el.style.setProperty("scale", sx.toFixed(4) + " " + sy.toFixed(4));
    }
  }

  function wake() {
    if (reduced || rafId) return;
    lastTime = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function activate(it) {
    it.target = baseTarget(it);
    active.add(it);
    wake();
  }

  function tick(now) {
    rafId = 0;
    if (reduced) return;
    var dt = clamp((now - lastTime) / 1000, 0, 0.05);
    lastTime = now;
    var steps = Math.max(1, Math.ceil(dt / STEP));
    var h = dt / steps;
    active.forEach(function (it) {
      for (var i = 0; i < steps; i++) {
        it.vs += (-KS * (it.s - it.target) - CS * it.vs) * h;
        it.s += it.vs * h;
        it.vw += (-KW * it.w - CW * it.vw) * h;
        it.w += it.vw * h;
      }
      var done = Math.abs(it.s - it.target) < 0.0007 && Math.abs(it.vs) < 0.004 &&
                 Math.abs(it.w) < 0.0007 && Math.abs(it.vw) < 0.004;
      if (done) {
        it.s = it.target;
        it.vs = 0;
        it.w = 0;
        it.vw = 0;
        active.delete(it);
      }
      apply(it);
    });
    if (active.size) rafId = requestAnimationFrame(tick);
  }

  /* Ignore presses and keyboard clicks aimed at a control inside a larger
     glass surface (a button inside a glass card, a tab inside the tab bar). */
  function ownsEvent(el, ev) {
    var t = ev.target;
    if (!t || t === el) return true;
    var act = t.closest ? t.closest("input, button, a, label, [role='slider'], [role='switch'], [tabindex]") : null;
    return !(act && act !== el && el.contains(act));
  }

  function dropCapture(it) {
    if (it.pid == null) return;
    try {
      if (it.el.hasPointerCapture && it.el.hasPointerCapture(it.pid)) it.el.releasePointerCapture(it.pid);
    } catch (err) { /* capture may already be gone */ }
    it.pid = null;
    it.rect = null;
  }

  function onDown(ev) {
    if (reduced || this.disabled || !ownsEvent(this, ev)) return;
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    var it = getItem(this);
    it.e = energyFor(this);
    it.isPressed = true;
    pressed.add(it);
    /* Keep the click target until the pointer leaves the original bounds by a
       clear margin, so an edge click still lands and dragging off cancels it. */
    if (ev.pointerId != null && this.matches && this.matches("button, a, label")) {
      it.pid = ev.pointerId;
      it.rect = this.getBoundingClientRect();
      try { this.setPointerCapture(ev.pointerId); } catch (err) { it.pid = null; it.rect = null; }
    }
    it.vw += 1.4 * it.e;
    it.vs -= 0.25 * it.e;
    activate(it);
  }

  function onMove(ev) {
    var it = items.get(this);
    if (!it || !it.isPressed || it.pid !== ev.pointerId || !it.rect) return;
    var m = 8, r = it.rect;
    if (ev.clientX < r.left - m || ev.clientX > r.right + m || ev.clientY < r.top - m || ev.clientY > r.bottom + m) {
      dropCapture(it);
    }
  }

  function release(it) {
    if (!it.isPressed) return;
    it.isPressed = false;
    dropCapture(it);
    pressed.delete(it);
    if (reduced) return;
    it.e = energyFor(it.el);
    it.vw -= 1.9 * it.e;
    it.vs += 0.55 * it.e;
    it.dir = -it.dir;
    activate(it);
  }

  function releaseAll() {
    Array.from(pressed).forEach(release);
  }

  /* One damped bounce: a size pulse plus a squash/stretch wobble. */
  function poke(el, dir) {
    if (!el || !items.has(el) || reduced || el.disabled) return;
    var it = items.get(el);
    it.e = energyFor(el);
    if (dir === 1 || dir === -1) it.dir = dir;
    else it.dir = -it.dir;
    it.vs += 0.55 * it.e;
    it.vw += 1.6 * it.e * it.dir;
    activate(it);
  }

  /* Keyboard activation only: key presses arrive as a click with detail 0.
     Pointer and touch presses are already handled by onDown and release. */
  function onClick(ev) {
    if (reduced || ev.detail !== 0 || this.disabled || !ownsEvent(this, ev)) return;
    poke(this);
  }

  function attach(el, opts) {
    opts = opts || {};
    var fresh = !items.has(el);
    getItem(el);
    if (fresh && !opts.manual) {
      el.addEventListener("pointerdown", onDown);
      el.addEventListener("pointermove", onMove);
      el.addEventListener("click", onClick);
    }
  }

  function scan() {
    Array.prototype.slice.call(document.querySelectorAll(SELECTOR)).forEach(function (el) {
      if (items.has(el)) return;
      /* Alerts keep their exact 320 pt frame; only their buttons wobble. */
      if (el.matches(".alert")) return;
      attach(el, { manual: el.matches(MANUAL) });
    });
  }

  function stopAll() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    active.clear();
    Array.from(pressed).forEach(function (it) { it.isPressed = false; dropCapture(it); });
    pressed.clear();
    items.forEach(function (it) {
      it.s = 1; it.vs = 0; it.w = 0; it.vw = 0; it.target = 1;
      it.isPressed = false;
      it.el.style.removeProperty("scale");
    });
  }

  function refreshReduced() {
    reduced = osReduced || forcedReduced;
    if (reduced) stopAll();
  }

  function onReduceChange(ev) {
    osReduced = ev.matches;
    refreshReduced();
  }

  window.addEventListener("pointerup", releaseAll, true);
  window.addEventListener("pointercancel", releaseAll, true);
  window.addEventListener("blur", releaseAll);
  if (reduceQuery) {
    if (reduceQuery.addEventListener) reduceQuery.addEventListener("change", onReduceChange);
    else if (reduceQuery.addListener) reduceQuery.addListener(onReduceChange);
  }

  window.Jelly = {
    scan: scan,
    attach: attach,
    poke: poke,
    setForcedReduced: function (flag) {
      forcedReduced = !!flag;
      refreshReduced();
    },
    isReduced: function () { return reduced; }
  };

  scan();
})();
