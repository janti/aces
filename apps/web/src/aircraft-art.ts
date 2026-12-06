import type { Direction } from "@aces/game-core";
import type { GameObjects } from "phaser";
import { headingAngle } from "./aircraft-marker";
import { COLORS } from "./presentation-tuning";

export type AircraftArtId = "camel" | "albatros" | "re8" | "generic";

export function artIdForType(typeId: string): AircraftArtId {
  if (typeId === "sopwith-camel") {
    return "camel";
  }
  if (typeId === "albatros-dv") {
    return "albatros";
  }
  if (typeId === "re8") {
    return "re8";
  }
  return "generic";
}

/** Art is drawn nose along +X; this rotation aims that nose at the hex heading. */
export function headingRotation(heading: Direction): number {
  return headingAngle(heading);
}

const CAMEL = {
  fuselage: 0xc9a56a,
  fuselageShade: 0xb08d54,
  wing: 0xb48a48,
  wingLower: 0x9a743c,
  strut: 0x3a3224,
  tail: 0xc4a36a,
  cockpit: 0x2a2418,
  spinner: 0x8a7a58,
  outline: 0x3d3424,
  roundelBlue: 0x1e3a7a,
  roundelWhite: 0xf2f0e8,
  roundelRed: 0xb42828,
};

const ALBATROS = {
  fuselage: 0x6d8a54,
  fuselageShade: 0x587244,
  wing: 0x5c7348,
  wingLower: 0x4a5e3a,
  strut: 0x2a2a22,
  tail: 0xd4cbb8,
  cockpit: 0x1c1c16,
  spinner: 0xc4a86a,
  outline: 0x24301c,
  crossBlack: 0x161410,
  crossWhite: 0xf0ece0,
};

interface Point {
  x: number;
  y: number;
}

export function paintAircraftArt(
  graphics: GameObjects.Graphics,
  artId: AircraftArtId,
  options: { wreck?: boolean; wingDamage?: number } = {},
): void {
  graphics.clear();
  if (options.wreck === true) {
    paintWreck(graphics);
    return;
  }
  if (artId === "albatros") {
    paintAlbatros(graphics, options.wingDamage ?? 0);
    return;
  }
  if (artId === "re8") {
    paintRe8(graphics, options.wingDamage ?? 0);
    return;
  }
  paintCamel(graphics, options.wingDamage ?? 0);
}

const RE8 = {
  fuselage: 0xb9a878,
  fuselageShade: 0x9a8a60,
  wing: 0xa89058,
  wingLower: 0x8a7448,
  strut: 0x3a3224,
  tail: 0xc4b490,
  cockpit: 0x2a2418,
  spinner: 0x8a7a58,
  outline: 0x3d3424,
  ring: 0x5a5040,
  lewis: 0x2c2820,
  roundelBlue: 0x1e3a7a,
  roundelWhite: 0xf2f0e8,
  roundelRed: 0xb42828,
};

function paintCamel(graphics: GameObjects.Graphics, wingDamage: number): void {
  const span = 30 - wingDamage * 3;
  graphics.lineStyle(1.2, CAMEL.outline, 0.9);

  paintWing(graphics, span * 0.92, 7, 3, CAMEL.wingLower);
  paintTailplane(graphics, -20, 11.5, 5.5, CAMEL.tail);
  graphics.lineStyle(1.2, CAMEL.outline, 0.9);
  paintFuselage(graphics, -21, 17, 5.2, CAMEL.fuselage, CAMEL.fuselageShade, true);
  paintWing(graphics, span, 9, 6, CAMEL.wing);
  paintRoundel(graphics, 6, -span * 0.62, 4.4);
  paintRoundel(graphics, 6, span * 0.62, 4.4);
  paintStruts(graphics, 2, 8, span * 0.42, CAMEL.strut);
  paintCockpit(graphics, 0, CAMEL.cockpit);
  paintSpinner(graphics, 17, 3.4, CAMEL.spinner, CAMEL.outline);
  paintRudder(graphics, -22, CAMEL.tail, CAMEL.roundelRed);
}

