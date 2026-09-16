import { describe, expect, it } from "vitest";
import { createAircraft } from "@aces/game-core";
import { hex } from "@aces/game-core";
import { pickNearestAircraft } from "./pointer-pick";
import { hexToPixel } from "./hex-layout";
import { HEX_SIZE } from "./config";

function plane(id: string, q: number, r: number, altitude = 4) {
  return createAircraft({
    id,
    side: "allied",
    typeId: "sopwith-camel",
    hex: hex(q, r),
    heading: 0,
    altitude,
    energy: 2,
    ammo: 10,
  });
}

describe("pickNearestAircraft", () => {
  it("selects a high-altitude aircraft from a comfortable touch radius", () => {
    const target = plane("camel-1", 0, 0, 4);
    const center = hexToPixel(target.hex, HEX_SIZE);
    const picked = pickNearestAircraft(center.x + 20, center.y + 8, [target], 0.45);
    expect(picked?.id).toBe("camel-1");
  });

  it("ignores destroyed aircraft", () => {
    const wreck = createAircraft({
      id: "camel-1",
      side: "allied",
      typeId: "sopwith-camel",
      hex: hex(0, 0),
      heading: 0,
      destroyed: true,
    });
    const center = hexToPixel(wreck.hex, HEX_SIZE);
    expect(pickNearestAircraft(center.x, center.y, [wreck], 1)).toBeUndefined();
  });
});
