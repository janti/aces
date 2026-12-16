import { describe, expect, it } from "vitest";
import { BATTLE_SPEED_SCALE, DEFAULT_SETTINGS, parseSettings } from "./settings";

describe("parseSettings", () => {
  it("defaults when nothing or garbage is saved", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("not json")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("42")).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps valid values, clamps volumes and rejects unknown speeds", () => {
    expect(parseSettings(JSON.stringify({ music: 0.3, effects: 0, speed: "fast" }))).toEqual({
      version: 1,
      music: 0.3,
      effects: 0,
      speed: "fast",
    });
    expect(parseSettings(JSON.stringify({ music: 4, effects: -1, speed: "warp" }))).toEqual({
      version: 1,
      music: 1,
      effects: 0,
      speed: "normal",
    });
    expect(parseSettings(JSON.stringify({ music: "loud" })).music).toBe(DEFAULT_SETTINGS.music);
  });

  it("plays faster at each step up", () => {
    expect(BATTLE_SPEED_SCALE.normal).toBe(1);
    expect(BATTLE_SPEED_SCALE.fast).toBeGreaterThan(BATTLE_SPEED_SCALE.normal);
    expect(BATTLE_SPEED_SCALE.fastest).toBeGreaterThan(BATTLE_SPEED_SCALE.fast);
  });
});
