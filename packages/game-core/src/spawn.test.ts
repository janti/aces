import { describe, expect, it } from "vitest";
import { axialToOddQOffset } from "./board";
import { DIRECTIONS, getNeighbor, hexDistance, hexEquals, type Hex } from "./hex";
import { createRng } from "./rng";
import { spawnForces, SPAWN_TUNING } from "./spawn";

const CAMEL = {
  side: "allied" as const,
  typeId: "sopwith-camel",
  ammo: 6,
};

const ALBATROS = {
  side: "central" as const,
  typeId: "albatros-dv",
  ammo: 6,
};

describe("spawnForces", () => {
  it("repeats the same layout for the same seed", () => {
    const first = spawnPairs(7);
    const second = spawnPairs(7);
    expect(first).toEqual(second);
  });

  it("can change layout when the seed changes", () => {
    const first = spawnPairs(1);
    let found = false;
    for (let seed = 2; seed <= 40; seed += 1) {
      if (JSON.stringify(spawnPairs(seed)) !== JSON.stringify(first)) {
        found = true;
        break;
      }
    }
    expect(found).toBe(true);
  });

  it("places each pair with one empty hex between and a shared heading", () => {
    const placed = spawnPairs(11);
    assertPairFlight(
      placed.filter((aircraft) => aircraft.side === "allied"),
      placed,
    );
    assertPairFlight(
      placed.filter((aircraft) => aircraft.side === "central"),
      placed,
    );
  });

  it("lets each pair pick its own heading", () => {
    let found = false;
    for (let seed = 1; seed <= 80; seed += 1) {
      const placed = spawnPairs(seed);
      const camels = placed.filter((aircraft) => aircraft.side === "allied");
      const enemies = placed.filter((aircraft) => aircraft.side === "central");
      const camelHeading = camels[0]?.heading;
      const enemyHeading = enemies[0]?.heading;
      if (camelHeading !== undefined && enemyHeading !== undefined && camelHeading !== enemyHeading) {
        found = true;
        break;
      }
    }
    expect(found).toBe(true);
  });

  it("does not stack aircraft on the same hex", () => {
    const placed = spawnPairs(3);
    const keys = placed.map((aircraft) => `${String(aircraft.hex.q)}:${String(aircraft.hex.r)}`);
    expect(new Set(keys).size).toBe(placed.length);
  });

  it("keeps every aircraft inset from the board rim", () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const placed = spawnPairs(seed);
      expect(
        placed.every((aircraft) => isInset(aircraft.hex, 12, 16, SPAWN_TUNING.edgeMargin)),
      ).toBe(true);
    }
  });

  it("keeps an adjacent flight exactly one hex apart", () => {
    const placed = spawnForces(
      12,
      16,
      [
        {
          layout: "adjacent",
          members: [
            { ...CAMEL, id: "camel-1" },
            { ...CAMEL, id: "camel-2" },
          ],
        },
      ],
      createRng(11),
    );
    const first = placed[0];
    const second = placed[1];
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    if (first === undefined || second === undefined) {
      return;
    }
    expect(hexDistance(first.hex, second.hex)).toBe(SPAWN_TUNING.adjacentDistance);
  });

  it("scatters independent aircraft without a cohesion requirement", () => {
    const placed = spawnForces(
      12,
      16,
      [
        {
          layout: "scatter",
          members: [
            { ...CAMEL, id: "camel-1" },
            { ...ALBATROS, id: "albatros-1" },
          ],
        },
      ],
      createRng(19),
    );
    expect(placed).toHaveLength(2);
    expect(placed.every((aircraft) => aircraft.heading >= 0 && aircraft.heading <= 5)).toBe(true);
  });
});

function spawnPairs(seed: number) {
  return spawnForces(
    12,
    16,
    [
      {
        layout: "pair",
        members: [
          { ...CAMEL, id: "camel-1" },
          { ...CAMEL, id: "camel-2" },
        ],
      },
      {
        layout: "pair",
        members: [
          { ...ALBATROS, id: "albatros-1" },
          { ...ALBATROS, id: "albatros-2" },
        ],
      },
    ],
    createRng(seed),
  );
}

function assertPairFlight(
  pair: ReturnType<typeof spawnPairs>,
  all: ReturnType<typeof spawnPairs>,
): void {
  expect(pair).toHaveLength(2);
  const first = pair[0];
  const second = pair[1];
  expect(first).toBeDefined();
  expect(second).toBeDefined();
  if (first === undefined || second === undefined) {
    return;
  }
  expect(hexDistance(first.hex, second.hex)).toBe(SPAWN_TUNING.pairGap + 1);
  expect(first.heading).toBe(second.heading);
  const gap = hexBetween(first.hex, second.hex);
  expect(gap).toBeDefined();
  if (gap === undefined) {
    return;
  }
  expect(all.every((aircraft) => !hexEquals(aircraft.hex, gap))).toBe(true);
}

function hexBetween(
  a: ReturnType<typeof spawnPairs>[number]["hex"],
  b: ReturnType<typeof spawnPairs>[number]["hex"],
) {
  for (const direction of DIRECTIONS) {
    const mid = getNeighbor(a, direction);
    if (hexEquals(getNeighbor(mid, direction), b)) {
      return mid;
    }
  }
  return undefined;
}

function isInset(h: Hex, columns: number, rows: number, margin: number): boolean {
  const { col, row } = axialToOddQOffset(h);
  return col >= margin && col < columns - margin && row >= margin && row < rows - margin;
}
