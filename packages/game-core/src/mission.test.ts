import { describe, expect, it } from "vitest";
import { createBattle, type BattleState } from "./battle";
import { getManeuver, maneuverHasTag } from "./maneuvers";
import {
  axialRectangle,
  cloneMissionState,
  createMissionState,
  deserializeMissionState,
  evaluateMission,
  getObjectiveState,
  isHexInMissionArea,
  missionObjectiveLabel,
  PHOTOGRAPHY_TUNING,
  serializeMissionState,
  type MissionDefinition,
  type PhotographAreaObjectiveDefinition,
} from "./mission";

const RECON_ID = "re8-1";

function escortMission(): MissionDefinition {
  return {
    id: "test-escort",
    name: "Test Escort",
    areas: [
      { id: "target", hexes: axialRectangle(8, 9, 2, 3) },
      { id: "home", hexes: axialRectangle(0, 1, 2, 3) },
    ],
    objectives: [
      {
        id: "reach-target",
        type: "reach_area",
        aircraftId: RECON_ID,
        areaId: "target",
      },
      {
        id: "survive-recon",
        type: "survive",
        aircraftId: RECON_ID,
        untilObjectiveIds: ["reach-target", "return-home"],
      },
      {
        id: "return-home",
        type: "return_to_area",
        aircraftId: RECON_ID,
        areaId: "home",
        activatesWhen: ["reach-target"],
      },
    ],
    successObjectiveIds: ["reach-target", "return-home", "survive-recon"],
    failureObjectiveIds: ["survive-recon", "reach-target", "return-home"],
  };
}

/** Reach → photograph (2 turns) → return; survive until photos + home. */
function photoEscortMission(requiredTurns = 2): MissionDefinition {
  return {
    id: "photo-escort",
    name: "Photo Escort",
    areas: [
      { id: "target", hexes: axialRectangle(8, 9, 2, 3) },
      { id: "home", hexes: axialRectangle(0, 1, 2, 3) },
    ],
    objectives: [
      {
        id: "reach-target",
        type: "reach_area",
        aircraftId: RECON_ID,
        areaId: "target",
      },
      {
        id: "photograph-target",
        type: "photograph_area",
        aircraftId: RECON_ID,
        areaId: "target",
        requiredTurns,
        activatesWhen: ["reach-target"],
      },
      {
        id: "return-home",
        type: "return_to_area",
        aircraftId: RECON_ID,
        areaId: "home",
        activatesWhen: ["photograph-target"],
      },
      {
        id: "survive-recon",
        type: "survive",
        aircraftId: RECON_ID,
        untilObjectiveIds: ["photograph-target", "return-home"],
      },
    ],
    successObjectiveIds: ["reach-target", "photograph-target", "return-home", "survive-recon"],
    failureObjectiveIds: ["survive-recon", "reach-target", "photograph-target", "return-home"],
  };
}

function battleAt(
  hex: { q: number; r: number },
  opts?: { destroyed?: boolean; altitude?: number },
): BattleState {
  return createBattle({
    columns: 12,
    rows: 8,
    seed: 7,
    aircraft: [
      {
        id: RECON_ID,
        side: "allied",
        typeId: "re8",
        hex,
        heading: 1,
        altitude: opts?.altitude ?? 2,
        energy: 2,
        ammo: 8,
        destroyed: opts?.destroyed ?? false,
      },
    ],
  });
}

function photoCtx(maneuverIds: readonly string[]) {
  return { maneuversThisTurn: { [RECON_ID]: maneuverIds } };
}

