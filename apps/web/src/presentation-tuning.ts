/**
 * Presentation-only tuning. Never imported by game-core.
 * Gameplay altitude remains 0–4; these values only affect how it looks.
 */
export const PRESENTATION = {
  /** Top-down camera: a higher aircraft is closer to the lens, so it draws larger. */
  altitudeScale: {
    0: 0.84,
    1: 0.92,
    2: 1,
    3: 1.09,
    4: 1.18,
  },
  shadow: {
    offsetMin: 6,
    offsetMax: 84,
    opacityMin: 0.1,
    opacityMax: 0.48,
    scaleMin: 0.82,
    scaleMax: 1.55,
    softness: 0.55,
    bearing: Math.PI * 0.28,
    /** Dashed drop line from the aircraft down to its shadow, and the ground mark under it. */
    dropLineAlpha: 0.7,
    dropDash: 4,
    groundMarkRadius: 5,
  },
  /** Altitude badge: one bar per level above the deck (0–4). */
  altitudeBadge: {
    barWidth: 3,
    barGap: 2,
    barMinHeight: 4,
    barStep: 2,
  },
  hit: {
    /** Screen-pixel radius so high-altitude aircraft stay tappable. */
    minRadiusPx: 44,
  },
  aircraftBaseScale: 1.5,
  /** Mild warm lift so top-down PNGs read against muddy terrain. */
  portraitTint: 0xfff0d0,
  relativeAltitude: {
    maxRange: 4,
  },
  animation: {
    movementStepDuration: 400,
    movementHoldDuration: 160,
    headingRotationDuration: 340,
    bankTransitionDuration: 200,
    altitudeScaleDuration: 360,
    pathPreviewFade: 130,
    executeSettle: 100,
    executeTransitionDuration: 200,
    turnTransitionDuration: 100,
  },
  bank: {
    perHeadingStep: 0.28,
    max: 0.52,
    squash: 0.18,
  },
  trail: {
    maxPoints: 10,
    width: 3.2,
    alphaMin: 0.06,
    alphaMax: 0.38,
  },
  combat: {
    fireBurstDuration: 280,
    tracerDuration: 320,
    hitFeedbackDuration: 360,
    damageFeedbackDuration: 240,
    destroyedAnimationDuration: 780,
    muzzleRadius: 14,
    tracerCount: 6,
    calloutDuration: 620,
    hitFlashRadius: 16,
    hitSparkCount: 10,
    cameraShakeHit: 0.012,
    cameraShakeExcellent: 0.02,
    /** The shooter yaws its nose onto the target for the burst (guns are fixed forward), then back. */
    aimYawMax: 1.15,
    aimInMs: 130,
    aimReturnMs: 340,
  },
  smoke: {
    maxPuffsPerAircraft: 8,
    spawnMsLight: 280,
    spawnMsMid: 210,
    spawnMsHeavy: 150,
    lifeMs: 1300,
    trail: 28,
    lift: 8,
    hitBurst: 5,
  },
  camera: {
    /** Ease the camera back onto the fight after each turn. */
    reframeDuration: 520,
    reducedFollow: 0,
  },
  maneuverUi: {
    /** Compact icon chips — keep ≥44px for touch. */
    buttonSize: 44,
    ringGap: 6,
  },
  audio: {
    master: 0.85,
    reverb: 0.32,
    gunVolume: 0.42,
    gunMaxSeconds: 0.5,
    engineVolume: 0.05,
    engineSampleVolume: 0.085,
    engineSputterVolume: 0.12,
    impactVolume: 0.34,
    damageVolume: 0.3,
    destroyVolume: 0.62,
    uiVolume: 0.16,
    ambienceVolume: 0.045,
  },
  terrain: {
    fieldPatches: 16,
    forestPatches: 10,
    craterClusters: 9,
    trenchWander: 18,
    nmlFeather: 52,
    nmlOvershoot: 96,
    wireOpacity: 0.38,
  },
  reducedMotion: false,
} as const;

export type PresentationTuning = typeof PRESENTATION;

export const COLORS = {
  background: 0x6a734c,
  haze: 0xc4c0a8,
  hexStroke: 0x2c3324,
  hexStrokeDebug: 0xe8e0d0,
  selectedFill: 0xc4a35a,
  selectedStroke: 0xf3e6c4,
  ghostFill: 0xf3e6c4,
  ghostStroke: 0xfff6d8,
  firingSame: 0xb54a3c,
  firingOffset: 0xc4a35a,
  firingBlocked: 0x6d7c74,
  wreckFill: 0x5c5850,
  wreckStroke: 0x2a2620,
  orderedStroke: 0x7ec8a3,
  ghostAiFill: 0x8fa4c4,
  ghostAiStroke: 0xc5d4ee,
  hitFlash: 0xfff6d8,
  tracerExcellent: 0xe8c97a,
  tracerGood: 0xd4a85a,
  tracerSnapshot: 0xc4b48a,
  muzzle: 0xfff1c2,
  smoke: 0x6a6860,
  smokeHeavy: 0x4a4844,
  label: "#3d382c",
  callout: "#3d2a12",
} as const;

export function prefersReducedMotion(): boolean {
  if (PRESENTATION.reducedMotion) {
    return true;
  }
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
