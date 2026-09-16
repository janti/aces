import { describe, expect, it } from "vitest";
import {
  aircraftAt,
  cloneBattleState,
  createAircraft,
  createBattle,
  createDamageState,
  getAircraft,
} from "./battle";
import { hex } from "./hex";
import { ALTITUDE_MAX, ALTITUDE_MIN, ENERGY_MAX, clampAltitude, clampEnergy } from "./tuning";

function sampleBattle() {
  return createBattle({
    columns: 12,
    rows: 16,
    seed: 42,
    aircraft: [
      {
        id: "camel-1",
        side: "allied",
        typeId: "sopwith-camel",
        hex: hex(2, 9),
        heading: 0,
        altitude: 2,
        energy: 2,
        ammo: 6,
      },
      {
        id: "albatros-1",
        side: "central",
        typeId: "albatros-dv",
        hex: hex(-3, 4),
        heading: 3,
        altitude: 3,
        energy: 1,
        ammo: 4,
        damage: { engine: 1, wings: 0, controls: 0, pilot: 0 },
      },
    ],
  });
}

describe("tuning", () => {
  it("clamps altitude to 0–4 and energy to 0–3", () => {
    expect(clampAltitude(-2)).toBe(ALTITUDE_MIN);
    expect(clampAltitude(9)).toBe(ALTITUDE_MAX);
    expect(clampEnergy(-1)).toBe(0);
    expect(clampEnergy(8)).toBe(ENERGY_MAX);
  });
});

describe("BattleState serialization", () => {
  it("round-trips through JSON without change", () => {
    const original = sampleBattle();
    const restored = cloneBattleState(original);

    expect(restored).toEqual(original);
    expect(JSON.parse(JSON.stringify(original))).toEqual(original);
  });

  it("uses only JSON-safe plain objects", () => {
    const json = JSON.stringify(sampleBattle());
    expect(json).not.toContain("undefined");
    const restored = JSON.parse(json) as ReturnType<typeof sampleBattle>;
    expect(typeof restored.aircraft[0]?.hex.q).toBe("number");
    expect(restored.aircraft[1]?.hex).toEqual(hex(-3, 4));
    expect(getAircraft(restored, "albatros-1")?.damage.engine).toBe(1);
    expect(aircraftAt(restored, hex(2, 9))?.id).toBe("camel-1");
  });

  it("incapacitates an aircraft whose pilot is already at maximum damage", () => {
    const aircraft = createAircraft({
      id: "x",
      side: "allied",
      typeId: "sopwith-camel",
      hex: hex(0, 0),
      heading: 0,
      damage: { engine: 0, wings: 0, controls: 0, pilot: 2 },
    });
    expect(aircraft.destroyed).toBe(true);
    expect(aircraft.damage.pilot).toBe(2);
  });

  it("clamps out-of-range draft values", () => {
    const aircraft = createAircraft({
      id: "x",
      side: "allied",
      typeId: "sopwith-camel",
      hex: hex(0, 0),
      heading: 0,
      altitude: 99,
      energy: -4,
      ammo: -2,
      damage: { engine: 9, wings: -1, controls: 1, pilot: 0 },
    });
    expect(aircraft.altitude).toBe(ALTITUDE_MAX);
    expect(aircraft.energy).toBe(0);
    expect(aircraft.ammo).toBe(0);
    expect(aircraft.damage).toEqual(createDamageState({ engine: 2, wings: 0, controls: 1, pilot: 0 }));
  });
});
