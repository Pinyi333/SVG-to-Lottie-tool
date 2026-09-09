<!-- This file is the npm package page for `svgmotion`. It is the root
     README with relative links rewritten to absolute ones, because npm
     renders it from packages/core where those siblings do not exist.
     Edit README.md and copy it here; `pnpm readme:sync` does both. -->

# SVGMotion

Turn a static SVG icon into an animation, and export it as **Lottie JSON, a
`.lottie` archive, CSS, a standalone SVG, or a React or Vue component**.

[繁體中文說明](https://github.com/Pinyi333/SVG-to-Lottie-tool/blob/main/README.zh-TW.md)

Runs on your machine, as a command or as a library. Nothing is uploaded —
parsing, animating and exporting all happen locally.
There is also a [browser version](https://pinyi333.github.io/SVG-to-Lottie-tool/)
if you would rather not install anything.

```
Upload SVG  →  pick an effect  →  preview  →  export
                                              ├── Lottie JSON
                                              ├── .lottie archive
                                              ├── CSS + markup
                                              ├── standalone .svg
                                              ├── React component
                                              └── Vue component
```

The app has a second workspace, a **Lottie Playground**: drop in any `.json` or
`.lottie`,
adjust speed, direction, loop, size and background, and copy an embed snippet
for plain HTML, an iframe, React or Vue. Animations you build in the first
workspace can be handed straight to it.

## Install

```bash
npm install -g svgmotion    # the command
npm install svgmotion       # the library
```

## Command line

```bash
svgmotion icon.svg -o icon.json                        # Lottie
svgmotion icon.svg --effect wipe --direction up -o icon.css
svgmotion icons/*.svg --effect fade --out-dir dist/    # a whole folder
svgmotion icon.svg --format react > Icon.tsx           # or to stdout
```

Run it once without installing:

```bash
npx svgmotion icon.svg -o icon.json
```

The output format follows the extension you write to — `.json` is Lottie,
`.lottie` the archive, and `.css`, `.svg`, `.tsx` and `.vue` the rest — so
`--format` is only needed when writing to stdout or to an unusual name.

Warnings go to stderr and the animation to stdout, so redirecting is safe.
`--strict` turns a warning into a non-zero exit, which is what you want in CI:
an icon that stops animating because someone edited the artwork should fail the
build rather than ship silently.

`svgmotion --help` lists every flag.

## The same engine as a library

The command and the browser app are both consumers of
[`svgmotion`](https://www.npmjs.com/package/svgmotion), a framework-agnostic
TypeScript package with no UI dependencies. Use it directly in a build script
or on a server.

```ts
import { parseSvg, createSpec, createTrack, toLottie, toCss } from 'svgmotion';

const parsed = parseSvg(svgMarkup);

const spec = createSpec(parsed, { fps: 60 });
spec.tracks = [
  createTrack('tick', 'strokeDraw', {
    duration: 1.2,
    easing: { x1: 0.42, y1: 0, x2: 0.58, y2: 1 },
  }),
];

const { animation, warnings, loop } = toLottie(spec);
const { css, html } = toCss(spec);

// `warnings` lists everything the format could not carry. Read it.
for (const warning of warnings) console.warn(warning.message);
```

In Node there is no global `DOMParser`, so pass one in. The command line uses
[`@xmldom/xmldom`](https://www.npmjs.com/package/@xmldom/xmldom), which is
lighter than jsdom and is what ships as a dependency; anything with
`getAttribute`, `children`, `attributes` and `removeChild` will do:

```ts
import { JSDOM } from 'jsdom';
const { window } = new JSDOM();
const parsed = parseSvg(svgMarkup, { domParser: new window.DOMParser() });
```

## Exporting a `.lottie` archive

`toDotLottie` packs the same animation into the dotLottie container format: a
ZIP holding the Lottie JSON plus a manifest. The manifest is the reason to
prefer it — a bare `.json` has nowhere to record whether it should loop, so a
looping animation has to be described again at every embed, and the setting is
lost the moment the file leaves this tool.

```ts
import { toDotLottie } from 'svgmotion';

const { file, filename, manifest } = toDotLottie(spec, { name: 'check' });
await writeFile(filename, file); // file is a Uint8Array
```

The JSON is deflated, which typically takes an icon to a twentieth of its size.
Archives are byte-for-byte reproducible: every entry carries a fixed timestamp,
so a build script that commits its output sees a diff only when the artwork
changed.

## What each effect can export to

Not every animation survives every format, and the gaps are in the format
itself rather than in this tool. Lottie has no concept of input events, so
hover and scroll animations can never be Lottie — they are CSS and JavaScript
only. Saying so plainly beats exporting a file that silently does nothing.

| Effect           | CSS                  | SVG | Lottie                                      | React | Vue |
| ---------------- | -------------------- | --- | ------------------------------------------- | ----- | --- |
| Stroke draw      | ✅ dash offset       | ✅  | ✅ Trim Paths                               | ✅    | ✅  |
| Fade             | ✅                   | ✅  | ✅                                          | ✅    | ✅  |
| Scale            | ✅                   | ✅  | ✅                                          | ✅    | ✅  |
| Rotate           | ✅                   | ✅  | ✅                                          | ✅    | ✅  |
| Bounce           | ✅                   | ✅  | ✅                                          | ✅    | ✅  |
| Wipe             | ✅ `clip-path`       | ✅  | ✅ layer mask                               | ✅    | ✅  |
| Slide in         | ✅ `translate`       | ✅  | ✅ position keyframes                       | ✅    | ✅  |
| Loop / ping-pong | ✅                   | ✅  | ✅                                          | ✅    | ✅  |
| Path morph       | ✅ `d: path()`       | ✅  | ✅ shape keyframes                          | ✅    | ✅  |
| Hover            | ✅ `:hover` rule     | ✅  | ❌ not expressible                          | ✅    | ✅  |
| Scroll           | ✅ `view()` timeline | ❌  | ❌ not expressible                          | ✅    | ✅  |
| Gradient paint   | ✅ `<defs>`          | ✅  | ⚠️ `gf` / `gs`, approximated when stretched | ✅    | ✅  |

## What of an SVG survives the trip

Supported: `path`, `rect`, `circle`, `ellipse`, `line`, `polygon`, `polyline`,
nested `g` elements, `transform` on any of them, solid fills and strokes,
linear and radial gradients, `stroke-width`, `stroke-linecap`,
`stroke-linejoin`, opacity, presentation attributes and inline `style`.

Not converted, and reported as a warning rather than dropped in silence:
patterns, `clipPath` and masks, filters, `text`, `image`, `use` references, and
`<style>` blocks. Flatten those before uploading.

Gradients are carried in full — stops, `stop-opacity`, both unit systems,
`gradientTransform`, and `href` inheritance — by the CSS, SVG, React and Vue
exports. Lottie has gradients of its own but describes them with two points, so
a gradient stretched by a non-square bounding box or skewed by a transform is
approximated there, and `spreadMethod` other than `pad` is not carried; both
are reported. A `url(#id)` that cannot be resolved falls back to the colour
named after it, as SVG intends.

Circles and ellipses are built from exact quarter-arc beziers rather than the
generic 120° arc conversion, which keeps radial error under 0.005% of the
radius instead of around 0.15%.

## Security

Uploaded SVG is untrusted input that gets rendered into a page. Before anything
touches the DOM, `parseSvg` strips `<script>`, `<foreignObject>`, every `on*`
event handler attribute, and any `href` that is not a local fragment or an
inline data image. The in-app preview additionally runs inside a `sandbox=""`
iframe, so the generated stylesheet cannot reach the surrounding UI.

## Development

Requires Node 20+ and pnpm 10+.

```bash
pnpm install
pnpm dev            # start the web app
pnpm test           # unit tests (111 in the core package)
pnpm test:e2e       # Playwright smoke tests against a production build
pnpm typecheck
pnpm lint
pnpm build
```

The Lottie output is validated by loading it into `lottie-web` and stepping
through frames, not only by snapshotting the JSON — a wrong property code
passes every snapshot and still renders nothing.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](https://github.com/Pinyi333/SVG-to-Lottie-tool/blob/main/CONTRIBUTING.md)
for the layout of the repository and how to add a new effect, which is usually
a single file. Issues tagged `good first issue` are a reasonable place to start.

## Licence

[MIT](https://github.com/Pinyi333/SVG-to-Lottie-tool/blob/main/LICENSE)
