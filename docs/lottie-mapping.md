# How an SVG becomes Lottie

Notes on the conversion, both as a record of why the code does what it does and
as a reference for anyone doing this elsewhere. The Lottie format is documented
at [docs.lottiefiles.com](https://docs.lottiefiles.com/en/format/lottie-json/specification);
this covers the parts that are easy to get subtly wrong.

## Paths are cubic beziers, and only cubic beziers

Lottie has no arc primitive, no quadratic, and no line command. Every path is a
list of vertices with two tangent handles each. So the conversion has to happen
during parsing, not at export:

```
SVG:     M20 6 9 17 l-5 -5          arcs, quadratics, relative commands, Z
Lottie:  { i: [...], o: [...], v: [...], c: true }
```

`v` holds the vertices. `i` and `o` hold the incoming and outgoing tangent
handles, **relative to their own vertex** rather than in absolute coordinates —
this is the single most common mistake, and it produces shapes that look
plausible near the origin and increasingly wrong away from it.

For a cubic segment running from vertex A to vertex B, the first control point
is A's _outgoing_ handle and the second is B's _incoming_ handle:

```
segment:   A ---c1        c2--- B
becomes:   o[A] = c1 - A
           i[B] = c2 - B
```

### Closed paths

When `c: true`, the segment from the last vertex back to the first is implicit.
The duplicated final vertex must be dropped, and its handles moved: the closing
segment's first control point becomes the last vertex's `o`, and its second
becomes the first vertex's `i`.

There is a trap here. Converting `d` to cubics with a general-purpose library
turns `Z` into an explicit curve. If the path already ended at its start point
before the `Z`, that curve has zero length — leaving it in duplicates a vertex
and contributes `[0, 0]` tangents. Circles built by most shape-to-path
converters hit this every time.

### Circles deserve special treatment

The usual arc-to-cubic conversion splits at 120°, which leaves a radial error
around 0.15% of the radius. Building an ellipse directly from four 90° segments
with the constant `4/3 × (√2 − 1) ≈ 0.5523` drops that to about 0.005%. Circles
and ellipses are the most common curved primitive in icon artwork, so this is
worth the special case.

## Transforms have to pivot on the shape

A Lottie layer transform rotates and scales about its **anchor point**, and the
anchor defaults to the composition origin. Left alone, "rotate this icon" spins
it around the top-left corner of the canvas.

The fix is a pair:

1. Put the anchor `a` at the shape's own bounding-box centre.
2. Re-express the path vertices relative to that centre.
3. Put the position `p` at the same centre, which returns the shape to where it
   belongs on the canvas.

The bounding box has to be the real one. Taking the extremes of the control
points overestimates it on curves, which pushes the pivot off-centre; solving
for the curve's actual extrema is what makes a rotating circle look like it is
spinning rather than orbiting.

## Stroke draw is Trim Paths, not a dash trick

CSS draws a stroke on by animating `stroke-dashoffset` against a dash as long
as the outline. Lottie has a first-class equivalent: the `tm` modifier, with
`s` and `e` as the start and end of the visible span in percent.

Order inside the group matters. The trim has to come _after_ the stroke it
modifies:

```
{ ty: 'gr', it: [ path(sh), stroke(st), trim(tm), transform(tr) ] }
```

Put it before, and players apply it to nothing — with no error.

The `m` field chooses between trimming all subpaths as one continuous outline
(`1`) or each independently (`2`). Continuous is what makes a multi-part icon
draw as a single pen stroke.

## Easing is split across two keyframes

CSS writes one curve per segment: `cubic-bezier(x1, y1, x2, y2)`. Lottie stores
the same curve distributed across the two keyframes it spans — the outgoing
handle `o` on the earlier one, the incoming handle `i` on the later one. Taking
both from the same source curve is what keeps CSS and Lottie output visually
identical.

Two constraints:

- Handle coordinates are clamped to 0..1. Easings that overshoot, like
  `easeOutBack` with `y1 = 1.56`, lose their overshoot in Lottie. Clamping
  deliberately beats emitting a file players reject.
- Handles sitting exactly on 0 or 1 are treated by some players as a degenerate
  curve and silently fall back to linear, so the x components are nudged inside
  the bounds.

## Looping is the player's job

Lottie JSON has no loop field. A player is told whether to loop. That shapes
how repetition is exported:

| Case           | Approach                                |
| -------------- | --------------------------------------- |
| Play once      | Keyframes once                          |
| Loop _n_ times | Bake _n_ repetitions into the timeline  |
| Loop forever   | Bake one cycle, tell the player to loop |
| Ping-pong      | Bake the return leg into the cycle      |

Ping-pong is the interesting one. Lottie has no alternating playback mode, so
"forever, back and forth" only works if one baked cycle already contains the
journey out and back — then ordinary looping produces the effect. Keyframes
landing on the seam are deduplicated, since two keyframes at the same frame
leave players to choose between them arbitrarily.

## A wipe is a layer mask with a fixed vertex count

CSS reveals a shape behind a sweeping edge with `clip-path: polygon()`. Lottie
has no clip path, but it has layer masks: `masksProperties` holds a bezier
shape, and `pt` can be keyframed, so an animated mask expresses the same
reveal.

What neither format can express is the thing a wipe actually is. A wipe is a
half-plane sweeping across the shape, and a half-plane clipped to a bounding
box is a polygon whose vertex count changes as the edge crosses each corner —
three points, then four, then five. Both CSS and Lottie interpolate keyframed
shapes point by point, pairing the first point with the first, the second with
the second. A shape that gains a point mid-animation has nothing to pair it
with, and players resolve that however they like.

So the exported shape is not the revealed region but the rectangle that covers
it: four points, always four, moving linearly. It extends a full box-length
past every edge, because on a diagonal sweep the box's own diagonal is longer
than either side and a corner of the covering rectangle would otherwise cut
into the shape. `wipeCorners` computes those four points once, and the CSS and
Lottie exports both read it, which is what keeps the two sweeping the same way.

Mask coordinates are in the layer's own space. Geometry is exported around its
centre, so the mask is built around the origin rather than around the shape's
position in the viewBox.

## Layer order is reversed

SVG paints in document order: the last element is on top. Lottie paints its
first layer on top. Emitting layers in source order silently inverts the
stacking of every overlapping icon.

## Gradients are native, but say less

Lottie carries gradients as `gf` (fill) and `gs` (stroke) items, so a gradient
survives the export as a real gradient rather than a flattened colour. The
format states one with less than SVG does, and the difference is worth knowing:

| SVG                                  | Lottie                                          |
| ------------------------------------ | ----------------------------------------------- |
| `x1 y1 x2 y2`                        | `s` and `e`, the same two points                |
| `cx cy r`                            | `s` at the centre, `e` one radius away          |
| `fx fy`                              | `h` (percent of the radius) and `a` (degrees)   |
| stops with `stop-opacity`            | `g.k`: `[offset,r,g,b]…` then `[offset,alpha]…` |
| `gradientUnits`, `gradientTransform` | nothing — folded into the two points            |
| `spreadMethod`                       | nothing — always pads                           |

The last two rows are where fidelity is lost. Two points can express any
rotation, uniform scale and translation exactly, but not the ellipse a
non-square bounding box makes of a radial gradient, nor the slanted colour
bands a skew makes of a linear one. The exporter checks whether a gradient's
composed matrix is a similarity and, when it is not, exports the unstretched
approximation and says so. The CSS and SVG exports keep the matrix on
`gradientTransform` and stay exact.

The colour ramp is one flat array with the colour stops first and the opacity
stops after them, so a fading gradient repeats its offsets in both sections.
The alpha section is written only when a stop actually asks for transparency;
players treat its absence as fully opaque.

## The container says what the JSON cannot

A Lottie `.json` describes frames, not playback. Whether the animation should
loop is not in it — `toLottie` returns that as a separate `loop` flag, and
every embed has to be told again.

`toDotLottie` is where that flag finally has somewhere to live. The dotLottie
container is a ZIP holding the same JSON under `animations/<id>.json` plus a
`manifest.json`:

```json
{
  "version": "1",
  "revision": 1,
  "generator": "svgmotion",
  "animations": [
    {
      "id": "check",
      "loop": true,
      "speed": 1,
      "direction": 1,
      "playMode": "normal",
      "autoplay": true
    }
  ]
}
```

Nothing about the animation itself changes — unzip the archive and the JSON is
identical to what `toLottie` produced. What changes is that the loop and
ping-pong choices made in this tool now travel with the file.

Entries are deflated and stamped with a fixed timestamp, so the same animation
always produces the same bytes.

## What has no equivalent

Patterns, masks, `clipPath`, filters, text, images, `use`, and blend modes.
Some of these have Lottie representations that are out of scope here; others
have none. Either way they are reported as warnings rather than dropped,
because an export tool that quietly discards half a drawing is worse than one
that refuses.

Hover and scroll animations are a different category: Lottie has no model for
input events at all, so they are not a gap to be filled later.
