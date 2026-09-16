import { describe, expect, it } from "vitest";
import { AI_DIFFICULTY_LEVELS, isAiDifficulty, tuningForDifficulty } from "./difficulty";
import { AI_TUNING } from "./tuning";

describe("tuningForDifficulty", () => {
  it("keeps level 3 identical to the baseline heuristic", () => {
    expect(tuningForDifficulty(3)).toEqual({ ...AI_TUNING });
  });

  it("makes easy AI blunt and ace AI self-protective", () => {
    const easy = tuningForDifficulty(1);
    const ace = tuningForDifficulty(5);
    expect(easy.simpleManeuver).toBeGreaterThan(0);
    expect(easy.complexManeuver).toBeGreaterThan(0);
    expect(easy.exposed.excellent).toBeLessThan(ace.exposed.excellent);
    expect(easy.rearExposed).toBeLessThan(ace.rearExposed);
    expect(easy.behind).toBeLessThan(ace.behind);
    expect(easy.scoreTolerance).toBeGreaterThan(ace.scoreTolerance);
    expect(ace.simpleManeuver).toBe(0);
    expect(ace.complexManeuver).toBe(0);
  });

  it("interpolates levels 2 and 4 between the poles", () => {
    const easy = tuningForDifficulty(1);
    const green = tuningForDifficulty(2);
    const regular = tuningForDifficulty(3);
    const veteran = tuningForDifficulty(4);
    const ace = tuningForDifficulty(5);
    expect(green.exposed.good).toBeGreaterThan(easy.exposed.good);
    expect(green.exposed.good).toBeLessThan(regular.exposed.good);
    expect(veteran.exposed.good).toBeGreaterThan(regular.exposed.good);
    expect(veteran.exposed.good).toBeLessThan(ace.exposed.good);
  });

  it("accepts only 1–5", () => {
    expect(AI_DIFFICULTY_LEVELS).toEqual([1, 2, 3, 4, 5]);
    expect(isAiDifficulty(3)).toBe(true);
    expect(isAiDifficulty(0)).toBe(false);
    expect(isAiDifficulty(6)).toBe(false);
  });
});
