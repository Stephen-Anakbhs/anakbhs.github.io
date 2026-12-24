# Local performance patch

Based on `liquid-glass-react` 1.1.1 by Max Rovensky, copied from the published
package's `dist/index.esm.js` and `dist/index.d.ts`.
Upstream: https://github.com/rdev/liquid-glass-react
The original MIT license is retained in `LICENSE`.

Local changes:

- With `aberrationIntensity={0}`, use the upstream displacement map in one
  displacement pass. Nonzero values still use the original RGB dispersion
  pipeline. Both paths refract the backdrop.
- Observe component size changes, not just window resize, and skip unchanged
  dimensions. This supports a moving navigation selection and dynamic content.
- Optional `displacementMap(width, height)` returns a map URL for the measured
  glass size. It is drawn unstretched at that size with positive displacement,
  and it replaces the built-in `mode` map (used by the site's convex lens bezel).
- Optional `refractedRim(width, height)` says how far from the edges that map
  bends anything: the refraction then runs in four strips along the edges, and
  the middle, which it would leave as it is, keeps blur and saturation only.
  For browsers that draw without a graphics chip, where each filtered pixel
  costs the processor its time in every frame. Optional
  `displacementPiece(width, height, side, depth)` gives the piece of the map
  under one of the strips: the browser copies the maps of all glass on the
  screen from process to process with every frame.
- The over-light contrast layers render only when `overLight` is set, and
  `rims` (2 upstream, 1 or 0) skips rim highlight layers the site never shows.
- Explicit normal-flow positioning (`relative`, `top: auto`, `left: auto`) keeps
  the library's elastic transform without the default minus-50-percent offset.

Consumers use `src/components/ui/GlassSurface.tsx`; do not import this package
directly in page components. Keep local changes here, not in `node_modules`.
