import { describe, expect, it } from 'vitest';
import { parseSvg } from '../src/parse/index.js';
import { createSpec, createTrack } from '../src/spec.js';
import { toCss } from '../src/render/css.js';
import { toLottie } from '../src/render/lottie.js';
import { wipeCorners, slideOffset, directionVector } from '../src/render/wipe.js';
import type { Direction } from '../src/types.js';

const BAR = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <rect id="bar" x="3" y="13" width="4" height="8" fill="#a5b4fc" />
</svg>`;

const STROKE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000">
  <path id="line" d="M4 12 20 12" />
</svg>`;

function css(markup: string, preset: 'wipe' | 'slide' | 'strokeDraw', direction?: Direction) {
  const parsed = parseSvg(markup);
  const spec = createSpec(parsed, { fps: 30 });
  spec.tracks = parsed.nodes.map((node) =>
    createTrack(node.id, preset, { duration: 1, params: { direction } }),
  );
  return toCss(spec);
}

const ALL: Direction[] = [
  'right',
  'left',
  'down',
  'up',
  'downRight',
  'downLeft',
  'upRight',
  'upLeft',
];

describe('wipe geometry', () => {
  it.each(ALL)('%s reveals nothing at the start and everything at the end', (direction) => {
    const box = { x: 0, y: 0, width: 1, height: 1 };
    const covers = (corners: { x: number; y: number }[], point: { x: number; y: number }) => {
      // The corners always form a convex quadrilateral, so a point is inside
      // when it is on the same side of every edge.
      let sign = 0;
      for (let i = 0; i < corners.length; i += 1) {
        const a = corners[i]!;
        const b = corners[(i + 1) % corners.length]!;
        const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
        if (Math.abs(cross) < 1e-9) continue;
        const current = Math.sign(cross);
        if (sign === 0) sign = current;
        else if (current !== sign) return false;
      }
      return true;
    };

    // Points just inside the box rather than exactly on it: at progress 0 the
    // sweep line sits precisely on the upstream edge, so a corner lying on it
    // is neither revealed nor a failure — it is a sliver of zero area.
    const inset = 0.02;
    const corners = { start: wipeCorners(direction, 0), end: wipeCorners(direction, 1) };
    for (const point of [
      { x: box.x + inset, y: box.y + inset },
      { x: box.width - inset, y: box.y + inset },
      { x: box.x + inset, y: box.height - inset },
      { x: box.width - inset, y: box.height - inset },
      { x: 0.5, y: 0.5 },
    ]) {
      expect(covers(corners.start, point)).toBe(false);
      expect(covers(corners.end, point)).toBe(true);
    }
  });

  it('always produces four points, so keyframes can interpolate', () => {
    for (const direction of ALL) {
      for (const progress of [0, 0.13, 0.5, 0.87, 1]) {
        expect(wipeCorners(direction, progress)).toHaveLength(4);
      }
    }
  });

  it('sweeps the opposite way for opposite directions', () => {
    const rightwards = wipeCorners('right', 0.25);
    const leftwards = wipeCorners('left', 0.25);
    // At a quarter revealed, one has taken the left of the box and the other
    // the right, so their leading edges are on opposite sides of the centre.
    const leadX = (corners: { x: number }[]) => Math.max(...corners.map((c) => c.x));
    expect(leadX(rightwards)).toBeLessThan(0.5);
    expect(leadX(leftwards)).toBeGreaterThan(0.5);
  });
});

describe('toCss with a wipe', () => {
  it('clips the shape and opens it up over the animation', () => {
    const { css: sheet } = css(BAR, 'wipe', 'right');
    expect(sheet).toContain('clip-path: polygon(');
    // Two stops, and they differ: a wipe that wrote the same polygon twice
    // would animate nothing.
    const polygons = sheet.match(/clip-path: polygon\([^)]*\)/g) ?? [];
    expect(polygons).toHaveLength(2);
    expect(polygons[0]).not.toBe(polygons[1]);
  });

  it.each(ALL)('%s produces its own clip path', (direction) => {
    expect(css(BAR, 'wipe', direction).css).toContain('clip-path: polygon(');
  });

  it('leaves shapes without a wipe unclipped', () => {
    expect(css(BAR, 'slide', 'right').css).not.toContain('clip-path');
  });
});

describe('toCss with a slide', () => {
  it('enters from the side it travels away from', () => {
    // Travelling right means starting to the left, so the offset is negative.
    expect(css(BAR, 'slide', 'right').css).toContain('translateX(-4px)');
    expect(css(BAR, 'slide', 'left').css).toContain('translateX(4px)');
    expect(css(BAR, 'slide', 'down').css).toContain('translateY(-8px)');
    expect(css(BAR, 'slide', 'up').css).toContain('translateY(8px)');
  });

  it('moves on both axes for a diagonal', () => {
    const sheet = css(BAR, 'slide', 'upLeft').css;
    // The bar is 4 by 8, and a diagonal takes 1/sqrt(2) of each axis.
    expect(sheet).toMatch(/translateX\(2\.8284px\)/);
    expect(sheet).toMatch(/translateY\(5\.6569px\)/);
  });

  it('offsets by the shape, not by the canvas', () => {
    // The bar is 4 wide and 8 tall, so that is how far each axis travels.
    expect(slideOffset('right', { width: 4, height: 8 })).toEqual({ x: -4, y: -0 });
    expect(slideOffset('right', { width: 4, height: 8 }, 20)).toEqual({ x: -20, y: -0 });
  });
});

