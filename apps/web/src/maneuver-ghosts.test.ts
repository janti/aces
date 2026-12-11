import { calculateManeuverPath, createAircraft, getManeuver, hex } from "@aces/game-core";
import { describe, expect, it } from "vitest";
import {
  GHOST_TUNING,
  ghostHintStyle,
  ghostTapRadius,
  layoutGhostChoices,
  pickGhostChoice,
} from "./maneuver-ghosts";

const aircraft = createAircraft({
  id: "camel-1",
  side: "allied",
  typeId: "sopwith-camel",
  hex: hex(4, 6),
  heading: 0,
  altitude: 2,
  energy: 2,
  ammo: 10,
});

function input(id: string) {
  const definition = getManeuver(id);
  if (definition === undefined) {
    throw new Error(id);
  }
  const result = calculateManeuverPath(aircraft, definition, 3);
  if (result === undefined) {
    throw new Error(id);
  }
  return { id, result };
}

describe("layoutGhostChoices", () => {
  it("places one ghost per maneuver at its end pose", () => {
    const choices = layoutGhostChoices(aircraft, [input("climb"), input("hard-left")]);
    expect(choices.map((choice) => choice.id).sort()).toEqual(["climb", "hard-left"]);
    const climb = choices.find((choice) => choice.id === "climb");
    expect(climb?.altitudeDelta).toBe(1);
    expect(climb?.path.length).toBeGreaterThan(1);
  });

  it("fans out maneuvers that end in the same hex, higher altitude first", () => {
    const choices = layoutGhostChoices(aircraft, [input("dive"), input("straight")], 56, 30);
    const straight = choices.find((choice) => choice.id === "straight");
    const dive = choices.find((choice) => choice.id === "dive");
    expect(straight?.hex).toEqual(dive?.hex);
    expect(straight?.y).toBe(dive?.y);
    expect((dive?.x ?? 0) - (straight?.x ?? 0)).toBeCloseTo(30);
  });
});

describe("pickGhostChoice", () => {
  const choices = layoutGhostChoices(aircraft, [input("dive"), input("straight"), input("climb")]);

  it("picks the nearest ghost inside the radius", () => {
    const dive = choices.find((choice) => choice.id === "dive");
    expect(pickGhostChoice(choices, (dive?.x ?? 0) + 3, dive?.y ?? 0, 20)?.id).toBe("dive");
  });

  it("returns undefined for taps away from every ghost", () => {
    expect(pickGhostChoice(choices, -9999, -9999, 20)).toBeUndefined();
  });
});

describe("ghostTapRadius", () => {
  it("grows in world space when zoomed out, within a cap", () => {
    expect(ghostTapRadius(2)).toBe(18);
    expect(ghostTapRadius(0.6)).toBeCloseTo(40);
    expect(ghostTapRadius(0.1)).toBeCloseTo(56 * 0.85);
  });
});

describe("ghost hints", () => {
  it("carries a duel hint through layout and leaves plain ghosts without one", () => {
    const choices = layoutGhostChoices(aircraft, [
      { ...input("straight"), hint: "shoot" },
      input("gentle-left"),
    ]);
    expect(choices.find((choice) => choice.id === "straight")?.hint).toBe("shoot");
    expect(choices.find((choice) => choice.id === "gentle-left")).not.toHaveProperty("hint");
  });
});

describe("ghost hint style", () => {
  it("gives the reply threat its own amber ring and warning label", () => {
    const threat = ghostHintStyle("threat");
    expect(threat.label).toBe("⚠");
    expect(threat.rings).toEqual([{ color: GHOST_TUNING.threatColor, half: false }]);
    const shootThreat = ghostHintStyle("shoot-threat");
    expect(shootThreat.rings.map((ring) => ring.color)).toEqual([
      GHOST_TUNING.shootColor,
      GHOST_TUNING.threatColor,
    ]);
    expect(ghostHintStyle("danger").label).toBe("!");
  });
});
