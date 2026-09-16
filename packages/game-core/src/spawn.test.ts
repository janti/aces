import { describe, expect, it } from "vitest";
import { axialToOddQOffset, frontLineRows } from "./board";
import { DIRECTIONS, getNeighbor, hexDistance, hexEquals, type Hex } from "./hex";
import { createRng } from "./rng";
import { spawnColumnMargin, spawnForces, SPAWN_TUNING } from "./spawn";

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
        placed.every((aircraft) => isInset(aircraft.hex, 12, 16)),
      ).toBe(true);
    }
  });

  it("keeps extra columns of a wider board as empty flanks", () => {
    expect(spawnColumnMargin(16)).toBe(4);
    expect(spawnColumnMargin(20)).toBe(6);
    for (const size of [16, 20]) {
      const colMargin = spawnColumnMargin(size);
      for (let seed = 1; seed <= 20; seed += 1) {
        const placed = spawnPairs(seed, size, size);
        expect(placed.every((aircraft) => isInset(aircraft.hex, size, size))).toBe(true);
        expect(
          placed.every((aircraft) => {
            const { col } = axialToOddQOffset(aircraft.hex);
            return col >= colMargin && col < size - colMargin;
          }),
        ).toBe(true);
      }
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

  it("places allied south of the front facing north, and central north facing south", () => {
    const front = frontLineRows(16);
    for (let seed = 1; seed <= 30; seed += 1) {
      const placed = spawnPairs(seed);
      for (const aircraft of placed) {
        const { row } = axialToOddQOffset(aircraft.hex);
        if (aircraft.side === "allied") {
          expect(row).toBeGreaterThan(front.southTrench);
          expect(SPAWN_TUNING.alliedHeadings).toContain(aircraft.heading);
        } else {
          expect(row).toBeLessThan(front.northTrench);
          expect(SPAWN_TUNING.centralHeadings).toContain(aircraft.heading);
        }
      }
    }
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
    const camel = placed.find((aircraft) => aircraft.side === "allied");
    const enemy = placed.find((aircraft) => aircraft.side === "central");
    expect(camel).toBeDefined();
    expect(enemy).toBeDefined();
    if (camel !== undefined) {
      expect(axialToOddQOffset(camel.hex).row).toBeGreaterThan(frontLineRows(16).southTrench);
      expect(SPAWN_TUNING.alliedHeadings).toContain(camel.heading);
    }
    if (enemy !== undefined) {
      expect(axialToOddQOffset(enemy.hex).row).toBeLessThan(frontLineRows(16).northTrench);
      expect(SPAWN_TUNING.centralHeadings).toContain(enemy.heading);
    }
  });
});

function spawnPairs(seed: number, columns = 12, rows = 16) {
  return spawnForces(
    columns,
    rows,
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

function isInset(h: Hex, columns: number, rows: number): boolean {
  const { col, row } = axialToOddQOffset(h);
  const colMargin = spawnColumnMargin(columns);
  const rowMargin = SPAWN_TUNING.edgeMargin;
  return col >= colMargin && col < columns - colMargin && row >= rowMargin && row < rows - rowMargin;
}
