import { describe, expect, it } from "vitest";
import { axialToOddQOffset, frontLineRows, oddQOffsetToAxial } from "./board";
import {
  OPERATIONAL_BOARD,
  PROTOTYPE_BOARD,
  buildTerritoryIndex,
  createDefaultOperationalMap,
  indexOperationalMap,
  isInEnemyTerritory,
  isInFriendlyTerritory,
  isInNoMansLand,
  tacticalTerritoryAt,
  territoryBandAt,
} from "./territory";

describe("territory bands", () => {
  it("classifies the five Western Front bands on a 16-row board", () => {
    const rows = 16;
    const front = frontLineRows(rows);
    expect(territoryBandAt(oddQOffsetToAxial(4, front.southTrench + 2), rows)).toBe("friendly_rear");
    expect(territoryBandAt(oddQOffsetToAxial(4, front.southTrench), rows)).toBe("friendly_trenches");
    expect(territoryBandAt(oddQOffsetToAxial(4, front.noManNorth), rows)).toBe("no_mans_land");
    expect(territoryBandAt(oddQOffsetToAxial(4, front.noManSouth), rows)).toBe("no_mans_land");
    expect(territoryBandAt(oddQOffsetToAxial(4, front.northTrench), rows)).toBe("enemy_trenches");
    expect(territoryBandAt(oddQOffsetToAxial(4, front.northTrench - 2), rows)).toBe("enemy_rear");
  });

  it("maps bands to coarse tactical territory", () => {
    const rows = 16;
    const front = frontLineRows(rows);
    expect(tacticalTerritoryAt(oddQOffsetToAxial(2, front.southTrench + 1), rows)).toBe("friendly");
    expect(tacticalTerritoryAt(oddQOffsetToAxial(2, front.noManSouth), rows)).toBe("no_mans_land");
    expect(tacticalTerritoryAt(oddQOffsetToAxial(2, 0), rows)).toBe("enemy");
  });

  it("flips friendly/enemy when the friendly side is central", () => {
    const rows = 16;
    const front = frontLineRows(rows);
    const southRear = oddQOffsetToAxial(3, front.southTrench + 2);
    expect(territoryBandAt(southRear, rows, "allied")).toBe("friendly_rear");
    expect(territoryBandAt(southRear, rows, "central")).toBe("enemy_rear");
  });
});

describe("operational board", () => {
  it("uses configurable ~20×30 dimensions by default", () => {
    expect(OPERATIONAL_BOARD.columns).toBe(20);
    expect(OPERATIONAL_BOARD.rows).toBe(30);
    expect(PROTOTYPE_BOARD.columns).toBe(28);
    expect(PROTOTYPE_BOARD.rows).toBe(16);
  });

  it("indexes every hex into exactly one front band", () => {
    const index = buildTerritoryIndex(OPERATIONAL_BOARD.columns, OPERATIONAL_BOARD.rows);
    const total =
      index.bands.friendly_rear.length +
      index.bands.friendly_trenches.length +
      index.bands.no_mans_land.length +
      index.bands.enemy_trenches.length +
      index.bands.enemy_rear.length;
    expect(total).toBe(OPERATIONAL_BOARD.columns * OPERATIONAL_BOARD.rows);
    expect(index.friendly.length + index.noMansLand.length + index.enemy.length).toBe(total);
  });

  it("places default extraction in friendly rear and recon target in enemy rear", () => {
    const map = createDefaultOperationalMap();
    const index = indexOperationalMap(map);
    expect(map.columns).toBe(20);
    expect(map.rows).toBe(30);
    expect(index.extraction.length).toBeGreaterThan(0);
    expect(index.reconTarget.length).toBeGreaterThan(0);

    for (const h of index.extraction) {
      expect(isInFriendlyTerritory(h, map.rows, map.friendlySide)).toBe(true);
      expect(isInNoMansLand(h, map.rows)).toBe(false);
    }
    for (const h of index.reconTarget) {
      expect(isInEnemyTerritory(h, map.rows, map.friendlySide)).toBe(true);
    }

    const front = frontLineRows(map.rows);
    const sampleExtract = index.extraction[0]!;
    const sampleTarget = index.reconTarget[0]!;
    expect(axialToOddQOffset(sampleExtract).row).toBeGreaterThan(front.southTrench);
    expect(axialToOddQOffset(sampleTarget).row).toBeLessThan(front.northTrench);
  });

  it("keeps recon and extraction as explicit hex sets (not pixel-derived)", () => {
    const map = createDefaultOperationalMap({ columns: 18, rows: 24 });
    expect(map.reconTarget.id).toBe("recon-target");
    expect(map.extraction.id).toBe("extraction");
    expect(map.reconTarget.hexes.every((h) => Number.isInteger(h.q) && Number.isInteger(h.r))).toBe(
      true,
    );
  });

  it("round-trips operational map JSON", () => {
    const map = createDefaultOperationalMap();
    const restored = JSON.parse(JSON.stringify(map)) as typeof map;
    expect(restored).toEqual(map);
    expect(indexOperationalMap(restored).noMansLand.length).toBeGreaterThan(0);
  });
});