describe("mission framework", () => {
  it("creates an initial state with start objectives active and gated ones inactive", () => {
    const definition = escortMission();
    const state = createMissionState(definition);

    expect(state.missionId).toBe("test-escort");
    expect(state.outcome).toBe("ongoing");
    expect(getObjectiveState(state, "reach-target")?.status).toBe("active");
    expect(getObjectiveState(state, "survive-recon")?.status).toBe("active");
    expect(getObjectiveState(state, "return-home")?.status).toBe("inactive");
  });

  it("completes reach_area when the aircraft occupies the target area", () => {
    const definition = escortMission();
    let mission = createMissionState(definition);
    mission = evaluateMission(definition, mission, battleAt({ q: 8, r: 2 }));

    expect(getObjectiveState(mission, "reach-target")?.status).toBe("completed");
    expect(getObjectiveState(mission, "return-home")?.status).toBe("active");
    expect(mission.outcome).toBe("ongoing");
  });

  it("fails reach_area when the aircraft is destroyed before arriving", () => {
    const definition = escortMission();
    let mission = createMissionState(definition);
    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 3, r: 2 }, { destroyed: true }),
    );

    expect(getObjectiveState(mission, "reach-target")?.status).toBe("failed");
    expect(getObjectiveState(mission, "survive-recon")?.status).toBe("failed");
    expect(mission.outcome).toBe("failure");
  });

  it("activates and completes return_to_area after the outbound objective", () => {
    const definition = escortMission();
    let mission = createMissionState(definition);
    mission = evaluateMission(definition, mission, battleAt({ q: 9, r: 3 }));
    expect(getObjectiveState(mission, "reach-target")?.status).toBe("completed");
    expect(getObjectiveState(mission, "return-home")?.status).toBe("active");

    mission = evaluateMission(definition, mission, battleAt({ q: 1, r: 2 }));
    expect(getObjectiveState(mission, "return-home")?.status).toBe("completed");
    expect(getObjectiveState(mission, "survive-recon")?.status).toBe("completed");
    expect(mission.outcome).toBe("success");
  });

  it("fails the mission if the aircraft is destroyed after photography-equivalent reach", () => {
    const definition = escortMission();
    let mission = createMissionState(definition);
    mission = evaluateMission(definition, mission, battleAt({ q: 8, r: 2 }));
    expect(mission.outcome).toBe("ongoing");

    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 5, r: 2 }, { destroyed: true }),
    );
    expect(getObjectiveState(mission, "return-home")?.status).toBe("failed");
    expect(getObjectiveState(mission, "survive-recon")?.status).toBe("failed");
    expect(mission.outcome).toBe("failure");
  });

  it("keeps survive active until every until-objective is completed", () => {
    const definition = escortMission();
    let mission = createMissionState(definition);
    mission = evaluateMission(definition, mission, battleAt({ q: 8, r: 2 }));
    expect(getObjectiveState(mission, "survive-recon")?.status).toBe("active");

    mission = evaluateMission(definition, mission, battleAt({ q: 0, r: 3 }));
    expect(getObjectiveState(mission, "survive-recon")?.status).toBe("completed");
  });

  it("tests hex membership against mission areas", () => {
    const definition = escortMission();
    expect(isHexInMissionArea(definition, "target", { q: 8, r: 2 })).toBe(true);
    expect(isHexInMissionArea(definition, "target", { q: 0, r: 0 })).toBe(false);
    expect(isHexInMissionArea(definition, "missing", { q: 8, r: 2 })).toBe(false);
  });

  it("round-trips mission state through JSON serialization", () => {
    const definition = escortMission();
    const original = evaluateMission(
      definition,
      createMissionState(definition),
      battleAt({ q: 8, r: 2 }),
    );
    const restored = deserializeMissionState(serializeMissionState(original));
    expect(restored).toEqual(original);
    expect(cloneMissionState(original)).toEqual(original);
  });

  it("does not mutate prior mission state when evaluating", () => {
    const definition = escortMission();
    const before = createMissionState(definition);
    const snapshot = cloneMissionState(before);
    evaluateMission(definition, before, battleAt({ q: 8, r: 2 }));
    expect(before).toEqual(snapshot);
  });

  it("leaves a finished mission unchanged", () => {
    const definition = escortMission();
    let mission = createMissionState(definition);
    mission = evaluateMission(definition, mission, battleAt({ q: 8, r: 2 }));
    mission = evaluateMission(definition, mission, battleAt({ q: 0, r: 2 }));
    expect(mission.outcome).toBe("success");

    const frozen = cloneMissionState(mission);
    const again = evaluateMission(definition, mission, battleAt({ q: 4, r: 4 }, { destroyed: true }));
    expect(again).toEqual(frozen);
  });

  it("rejects invalid definitions", () => {
    expect(() =>
      createMissionState({
        id: "bad",
        name: "Bad",
        areas: [],
        objectives: [
          {
            id: "reach",
            type: "reach_area",
            aircraftId: RECON_ID,
            areaId: "nowhere",
          },
        ],
        successObjectiveIds: ["reach"],
      }),
    ).toThrow(/unknown area/);
  });
});

