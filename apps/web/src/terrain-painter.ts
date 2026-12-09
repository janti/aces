/**
 * Painted Western Front terrain: one Canvas2D pass per battle.
 *
 * Farmland patchwork with hedgerows and woods behind the lines, roads and
 * villages that turn to rubble near the front, a cratered no-man's-land with
 * flooded shell holes, zigzag fire trenches with sandbag parapets, support and
 * communication trenches, and barbed wire. Cosmetic only: it uses the visual
 * RNG and never touches game state.
 *
 * Geometry helpers are pure and unit-tested; the painting needs a 2D context.
 */
import { createVisualRng, presentationSeed, type VisualRng } from "./visual-rng";

export interface TerrainRegion {
  /** World-space rectangle to paint. */
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface TerrainFront {
  /** World y of the northern (central) fire trench. */
  northY: number;
  /** World y of the southern (allied) fire trench. */
  southY: number;
}

export const TERRAIN_STYLE = {
  base: "#6f7a4a",
  fields: [
    "#76824c",
    "#808a50",
    "#8f8c58",
    "#8a7d56",
    "#6c7646",
    "#77694a",
    "#7e8c56",
    "#958e5e",
    "#727c48",
  ],
  hedge: "#3c4728",
  crown: "#3b4b2b",
  crownLight: "#5a6c3c",
  road: "#b5a17a",
  roadEdge: "#857252",
  roofs: ["#8e4a36", "#7a3e2e", "#6b6660", "#934f3a"],
  wall: "#cbbfa6",
  mud: "#6a5a42",
  mudDark: "#4f4232",
  craterFloor: "#4a3d2e",
  craterRim: "#8a7858",
  water: "#5f6d6a",
  waterLight: "#a4b0a8",
  trench: "#2b2117",
  parapet: "#a8957a",
  wire: "rgba(58, 52, 44, 0.55)",
  /** Field size range in world pixels. */
  fieldMin: 240,
  fieldMax: 400,
  /** How far beyond the fire trenches the ground is churned up. */
  churn: 150,
  /** Craters per 10 000 px² of no-man's-land. */
  craterDensity: 16,
} as const;

/** Largest canvas we paint (mobile GPUs reliably take 4096² textures). */
export const TERRAIN_MAX_TEXTURE = 4096;
/** Budget in pixels, so big boards paint at a lower scale instead of eating memory. */
export const TERRAIN_MAX_PIXELS = 7_000_000;

/** Canvas pixels per world pixel for a region, within the texture limits. */
export function terrainScale(region: TerrainRegion): number {
  const width = region.maxX - region.minX;
  const height = region.maxY - region.minY;
  if (width <= 0 || height <= 0) {
    return 1;
  }
  return Math.min(
    1,
    TERRAIN_MAX_TEXTURE / width,
    TERRAIN_MAX_TEXTURE / height,
    Math.sqrt(TERRAIN_MAX_PIXELS / (width * height)),
  );
}

/** Winding trench centre line: a sum of gentle sines, seeded per side. */
export function trenchCenterY(x: number, baseY: number, seed: number, salt: number): number {
  const a = ((seed >>> 3) % 997) / 997 + salt * 0.37;
  return (
    baseY +
    Math.sin(x / 310 + a * 6.28) * 14 +
    Math.sin(x / 127 + a * 11.3) * 6 +
    Math.sin(x / 61 + a * 3.1) * 2.5
  );
}

/**
 * Fire trenches are dug in a crenellated zigzag (fire bays and traverses) so a
 * shell or a raider cannot sweep the whole line. Returns the trace as points.
 */
export function trenchZigzag(
  minX: number,
  maxX: number,
  baseY: number,
  seed: number,
  salt: number,
  bay = 26,
  depth = 7,
): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  let forward = true;
  for (let x = minX; x <= maxX + bay; x += bay) {
    const y0 = trenchCenterY(x, baseY, seed, salt) + (forward ? -depth : depth) / 2;
    const x1 = Math.min(x + bay * 0.72, maxX + bay);
    const y1 = trenchCenterY(x1, baseY, seed, salt) + (forward ? -depth : depth) / 2;
    points.push({ x, y: y0 }, { x: x1, y: y1 });
    forward = !forward;
  }
  return points;
}