function paintAlbatros(graphics: GameObjects.Graphics, wingDamage: number): void {
  const span = 32 - wingDamage * 3;
  graphics.lineStyle(1.2, ALBATROS.outline, 0.9);

  paintWing(graphics, span * 0.78, 6.5, 2, ALBATROS.wingLower);
  paintTailplane(graphics, -22, 13, 6, ALBATROS.tail);
  graphics.lineStyle(1.2, ALBATROS.outline, 0.9);
  paintFuselage(graphics, -23, 19, 4.4, ALBATROS.fuselage, ALBATROS.fuselageShade, false);
  paintWing(graphics, span, 8.5, 5.5, ALBATROS.wing);
  paintBalkenkreuz(graphics, 5.5, -span * 0.6, 7.2);
  paintBalkenkreuz(graphics, 5.5, span * 0.6, 7.2);
  paintStruts(graphics, 1, 8, span * 0.4, ALBATROS.strut);
  paintCockpit(graphics, -1, ALBATROS.cockpit);
  paintSpinner(graphics, 19, 3.8, ALBATROS.spinner, ALBATROS.outline);
  paintRudder(graphics, -24, ALBATROS.tail, ALBATROS.crossBlack);
}

/** Longer two-seater: pilot + observer cockpits and a Scarff-ring Lewis aft. */
function paintRe8(graphics: GameObjects.Graphics, wingDamage: number): void {
  const span = 34 - wingDamage * 3;
  graphics.lineStyle(1.2, RE8.outline, 0.9);

  paintWing(graphics, span * 0.88, 7.2, 4, RE8.wingLower);
  paintTailplane(graphics, -26, 14, 6.2, RE8.tail);
  graphics.lineStyle(1.2, RE8.outline, 0.9);
  paintFuselage(graphics, -27, 20, 4.6, RE8.fuselage, RE8.fuselageShade, false);
  paintWing(graphics, span, 9.2, 7, RE8.wing);
  paintRoundel(graphics, 7, -span * 0.58, 4.2);
  paintRoundel(graphics, 7, span * 0.58, 4.2);
  paintStruts(graphics, 3, 9, span * 0.4, RE8.strut);
  paintCockpit(graphics, 4, RE8.cockpit);
  paintCockpit(graphics, -6, RE8.cockpit);
  graphics.lineStyle(1.4, RE8.ring, 0.95);
  graphics.strokeCircle(-6, 0, 5.2);
  graphics.fillStyle(RE8.lewis, 0.95);
  graphics.fillRect(-11, -1.1, 7, 2.2);
  paintSpinner(graphics, 20, 3.2, RE8.spinner, RE8.outline);
  paintRudder(graphics, -28, RE8.tail, RE8.roundelRed);
}

function paintWing(
  graphics: GameObjects.Graphics,
  span: number,
  chord: number,
  x: number,
  color: number,
  alpha = 1,
): void {
  const halfChord = chord / 2;
  const tip = span * 0.18;
  fillPoly(
    graphics,
    color,
    [
      { x: x - halfChord, y: -span },
      { x: x + halfChord * 0.35, y: -span },
      { x: x + halfChord, y: -span + tip },
      { x: x + halfChord, y: span - tip },
      { x: x + halfChord * 0.35, y: span },
      { x: x - halfChord, y: span },
    ],
    { alpha },
  );
}

function paintTailplane(
  graphics: GameObjects.Graphics,
  x: number,
  span: number,
  chord: number,
  color: number,
  alpha = 1,
): void {
  const halfChord = chord / 2;
  fillPoly(
    graphics,
    color,
    [
      { x: x - halfChord, y: -span },
      { x: x + halfChord, y: -span * 0.72 },
      { x: x + halfChord, y: span * 0.72 },
      { x: x - halfChord, y: span },
    ],
    { alpha },
  );
  graphics.lineStyle(1, 0x2a2418, 0.45 * alpha);
  graphics.lineBetween(x, -span * 0.78, x, span * 0.78);
}

function paintFuselage(
  graphics: GameObjects.Graphics,
  tailX: number,
  noseX: number,
  halfWidth: number,
  color: number,
  shade: number,
  stubby: boolean,
  alpha = 1,
): void {
  const mid = stubby ? 0.7 : 0.55;
  fillPoly(
    graphics,
    shade,
    [
      { x: tailX, y: 0 },
      { x: tailX + 4, y: -halfWidth * 0.55 },
      { x: tailX + (noseX - tailX) * mid, y: -halfWidth },
      { x: noseX - 5, y: -halfWidth * 0.72 },
      { x: noseX, y: 0 },
      { x: noseX - 5, y: halfWidth * 0.72 },
      { x: tailX + (noseX - tailX) * mid, y: halfWidth },
      { x: tailX + 4, y: halfWidth * 0.55 },
    ],
    { alpha },
  );
  graphics.fillStyle(color, alpha);
  graphics.fillEllipse((tailX + noseX) * 0.52, 0, noseX - tailX - 6, halfWidth * 1.15);
}