describe("photograph_area objective", () => {
  it("tags Straight as photo-stable and Hard Turn / Climb / Dive as not", () => {
    expect(maneuverHasTag(getManeuver("straight")!, PHOTOGRAPHY_TUNING.stableTag)).toBe(true);
    expect(maneuverHasTag(getManeuver("hard-left")!, PHOTOGRAPHY_TUNING.stableTag)).toBe(false);
    expect(maneuverHasTag(getManeuver("climb")!, PHOTOGRAPHY_TUNING.stableTag)).toBe(false);
    expect(maneuverHasTag(getManeuver("dive")!, PHOTOGRAPHY_TUNING.stableTag)).toBe(false);
  });

  it("stays inactive until reach completes, then tracks PHOTOGRAPHY n/required", () => {
    const definition = photoEscortMission(2);
    let mission = createMissionState(definition);
    const photoDef = definition.objectives.find(
      (o) => o.id === "photograph-target",
    ) as PhotographAreaObjectiveDefinition;

    expect(getObjectiveState(mission, "photograph-target")?.status).toBe("inactive");
    expect(getObjectiveState(mission, "photograph-target")?.progress).toBe(0);
    expect(missionObjectiveLabel(photoDef, getObjectiveState(mission, "photograph-target")!)).toBe(
      "PHOTOGRAPHY",
    );

    mission = evaluateMission(definition, mission, battleAt({ q: 8, r: 2 }));
    expect(getObjectiveState(mission, "reach-target")?.status).toBe("completed");
    expect(getObjectiveState(mission, "photograph-target")?.status).toBe("active");
    expect(missionObjectiveLabel(photoDef, getObjectiveState(mission, "photograph-target")!)).toBe(
      "PHOTOGRAPHY 0/2",
    );
    expect(mission.outcome).toBe("ongoing");
  });

  it("counts only stable maneuvers over the target at valid altitude", () => {
    const definition = photoEscortMission(2);
    let mission = createMissionState(definition);
    mission = evaluateMission(definition, mission, battleAt({ q: 8, r: 2 }));

    // Unstable turn — no progress.
    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 8, r: 2 }),
      photoCtx(["hard-left"]),
    );
    expect(getObjectiveState(mission, "photograph-target")?.progress).toBe(0);

    // Wrong altitude — no progress.
    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 8, r: 2 }, { altitude: 0 }),
      photoCtx(["straight"]),
    );
    expect(getObjectiveState(mission, "photograph-target")?.progress).toBe(0);

    // Off target — no progress.
    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 4, r: 2 }),
      photoCtx(["straight"]),
    );
    expect(getObjectiveState(mission, "photograph-target")?.progress).toBe(0);

    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 8, r: 2 }),
      photoCtx(["straight"]),
    );
    expect(getObjectiveState(mission, "photograph-target")?.progress).toBe(1);
    expect(getObjectiveState(mission, "photograph-target")?.status).toBe("active");
  });

  it("completes photography after requiredTurns without ending the mission", () => {
    const definition = photoEscortMission(2);
    const photoDef = definition.objectives.find(
      (o) => o.id === "photograph-target",
    ) as PhotographAreaObjectiveDefinition;
    let mission = createMissionState(definition);
    mission = evaluateMission(definition, mission, battleAt({ q: 8, r: 2 }));
    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 8, r: 2 }),
      photoCtx(["straight"]),
    );
    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 9, r: 3 }),
      photoCtx(["straight", "straight"]),
    );

    expect(getObjectiveState(mission, "photograph-target")?.status).toBe("completed");
    expect(getObjectiveState(mission, "photograph-target")?.progress).toBe(2);
    expect(missionObjectiveLabel(photoDef, getObjectiveState(mission, "photograph-target")!)).toBe(
      "PHOTOGRAPHY COMPLETE",
    );
    expect(getObjectiveState(mission, "return-home")?.status).toBe("active");
    expect(mission.outcome).toBe("ongoing");
  });

  it("fails if the recon aircraft is destroyed after photos but before return", () => {
    const definition = photoEscortMission(1);
    let mission = createMissionState(definition);
    mission = evaluateMission(definition, mission, battleAt({ q: 8, r: 2 }));
    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 8, r: 2 }),
      photoCtx(["straight"]),
    );
    expect(getObjectiveState(mission, "photograph-target")?.status).toBe("completed");
    expect(mission.outcome).toBe("ongoing");

    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 5, r: 2 }, { destroyed: true }),
    );
    expect(getObjectiveState(mission, "return-home")?.status).toBe("failed");
    expect(getObjectiveState(mission, "survive-recon")?.status).toBe("failed");
    expect(mission.outcome).toBe("failure");
  });

  it("succeeds only after photos and return home", () => {
    const definition = photoEscortMission(1);
    let mission = createMissionState(definition);
    mission = evaluateMission(definition, mission, battleAt({ q: 8, r: 2 }));
    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 8, r: 2 }),
      photoCtx(["straight"]),
    );
    mission = evaluateMission(definition, mission, battleAt({ q: 0, r: 2 }));
    expect(getObjectiveState(mission, "return-home")?.status).toBe("completed");
    expect(getObjectiveState(mission, "survive-recon")?.status).toBe("completed");
    expect(mission.outcome).toBe("success");
  });

  it("respects a configurable requiredTurns count", () => {
    const definition = photoEscortMission(3);
    let mission = createMissionState(definition);
    mission = evaluateMission(definition, mission, battleAt({ q: 8, r: 2 }));
    for (let i = 0; i < 2; i += 1) {
      mission = evaluateMission(
        definition,
        mission,
        battleAt({ q: 8, r: 2 }),
        photoCtx(["straight"]),
      );
    }
    expect(getObjectiveState(mission, "photograph-target")?.progress).toBe(2);
    expect(getObjectiveState(mission, "photograph-target")?.status).toBe("active");

    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 8, r: 2 }),
      photoCtx(["straight"]),
    );
    expect(getObjectiveState(mission, "photograph-target")?.status).toBe("completed");
  });

  it("serializes photography progress", () => {
    const definition = photoEscortMission(2);
    let mission = createMissionState(definition);
    mission = evaluateMission(definition, mission, battleAt({ q: 8, r: 2 }));
    mission = evaluateMission(
      definition,
      mission,
      battleAt({ q: 8, r: 2 }),
      photoCtx(["straight"]),
    );
    const restored = deserializeMissionState(serializeMissionState(mission));
    expect(restored).toEqual(mission);
    expect(getObjectiveState(restored, "photograph-target")?.progress).toBe(1);
  });
});
