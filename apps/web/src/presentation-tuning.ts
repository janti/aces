/**
 * Presentation-only tuning. Never imported by game-core.
 * Gameplay altitude remains 0–4; these values only affect how it looks.
 */
export const PRESENTATION = {
  altitudeScale: {
    0: 1.25,
    1: 1.12,
    2: 1,
    3: 0.9,
    4: 0.82,
  },
  shadow: {
    offsetMin: 4,
    offsetMax: 34,
    opacityMin: 0.1,
    opacityMax: 0.48,
    scaleMin: 0.82,
    scaleMax: 1.55,
    softness: 0.55,
    bearing: Math.PI * 0.28,
  },
  hit: {
    /** Screen-pixel radius so high-altitude aircraft stay tappable. */
    minRadiusPx: 44,
  },
  aircraftBaseScale: 1.18,
  relativeAltitude: {
    maxRange: 4,
  },
  animation: {
    movementStepDuration: 340,
    movementHoldDuration: 140,
    headingRotationDuration: 280,
    bankTransitionDuration: 160,
    altitudeScaleDuration: 320,
    diveDurationScale: 0.82,
    climbDurationScale: 1.08,
    pathPreviewFade: 110,
    executeSettle: 80,
    executeTransitionDuration: 160,
    turnTransitionDuration: 90,
  },
  bank: {
    perHeadingStep: 0.22,
    max: 0.42,
    squash: 0.16,
  },
  combat: {
    fireBurstDuration: 220,
    tracerDuration: 260,
    hitFeedbackDuration: 280,
    destroyedAnimationDuration: 680,
    muzzleRadius: 10,
    tracerCount: 4,
    calloutDuration: 520,
  },
  smoke: {
    maxPuffsPerAircraft: 6,
    spawnMsLight: 280,
    spawnMsMid: 210,
    spawnMsHeavy: 150,
    lifeMs: 1300,
    trail: 28,
    lift: 8,
    hitBurst: 2,
  },
  camera: {
    executionFollow: 0.1,
    combatEmphasis: 0.04,
    reducedFollow: 0,
  },
  maneuverUi: {
    buttonSize: 48,
    ringGap: 10,
  },
  audio: {
    gunVolume: 0.11,
    gunBurstCount: 5,
    gunBurstGap: 0.016,
    gunSampleVolume: 0.42,
    gunSampleDurationMs: 420,
    engineVolume: 0.012,
    engineSampleVolume: 0.055,
    variation: 0.08,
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
