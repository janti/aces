import { describe, expect, it } from "vitest";
import { createAircraft, createDamageState } from "./battle";
import { hex } from "./hex";
import {
  OBSERVER_INCAPACITATE_LEVEL,
  canUseWeaponMount,
  isObserverIncapacitated,
  type WeaponMountDefinition,
} from "./weapons";

const REAR: WeaponMountDefinition = {
  id: "rear-lewis",
  kind: "rear_flexible",
  arc: "rear",
  ammoPool: "rear",
  requiresObserver: true,
};

const FORWARD: WeaponMountDefinition = {
  id: "forward-fixed",
  kind: "forward_fixed",
  arc: "forward",
  ammoPool: "primary",
};

describe("weapon mounts", () => {
  it("blocks rear mounts when the observer is incapacitated", () => {
    const aircraft = createAircraft({
      id: "re8-1",
      side: "allied",
      typeId: "re8",
      hex: hex(0, 0),
      heading: 0,
      ammo: 4,
      rearAmmo: 6,
      damage: createDamageState({ observer: OBSERVER_INCAPACITATE_LEVEL }),
    });
    expect(isObserverIncapacitated(aircraft.damage)).toBe(true);
    expect(canUseWeaponMount(aircraft, REAR)).toBe(false);
    expect(canUseWeaponMount(aircraft, FORWARD)).toBe(true);
  });

  it("allows rear fire when observer is healthy and rear ammo remains", () => {
    const aircraft = createAircraft({
      id: "re8-1",
      side: "allied",
      typeId: "re8",
      hex: hex(0, 0),
      heading: 0,
      ammo: 4,
      rearAmmo: 2,
    });
    expect(canUseWeaponMount(aircraft, REAR)).toBe(true);
  });

  it("blocks rear fire when rear ammo is empty", () => {
    const aircraft = createAircraft({
      id: "re8-1",
      side: "allied",
      typeId: "re8",
      hex: hex(0, 0),
      heading: 0,
      ammo: 4,
      rearAmmo: 0,
    });
    expect(canUseWeaponMount(aircraft, REAR)).toBe(false);
  });
});
