import type { AircraftState, Direction, Hex, Side } from "@aces/game-core";
import type { GameObjects, Scene } from "phaser";
import { aircraftTriangle, SIDE_COLORS } from "./aircraft-marker";
import { COLORS, HEX_SIZE } from "./config";
import { hexToPixel } from "./hex-layout";

export interface AircraftView {
  container: GameObjects.Container;
  graphics: GameObjects.Graphics;
  label: GameObjects.Text;
}

export interface AircraftPaintOptions {
  selected?: boolean;
  ordered?: boolean;
  labelText?: string;
}

export function aircraftCallsign(aircraft: Pick<AircraftState, "id" | "side">, roster: readonly Pick<AircraftState, "id" | "side">[]): string {
  const letter = aircraft.side === "allied" ? "C" : "A";
  const index = roster.filter((entry) => entry.side === aircraft.side).findIndex((entry) => entry.id === aircraft.id);
  return `${letter}${String(index + 1)}`;
}

export function createAircraftView(scene: Scene, aircraft: AircraftState): AircraftView {
  const center = hexToPixel(aircraft.hex, HEX_SIZE);
  const graphics = scene.add.graphics();
  const label = scene.add
    .text(0, HEX_SIZE * 0.52, "", {
      fontFamily: "ui-monospace, Consolas, monospace",
      fontSize: "12px",
      color: "#f3e6c4",
      align: "center",
    })
    .setOrigin(0.5, 0);
  const container = scene.add.container(center.x, center.y, [graphics, label]).setDepth(3);
  const view = { container, graphics, label };
  paintAircraftView(view, aircraft, "C1", { selected: false, ordered: false });
  return view;
}

export function placeAircraftView(view: AircraftView, hexPos: Hex): void {
  const center = hexToPixel(hexPos, HEX_SIZE);
  view.container.setPosition(center.x, center.y);
}

export function paintAircraftView(
  view: AircraftView,
  aircraft: Pick<AircraftState, "heading" | "side" | "altitude" | "destroyed" | "disengaged">,
  callsign: string,
  options: AircraftPaintOptions = {},
): void {
  const out = aircraft.destroyed || aircraft.disengaged;
  const selected = options.selected === true && !out;
  const ordered = options.ordered === true && !out;
  view.container.setVisible(true);
  view.container.setAlpha(out ? 0.45 : 1);
  if (aircraft.destroyed) {
    view.label.setText("X");
  } else if (aircraft.disengaged) {
    view.label.setText("OUT");
  } else if (options.labelText !== undefined) {
    view.label.setText(options.labelText);
  } else {
    view.label.setText(`${callsign} ${String(aircraft.altitude)}`);
  }
  paintTriangle(view.graphics, aircraft.heading, aircraft.side, selected, ordered, out);
}

function paintTriangle(
  graphics: GameObjects.Graphics,
  heading: Direction,
  side: Side,
  selected: boolean,
  ordered: boolean,
  destroyed: boolean,
): void {
  const colors = destroyed
    ? { fill: COLORS.wreckFill, stroke: COLORS.wreckStroke }
    : SIDE_COLORS[side];
  const triangle = aircraftTriangle({ x: 0, y: 0 }, heading);
  const first = triangle[0];
  if (first === undefined) {
    return;
  }

  graphics.clear();
  graphics.fillStyle(selected ? COLORS.selectedFill : colors.fill);
  graphics.lineStyle(selected ? 3 : ordered ? 3 : 2, selected ? colors.stroke : ordered ? COLORS.orderedStroke : colors.stroke);
  graphics.beginPath();
  graphics.moveTo(first.x, first.y);
  for (let i = 1; i < triangle.length; i += 1) {
    const point = triangle[i];
    if (point === undefined) {
      continue;
    }
    graphics.lineTo(point.x, point.y);
  }
  graphics.closePath();
  graphics.fillPath();
  graphics.strokePath();
}
