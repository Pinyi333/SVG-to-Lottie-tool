import type { Direction, Point } from '../types.js';

/** The unit vector a direction travels along, in SVG coordinates (y grows down). */
const DIAGONAL = Math.SQRT1_2;

export const DIRECTION_VECTOR: Record<Direction, Point> = {
  right: { x: 1, y: 0 },
  left: { x: -1, y: 0 },
  down: { x: 0, y: 1 },
  up: { x: 0, y: -1 },
  downRight: { x: DIAGONAL, y: DIAGONAL },
  downLeft: { x: -DIAGONAL, y: DIAGONAL },
  upRight: { x: DIAGONAL, y: -DIAGONAL },
  upLeft: { x: -DIAGONAL, y: -DIAGONAL },
};

export const DEFAULT_DIRECTION: Direction = 'right';

export function directionVector(direction: Direction | undefined): Point {
  return DIRECTION_VECTOR[direction ?? DEFAULT_DIRECTION];
}

/**
 * How far past the box the covering rectangle reaches, as a fraction of the
 * box. A half-plane has no edges of its own, so the polygon standing in for it
 * has to extend far enough that its corners never appear inside the shape —
 * on a diagonal sweep the box's own diagonal is longer than either side.
 */
const OVERSHOOT = 1;

/**
 * The four corners of the region a wipe has revealed, in fractions of the
 * shape's bounding box: 0 is its left or top edge, 1 its right or bottom.
 *
 * A wipe is a half-plane sweeping across the shape, and a half-plane cannot be
 * written as a polygon with a fixed number of points — the intersection with
 * the box gains and loses corners as the edge crosses them. What can be is the
 * rectangle that half-plane covers: four points, always four, moving linearly
 * with progress. Both exporters interpolate between keyframes point by point,
 * so a shape that changes vertex count mid-animation is not something either
 * of them can express.
 *
 * `progress` is 0 for nothing revealed and 1 for the whole shape.
 */
export function wipeCorners(direction: Direction | undefined, progress: number): Point[] {
  const along = directionVector(direction);
  // The sweep line's normal is the direction; the edge itself runs across it.
  const across: Point = { x: -along.y, y: along.x };

  // Distance from the box centre to its most distant corner along either axis,
  // which is what the covering rectangle has to span to hide the whole shape.
  const reach = 0.5 + OVERSHOOT;

  // The sweep runs from fully behind the box to fully past it. Half the
  // diagonal covers the worst case, which is a diagonal direction.
  const extent = Math.abs(along.x) + Math.abs(along.y);
  const start = -extent / 2;
  const edge = start + progress * extent;

  const centre = { x: 0.5, y: 0.5 };
  const point = (fromCentre: number, sideways: number): Point => ({
    x: centre.x + along.x * fromCentre + across.x * sideways,
    y: centre.y + along.y * fromCentre + across.y * sideways,
  });

  // Trailing edge far behind, leading edge at the sweep line.
  return [
    point(start - OVERSHOOT, -reach),
    point(edge, -reach),
    point(edge, reach),
    point(start - OVERSHOOT, reach),
  ];
}

/**
 * Where a slide starts, as an offset from where the shape belongs, in viewBox
 * units.
 *
 * The default travel is one box-length per axis: far enough that the shape
 * clears its own footprint and reads as arriving, close enough that an icon
 * does not spend most of the animation off screen. `distance` overrides it for
 * callers who want a longer run-up.
 */
export function slideOffset(
  direction: Direction | undefined,
  box: { width: number; height: number },
  distance?: number,
): Point {
  const along = directionVector(direction);
  // Travelling in a direction means arriving from the opposite one.
  return {
    x: -along.x * (distance ?? box.width),
    y: -along.y * (distance ?? box.height),
  };
}
