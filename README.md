# Liquid Glass · System Lab

A ground-up rebuild of Apple's iOS 26 **Liquid Glass** design for the web. It pairs measured iOS 26.5 UIKit control values and Apple HIG tokens with a real edge-refraction lens and spring physics on every control.

Open `index.html` in a browser, or host the folder as a static site (GitHub Pages). No build step and no libraries.

## What it shows

1. **Controls** — measured switches (63 × 28, oval knob 37 × 24, travel 22), sliders (6 pt track, oval thumb, 34 pt control), buttons in every size (28 / 34 / 50 / 60) and style, a 32 pt segmented control with a sliding 28 pt thumb, a 94 × 32 stepper and a 320 pt glass alert. Appearance, accent colour and accessibility switches (Reduce Transparency, Increase Contrast, Reduce Motion) work live.
2. **Liquid Glass** — Regular, Clear (35% dimming layer) and tinted tiles sit over one iOS-colour test pattern. The lens sliders (thickness, refraction, dispersion, magnification, tint strength) rebuild the lens map on every glass piece. Wallpapers are pure CSS. Tint strength and accent feed the real glass fills.
3. **Touch & motion** — a 44 pt search button that morphs into a field, a plus button that springs out four 44 pt glass actions, and a playground with three draggable glass pieces. Dragging a piece warps it: faster drags stretch it more, and the direction sets the stretch axis and shear. Slider thumbs and fills ease to each new value.
4. **Values** — a sourced reference: measured control values, all 12 iOS 26 system colours in light and dark, semantic roles, and the 11 iOS text styles. Each row says whether it comes from UIKit, the HIG, a sample or an independent measurement.

## Exact values

- **Apple sources:** iOS 26.5 UIKit probe values and app tokens from [applecn](https://github.com/STiXzoOR/applecn) (MIT), Apple Human Interface Guidelines for materials, controls, colour and typography, including increased-contrast system colours.
- **Glass optics:** Apple does not publish its private Liquid Glass shader numbers. The lens targets independent device measurements from [shayann07/liquidglass](https://github.com/shayann07/liquidglass): rim band about 0.47 × corner radius, dispersion 0.018, a rim displacement estimated for a glass slab with IOR 1.5, and a press lift of +6%. The page labels these as measured, not as Apple specifications.

## How the lens works

1. **Displacement map** (`lens.js`): for each glass element, a canvas holds a map built from the signed distance to the rounded-rectangle edge. Pixels near the rim store a vector toward the centre; the centre stores a small magnification vector. Red and green hold x and y offsets.
2. **SVG filter:** each element gets its own filter with `feGaussianBlur` (frost), a saturation matrix, `feImage` (the map) and three `feDisplacementMap` passes in red, green and blue with slightly different scales. That gives the colour fringe at the rim.
3. **Backdrop filter:** the element uses `backdrop-filter: url(#lg-n)`, so the browser bends the real page content behind it.
4. **Specular light and material (CSS):** a masked gradient ring (`::before`) gives the iOS 27 look: light from straight above, so a bright top edge, a soft bottom bounce and a darker rim under it for depth and separation. Sheen gradients, tint via `color-mix` and a press-only glint (`::after`) complete the four material looks. Hover adds no light and no motion; the rim brightens and the glint appears only while a press is held.

Maps are cached by size and settings (least-recently-used, 96 entries). A `ResizeObserver` repaints on every frame of a size animation, so the morphing field keeps its lens in sync. Only glass near the viewport is rebuilt when a slider moves.

## Jelly motion

`jelly.js` puts every control and draggable glass piece on two damped springs: one for size and one for the squash between width and height. Width is `s × e^w`, height is `s × e^-w`, so the area stays `s²` while the shape wobbles.

Controls stay still at rest, as on iOS. Hover, keyboard focus and scroll-in cause no motion. A control moves only when a person presses, drags, taps or activates it with a key: it squashes while held and settles with a decaying wobble on release. The knob of a switch or slider turns to glass while it is pressed or dragged. Cards, material tiles, bars and decorative glass pieces are not in the spring list, so they never wobble. Jelly writes the individual `scale` property; positioned pieces use `translate`, so a wobble never moves an object away from its spot. Reduce Motion (system or the in-page switch) stops the springs and sets actions to instant.

## Drag warp and slider easing

In the playground, `app.js` tracks the smoothed pointer velocity of a dragged piece (px/s). The piece gets a 2D matrix: stretch along the drag direction, squeeze across it, and a shear that bends the body forward. Amplitude grows with speed and caps at 2000 px/s (about +30% along, −24% across, 0.26 shear). On release the velocity decays exponentially, so the glass eases back to its rest shape. Arrow keys give a short warp in the key direction.

Each slider has a target value and a separate, eased visual percent. A small spring moves the thumb and fill toward the new value, so clicks, drags, key steps and Reset glide and settle instead of jumping. The ARIA value and readout update at once. Reduce Motion snaps the visuals to the value.

## Browser support

The SVG lens needs `backdrop-filter: url(#…)`, which works in Chromium browsers (Chrome, Edge, Arc, Brave, Opera). Safari and Firefox get the blur fallback: a notice appears in the Glass section and the four lens sliders are disabled. Tint strength and the rest of the page still work.

The page follows `prefers-color-scheme`, `prefers-reduced-motion`, `prefers-reduced-transparency` and `prefers-contrast: more`. System accessibility settings layer with the in-page switches: when the system asks for less transparency, less motion or more contrast, the page follows it and the matching switch shows on. Clearing the system setting restores the in-page choice.

## Files

- `index.html` — page structure, icon sprite, alert dialog.
- `styles.css` — tokens for light, dark and increased contrast; glass fills; components; responsive rules.
- `lens.js` — lens engine (`window.Lens`).
- `jelly.js` — spring engine (`window.Jelly`).
- `app.js` — theme, accent, controls, search, cluster, playground, dock.
- `assets/fonts/InterVariable.woff2` — Inter variable font (SIL Open Font License), used when SF Pro is absent.
- `favicon.svg` — page icon.
