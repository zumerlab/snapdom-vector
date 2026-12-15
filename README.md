# @zumer/snapdom-vector

[![NPM version](https://img.shields.io/npm/v/@zumer/snapdom-vector?style=flat-square&label=Vector)](https://www.npmjs.com/package/@zumer/snapdom-vector)
[![Core version](https://img.shields.io/npm/v/@zumer/snapdom?style=flat-square&label=SnapDOM)](https://www.npmjs.com/package/@zumer/snapdom)

Editable SVG and Figma export for [SnapDOM](https://snapdom.dev/). `vector()` rebuilds a captured element as real shapes and editable text, with no `<foreignObject>`, and can put the same artwork on the clipboard in Figma's paste format. It runs in the browser and uploads nothing. MIT licensed. Docs and live demo: [snapdom.dev/plugins/vector](https://snapdom.dev/plugins/vector/).

## Install

```sh
npm install @zumer/snapdom@latest @zumer/snapdom-vector@latest
```

It needs SnapDOM 3.8.3 or newer within 3.x. Up to SnapDOM plugins 4.x the same exporter shipped as `@zumer/snapdom-plugins/vector`; only the import changes.

Without a bundler, the package is one file that imports nothing:

```html
<script type="module">
  import { snapdom } from 'https://unpkg.com/@zumer/snapdom@3/dist/snapdom.mjs'
  import { vector } from 'https://unpkg.com/@zumer/snapdom-vector@1/dist/snapdom-vector.mjs'
</script>
```

## Quick start

```js
import { snapdom } from '@zumer/snapdom'
import { vector } from '@zumer/snapdom-vector'

const shot = await snapdom(document.querySelector('#plan-card'), { plugins: [vector()] })

const svg = await shot.toVector() // a standalone SVG string

copyButton.addEventListener('click', () => shot.toFigma()) // HTTPS or localhost
```

Register it per capture, as above. `snapdom.plugins(vector())` registers it for every capture in the page, and the vector hook suspends automatic capture memoization because it needs the resolved clone, so PNG exports would pay for it too.

Keep the source element connected and laid out until the export finishes. An element with `display: none` has no layout box to measure and causes an error.

Make edits and redactions with `afterClone` or `exclude`. If another plugin rewrites `dataURL` in `afterRender`, `toVector()` and `toFigma()` reject because the editable clone may still contain the original content. Other SnapDOM exports remain available.

Everything about the capture stays on the `snapdom()` call: `scale`, `dpr`, `backgroundColor` and the rest are read before the plugin runs.

## `toVector()`

```js
const svg = await shot.toVector(options)
```

Returns SVG shapes and text: a rectangle becomes a `<rect>` and a line of text becomes a `<text>`. Open the file in Illustrator, Inkscape, Penpot, Figma or a browser.

- The browser breaks the lines and the SVG only draws them. A block that takes more than one line becomes one `<text>` per visual line, each at its measured baseline, so no editor wraps your paragraph differently.
- Gradients, borders, radii, shadows, transforms, clips and images become native SVG paint. `-webkit-text-stroke` is a real stroke, and `background-clip: text` becomes the text's own fill.
- `textLength` is written only when a font file travels with the SVG. Pinning a line to a width measured with your font, in a viewer that substituted another one, squeezes the glyphs.
- Native form controls are rebuilt at Chromium's measured proportions from their kind, state and accent colour, and each one is declared as a reconstruction.

## `toFigma()`

```js
button.addEventListener('click', async () => {
  await shot.toFigma()
  toast('Copied. Paste it into Figma.')
})
```

Puts the capture on the clipboard in Figma's own paste format. Paste into a Figma file and you get frames, editable text, gradients, shadows, borders and images, with nothing installed. It resolves once the clipboard holds the copy.

- Call it from a user action, on HTTPS or localhost. It uses the async clipboard API, and outside a secure context it rejects with a message that says so.
- `letter-spacing` survives, which Figma's SVG importer cannot do.
- Nodes whose paint the paste format cannot spell are drawn as vector artwork and carried as an image, unless they hold text, which stays editable.
- Effects that read what is underneath a node (`mix-blend-mode`, `backdrop-filter`) arrive unblended.

The format is Figma's and it is undocumented. Figma can change it in any release with no error; the only symptom is a paste that does nothing. If that happens, `toVector()` and Figma's SVG import keep working while the plugin is updated.

## `exclude`

The only option: a CSS selector, a predicate `(element) => boolean`, or an array of either. Matching elements and their subtrees are left out, text and layer names included.

```js
const shot = await snapdom(el, { plugins: [vector({ exclude: '.no-print' })] })
const svg = await shot.toVector({ exclude: ['.no-print', (node) => node.dataset.private === 'true'] })
```

Give it to `vector({ exclude })` as the default for every export of that capture, or to one `toVector()` or `toFigma()` call, where it wins for that call. SnapDOM's own `exclude` on the `snapdom()` call also applies.

## Diagnostics

Browsers, SVG and Figma do not support the same effects. Every approximation (a conic gradient drawn as wedges, a shadow spread folded into a blur, a filter a destination cannot run) is printed to the console under `[snapdom-vector]`, grouped by code with a count, and names the affected layer. The codes are stable and greppable, and `toVector()` writes the list into the SVG as an XML comment.

## Limits

- Chromium. Everything is measured there and the pixel baselines were recorded there. Other engines are not tested.
- Fonts. The SVG embeds readable webfont files when it can. System and locally installed fonts have no file the page can provide, and editable text in Figma needs the font available there.
- Auto Layout is not inferred. Exported frames keep their measured positions.
- `backdrop-filter` does not survive: the panel arrives as a flat colour, and the diagnostics name it.
- A conic gradient becomes 128 flat wedges. SVG has no conic paint server.
- Shadow spread is approximate, and 3D transforms are flattened to their 2D projection.
- The value inside a native control (the text of an `<input>`, the chosen `<option>`) is painted by the browser and is not exported. Cross-origin iframes become a placeholder.

The full list, with what reaches the output and what does not, is on [the plugin page](https://snapdom.dev/plugins/vector/). [CONTRACT.md](CONTRACT.md) is the engine's internal contract, module by module.

## Development

```sh
npm install        # the pinned SnapDOM core and Playwright
npm test           # four suites in Chromium, against the live DOM and recorded baselines
npm run test:next  # the same suites against ../snapdom, a built checkout of the core
npm run check      # packs the tarball, installs it in a consumer and typechecks it
npm run demo       # serves the fixtures and demos
```

See the [verification notes](test/README.md) before re-recording a baseline. Bugs and requests go to [issues](https://github.com/zumerlab/snapdom-vector/issues); a capture that is already wrong as a PNG belongs in [SnapDOM](https://github.com/zumerlab/snapdom/issues).

## License

MIT