/** 0 inside no-man's-land, rising to 1 at `churn` beyond the trenches. */
export function frontCloseness(
  y: number,
  front: TerrainFront,
  churn: number = TERRAIN_STYLE.churn,
): number {
  const top = Math.min(front.northY, front.southY);
  const bottom = Math.max(front.northY, front.southY);
  if (y >= top && y <= bottom) {
    return 0;
  }
  const away = y < top ? top - y : y - bottom;
  return Math.min(1, away / churn);
}

export interface FieldQuad {
  corners: [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
  ];
  color: string;
  stripeAngle: number;
  hedged: [boolean, boolean, boolean, boolean];
}

/**
 * Farm fields as a jittered grid of quads. Neighbouring fields share corners, so
 * the patchwork has no gaps. Fields that would sit in no-man's-land are dropped.
 */
export function planFields(
  region: TerrainRegion,
  front: TerrainFront,
  rng: VisualRng,
): FieldQuad[] {
  const size = (TERRAIN_STYLE.fieldMin + TERRAIN_STYLE.fieldMax) / 2;
  const cols = Math.ceil((region.maxX - region.minX) / size) + 2;
  const rows = Math.ceil((region.maxY - region.minY) / (size * 0.8)) + 2;
  const jitter = size * 0.32;
  const grid: { x: number; y: number }[][] = [];
  for (let r = 0; r < rows; r += 1) {
    const row: { x: number; y: number }[] = [];
    for (let c = 0; c < cols; c += 1) {
      row.push({
        x: region.minX + (c - 1) * size + (rng.next() - 0.5) * 2 * jitter,
        y: region.minY + (r - 1) * size * 0.8 + (rng.next() - 0.5) * 2 * jitter,
      });
    }
    grid.push(row);
  }
  const fields: FieldQuad[] = [];
  for (let r = 0; r + 1 < rows; r += 1) {
    for (let c = 0; c + 1 < cols; c += 1) {
      const a = grid[r]?.[c];
      const b = grid[r]?.[c + 1];
      const d = grid[r + 1]?.[c];
      const e = grid[r + 1]?.[c + 1];
      if (a === undefined || b === undefined || d === undefined || e === undefined) {
        continue;
      }
      const cy = (a.y + b.y + d.y + e.y) / 4;
      if (frontCloseness(cy, front) < 0.25) {
        continue;
      }
      const palette = TERRAIN_STYLE.fields;
      fields.push({
        corners: [a, b, e, d],
        color: palette[rng.nextInt(palette.length)] ?? TERRAIN_STYLE.base,
        stripeAngle:
          rng.next() < 0.5 ? rng.next() * 0.5 - 0.25 : Math.PI / 2 + rng.next() * 0.5 - 0.25,
        hedged: [rng.next() < 0.55, rng.next() < 0.55, rng.next() < 0.55, rng.next() < 0.55],
      });
    }
  }
  return fields;
}

type Ctx = CanvasRenderingContext2D;

/** Paint the whole region. `ctx` must be sized to `region` × `scale`. */
export function paintTerrain(
  ctx: Ctx,
  region: TerrainRegion,
  front: TerrainFront,
  seed: number,
  scale: number,
): void {
  const rng = createVisualRng(presentationSeed(seed) ^ 0x7e11a1);
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, -region.minX * scale, -region.minY * scale);
  ctx.fillStyle = TERRAIN_STYLE.base;
  ctx.fillRect(region.minX, region.minY, region.maxX - region.minX, region.maxY - region.minY);

  paintMottle(ctx, region, rng);
  paintFields(ctx, planFields(region, front, rng), front, rng);
  paintWoods(ctx, region, front, rng);
  paintRoadsAndVillages(ctx, region, front, seed, rng);
  paintBattleScar(ctx, region, front, seed);
  paintCraters(ctx, region, front, rng);
  paintTrenchLine(ctx, region, front.northY, seed, 1, -1);
  paintTrenchLine(ctx, region, front.southY, seed, 2, 1);
  paintWire(ctx, region, front, seed);
  paintGrainAndLight(ctx, region, rng);
  ctx.restore();
}

