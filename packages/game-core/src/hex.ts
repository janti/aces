/**
 * Axial hex coordinates for a **flat-top** grid.
 *
 * Cube constraint: `q + r + s = 0` where `s = -q - r`.
 *
 * Direction 0 is North. Indices increase clockwise:
 *
 * ```
 *         0 N
 *     5 NW   NE 1
 *     4 SW   SE 2
 *         3 S
 * ```
 *
 * Flat-top hexes have due North/South neighbors. Screen/pixel conversion
 * belongs in the presentation layer, not this package.
 */
export interface Hex {
  q: number;
  r: number;
}

export type Direction = 0 | 1 | 2 | 3 | 4 | 5;

export const HEX_ORIENTATION = "flat-top" as const;

export const DIRECTIONS: readonly Direction[] = [0, 1, 2, 3, 4, 5];

const DIRECTION_VECTORS: readonly Hex[] = [
  { q: 0, r: -1 }, // 0 North
  { q: 1, r: -1 }, // 1 Northeast
  { q: 1, r: 0 }, // 2 Southeast
  { q: 0, r: 1 }, // 3 South
  { q: -1, r: 1 }, // 4 Southwest
  { q: -1, r: 0 }, // 5 Northwest
];

export function hex(q: number, r: number): Hex {
  return { q: q === 0 ? 0 : q, r: r === 0 ? 0 : r };
}

export function hexEquals(a: Hex, b: Hex): boolean {
  return a.q === b.q && a.r === b.r;
}

export function hexAdd(a: Hex, b: Hex): Hex {
  return { q: a.q + b.q, r: a.r + b.r };
}

export function hexSubtract(a: Hex, b: Hex): Hex {
  return { q: a.q - b.q, r: a.r - b.r };
}

/**
 * Rotate `h` around the origin by `steps` × 60° clockwise.
 * Cube rule: `(q, r, s) → (-r, -s, -q)`.
 */
export function rotateHex(h: Hex, steps: number): Hex {
  let q = h.q;
  let r = h.r;
  const turns = ((steps % 6) + 6) % 6;
  for (let i = 0; i < turns; i += 1) {
    const nextQ = -r;
    const nextR = q + r;
    q = nextQ;
    r = nextR;
  }
  return { q: q === 0 ? 0 : q, r: r === 0 ? 0 : r };
}

export function getDirectionVector(direction: Direction): Hex {
  const vector = DIRECTION_VECTORS[direction];
  if (vector === undefined) {
    throw new Error(`Invalid direction: ${String(direction)}`);
  }
  return vector;
}

export function getNeighbor(h: Hex, direction: Direction): Hex {
  return hexAdd(h, getDirectionVector(direction));
}

export function getNeighbors(h: Hex): Hex[] {
  return DIRECTIONS.map((direction) => getNeighbor(h, direction));
}

export function hexDistance(a: Hex, b: Hex): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  const ds = -a.q - a.r - (-b.q - b.r);
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(ds));
}

export function rotateDirection(direction: Direction, steps: number): Direction {
  const normalized = ((direction + steps) % 6 + 6) % 6;
  const match = DIRECTIONS.find((value) => value === normalized);
  if (match === undefined) {
    throw new Error(`Failed to normalize direction: ${String(normalized)}`);
  }
  return match;
}

/**
 * Hexes on the straight line from `a` to `b`, both ends included. `nudge` shifts
 * the line slightly so a line running exactly along a hex edge picks one side;
 * pass a negative nudge for the other side.
 */
export function hexLine(a: Hex, b: Hex, nudge = 1e-6): Hex[] {
  const distance = hexDistance(a, b);
  if (distance === 0) {
    return [hex(a.q, a.r)];
  }
  const line: Hex[] = [];
  for (let step = 0; step <= distance; step += 1) {
    const t = step / distance;
    line.push(cubeRound(a.q + (b.q - a.q) * t + nudge, a.r + (b.r - a.r) * t + nudge));
  }
  return line;
}

function cubeRound(fq: number, fr: number): Hex {
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) {
    q = -r - s;
  } else if (dr > ds) {
    r = -q - s;
  }
  return hex(q + 0, r + 0);
}
