import type { AircraftState, Direction, Hex, ManeuverResult } from "@aces/game-core";
import type { GameObjects, Scene } from "phaser";
import { artIdForType, headingRotation, paintGhostSilhouette } from "./aircraft-art";
import { spriteScaleForAltitude } from "./altitude-presentation";
import { HEX_SIZE } from "./config";
import { hexToPixel, type PixelPoint } from "./hex-layout";
import { PRESENTATION } from "./presentation-tuning";

export const GHOST_TUNING = {
  /** World-pixel spread between ghosts that end in the same hex. */
  fanSpacing: 46,
  /** Drawn marker radius in world pixels (the tap radius may be larger). */
  markerRadius: 21,
  silhouetteScale: 0.5,
  /** Minimum on-screen tap radius, in CSS pixels. */
  minTapPx: 24,
  /** Never let a tap target grow past this fraction of the hex size (world). */
  maxTapWorld: HEX_SIZE * 0.85,
  ghostAlpha: 0.5,
  pathAlpha: 0.2,
  fill: 0xf3e6c4,
  stroke: 0xfff6d8,
  climbColor: "#bfe3ff",
  diveColor: "#ffd2a0",
  /** Duel hints: this move fires on an enemy / ends inside an enemy gun lane. */
  shootColor: 0x9fe07a,
  dangerColor: 0xe0533f,
  /** The enemy can fire on this aircraft with its reply. */
  threatColor: 0xf09a3e,
  /** The picked ghost (tap again to fly). */
  selectedColor: 0xe8c45a,
  depth: 6.5,
} as const;

/**
 * What a move would lead to, when the rules can tell in advance (duel mode):
 * shoot = you fire; danger = you are fired on; trade = both;
 * threat = safe now, but the enemy can fire on you with its reply;
 * shoot-threat = you fire, and the enemy can answer.
 */
export type GhostHint = "shoot" | "danger" | "trade" | "threat" | "shoot-threat";

/** Ring colours and label for a ghost hint. Pure, so it is unit-tested. */
export function ghostHintStyle(hint: GhostHint): {
  rings: readonly { color: number; half: boolean }[];
  label: string;
  labelColor: string;
} {
  switch (hint) {
    case "shoot":
      return {
        rings: [{ color: GHOST_TUNING.shootColor, half: false }],
        label: "✛",
        labelColor: "#c8f5a8",
      };
    case "danger":
      return {
        rings: [{ color: GHOST_TUNING.dangerColor, half: false }],
        label: "!",
        labelColor: "#ffb3a6",
      };
    case "trade":
      return {
        rings: [
          { color: GHOST_TUNING.shootColor, half: false },
          { color: GHOST_TUNING.dangerColor, half: true },
        ],
        label: "⇄",
        labelColor: "#ffb3a6",
      };
    case "threat":
      return {
        rings: [{ color: GHOST_TUNING.threatColor, half: false }],
        label: "⚠",
        labelColor: "#ffd29a",
      };
    case "shoot-threat":
      return {
        rings: [
          { color: GHOST_TUNING.shootColor, half: false },
          { color: GHOST_TUNING.threatColor, half: true },
        ],
        label: "✛",
        labelColor: "#ffd29a",
      };
  }
}

export interface GhostChoiceInput {
  id: string;
  result: ManeuverResult;
  hint?: GhostHint;
}

export interface GhostChoice {
  id: string;
  x: number;
  y: number;
  hex: Hex;
  heading: Direction;
  altitude: number;
  altitudeDelta: number;
  path: PixelPoint[];
  hint?: GhostHint;
}

/**
 * Place one ghost per legal maneuver at its end pose. Maneuvers that finish in
 * the same hex (e.g. Straight vs Dive) fan out sideways so each stays tappable.
 */
export function layoutGhostChoices(
  start: Pick<AircraftState, "hex" | "altitude">,
  inputs: readonly GhostChoiceInput[],
  hexSize: number = HEX_SIZE,
  fanSpacing: number = GHOST_TUNING.fanSpacing,
): GhostChoice[] {
  const groups = new Map<string, GhostChoiceInput[]>();
  for (const input of inputs) {
    const key = `${String(input.result.final.hex.q)}:${String(input.result.final.hex.r)}`;
    const group = groups.get(key) ?? [];
    group.push(input);
    groups.set(key, group);
  }
  const startPoint = hexToPixel(start.hex, hexSize);
  const choices: GhostChoice[] = [];
  for (const group of groups.values()) {
    // Higher end altitude on the left, lower on the right: reads like a climb/dive ladder.
    const ordered = [...group].sort(
      (a, b) => b.result.final.altitude - a.result.final.altitude || a.id.localeCompare(b.id),
    );
    ordered.forEach((input, index) => {
      const center = hexToPixel(input.result.final.hex, hexSize);
      const offset = (index - (ordered.length - 1) / 2) * fanSpacing;
      choices.push({
        id: input.id,
        x: center.x + offset,
        y: center.y,
        hex: { q: input.result.final.hex.q, r: input.result.final.hex.r },
        heading: input.result.final.heading,
        altitude: input.result.final.altitude,
        altitudeDelta: input.result.final.altitude - start.altitude,
        path: [startPoint, ...input.result.steps.map((step) => hexToPixel(step.hex, hexSize))],
        ...(input.hint === undefined ? {} : { hint: input.hint }),
      });
    });
  }
  return choices;
}

/** World-space tap radius that stays finger-sized on screen at any zoom. */
export function ghostTapRadius(zoom: number): number {
  const fromScreen = GHOST_TUNING.minTapPx / Math.max(zoom, 0.05);
  return Math.min(GHOST_TUNING.maxTapWorld, Math.max(18, fromScreen));
}