function paintMottle(ctx: Ctx, region: TerrainRegion, rng: VisualRng): void {
  const tones = ["#7f8a55", "#5f6a3e", "#867a52", "#6a7a48"];
  const area = (region.maxX - region.minX) * (region.maxY - region.minY);
  const count = Math.round(area / 60_000);
  for (let i = 0; i < count; i += 1) {
    const x = region.minX + rng.next() * (region.maxX - region.minX);
    const y = region.minY + rng.next() * (region.maxY - region.minY);
    const r = 120 + rng.next() * 260;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, withAlpha(tones[rng.nextInt(tones.length)] ?? TERRAIN_STYLE.base, 0.18));
    g.addColorStop(1, withAlpha(TERRAIN_STYLE.base, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function paintFields(
  ctx: Ctx,
  fields: readonly FieldQuad[],
  front: TerrainFront,
  rng: VisualRng,
): void {
  for (const field of fields) {
    const [a, b, c, d] = field.corners;
    const cx = (a.x + b.x + c.x + d.x) / 4;
    const cy = (a.y + b.y + c.y + d.y) / 4;
    const war = 1 - frontCloseness(cy, front, TERRAIN_STYLE.churn * 3);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = withAlpha(field.color, 0.6);
    ctx.fill();
    // Fields near the front are neglected and trampled: wash them toward mud.
    if (war > 0) {
      ctx.fillStyle = withAlpha(TERRAIN_STYLE.mud, war * 0.45);
      ctx.fill();
    }
    ctx.clip();
    // Plough rows / crop lines.
    const span = 400;
    ctx.translate(cx, cy);
    ctx.rotate(field.stripeAngle);
    const spacing = 5 + rng.nextInt(4);
    for (let y = -span / 2; y < span / 2; y += spacing) {
      ctx.fillStyle =
        y % (spacing * 2) < spacing ? "rgba(255, 248, 220, 0.035)" : "rgba(30, 24, 10, 0.045)";
      ctx.fillRect(-span / 2, y, span, spacing * 0.5);
    }
    ctx.restore();
  }

  // Hedgerows on top, with the odd tree along them.
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const field of fields) {
    const cy = field.corners.reduce((sum, p) => sum + p.y, 0) / 4;
    const war = 1 - frontCloseness(cy, front, TERRAIN_STYLE.churn * 3);
    field.corners.forEach((p, i) => {
      const q = field.corners[(i + 1) % 4];
      if (q === undefined || !field.hedged[i]) {
        return;
      }
      ctx.strokeStyle = withAlpha(TERRAIN_STYLE.hedge, 0.5 * (1 - war * 0.7));
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
      if (war < 0.6) {
        const trees = Math.floor(Math.hypot(q.x - p.x, q.y - p.y) / 60);
        for (let t = 0; t < trees; t += 1) {
          if (rng.next() < 0.45) {
            const k = (t + rng.next()) / Math.max(1, trees);
            paintTree(ctx, p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k, 5 + rng.next() * 4);
          }
        }
      }
    });
  }
}

function paintTree(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.fillStyle = "rgba(20, 24, 12, 0.35)";
  ctx.beginPath();
  ctx.ellipse(x + r * 0.55, y + r * 0.7, r, r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = TERRAIN_STYLE.crown;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = withAlpha(TERRAIN_STYLE.crownLight, 0.8);
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.32, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
}

function paintWoods(ctx: Ctx, region: TerrainRegion, front: TerrainFront, rng: VisualRng): void {
  const area = (region.maxX - region.minX) * (region.maxY - region.minY);
  const woods = Math.max(5, Math.round(area / 400_000));
  for (let w = 0; w < woods; w += 1) {
    const cx = region.minX + rng.next() * (region.maxX - region.minX);
    const cy = region.minY + rng.next() * (region.maxY - region.minY);
    const closeness = frontCloseness(cy, front, TERRAIN_STYLE.churn * 2);
    if (closeness < 0.5) {
      continue;
    }
    const rx = 70 + rng.next() * 120;
    const ry = 50 + rng.next() * 90;
    const crowns = Math.round((rx * ry) / 55);
    const trees: { x: number; y: number; r: number }[] = [];
    for (let i = 0; i < crowns; i += 1) {
      const angle = rng.next() * Math.PI * 2;
      const dist = Math.sqrt(rng.next());
      trees.push({
        x: cx + Math.cos(angle) * rx * dist,
        y: cy + Math.sin(angle) * ry * dist,
        r: 6 + rng.next() * 6,
      });
    }
    trees.sort((a, b) => a.y - b.y);
    for (const tree of trees) {
      paintTree(ctx, tree.x, tree.y, tree.r);
    }
  }
}

function paintRoadsAndVillages(
  ctx: Ctx,
  region: TerrainRegion,
  front: TerrainFront,
  seed: number,
  rng: VisualRng,
): void {
  const width = region.maxX - region.minX;
  const roads = 3 + rng.nextInt(2);
  for (let i = 0; i < roads; i += 1) {
    const north = i % 2 === 0;
    const startX = region.minX + width * ((i + 0.5) / roads) + (rng.next() - 0.5) * width * 0.15;
    const startY = north ? region.minY : region.maxY;
    const endY = north
      ? Math.min(front.northY, front.southY) - 30
      : Math.max(front.northY, front.southY) + 30;
    const points: { x: number; y: number }[] = [];
    let x = startX;
    const steps = 18;
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      x += (rng.next() - 0.5) * 34;
      points.push({ x, y: startY + (endY - startY) * t });
    }
    strokePath(ctx, points, TERRAIN_STYLE.roadEdge, 9, 0.9);
    strokePath(ctx, points, TERRAIN_STYLE.road, 6, 0.95);
    // A village somewhere along the road; the nearer the front, the more ruined.
    const at = points[4 + rng.nextInt(8)];
    if (at !== undefined) {
      paintVillage(ctx, at.x, at.y, frontCloseness(at.y, front, TERRAIN_STYLE.churn * 3), rng);
    }
  }
  void seed;
}

function paintVillage(ctx: Ctx, x: number, y: number, closeness: number, rng: VisualRng): void {
  const ruined = closeness < 0.55;
  const houses = 7 + rng.nextInt(8);
  for (let h = 0; h < houses; h += 1) {
    const hx = x + (rng.next() - 0.5) * 120;
    const hy = y + (rng.next() - 0.5) * 70;
    const w = 14 + rng.next() * 12;
    const d = 9 + rng.next() * 6;
    const angle = (rng.next() - 0.5) * 0.4 + (rng.next() < 0.5 ? 0 : Math.PI / 2);
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(angle);
    ctx.fillStyle = "rgba(20, 16, 10, 0.35)";
    ctx.fillRect(-w / 2 + 3, -d / 2 + 4, w, d);
    if (ruined && rng.next() < 0.8) {
      ctx.fillStyle = "#8a8174";
      ctx.fillRect(-w / 2, -d / 2, w, d);
      ctx.fillStyle = "rgba(40, 34, 28, 0.6)";
      ctx.fillRect(-w / 2 + 2, -d / 2 + 2, w - 4, d - 4);
      for (let k = 0; k < 4; k += 1) {
        ctx.fillStyle = "#a59b8c";
        ctx.fillRect(-w / 2 + rng.next() * w, -d / 2 + rng.next() * d, 3, 2);
      }
    } else {
      const roof = TERRAIN_STYLE.roofs[rng.nextInt(TERRAIN_STYLE.roofs.length)] ?? "#8e4a36";
      ctx.fillStyle = roof;
      ctx.fillRect(-w / 2, -d / 2, w, d);
      ctx.fillStyle = "rgba(255, 240, 210, 0.22)";
      ctx.fillRect(-w / 2, -d / 2, w, d / 2);
      ctx.strokeStyle = "rgba(30, 18, 10, 0.5)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(w / 2, 0);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Mud band over no-man's-land, feathered into the trampled ground either side. */
function paintBattleScar(ctx: Ctx, region: TerrainRegion, front: TerrainFront, seed: number): void {
  const top = Math.min(front.northY, front.southY);
  const bottom = Math.max(front.northY, front.southY);
  const passes = 7;
  for (let p = passes; p >= 0; p -= 1) {
    const grow = (p / passes) * TERRAIN_STYLE.churn * 1.2;
    ctx.beginPath();
    for (let x = region.minX; x <= region.maxX + 20; x += 20) {
      const y = trenchCenterY(x, top, seed, 3) - grow + Math.sin(x / 47 + p) * 6;
      if (x === region.minX) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    for (let x = region.maxX + 20; x >= region.minX; x -= 20) {
      ctx.lineTo(x, trenchCenterY(x, bottom, seed, 4) + grow + Math.cos(x / 53 + p) * 6);
    }
    ctx.closePath();
    ctx.fillStyle = withAlpha(
      p === 0 ? TERRAIN_STYLE.mud : TERRAIN_STYLE.mudDark,
      p === 0 ? 0.92 : 0.1,
    );
    ctx.fill();
  }
}

function paintCraters(ctx: Ctx, region: TerrainRegion, front: TerrainFront, rng: VisualRng): void {
  const top = Math.min(front.northY, front.southY) - TERRAIN_STYLE.churn * 1.3;
  const bottom = Math.max(front.northY, front.southY) + TERRAIN_STYLE.churn * 1.3;
  const area = (region.maxX - region.minX) * (bottom - top);
  const count = Math.round((area / 10_000) * TERRAIN_STYLE.craterDensity);
  // Churned mud: dark wet patches and paler dried spoil before the shell holes.
  const blotches = Math.round(area / 6_000);
  for (let i = 0; i < blotches; i += 1) {
    const x = region.minX + rng.next() * (region.maxX - region.minX);
    const y = top + rng.next() * (bottom - top);
    if (rng.next() < frontCloseness(y, front, TERRAIN_STYLE.churn * 1.3)) {
      continue;
    }
    const r = 18 + rng.next() * 60;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = rng.next() < 0.55 ? "#3f3427" : rng.next() < 0.5 ? "#8a7656" : "#5b5a40";
    g.addColorStop(0, withAlpha(tone, 0.22));
    g.addColorStop(1, withAlpha(tone, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < count; i += 1) {
    const x = region.minX + rng.next() * (region.maxX - region.minX);
    const y = top + rng.next() * (bottom - top);
    const closeness = frontCloseness(y, front, TERRAIN_STYLE.churn * 1.3);
    // Dense in no-man's-land, thinning out behind the lines.
    if (rng.next() < closeness * 0.92) {
      continue;
    }
    const r = (2.2 + rng.next() * rng.next() * rng.next() * 18) * (1 - closeness * 0.5);
    paintCrater(ctx, x, y, r, r > 7 && rng.next() < 0.3);
  }
  // Shattered tree stumps.
  ctx.strokeStyle = "rgba(34, 26, 18, 0.7)";
  ctx.lineWidth = 1.4;
  const stumps = Math.round(count / 12);
  for (let i = 0; i < stumps; i += 1) {
    const x = region.minX + rng.next() * (region.maxX - region.minX);
    const y = top + rng.next() * (bottom - top);
    const angle = rng.next() * Math.PI;
    const len = 3 + rng.next() * 6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }
}

/** A shell hole lit from the top left: bright ejecta rim, shadowed far wall. */
function paintCrater(ctx: Ctx, x: number, y: number, r: number, flooded: boolean): void {
  ctx.fillStyle = withAlpha(TERRAIN_STYLE.craterRim, 0.18);
  ctx.beginPath();
  ctx.arc(x, y, r * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = withAlpha(TERRAIN_STYLE.craterFloor, 0.85);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  if (flooded) {
    ctx.fillStyle = TERRAIN_STYLE.water;
    ctx.beginPath();
    ctx.arc(x + r * 0.08, y + r * 0.1, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = withAlpha(TERRAIN_STYLE.waterLight, 0.55);
    ctx.beginPath();
    ctx.ellipse(x - r * 0.18, y - r * 0.2, r * 0.3, r * 0.14, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Lit inner wall (lower right) and highlight on the near rim (upper left).
  ctx.strokeStyle = withAlpha(TERRAIN_STYLE.craterRim, 0.55);
  ctx.lineWidth = Math.max(1, r * 0.22);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.86, -0.2, Math.PI * 0.75);
  ctx.stroke();
  ctx.strokeStyle = "rgba(20, 14, 8, 0.3)";
  ctx.beginPath();
  ctx.arc(x, y, r * 0.86, Math.PI * 0.9, Math.PI * 1.75);
  ctx.stroke();
}

/** Fire trench, a support trench behind it, and communication trenches to the rear. */
function paintTrenchLine(
  ctx: Ctx,
  region: TerrainRegion,
  baseY: number,
  seed: number,
  salt: number,
  homeward: 1 | -1,
): void {
  const fire = trenchZigzag(region.minX, region.maxX, baseY, seed, salt);
  const support = trenchZigzag(
    region.minX,
    region.maxX,
    baseY + homeward * 46,
    seed,
    salt + 10,
    34,
    5,
  );
  for (const [trace, width] of [
    [support, 0.7],
    [fire, 1],
  ] as const) {
    strokePath(ctx, trace, TERRAIN_STYLE.parapet, 11 * width, 0.75);
    strokePath(ctx, trace, TERRAIN_STYLE.trench, 6 * width, 1);
    strokePath(ctx, trace, "#4a3b2a", 1.6 * width, 0.9);
  }
  // Communication trenches wriggle back from the fire trench.
  const rng = createVisualRng(presentationSeed(seed) ^ (salt * 7919));
  for (let x = region.minX + 80; x < region.maxX; x += 180 + rng.nextInt(140)) {
    const points: { x: number; y: number }[] = [];
    let cx = x;
    const length = 4 + rng.nextInt(5);
    for (let k = 0; k <= length; k += 1) {
      cx += (rng.next() - 0.5) * 26;
      points.push({ x: cx, y: trenchCenterY(x, baseY, seed, salt) + homeward * k * 20 });
    }
    strokePath(ctx, points, TERRAIN_STYLE.parapet, 7, 0.55);
    strokePath(ctx, points, TERRAIN_STYLE.trench, 3.6, 0.95);
  }
}

function paintWire(ctx: Ctx, region: TerrainRegion, front: TerrainFront, seed: number): void {
  const north = Math.min(front.northY, front.southY);
  const south = Math.max(front.northY, front.southY);
  for (const [baseY, salt, offset] of [
    [north, 1, 26],
    [south, 2, -26],
  ] as const) {
    ctx.strokeStyle = TERRAIN_STYLE.wire;
    ctx.lineWidth = 1;
    for (const row of [0, 7]) {
      ctx.beginPath();
      for (let x = region.minX; x <= region.maxX; x += 6) {
        const y =
          trenchCenterY(x, baseY, seed, salt) +
          offset +
          (offset > 0 ? row : -row) +
          Math.sin(x * 0.9) * 1.5;
        if (x === region.minX) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }
    // Pickets.
    ctx.strokeStyle = "rgba(40, 32, 24, 0.7)";
    for (let x = region.minX; x <= region.maxX; x += 15) {
      const y = trenchCenterY(x, baseY, seed, salt) + offset;
      ctx.beginPath();
      ctx.moveTo(x - 2, y - 2);
      ctx.lineTo(x + 2, y + 9);
      ctx.moveTo(x + 2, y - 2);
      ctx.lineTo(x - 2, y + 9);
      ctx.stroke();
    }
  }
}

function paintGrainAndLight(ctx: Ctx, region: TerrainRegion, rng: VisualRng): void {
  const width = region.maxX - region.minX;
  const height = region.maxY - region.minY;
  // Speckle: thousands of tiny light/dark flecks read as grass and soil texture.
  const flecks = Math.round((width * height) / 70);
  for (let i = 0; i < flecks; i += 1) {
    const light = rng.next() < 0.5;
    ctx.fillStyle = light ? "rgba(240, 232, 190, 0.07)" : "rgba(20, 18, 8, 0.08)";
    ctx.fillRect(region.minX + rng.next() * width, region.minY + rng.next() * height, 1.6, 1.6);
  }
  // Soft vignette toward the edges of the painted area.
  const cx = region.minX + width / 2;
  const cy = region.minY + height / 2;
  const g = ctx.createRadialGradient(
    cx,
    cy,
    Math.min(width, height) * 0.35,
    cx,
    cy,
    Math.max(width, height) * 0.72,
  );
  g.addColorStop(0, "rgba(0, 0, 0, 0)");
  g.addColorStop(1, "rgba(22, 20, 10, 0.4)");
  ctx.fillStyle = g;
  ctx.fillRect(region.minX, region.minY, width, height);
}

function strokePath(
  ctx: Ctx,
  points: readonly { x: number; y: number }[],
  color: string,
  width: number,
  alpha: number,
): void {
  const first = points[0];
  if (first === undefined) {
    return;
  }
  ctx.strokeStyle = withAlpha(color, alpha);
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i];
    if (p !== undefined) {
      ctx.lineTo(p.x, p.y);
    }
  }
  ctx.stroke();
}

/** `#rrggbb` + alpha → `rgba(...)`. */
export function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${String(Math.max(0, Math.min(1, alpha)))})`;
}