describe('stroke draw direction', () => {
  const drawn = (direction?: Direction) => css(STROKE, 'strokeDraw', direction).css;

  it('draws from the path start when no direction is given', () => {
    // trimEnd grows the visible span forwards from the start of the path.
    expect(drawn()).toContain('stroke-dashoffset');
    expect(drawn()).not.toContain('stroke-dashoffset: -');
  });

  it('starts at whichever end the direction reaches first', () => {
    // The path runs from x=4 to x=20. Drawing rightwards starts at x=4, which
    // is the path's own start, so it draws forwards.
    expect(drawn('right')).not.toContain('stroke-dashoffset: -');
    // Drawing leftwards has to start at x=20, the far end, so it reverses.
    expect(drawn('left')).toContain('stroke-dashoffset: -');
  });

  it('resolves diagonals by projecting both ends onto the direction', () => {
    expect(directionVector('upRight').x).toBeGreaterThan(0);
    // Up-right still reaches x=4 first on a horizontal path.
    expect(drawn('upRight')).not.toContain('stroke-dashoffset: -');
    expect(drawn('downLeft')).toContain('stroke-dashoffset: -');
  });

  it('lets an explicit reverse override the direction', () => {
    const parsed = parseSvg(STROKE);
    const spec = createSpec(parsed, { fps: 30 });
    spec.tracks = [
      createTrack('line', 'strokeDraw', { params: { direction: 'right', reverse: true } }),
    ];
    expect(toCss(spec).css).toContain('stroke-dashoffset: -');
  });
});

describe('toLottie with a wipe', () => {
  const animation = (direction: Direction) => {
    const parsed = parseSvg(BAR);
    const spec = createSpec(parsed, { fps: 30 });
    spec.tracks = [createTrack('bar', 'wipe', { duration: 1, params: { direction } })];
    return toLottie(spec).animation;
  };

  it('masks the layer rather than dropping the effect', () => {
    const layer = animation('right').layers[0]!;
    expect(layer.hasMask).toBe(true);
    expect(layer.masksProperties).toHaveLength(1);
  });

  it('keyframes the mask across the shape, in the layer own space', () => {
    const keyframes = (
      animation('right').layers[0]!.masksProperties![0]!.pt as {
        k: { t: number; s: { v: [number, number][] }[] }[];
      }
    ).k;
    expect(keyframes).toHaveLength(2);

    // The bar spans x -2..2 once centred. The mask starts entirely to its
    // left and ends covering it, which is the same reveal the CSS describes.
    const leadingEdge = (frame: (typeof keyframes)[number]) =>
      Math.max(...frame.s[0]!.v.map(([x]) => x));
    expect(leadingEdge(keyframes[0]!)).toBeCloseTo(-2, 3);
    expect(leadingEdge(keyframes[1]!)).toBeCloseTo(2, 3);
  });

  it('leaves layers without a wipe unmasked', () => {
    const parsed = parseSvg(BAR);
    const spec = createSpec(parsed, { fps: 30 });
    spec.tracks = [createTrack('bar', 'fade')];
    expect(toLottie(spec).animation.layers[0]!.hasMask).toBeUndefined();
  });
});

describe('direction on a shape that has no end to start from', () => {
  const RING = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000">
    <circle id="ring" cx="12" cy="12" r="9" />
  </svg>`;

  const warn = (params: Record<string, unknown>) => {
    const parsed = parseSvg(RING);
    const spec = createSpec(parsed, { fps: 30 });
    spec.tracks = [createTrack('ring', 'strokeDraw', { params })];
    return toCss(spec).warnings;
  };

  it('says so rather than leaving the control looking broken', () => {
    const codes = warn({ direction: 'left' }).map((warning) => warning.code);
    expect(codes).toContain('direction-ignored');
  });

  it('stays quiet when no direction was asked for', () => {
    expect(warn({}).map((warning) => warning.code)).not.toContain('direction-ignored');
  });

  it('stays quiet when reverse was set explicitly, which does work', () => {
    const codes = warn({ direction: 'left', reverse: true }).map((warning) => warning.code);
    expect(codes).not.toContain('direction-ignored');
  });

  it('stays quiet for an open path, where the direction picks a real end', () => {
    const parsed = parseSvg(STROKE);
    const spec = createSpec(parsed, { fps: 30 });
    spec.tracks = [createTrack('line', 'strokeDraw', { params: { direction: 'left' } })];
    const codes = toCss(spec).warnings.map((warning) => warning.code);
    expect(codes).not.toContain('direction-ignored');
  });
});