/** Nearest ghost within `radius` of the tap, or undefined. */
export function pickGhostChoice(
  choices: readonly GhostChoice[],
  x: number,
  y: number,
  radius: number,
): GhostChoice | undefined {
  let best: GhostChoice | undefined;
  let bestDistance = Infinity;
  for (const choice of choices) {
    const distance = Math.hypot(choice.x - x, choice.y - y);
    if (distance <= radius && distance < bestDistance) {
      best = choice;
      bestDistance = distance;
    }
  }
  return best;
}

/** Draws the tappable ghost choices; owns its Graphics and labels. */
export class GhostChoiceView {
  private readonly graphics: GameObjects.Graphics;
  private labels: GameObjects.Text[] = [];
  private choices: GhostChoice[] = [];
  private key = "";
  private pulse = 0;
  private selectedId: string | undefined;

  public constructor(private readonly scene: Scene) {
    this.graphics = scene.add.graphics().setDepth(GHOST_TUNING.depth);
  }

  public get current(): readonly GhostChoice[] {
    return this.choices;
  }

  /** `selectedId` marks the picked move: a gold ring, so a second tap reads as "fly it". */
  public show(
    key: string,
    choices: GhostChoice[],
    typeId: string,
    zoom: number,
    selectedId?: string,
  ): void {
    if (key === this.key) {
      return;
    }
    this.key = key;
    this.choices = choices;
    this.selectedId = selectedId;
    this.clearLabels();
    this.redraw(typeId, zoom);
  }

  public hide(): void {
    if (this.key === "") {
      return;
    }
    this.key = "";
    this.choices = [];
    this.graphics.clear();
    this.clearLabels();
  }

  /** Gentle breathing so the choices read as interactive. */
  public update(deltaMs: number): void {
    if (this.choices.length === 0) {
      return;
    }
    this.pulse = (this.pulse + deltaMs / 1400) % 1;
    this.graphics.setAlpha(0.82 + Math.sin(this.pulse * Math.PI * 2) * 0.18);
  }

  private redraw(typeId: string, zoom: number): void {
    const g = this.graphics;
    g.clear();
    const radius = GHOST_TUNING.markerRadius;
    void zoom;
    const art = artIdForType(typeId);
    for (const choice of this.choices) {
      const first = choice.path[0];
      if (first !== undefined) {
        g.lineStyle(1.6, GHOST_TUNING.stroke, GHOST_TUNING.pathAlpha);
        g.beginPath();
        g.moveTo(first.x, first.y);
        for (let i = 1; i < choice.path.length; i += 1) {
          const point = choice.path[i];
          if (point !== undefined) {
            g.lineTo(point.x, point.y);
          }
        }
        g.lineTo(choice.x, choice.y);
        g.strokePath();
      }
      const picked = choice.id === this.selectedId;
      g.fillStyle(picked ? GHOST_TUNING.selectedColor : 0x1b1208, picked ? 0.34 : 0.22);
      g.fillCircle(choice.x, choice.y, radius);
      g.lineStyle(
        picked ? 3 : 1.5,
        picked ? GHOST_TUNING.selectedColor : GHOST_TUNING.stroke,
        picked ? 1 : 0.55,
      );
      g.strokeCircle(choice.x, choice.y, radius);
      this.drawHint(choice, radius);

      const scale =
        spriteScaleForAltitude(choice.altitude) *
        PRESENTATION.aircraftBaseScale *
        GHOST_TUNING.silhouetteScale;
      g.save();
      g.translateCanvas(choice.x, choice.y);
      g.rotateCanvas(headingRotation(choice.heading));
      g.scaleCanvas(scale, scale);
      paintGhostSilhouette(g, art, GHOST_TUNING.fill, GHOST_TUNING.stroke, GHOST_TUNING.ghostAlpha);
      g.restore();

      if (choice.altitudeDelta !== 0) {
        const climb = choice.altitudeDelta > 0;
        const label = this.scene.add
          .text(choice.x + radius * 0.62, choice.y - radius * 0.62, climb ? "▲" : "▼", {
            fontFamily: "Georgia, Times New Roman, serif",
            fontSize: "22px",
            color: climb ? GHOST_TUNING.climbColor : GHOST_TUNING.diveColor,
            stroke: "#1b1208",
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setDepth(GHOST_TUNING.depth + 0.1);
        this.labels.push(label);
      }
    }
  }

  private drawHint(choice: GhostChoice, radius: number): void {
    if (choice.hint === undefined) {
      return;
    }
    const g = this.graphics;
    const style = ghostHintStyle(choice.hint);
    for (const ring of style.rings) {
      g.lineStyle(3, ring.color, 0.95);
      if (ring.half) {
        // Second colour over the lower half: a split ring.
        g.beginPath();
        g.arc(choice.x, choice.y, radius + 3, 0, Math.PI, false);
        g.strokePath();
      } else {
        g.strokeCircle(choice.x, choice.y, radius + 3);
      }
    }
    const label = this.scene.add
      .text(choice.x - radius * 0.62, choice.y - radius * 0.62, style.label, {
        fontFamily: "Georgia, Times New Roman, serif",
        fontSize: "20px",
        color: style.labelColor,
        stroke: "#1b1208",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(GHOST_TUNING.depth + 0.1);
    this.labels.push(label);
  }

  private clearLabels(): void {
    for (const label of this.labels) {
      label.destroy();
    }
    this.labels = [];
  }
}
