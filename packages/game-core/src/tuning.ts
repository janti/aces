export const ALTITUDE_MIN = 0;
export const ALTITUDE_MAX = 4;

export const ENERGY_MIN = 0;
export const ENERGY_MAX = 3;

export const AMMO_MIN = 0;

export const COMPONENT_DAMAGE_MIN = 0;
export const COMPONENT_DAMAGE_MAX = 2;

export function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function clampAltitude(value: number): number {
  return clampInt(value, ALTITUDE_MIN, ALTITUDE_MAX);
}

export function clampEnergy(value: number): number {
  return clampInt(value, ENERGY_MIN, ENERGY_MAX);
}

export function clampAmmo(value: number): number {
  return Math.max(AMMO_MIN, Math.round(value));
}

export function clampComponentDamage(value: number): number {
  return clampInt(value, COMPONENT_DAMAGE_MIN, COMPONENT_DAMAGE_MAX);
}