function paintRudder(graphics: GameObjects.Graphics, x: number, fill: number, stripe: number): void {
  fillPoly(graphics, fill, [
    { x: x - 2, y: -2.2 },
    { x: x + 5, y: -1.4 },
    { x: x + 5, y: 1.4 },
    { x: x - 2, y: 2.2 },
  ]);
  graphics.lineStyle(1.6, stripe, 1);
  graphics.lineBetween(x, 0, x + 4, 0);
}

function paintStruts(
  graphics: GameObjects.Graphics,
  fromX: number,
  toX: number,
  y: number,
  color: number,
): void {
  graphics.lineStyle(1.3, color, 0.95);
  graphics.lineBetween(fromX, -y, toX, -y);
  graphics.lineBetween(fromX, y, toX, y);
  graphics.lineBetween((fromX + toX) / 2, -3.5, (fromX + toX) / 2, 3.5);
}

function paintCockpit(graphics: GameObjects.Graphics, x: number, color: number): void {
  graphics.fillStyle(color, 1);
  graphics.fillEllipse(x, 0, 6.5, 4.2);
}

function paintSpinner(
  graphics: GameObjects.Graphics,
  x: number,
  radius: number,
  fill: number,
  stroke: number,
): void {
  graphics.fillStyle(fill, 1);
  graphics.fillCircle(x, 0, radius);
  graphics.lineStyle(1, stroke, 0.8);
  graphics.strokeCircle(x, 0, radius);
  graphics.lineBetween(x - 1, -radius * 0.7, x + 2, radius * 0.7);
}

function paintRoundel(graphics: GameObjects.Graphics, x: number, y: number, radius: number): void {
  graphics.fillStyle(CAMEL.roundelBlue, 1);
  graphics.fillCircle(x, y, radius);
  graphics.fillStyle(CAMEL.roundelWhite, 1);
  graphics.fillCircle(x, y, radius * 0.66);
  graphics.fillStyle(CAMEL.roundelRed, 1);
  graphics.fillCircle(x, y, radius * 0.32);
}

/** Straight-armed German cross with a white border, readable at tactical scale. */
function paintBalkenkreuz(graphics: GameObjects.Graphics, x: number, y: number, size: number): void {
  const arm = size * 0.18;
  const half = size / 2;
  fillPoly(graphics, ALBATROS.crossWhite, crossArms(x, y, half + 1.1, arm + 1.3), { stroke: false });
  fillPoly(graphics, ALBATROS.crossBlack, crossArms(x, y, half, arm), { stroke: false });
}

function crossArms(x: number, y: number, half: number, arm: number): Point[] {
  return [
    { x: x - arm, y: y - half },
    { x: x + arm, y: y - half },
    { x: x + arm, y: y - arm },
    { x: x + half, y: y - arm },
    { x: x + half, y: y + arm },
    { x: x + arm, y: y + arm },
    { x: x + arm, y: y + half },
    { x: x - arm, y: y + half },
    { x: x - arm, y: y + arm },
    { x: x - half, y: y + arm },
    { x: x - half, y: y - arm },
    { x: x - arm, y: y - arm },
  ];
}

function paintWreck(graphics: GameObjects.Graphics): void {
  graphics.lineStyle(1.2, COLORS.wreckStroke, 1);
  paintWing(graphics, 18, 6, 0, COLORS.wreckFill);
  paintFuselage(graphics, -14, 10, 3.5, COLORS.wreckFill, COLORS.wreckStroke, true);
  paintTailplane(graphics, -14, 8, 4, COLORS.wreckFill);
  graphics.strokeCircle(0, 0, 11);
}

export function paintGhostSilhouette(
  graphics: GameObjects.Graphics,
  artId: AircraftArtId,
  fill: number,
  stroke: number,
  alpha: number,
): void {
  const albatros = artId === "albatros";
  const span = albatros ? 32 : 30;
  graphics.lineStyle(1.4, stroke, Math.min(1, alpha + 0.4));
  paintWing(graphics, span, 8, albatros ? 5.5 : 6, fill, alpha);
  paintFuselage(
    graphics,
    albatros ? -23 : -21,
    albatros ? 19 : 17,
    albatros ? 4.4 : 5.2,
    fill,
    fill,
    !albatros,
    alpha,
  );
  paintTailplane(graphics, albatros ? -22 : -20, 11, 5, fill, alpha);
}

function fillPoly(
  graphics: GameObjects.Graphics,
  color: number,
  points: readonly Point[],
  options: { alpha?: number; stroke?: boolean } = {},
): void {
  if (points.length < 3) {
    return;
  }
  const verts = points as unknown as Phaser.Math.Vector2[];
  graphics.fillStyle(color, options.alpha ?? 1);
  graphics.fillPoints(verts, true, true);
  if (options.stroke !== false) {
    graphics.strokePoints(verts, true, true);
  }
}
