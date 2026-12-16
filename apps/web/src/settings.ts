/**
 * Player options: music and effects volume, and how fast battles play back.
 * Pure (parse, clamp, defaults) so it is unit-tested; saved in localStorage.
 * Mute stays its own switch (SOUND ON/OFF, M) on top of these volumes.
 */

export const SETTINGS_KEY = "aces.settings.v1";

export const BATTLE_SPEEDS = ["normal", "fast", "fastest"] as const;
export type BattleSpeed = (typeof BATTLE_SPEEDS)[number];

/** Playback time scale per speed: moves, shots and the enemy's thinking pause all run this much faster. */
export const BATTLE_SPEED_SCALE: Readonly<Record<BattleSpeed, number>> = {
  normal: 1,
  fast: 1.6,
  fastest: 2.5,
};

export const BATTLE_SPEED_LABELS: Readonly<Record<BattleSpeed, string>> = {
  normal: "Normal",
  fast: "Fast",
  fastest: "Fastest",
};

export interface GameSettings {
  version: 1;
  /** 0–1, scales the theme song. */
  music: number;
  /** 0–1, scales guns, engines, hits and the ambience. */
  effects: number;
  speed: BattleSpeed;
}

export const DEFAULT_SETTINGS: Readonly<GameSettings> = {
  version: 1,
  music: 1,
  effects: 1,
  speed: "normal",
};

function unit(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback;
}

/** Settings from saved JSON; anything missing or malformed falls back to the default. */
export function parseSettings(json: string | null): GameSettings {
  if (json === null) {
    return { ...DEFAULT_SETTINGS };
  }
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
  if (typeof value !== "object" || value === null) {
    return { ...DEFAULT_SETTINGS };
  }
  const record = value as Record<string, unknown>;
  const speed = record.speed;
  return {
    version: 1,
    music: unit(record.music, DEFAULT_SETTINGS.music),
    effects: unit(record.effects, DEFAULT_SETTINGS.effects),
    speed:
      typeof speed === "string" && (BATTLE_SPEEDS as readonly string[]).includes(speed)
        ? (speed as BattleSpeed)
        : DEFAULT_SETTINGS.speed,
  };
}

export function loadSettings(): GameSettings {
  try {
    return parseSettings(window.localStorage.getItem(SETTINGS_KEY));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // storage unavailable: the options still apply for this visit
  }
}
