import type { AircraftState, DamageState } from "./battle";
import { clampAmmo } from "./tuning";

/** Observer damage at or above this level silences rear-flexible mounts. */
export const OBSERVER_INCAPACITATE_LEVEL = 2;

/** Keep aligned with FIRING_TUNING.ammoPerShot (avoid import cycles with firing.ts). */
export const WEAPON_AMMO_PER_SHOT = 1;

export type WeaponMountKind = "forward_fixed" | "rear_flexible";
export type WeaponArc = "forward" | "rear";
export type WeaponAmmoPool = "primary" | "rear";

export interface WeaponMountDefinition {
  readonly id: string;
  readonly kind: WeaponMountKind;
  readonly arc: WeaponArc;
  readonly ammoPool: WeaponAmmoPool;
  /** Rear gunner / observer must be conscious for this mount. */
  readonly requiresObserver?: boolean;
}

/** Default WW1 fighter nose guns — used when a type omits weaponMounts. */
export const DEFAULT_FORWARD_MOUNT: WeaponMountDefinition = {
  id: "forward-fixed",
  kind: "forward_fixed",
  arc: "forward",
  ammoPool: "primary",
};

export function isObserverIncapacitated(damage: DamageState): boolean {
  return damage.observer >= OBSERVER_INCAPACITATE_LEVEL;
}

export function ammoForPool(aircraft: AircraftState, pool: WeaponAmmoPool): number {
  return pool === "rear" ? aircraft.rearAmmo : aircraft.ammo;
}

export function spendAmmo(aircraft: AircraftState, pool: WeaponAmmoPool, cost: number): void {
  if (pool === "rear") {
    aircraft.rearAmmo = clampAmmo(aircraft.rearAmmo - cost);
  } else {
    aircraft.ammo = clampAmmo(aircraft.ammo - cost);
  }
}

export function canUseWeaponMount(
  aircraft: AircraftState,
  mount: WeaponMountDefinition,
): boolean {
  if (aircraft.destroyed || aircraft.disengaged) {
    return false;
  }
  if (mount.requiresObserver === true && isObserverIncapacitated(aircraft.damage)) {
    return false;
  }
  return ammoForPool(aircraft, mount.ammoPool) >= WEAPON_AMMO_PER_SHOT;
}

export function resolveWeaponMounts(
  mounts: readonly WeaponMountDefinition[] | undefined,
): readonly WeaponMountDefinition[] {
  if (mounts === undefined || mounts.length === 0) {
    return [DEFAULT_FORWARD_MOUNT];
  }
  return mounts;
}
