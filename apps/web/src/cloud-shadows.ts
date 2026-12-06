import type { GameObjects, Scene } from "phaser";
import type { PixelBounds } from "./hex-layout";
import { prefersReducedMotion } from "./presentation-tuning";
import { createVisualRng } from "./visual-rng";

const TEXTURE_KEY = "fx-cloud-shadow";
const TEXTURE_SIZE = 256;

export const CLOUD_TUNING = {
  count: 9,
  /** World pixels per second. */
  wind: { x: 7, y: 2.5 },
  alphaMin: 0.2,
  alphaMax: 0.34,
  scaleMin: 2.2,
  scaleMax: 4.6,
  depth: 0.45,
} as const;

interface Cloud {
  image: GameObjects.Image;
  speed: number;
}

/** Wrap a coordinate into [min, max) so drifting clouds re-enter on the far side. */
export function wrapCoordinate(value: number, min: number, max: number): number {
  const span = max - min;
  if (span <= 0) {
    return min;
  }
  return ((((value - min) % span) + span) % span) + min;
}

/**
 * Soft cloud shadows drifting across the battlefield. Purely atmospheric: they sit
 * between terrain and the board overlays and never affect gameplay.
 */
export class CloudShadows {
  private clouds: Cloud[] = [];
  private bounds: PixelBounds | undefined;

  public constructor(private readonly scene: Scene) {}

  public rebuild(bounds: PixelBounds, seed: number): void {
    this.destroy();
    this.ensureTexture();
    const margin = TEXTURE_SIZE * CLOUD_TUNING.scaleMax * 0.5;
    this.bounds = {
      minX: bounds.minX - margin,
      maxX: bounds.maxX + margin,
      minY: bounds.minY - margin,
      maxY: bounds.maxY + margin,
    };
    const rng = createVisualRng(seed ^ 0xc10d5);
    for (let i = 0; i < CLOUD_TUNING.count; i += 1) {
      const x = this.bounds.minX + rng.next() * (this.bounds.maxX - this.bounds.minX);
      const y = this.bounds.minY + rng.next() * (this.bounds.maxY - this.bounds.minY);
      const scale =
        CLOUD_TUNING.scaleMin + rng.next() * (CLOUD_TUNING.scaleMax - CLOUD_TUNING.scaleMin);
      const image = this.scene.add
        .image(x, y, TEXTURE_KEY)
        .setDepth(CLOUD_TUNING.depth)
        .setScale(scale, scale * (0.55 + rng.next() * 0.3))
        .setRotation(rng.next() * Math.PI)
        .setAlpha(
          CLOUD_TUNING.alphaMin + rng.next() * (CLOUD_TUNING.alphaMax - CLOUD_TUNING.alphaMin),
        );
      this.clouds.push({ image, speed: 0.75 + rng.next() * 0.5 });
    }
  }

  public update(deltaMs: number): void {
    const bounds = this.bounds;
    if (bounds === undefined || prefersReducedMotion()) {
      return;
    }
    const dt = Math.min(deltaMs, 100) / 1000;
    for (const cloud of this.clouds) {
      const image = cloud.image;
      image.x = wrapCoordinate(
        image.x + CLOUD_TUNING.wind.x * cloud.speed * dt,
        bounds.minX,
        bounds.maxX,
      );
      image.y = wrapCoordinate(
        image.y + CLOUD_TUNING.wind.y * cloud.speed * dt,
        bounds.minY,
        bounds.maxY,
      );
    }
  }

  public destroy(): void {
    for (const cloud of this.clouds) {
      cloud.image.destroy();
    }
    this.clouds = [];
  }

  private ensureTexture(): void {
    if (this.scene.textures.exists(TEXTURE_KEY)) {
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = TEXTURE_SIZE;
    canvas.height = TEXTURE_SIZE;
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      return;
    }
    // Several overlapping soft lobes read as a cumulus footprint rather than a disc.
    const rng = createVisualRng(0x5ad0);
    const half = TEXTURE_SIZE / 2;
    for (let i = 0; i < 7; i += 1) {
      const angle = rng.next() * Math.PI * 2;
      const dist = rng.next() * half * 0.32;
      const cx = half + Math.cos(angle) * dist;
      const cy = half + Math.sin(angle) * dist;
      const radius = half * (0.38 + rng.next() * 0.22);
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      gradient.addColorStop(0, "rgba(20, 24, 18, 0.55)");
      gradient.addColorStop(0.6, "rgba(20, 24, 18, 0.25)");
      gradient.addColorStop(1, "rgba(20, 24, 18, 0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    }
    this.scene.textures.addCanvas(TEXTURE_KEY, canvas);
  }
}
