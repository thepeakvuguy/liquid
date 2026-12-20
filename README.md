# Liquid Glass · Web Lab

A live web lab for Apple's iOS 26 **Liquid Glass** material, built from the notes in [conorluddy/LiquidGlassReference](https://github.com/conorluddy/LiquidGlassReference). It is a web imitation: it does not use the real SwiftUI API.

Open `index.html` in a browser, or host the folder as a static site (GitHub Pages, Vercel, Netlify). No build step and no libraries.

## What it shows

1. **Variants and tint** — Regular, Clear and a tinted card, plus a note on Identity.
2. **Lens lab** — the old "blur only" glassmorphism next to real lensing, on the same stripes. Sliders change thickness, refraction, chromatic split, magnify, tint colour and tint strength for every glass piece on the page. A switch simulates Reduce Transparency. Wallpaper chips switch between Aurora, Ocean, Neon and Prism.
3. **Interactive** — glass buttons that shrink and bounce on press, a light that follows the pointer and spreads to nearby glass, a segmented control with a sliding thumb, and a draggable glass slider.
4. **Morphing** — a round search button that stretches into a search field (the lens map is rebuilt on every frame), and a plus button that springs four glass actions out.
5. **Playground** — drag a clear lens, a regular pill and a tinted tile over a test pattern, with pointer or arrow keys.
6. **Rules** — the do and avoid rules from the reference, and Apple's quote about the navigation layer.

## How the lens works

Old glass effects only blur the backdrop. Liquid Glass bends light at the rim. This page does that in four steps:

1. **Displacement map** (`lens.js`): for each glass element, a canvas is filled with a map built from the signed distance to the element's rounded-rectangle edge. Pixels near the rim store a vector that points toward the centre, growing as the edge gets closer. The centre stores a small magnify vector. Red and green channels hold the x and y offsets.
2. **SVG filter**: each element gets its own `<filter>` with `feGaussianBlur` (frost), a saturation `feColorMatrix`, `feImage` (the map) and three `feDisplacementMap` passes. The three passes use slightly different scales for red, green and blue, then blend back together. That gives the faint colour fringe at the rim.
3. **Backdrop filter**: the element uses `backdrop-filter: url(#lg-n)`, so the browser bends the real page content behind it.
4. **Specular light** (CSS): a masked gradient ring (`::before`) and inset shadows add the bright rim and the sheen. Tint and variant colours are plain CSS.

Maps are cached by size and settings (least-recently-used, 96 entries), rebuilt on resize, and only rebuilt for elements near the viewport when a slider moves. A `ResizeObserver` repaints on every frame of a size animation, so the morphing search field keeps its lens in sync without a separate animation loop.

## Browser support

The SVG lens needs `backdrop-filter: url(#…)`, which works in Chromium browsers (Chrome, Edge, Arc, Brave, Opera). Safari and Firefox get a blur fallback (`body.no-lens`): the page shows a notice in the Lens section and turns off the four material sliders. The page also respects `prefers-reduced-motion`.

## Files

- `index.html` — page structure and content.
- `styles.css` — wallpapers, glass fallback styles, layout and components.
- `lens.js` — the lens engine (`window.Lens`).
- `app.js` — controls, wallpapers and demos.
- `assets/wallpapers/` — three SVG wallpapers (aurora, ocean, neon).
- `assets/fonts/InterVariable.woff2` — Inter variable font (SIL Open Font License).
- `favicon.svg` — page icon.
