/* Liquid Glass · System Lab — page behaviour
   Plain DOM. No libraries. Every control syncs its state with ARIA. */
(function () {
  "use strict";

  var Lens = window.Lens;
  var Jelly = window.Jelly;
  var root = document.documentElement;
  var body = document.body;

  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }
  function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function onMedia(query, fn) {
    if (!query) return;
    if (query.addEventListener) query.addEventListener("change", fn);
    else if (query.addListener) query.addListener(fn);
  }

  /* ============================================================
     iOS 26 system colours · base, dark, increased contrast
     ============================================================ */

  var ACCENTS = {
    red:    { light: "#FF383C", dark: "#FF4245", hcLight: "#E9152D", hcDark: "#FF6165" },
    orange: { light: "#FF8D28", dark: "#FF9230", hcLight: "#C55300", hcDark: "#FFA056" },
    yellow: { light: "#FFCC00", dark: "#FFD600", hcLight: "#A16A00", hcDark: "#FEDF43" },
    green:  { light: "#34C759", dark: "#30D158", hcLight: "#008932", hcDark: "#4AD968" },
    mint:   { light: "#00C8B3", dark: "#00DAC3", hcLight: "#008575", hcDark: "#54DFCB" },
    teal:   { light: "#00C3D0", dark: "#00D2E0", hcLight: "#008198", hcDark: "#3BDDEC" },
    cyan:   { light: "#00C0E8", dark: "#3CD3FE", hcLight: "#007EAE", hcDark: "#6DD9FF" },
    blue:   { light: "#0088FF", dark: "#0091FF", hcLight: "#1E6EF4", hcDark: "#5CB8FF" },
    indigo: { light: "#6155F5", dark: "#6D7CFF", hcLight: "#564ADE", hcDark: "#A7AAFF" },
    purple: { light: "#CB30E0", dark: "#DB34F2", hcLight: "#B02FC2", hcDark: "#EA8DFF" },
    pink:   { light: "#FF2D55", dark: "#FF375F", hcLight: "#E7124D", hcDark: "#FF8AC4" },
    brown:  { light: "#AC7F5E", dark: "#B78A66", hcLight: "#956D51", hcDark: "#DBA679" }
  };

  var state = {
    appearance: "auto",
    accent: "blue",
    reduce: false,
    contrast: false,
    motion: false
  };

  var schemeQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  var motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var transparencyQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-transparency: reduce)") : null;
  var contrastQuery = window.matchMedia ? window.matchMedia("(prefers-contrast: more)") : null;

  /* System accessibility settings and the in-page switches layer together:
     a system setting always wins, so clearing it restores the switch state. */
  function effectiveReduce() {
    return !!(transparencyQuery && transparencyQuery.matches) || state.reduce;
  }
  function effectiveContrast() {
    return !!(contrastQuery && contrastQuery.matches) || state.contrast;
  }
  function effectiveMotion() {
    return !!(motionQuery && motionQuery.matches) || state.motion;
  }

  function resolvedDark() {
    if (state.appearance === "dark") return true;
    if (state.appearance === "light") return false;
    return !!(schemeQuery && schemeQuery.matches);
  }

  function motionOff() {
    return effectiveMotion() || body.classList.contains("motion-off");
  }

  var metaTheme = $("#metaTheme");
  var segmentedEls = [];
  var sliderByKey = {};

  /* ============================================================
     Theme, tint and wallpaper
     ============================================================ */

  function applyTint() {
    var a = ACCENTS[state.accent] || ACCENTS.blue;
    var dark = resolvedDark();
    var hex = effectiveContrast() ? (dark ? a.hcDark : a.hcLight) : (dark ? a.dark : a.light);
    root.style.setProperty("--tint", hex);
  }

  function setAppearance(mode) {
    if (mode !== "auto" && mode !== "light" && mode !== "dark") mode = "auto";
    state.appearance = mode;
    var dark = resolvedDark();
    root.dataset.appearance = mode;
    root.dataset.theme = dark ? "dark" : "light";
    if (metaTheme) metaTheme.setAttribute("content", dark ? "#070a1c" : "#eef2ff");
    applyTint();
    segmentedEls.forEach(function (seg) {
      if (seg.el.dataset.picker === "appearance") seg.select(mode, { emit: false, poke: false });
    });
  }

  function setAccent(key) {
    if (!ACCENTS[key]) key = "blue";
    state.accent = key;
    applyTint();
    $$("[data-accent]").forEach(function (btn) {
      var on = btn.dataset.accent === key;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function setWall(name) {
    var walls = $$(".wall[data-wall]");
    if (!walls.length) return;
    if (!walls.some(function (w) { return w.dataset.wall === name; })) name = "aurora";
    walls.forEach(function (w) { w.classList.toggle("is-active", w.dataset.wall === name); });
    segmentedEls.forEach(function (seg) {
      if (seg.el.dataset.picker === "wallpaper") seg.select(name, { emit: false, poke: false });
    });
  }

  document.addEventListener("click", function (e) {
    var sw = e.target.closest ? e.target.closest("[data-accent]") : null;
    if (!sw) return;
    setAccent(sw.dataset.accent);
  });

  /* ============================================================
     Switches
     ============================================================ */

  var A11Y_SWITCHES = { reduce: "[data-switch=\"reduce\"]", contrast: "[data-switch=\"contrast\"]", motion: "[data-switch=\"motion\"]" };
  var A11Y_LOCKS = {
    reduce: function () { return !!(transparencyQuery && transparencyQuery.matches); },
    contrast: function () { return !!(contrastQuery && contrastQuery.matches); },
    motion: function () { return !!(motionQuery && motionQuery.matches); }
  };

  /* One owner for the three accessibility states: body classes, switches,
     tint, glass fallback and Jelly all follow it. */
  function syncAccessibility() {
    var values = { reduce: effectiveReduce(), contrast: effectiveContrast(), motion: effectiveMotion() };
    body.classList.toggle("reduce", values.reduce);
    body.classList.toggle("contrast", values.contrast);
    body.classList.toggle("motion-off", values.motion);
    Object.keys(A11Y_SWITCHES).forEach(function (key) {
      var sw = $(A11Y_SWITCHES[key]);
      if (sw) sw.setAttribute("aria-checked", values[key] ? "true" : "false");
    });
    if (Jelly) Jelly.setForcedReduced(values.motion);
    applyTint();
    if (Lens) Lens.paintAll();
  }

  $$("[data-switch]").forEach(function (sw) {
    sw.addEventListener("click", function () {
      var key = sw.dataset.switch;
      if (!Object.prototype.hasOwnProperty.call(A11Y_SWITCHES, key)) return;
      /* A system accessibility setting cannot be turned off from the page. */
      if (!A11Y_LOCKS[key]()) state[key] = !state[key];
      syncAccessibility();
    });
  });

  onMedia(schemeQuery, function () {
    if (state.appearance === "auto") setAppearance("auto");
  });
  onMedia(motionQuery, syncAccessibility);
  onMedia(transparencyQuery, syncAccessibility);
  onMedia(contrastQuery, syncAccessibility);

  /* ============================================================
     Sliders · 6 pt track, 34 pt control
     ============================================================ */

  function stepDecimals(step) {
    var s = String(step);
    if (s.indexOf("e-") >= 0) return parseInt(s.split("e-")[1], 10) || 0;
    return s.indexOf(".") >= 0 ? s.split(".")[1].length : 0;
  }

  function formatValue(v, fmt) {
    if (fmt === "x") return v.toFixed(2) + "×";
    if (fmt === "pct1") return (v * 100).toFixed(1) + "%";
    if (fmt === "pct") return Math.round(v * 100) + "%";
    if (fmt === "pct-int") return Math.round(v) + "%";
    return String(Math.round(v));
  }

  function initSlider(el) {
    var key = el.dataset.key || "";
    var min = parseFloat(el.dataset.min);
    var max = parseFloat(el.dataset.max);
    var step = parseFloat(el.dataset.step) || 1;
    var fmt = el.dataset.format || "";
    var start = parseFloat(el.dataset.value);
    if (isNaN(start)) start = min;
    var decimals = stepDecimals(step);
    var track = $(".slider-track", el);
    var thumb = $(".slider-thumb", el);
    if (!track || !thumb) return null;
    var field = el.closest(".slider-field") || el.parentElement;
    var out = $(".slider-out", field);
    var value = start;
    var dragId = null;

    /* Eased thumb and fill: the visual position eases toward each new value on
       a soft spring, so the knob glides and settles instead of jumping. */
    var pctShown = null, pctVel = 0, pctRaf = 0, pctLast = 0;

    function goalPct() {
      return max === min ? 0 : ((value - min) / (max - min)) * 100;
    }

    function paintPct() {
      track.style.setProperty("--pct", clamp(pctShown, 0, 100).toFixed(3));
    }

    function pctReduced() {
      return document.body.classList.contains("motion-off") || !!(Jelly && Jelly.isReduced && Jelly.isReduced());
    }

    function settlePct() {
      if (pctRaf) cancelAnimationFrame(pctRaf);
      pctRaf = 0;
      pctLast = 0;
      pctVel = 0;
      pctShown = goalPct();
      paintPct();
    }

    function tickPct(now) {
      pctRaf = 0;
      var goal = goalPct();
      var dt = pctLast ? clamp((now - pctLast) / 1000, 0, 0.05) : 0.016;
      pctLast = now;
      if (pctReduced()) {
        pctShown = goal; pctVel = 0; pctLast = 0; paintPct();
        return;
      }
      var steps = Math.max(1, Math.ceil(dt / (1 / 120)));
      var h = dt / steps;
      for (var i = 0; i < steps; i++) {
        pctVel += (-260 * (pctShown - goal) - 30 * pctVel) * h;
        pctShown += pctVel * h;
      }
      if (Math.abs(pctShown - goal) < 0.02 && Math.abs(pctVel) < 0.2) {
        pctShown = goal; pctVel = 0; pctLast = 0; paintPct();
        return;
      }
      paintPct();
      pctRaf = requestAnimationFrame(tickPct);
    }

    function easePct() {
      if (pctShown === null) { settlePct(); return; }
      if (pctReduced()) { settlePct(); return; }
      if (!pctRaf) { pctLast = 0; pctRaf = requestAnimationFrame(tickPct); }
    }

    function snap(v) {
      var n = Math.round((v - min) / step) * step + min;
      return parseFloat(clamp(n, min, max).toFixed(Math.max(decimals, 4)));
    }

    function render(v, silent) {
      value = snap(v);
      var text = formatValue(value, fmt);
      easePct();
      track.setAttribute("aria-valuenow", String(parseFloat(value.toFixed(4))));
      track.setAttribute("aria-valuetext", text);
      el.dataset.value = String(value);
      if (out) out.textContent = text;
      if (!silent) {
        el.dispatchEvent(new CustomEvent("sliderchange", {
          bubbles: true,
          detail: { value: value, key: key }
        }));
      }
    }

    function valueFromX(clientX) {
      var r = track.getBoundingClientRect();
      var half = thumb.offsetWidth / 2 || 18.5;
      var travel = r.width - half * 2;
      if (travel <= 0) return value;
      var ratio = clamp((clientX - r.left - half) / travel, 0, 1);
      return min + ratio * (max - min);
    }

    track.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (el.classList.contains("is-disabled") || track.getAttribute("aria-disabled") === "true") return;
      dragId = e.pointerId;
      try { track.setPointerCapture(e.pointerId); } catch (err) { /* capture optional */ }
      thumb.classList.add("is-dragging");
      render(valueFromX(e.clientX), false);
      if (Jelly) Jelly.poke(thumb, 1);
      track.focus({ preventScroll: true });
      e.preventDefault();
    });

    track.addEventListener("pointermove", function (e) {
      if (dragId === null || e.pointerId !== dragId) return;
      render(valueFromX(e.clientX), false);
    });

    function endDrag(e) {
      if (dragId === null) return;
      if (e && e.pointerId != null && e.pointerId !== dragId) return;
      var id = dragId;
      dragId = null;
      thumb.classList.remove("is-dragging");
      try {
        if (track.hasPointerCapture && track.hasPointerCapture(id)) track.releasePointerCapture(id);
      } catch (err) { /* capture may be gone */ }
      if (Jelly) Jelly.poke(thumb, -1);
    }
    track.addEventListener("pointerup", endDrag);
    track.addEventListener("pointercancel", endDrag);
    track.addEventListener("lostpointercapture", function () {
      if (dragId !== null) endDrag();
    });

    track.addEventListener("keydown", function (e) {
      if (el.classList.contains("is-disabled") || track.getAttribute("aria-disabled") === "true") return;
      var delta = 0;
      var mult = e.shiftKey ? 10 : 1;
      switch (e.key) {
        case "ArrowRight": case "ArrowUp": delta = step * mult; break;
        case "ArrowLeft": case "ArrowDown": delta = -step * mult; break;
        case "PageUp": delta = step * 10; break;
        case "PageDown": delta = -step * 10; break;
        case "Home": delta = min - value; break;
        case "End": delta = max - value; break;
        default: return;
      }
      e.preventDefault();
      var before = value;
      render(value + delta, false);
      if (Jelly) Jelly.poke(thumb, value >= before ? 1 : -1);
    });

    var api = {
      el: el,
      track: track,
      thumb: thumb,
      get value() { return value; },
      set: function (v, silent) { render(v, silent === true); },
      refreshView: function () {
        settlePct();
      }
    };
    el._slider = api;
    if (key) sliderByKey[key] = api;
    render(value, true);
    return api;
  }

  $$("[data-slider]").forEach(initSlider);

  document.addEventListener("sliderchange", function (e) {
    var d = e.detail || {};
    if (d.key === "tintAlpha") {
      root.style.setProperty("--lg-tint-alpha", String(d.value));
      return;
    }
    if (Lens && Lens.params && Object.prototype.hasOwnProperty.call(Lens.params, d.key)) {
      Lens.params[d.key] = d.value;
      Lens.paintAll();
    }
  });

  if (Lens && !Lens.supported) {
    var fb = $("#fallbackNote");
    if (fb) fb.hidden = false;
    ["thickness", "lens", "chroma", "magnify"].forEach(function (key) {
      var api = sliderByKey[key];
      if (!api) return;
      api.el.classList.add("is-disabled");
      api.track.setAttribute("aria-disabled", "true");
      api.track.tabIndex = -1;
    });
  }

  var resetLens = $("#resetLens");
  if (resetLens) {
    resetLens.addEventListener("click", function () {
      var defs = { thickness: 1, lens: 1, chroma: 0.018, magnify: 0.012, tintAlpha: 0.18 };
      Object.keys(defs).forEach(function (key) {
        if (sliderByKey[key]) sliderByKey[key].set(defs[key], true);
      });
      root.style.setProperty("--lg-tint-alpha", "0.18");
      if (Lens) {
        Lens.params.thickness = 1;
        Lens.params.lens = 1;
        Lens.params.chroma = 0.018;
        Lens.params.magnify = 0.012;
        Lens.paintAll();
      }
      if (Jelly) Jelly.poke(resetLens, 1);
    });
  }

  /* ============================================================
     Segmented controls · 32 pt capsule, sliding 28 pt thumb
     ============================================================ */

  function initSegmented(el) {
    var buttons = $$(":scope > button", el);
    if (!buttons.length) return null;
    var thumb = $(".seg-thumb", el);
    var isTablist = el.getAttribute("role") === "tablist";
    var active = buttons.findIndex(function (b) { return b.classList.contains("is-active"); });
    if (active < 0) active = buttons.findIndex(function (b) { return b.getAttribute("aria-checked") === "true" || b.getAttribute("aria-selected") === "true"; });
    if (active < 0) active = 0;

    function place(btn) {
      if (!thumb || !btn) return;
      thumb.style.width = btn.offsetWidth + "px";
      thumb.style.translate = btn.offsetLeft + "px 0px";
    }

    function syncPanels(value) {
      var tabsName = el.dataset.tabs;
      if (!tabsName) return;
      var scope = el.closest("[data-tab-scope]");
      if (!scope) return;
      $$("[data-panel]", scope).forEach(function (panel) {
        panel.hidden = panel.dataset.panel !== value;
      });
    }

    function apply(index) {
      active = index;
      buttons.forEach(function (b, i) {
        var on = i === index;
        b.classList.toggle("is-active", on);
        if (isTablist) b.setAttribute("aria-selected", on ? "true" : "false");
        else if (b.getAttribute("role") === "radio") b.setAttribute("aria-checked", on ? "true" : "false");
        b.tabIndex = on ? 0 : -1;
      });
    }

    function emit(index, poke) {
      var btn = buttons[index];
      el.dispatchEvent(new CustomEvent("segmentedchange", {
        bubbles: true,
        detail: { value: btn.dataset.value, index: index, el: el }
      }));
      if (poke && Jelly && thumb) Jelly.poke(thumb, 1);
    }

    function select(valueOrIndex, opts) {
      opts = opts || {};
      var index = typeof valueOrIndex === "number"
        ? valueOrIndex
        : buttons.findIndex(function (b) { return b.dataset.value === valueOrIndex; });
      if (index < 0 || index >= buttons.length) return;
      apply(index);
      place(buttons[index]);
      syncPanels(buttons[index].dataset.value);
      if (opts.emit !== false) emit(index, opts.poke !== false);
    }

    buttons.forEach(function (btn, i) {
      btn.addEventListener("click", function () {
        if (i === active) {
          if (Jelly && thumb) Jelly.poke(thumb, 1);
          return;
        }
        select(i, { emit: true, poke: true });
      });
    });

    el.addEventListener("keydown", function (e) {
      var n = buttons.length;
      var next = -1;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (active + 1) % n;
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (active - 1 + n) % n;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = n - 1;
      else return;
      e.preventDefault();
      select(next, { emit: true, poke: true });
      buttons[next].focus();
    });

    var api = {
      el: el,
      select: select,
      refresh: function () { place(buttons[active]); }
    };
    el._seg = api;
    segmentedEls.push(api);

    apply(active);
    syncPanels(buttons[active].dataset.value);
    place(buttons[active]);
    requestAnimationFrame(function () {
      place(buttons[active]);
      requestAnimationFrame(function () { el.classList.add("is-ready"); });
    });
    if ("ResizeObserver" in window) {
      new ResizeObserver(function () { place(buttons[active]); }).observe(el);
    }
    return api;
  }

  $$("[data-segmented]").forEach(initSegmented);

  document.addEventListener("segmentedchange", function (e) {
    var el = e.target;
    if (!el || !el.dataset) return;
    var picker = el.dataset.picker;
    var value = e.detail.value;
    if (picker === "appearance") {
      setAppearance(value);
    } else if (picker === "wallpaper") {
      setWall(value);
    } else if (picker === "range") {
      var note = $("#rangeNote");
      if (note) note.textContent = capitalize(value) + " view selected.";
    }
  });

  /* ============================================================
     Stepper · 94 × 32 capsule
     ============================================================ */

  var stepperVal = $("#stepperVal");
  var stepperCopies = 1;
  $$(".stepper-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      stepperCopies = clamp(stepperCopies + parseInt(btn.dataset.step, 10), 0, 99);
      if (stepperVal) stepperVal.textContent = String(stepperCopies);
    });
  });

  /* ============================================================
     Alert · 320 pt glass card
     ============================================================ */

  var alertDialog = $("#alertDemo");
  var alertCard = $("#alertCard");
  var alertOpen = $("#alertOpen");
  if (alertDialog && alertCard) {
    if (alertOpen) {
      alertOpen.addEventListener("click", function () {
        if (typeof alertDialog.showModal === "function") {
          if (!alertDialog.open) alertDialog.showModal();
        } else {
          alertDialog.setAttribute("open", "");
        }
        requestAnimationFrame(function () {
          if (Lens) Lens.paint(alertCard);
        });
      });
    }
    $$("[data-alert-close]", alertDialog).forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (typeof alertDialog.close === "function") alertDialog.close();
        else alertDialog.removeAttribute("open");
      });
    });
    alertDialog.addEventListener("click", function (e) {
      if (e.target !== alertDialog) return;
      var r = alertCard.getBoundingClientRect();
      var inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (inside) return;
      if (typeof alertDialog.close === "function") alertDialog.close();
      else alertDialog.removeAttribute("open");
    });
    alertDialog.addEventListener("close", function () {
      if (Lens) Lens.paint(alertCard);
    });
  }

  /* ============================================================
     Search index and section jumps
     ============================================================ */

  var SEARCH_INDEX = [
    { id: "controls", label: "Controls", words: "controls switch switches toggle toggles button buttons slider sliders segmented stepper alert alerts appearance light dark accent accents colour colors reduce transparency contrast motion effects disable" },
    { id: "glass", label: "Glass", words: "glass lens lenses refraction refract material materials regular clear tint tinted prominent wallpaper wallpapers thickness dispersion magnification optics bend edge blur specular rim" },
    { id: "motion", label: "Motion", words: "motion springs spring jelly morph search playground drag press squash stretch wobble collapse cluster touch feel warp bend speed direction velocity easing" },
    { id: "values", label: "Values", words: "values table reference colours colors palette typography type specimen measured uikit hig hex semantic roles tokens" }
  ];

  var PANEL_HINTS = {
    type: "type", typography: "type", specimen: "type", fonts: "type",
    colours: "colours", colors: "colours", palette: "colours", hex: "colours", semantic: "colours", roles: "colours"
  };

  function findTarget(query) {
    var q = String(query || "").toLowerCase().trim();
    if (!q) return null;
    var tokens = q.split(/\s+/);
    var best = null;
    var bestScore = 0;
    var panel = null;
    tokens.forEach(function (t) { if (PANEL_HINTS[t]) panel = PANEL_HINTS[t]; });
    SEARCH_INDEX.forEach(function (entry) {
      var label = entry.label.toLowerCase();
      var score = 0;
      if (label === q) score += 10;
      else if (label.indexOf(q) === 0) score += 6;
      else if (label.indexOf(q) >= 0) score += 3;
      tokens.forEach(function (t) {
        if (t.length < 2) return;
        if (label.indexOf(t) >= 0) score += 3;
        if (entry.words.indexOf(t) >= 0) score += 2;
      });
      if (score > bestScore) { bestScore = score; best = entry; }
    });
    if (!best) return null;
    return { id: best.id, label: best.label, panel: best.id === "values" ? panel : null };
  }

  function goToHit(hit, moveFocus) {
    if (hit.panel) {
      var seg = $('[data-tabs="values"]');
      if (seg && seg._seg) seg._seg.select(hit.panel, { emit: false, poke: false });
    }
    var el = document.getElementById(hit.id);
    if (!el) return;
    el.scrollIntoView({ behavior: motionOff() ? "auto" : "smooth", block: "start" });
    setActiveTab(hit.id);
    if (moveFocus) {
      var panel = hit.panel ? $('[data-panel="' + hit.panel + '"]') : null;
      var target = panel || el;
      if (target && target.focus) target.focus({ preventScroll: true });
    }
  }

  /* ============================================================
     Button → search morph · 44 pt field
     ============================================================ */

  var morph = $("#morphSearch");
  var morphToggle = $("#morphToggle");
  var morphInput = $("#morphInput");
  var morphClose = $("#morphClose");
  var morphStatus = $("#morphStatus");
  var morphOpen = false;
  var morphTimer = 0;
  var MORPH_HINT = "Open the field, type a topic and press Return.";

  function setMorph(open, refocus, keepStatus) {
    if (!morph || !morphToggle || !morphInput) return;
    morphOpen = open;
    clearTimeout(morphTimer);
    morph.classList.toggle("is-open", open);
    morphToggle.setAttribute("aria-expanded", open ? "true" : "false");
    morphToggle.setAttribute("aria-label", open ? "Close search" : "Open search");
    morphInput.tabIndex = open ? 0 : -1;
    if (morphClose) morphClose.tabIndex = open ? 0 : -1;
    if (open) {
      if (morphStatus) morphStatus.textContent = MORPH_HINT;
      morphTimer = setTimeout(function () {
        if (!morphOpen) return;
        morphInput.focus({ preventScroll: true });
        if (Lens) Lens.paint(morph);
        morphTimer = setTimeout(function () { if (morphOpen && Lens) Lens.paint(morph); }, 620);
      }, motionOff() ? 0 : 220);
    } else {
      if (morphStatus && !keepStatus) morphStatus.textContent = MORPH_HINT;
      if (refocus) morphToggle.focus({ preventScroll: true });
    }
    if (Jelly) Jelly.poke(morph, open ? 1 : -1);
  }

  if (morph && morphToggle && morphInput) {
    morphToggle.addEventListener("click", function () {
      if (morphOpen) setMorph(false, true);
      else setMorph(true, false);
    });
    if (morphClose) {
      morphClose.addEventListener("click", function () { setMorph(false, true); });
    }
    morph.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && morphOpen) {
        e.preventDefault();
        setMorph(false, true);
      }
    });
    morphInput.addEventListener("input", function () {
      if (morphStatus && morphStatus.dataset.found === "1") {
        morphStatus.textContent = MORPH_HINT;
        morphStatus.dataset.found = "";
      }
    });
    morphInput.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      var q = morphInput.value.trim();
      if (!q) { if (Jelly) Jelly.poke(morph, 1); return; }
      var hit = findTarget(q);
      if (!hit) {
        if (morphStatus) morphStatus.textContent = "No match for “" + q + "”. Try buttons, glass, motion or values.";
        if (Jelly) Jelly.poke(morph, -1);
        return;
      }
      if (morphStatus) {
        morphStatus.textContent = "Found " + hit.label + (hit.panel ? " · " + capitalize(hit.panel) : "") + ". Jumping there…";
        morphStatus.dataset.found = "1";
      }
      setTimeout(function () {
        goToHit(hit, false);
        setMorph(false, true, true);
      }, 180);
    });
  }

  /* ============================================================
     Cluster · one button, four 44 pt actions
     ============================================================ */

  var cluster = $("#cluster");
  var clusterToggle = $("#clusterToggle");
  var clusterTimers = [];
  var clusterOpen = false;

  function setCluster(open, refocus) {
    if (!cluster || !clusterToggle) return;
    clusterOpen = open;
    clusterTimers.forEach(clearTimeout);
    clusterTimers = [];
    var minis = $$(".mini", cluster);
    cluster.classList.toggle("is-open", open);
    clusterToggle.setAttribute("aria-expanded", open ? "true" : "false");
    clusterToggle.setAttribute("aria-label", open ? "Hide actions" : "Show actions");
    minis.forEach(function (m, i) {
      m.tabIndex = open ? 0 : -1;
      if (open) m.removeAttribute("aria-hidden");
      else m.setAttribute("aria-hidden", "true");
      if (open) {
        clusterTimers.push(setTimeout(function () {
          if (clusterOpen && Jelly) Jelly.poke(m, i % 2 ? -1 : 1);
        }, 110 + i * 36));
      }
    });
    if (Jelly) Jelly.poke(clusterToggle, open ? 1 : -1);
    if (!open && refocus) clusterToggle.focus({ preventScroll: true });
  }

  if (cluster && clusterToggle) {
    clusterToggle.addEventListener("click", function () { setCluster(!clusterOpen, false); });
    cluster.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && clusterOpen) {
        e.preventDefault();
        setCluster(false, true);
      }
    });
    $$(".mini", cluster).forEach(function (m) {
      m.addEventListener("click", function () { setCluster(false, true); });
    });
  }

  /* ============================================================
     Playground · three draggable glass pieces
     ============================================================ */

  var stage = $("#playStage");
  var pieces = [];
  if (stage) {
    var PAD = 10;
    pieces = [
      { el: $("#pieceDisc"), fx: 0.04, fy: 0.16, mx: 0.02, my: 0.74 },
      { el: $("#piecePill"), fx: 0.56, fy: 0.14, mx: 0.16, my: 0.10 },
      { el: $("#pieceTile"), fx: 0.48, fy: 0.58, mx: 0.74, my: 0.58 }
    ].filter(function (p) { return !!p.el; });

    pieces.forEach(function (p) { p.x = 0; p.y = 0; p.placed = false; });

    function pieceBounds(p) {
      var sr = stage.getBoundingClientRect();
      return {
        maxX: Math.max(PAD, sr.width - p.el.offsetWidth - PAD),
        maxY: Math.max(PAD, sr.height - p.el.offsetHeight - PAD)
      };
    }

    function placePiece(p) {
      var b = pieceBounds(p);
      p.x = clamp(p.x, PAD, b.maxX);
      p.y = clamp(p.y, PAD, b.maxY);
      p.el.style.translate = p.x.toFixed(1) + "px " + p.y.toFixed(1) + "px";
    }

    var layoutPieces = function (initial) {
      var narrow = stage.clientWidth < 480;
      pieces.forEach(function (p) {
        var b = pieceBounds(p);
        if (initial || !p.placed) {
          var tx = narrow ? p.mx : p.fx;
          var ty = narrow ? p.my : p.fy;
          p.x = PAD + tx * (b.maxX - PAD);
          p.y = PAD + ty * (b.maxY - PAD);
          p.placed = true;
        }
        placePiece(p);
      });
    };

    /* Drag warp: speed sets how far the glass stretches; direction sets the
       stretch axis and the shear. The stored velocity decays on release, so
       the piece eases back to its rest shape instead of snapping. */
    var warpRaf = 0;
    var warpLast = 0;

    function warpReduced() {
      return document.body.classList.contains("motion-off") || !!(Jelly && Jelly.isReduced && Jelly.isReduced());
    }

    function warpMatrix(p) {
      var speed = Math.hypot(p.wvx, p.wvy);
      if (speed < 8) return "";
      var k = clamp(speed / 2000, 0, 1);
      var a = Math.atan2(p.wvy, p.wvx);
      var along = 1 + 0.30 * k;     /* stretch along the drag */
      var across = 1 - 0.24 * k;    /* squeeze across it */
      var shear = 0.26 * k;         /* bend the body forward, like a liquid */
      var c = Math.cos(a), s = Math.sin(a);
      /* R(a) * [along shear; 0 across] * R(-a) */
      var m11 = c * c * along - c * s * shear + s * s * across;
      var m12 = c * s * along + c * c * shear - s * c * across;
      var m21 = s * c * along - s * s * shear - c * s * across;
      var m22 = s * s * along + s * c * shear + c * c * across;
      return "matrix(" + m11.toFixed(4) + ", " + m21.toFixed(4) + ", " + m12.toFixed(4) + ", " + m22.toFixed(4) + ", 0, 0)";
    }

    function warpTick(now) {
      warpRaf = 0;
      var dt = warpLast ? clamp((now - warpLast) / 1000, 0, 0.05) : 0.016;
      warpLast = now;
      var decay = Math.exp(-dt * 5.5);
      var any = false;
      var reduced = warpReduced();
      pieces.forEach(function (p) {
        if (!p.warpOn) return;
        p.wvx *= decay;
        p.wvy *= decay;
        if (reduced || Math.hypot(p.wvx, p.wvy) < 8) {
          p.wvx = 0; p.wvy = 0; p.warpOn = false;
          p.el.style.transform = "";
          return;
        }
        p.el.style.transform = warpMatrix(p);
        any = true;
      });
      if (any) warpRaf = requestAnimationFrame(warpTick);
      else warpLast = 0;
    }

    function wakeWarp(p) {
      p.warpOn = true;
      if (warpReduced()) {
        p.wvx = 0; p.wvy = 0; p.warpOn = false;
        p.el.style.transform = "";
        return;
      }
      if (!warpRaf) { warpLast = 0; warpRaf = requestAnimationFrame(warpTick); }
    }

    pieces.forEach(function (p) {
      var drag = null;
      p.wvx = 0; p.wvy = 0; p.warpOn = false;
      p.el.addEventListener("pointerdown", function (e) {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        var sr = stage.getBoundingClientRect();
        drag = {
          id: e.pointerId, ox: e.clientX - sr.left - p.x, oy: e.clientY - sr.top - p.y,
          lx: e.clientX, ly: e.clientY, last: 0
        };
        p.wvx = 0; p.wvy = 0;
        p.el.classList.add("dragging");
        try { p.el.setPointerCapture(e.pointerId); } catch (err) { /* capture optional */ }
        e.preventDefault();
      });
      p.el.addEventListener("pointermove", function (e) {
        if (!drag || e.pointerId !== drag.id) return;
        var sr = stage.getBoundingClientRect();
        p.x = e.clientX - sr.left - drag.ox;
        p.y = e.clientY - sr.top - drag.oy;
        placePiece(p);
        var now = performance.now();
        if (drag.last) {
          var dtm = Math.max(8, now - drag.last) / 1000;
          var ivx = (e.clientX - drag.lx) / dtm;
          var ivy = (e.clientY - drag.ly) / dtm;
          p.wvx += (ivx - p.wvx) * 0.5;
          p.wvy += (ivy - p.wvy) * 0.5;
          if (Math.hypot(p.wvx, p.wvy) >= 8) wakeWarp(p);
          else { p.warpOn = false; p.el.style.transform = ""; }
        }
        drag.lx = e.clientX; drag.ly = e.clientY; drag.last = now;
      });
      function endDrag(e) {
        if (!drag) return;
        if (e && e.pointerId != null && e.pointerId !== drag.id) return;
        var id = drag.id;
        drag = null;
        p.el.classList.remove("dragging");
        try {
          if (p.el.hasPointerCapture && p.el.hasPointerCapture(id)) p.el.releasePointerCapture(id);
        } catch (err) { /* capture may be gone */ }
      }
      p.el.addEventListener("pointerup", endDrag);
      p.el.addEventListener("pointercancel", endDrag);
      p.el.addEventListener("lostpointercapture", function () {
        if (drag) { drag = null; p.el.classList.remove("dragging"); }
      });
      p.el.addEventListener("keydown", function (e) {
        var step = e.shiftKey ? 48 : 20;
        var dx = 0, dy = 0;
        if (e.key === "ArrowLeft") dx = -step;
        else if (e.key === "ArrowRight") dx = step;
        else if (e.key === "ArrowUp") dy = -step;
        else if (e.key === "ArrowDown") dy = step;
        else return;
        e.preventDefault();
        p.x += dx;
        p.y += dy;
        placePiece(p);
        if (Jelly) Jelly.poke(p.el, 1);
        p.wvx = dx * 22;
        p.wvy = dy * 22;
        if (dx || dy) wakeWarp(p);
      });
    });

    layoutPieces(true);
  }

  /* ============================================================
     Dock · active section tracking
     ============================================================ */

  var tabItems = $$(".tab-item[data-target]");
  function setActiveTab(id) {
    tabItems.forEach(function (t) {
      var on = t.dataset.target === id;
      t.classList.toggle("is-active", on);
      if (on) t.setAttribute("aria-current", "location");
      else t.removeAttribute("aria-current");
    });
  }
  tabItems.forEach(function (t) {
    t.addEventListener("click", function () { setActiveTab(t.dataset.target); });
  });
  if ("IntersectionObserver" in window && tabItems.length) {
    var sectionMap = {};
    tabItems.forEach(function (t) { sectionMap[t.dataset.target] = document.getElementById(t.dataset.target); });
    var dockIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) setActiveTab(entry.target.id);
      });
    }, { rootMargin: "-42% 0px -52% 0px", threshold: 0 });
    Object.keys(sectionMap).forEach(function (id) {
      if (sectionMap[id]) dockIO.observe(sectionMap[id]);
    });
  }

  /* ============================================================
     Floating tab search · 62 pt bar above the tab bar
     ============================================================ */

  var tabSearchBtn = $("#tabSearchBtn");
  var tabSearchBar = $("#tabSearchBar");
  var tabSearchInput = $("#tabSearchInput");
  var tabSearchStatus = $("#tabSearchStatus");
  var tabSearchOpen = false;
  var tabSearchTimer = 0;

  function nudgeInput(input) {
    if (!input) return;
    input.classList.remove("is-miss");
    void input.offsetWidth;
    input.classList.add("is-miss");
    setTimeout(function () { input.classList.remove("is-miss"); }, 340);
  }

  function openTabSearch() {
    if (!tabSearchBar || !tabSearchBtn) return;
    tabSearchOpen = true;
    clearTimeout(tabSearchTimer);
    tabSearchBar.hidden = false;
    tabSearchBtn.classList.add("is-open");
    tabSearchBtn.setAttribute("aria-expanded", "true");
    tabSearchBtn.setAttribute("aria-label", "Close search");
    if (Jelly) Jelly.poke(tabSearchBtn, 1);
    requestAnimationFrame(function () {
      if (!tabSearchOpen) return;
      if (Lens) Lens.paint(tabSearchBar);
      tabSearchBar.classList.add("is-open");
      if (Jelly) Jelly.poke(tabSearchBar, 1);
      tabSearchTimer = setTimeout(function () {
        if (tabSearchOpen && tabSearchInput) tabSearchInput.focus({ preventScroll: true });
      }, motionOff() ? 0 : 40);
    });
  }

  function closeTabSearch(refocus) {
    if (!tabSearchBar || !tabSearchBtn) return;
    tabSearchOpen = false;
    clearTimeout(tabSearchTimer);
    tabSearchBar.classList.remove("is-open");
    tabSearchBtn.classList.remove("is-open");
    tabSearchBtn.setAttribute("aria-expanded", "false");
    tabSearchBtn.setAttribute("aria-label", "Search this page");
    if (tabSearchInput) tabSearchInput.blur();
    if (Jelly) Jelly.poke(tabSearchBtn, -1);
    tabSearchTimer = setTimeout(function () {
      if (!tabSearchOpen) tabSearchBar.hidden = true;
    }, motionOff() ? 0 : 190);
    if (refocus && tabSearchBtn) tabSearchBtn.focus({ preventScroll: true });
  }

  if (tabSearchBtn && tabSearchBar && tabSearchInput) {
    tabSearchBtn.addEventListener("click", function () {
      if (tabSearchOpen) closeTabSearch(false);
      else openTabSearch();
    });
    tabSearchBar.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeTabSearch(true);
      }
    });
    tabSearchBar.addEventListener("submit", function (e) {
      e.preventDefault();
      var q = tabSearchInput.value.trim();
      if (!q) { nudgeInput(tabSearchInput); return; }
      var hit = findTarget(q);
      if (!hit) {
        if (tabSearchStatus) tabSearchStatus.textContent = "No match for " + q + ". Try switches, glass, motion or values.";
        nudgeInput(tabSearchInput);
        if (Jelly) Jelly.poke(tabSearchBar, -1);
        return;
      }
      if (tabSearchStatus) tabSearchStatus.textContent = "Jumping to " + hit.label + (hit.panel ? " · " + capitalize(hit.panel) : "") + ".";
      tabSearchInput.value = "";
      closeTabSearch(false);
      setTimeout(function () { goToHit(hit, true); }, motionOff() ? 0 : 60);
    });
  }

  /* ============================================================
     Hero parallax · fine pointers only
     ============================================================ */

  var hero = $(".hero");
  var finePointer = window.matchMedia ? window.matchMedia("(hover: hover) and (pointer: fine)").matches : false;
  if (hero && finePointer) {
    hero.addEventListener("pointermove", function (e) {
      if (motionOff()) return;
      var r = hero.getBoundingClientRect();
      var px = clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1, 1);
      var py = clamp(((e.clientY - r.top) / r.height - 0.5) * 2, -1, 1);
      hero.style.setProperty("--px", px.toFixed(3));
      hero.style.setProperty("--py", py.toFixed(3));
    });
    hero.addEventListener("pointerleave", function () {
      hero.style.setProperty("--px", "0");
      hero.style.setProperty("--py", "0");
    });
  }

  /* ============================================================
     Touch light for glass controls · press only, never on hover
     ============================================================ */

  var interactiveEls = $$(".lg-interactive");

  function clearLights() {
    interactiveEls.forEach(function (el) { el.classList.remove("is-lit"); });
  }

  interactiveEls.forEach(function (el) {
    el.addEventListener("pointerdown", function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty("--mx", (e.clientX - r.left).toFixed(1) + "px");
      el.style.setProperty("--my", (e.clientY - r.top).toFixed(1) + "px");
      clearLights();
      el.classList.add("is-lit");
    });
    el.addEventListener("pointerleave", function () { el.classList.remove("is-lit"); });
  });
  window.addEventListener("pointerup", clearLights, true);
  window.addEventListener("pointercancel", clearLights, true);

  /* ============================================================
     Layout sync · fonts, resize, lens repaint
     ============================================================ */

  var resizeTimer = 0;
  function relayout() {
    segmentedEls.forEach(function (seg) { seg.refresh(); });
    if (pieces.length && stage) layoutPieces(false);
    if (pieces.length && (document.body.classList.contains("motion-off") ||
        (Jelly && Jelly.isReduced && Jelly.isReduced()))) {
      pieces.forEach(function (p) { p.wvx = 0; p.wvy = 0; p.warpOn = false; p.el.style.transform = ""; });
    }
    Object.keys(sliderByKey).forEach(function (k) { sliderByKey[k].refreshView(); });
    if (Lens) Lens.paintAll();
  }
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(relayout, 120);
  });
  window.addEventListener("load", function () {
    relayout();
    setTimeout(relayout, 60);
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      relayout();
      setTimeout(relayout, 80);
    });
  }

  /* ============================================================
     Initial state
     ============================================================ */

  if (Jelly) Jelly.scan();
  if (Lens) Lens.scan();

  setAppearance("auto");
  setAccent("blue");
  setWall("aurora");
  syncAccessibility();
  if (stepperVal) stepperVal.textContent = String(stepperCopies);
})();
