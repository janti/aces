import { rotateDirection, type Direction, type Hex } from "./hex";
import {
  clampAltitude,
  clampAmmo,
  clampComponentDamage,
  clampEnergy,
  COMPONENT_DAMAGE_MAX,
} from "./tuning";

export type Side = "allied" | "central";

export const SIDES: readonly Side[] = ["allied", "central"];

export type BattlePhase = "planning" | "execution" | "resolution" | "finished";

export const BATTLE_PHASES: readonly BattlePhase[] = [
  "planning",
  "execution",
  "resolution",
  "finished",
];

/** Airframe / pilot components present on every aircraft. */
export const DAMAGE_COMPONENTS = ["engine", "wings", "controls", "pilot"] as const;
/** Optional crew station for two-seaters (rear gunner / observer). */
export const CREW_DAMAGE_COMPONENTS = ["observer"] as const;
export const ALL_DAMAGE_COMPONENTS = [...DAMAGE_COMPONENTS, ...CREW_DAMAGE_COMPONENTS] as const;
export type DamageComponent = (typeof ALL_DAMAGE_COMPONENTS)[number];

export interface DamageState {
  engine: number;
  wings: number;
  controls: number;
  pilot: number;
  /** Observer / rear gunner. Meaningful when the type lists `observer` in damageComponents. */
  observer: number;
}

export interface AircraftState {
  id: string;
  side: Side;
  typeId: string;
  hex: Hex;
  heading: Direction;
  altitude: number;
  energy: number;
  /** Primary / forward-gun ammo pool. */
  ammo: number;
  /** Rear-flexible ammo pool (0 when the type has no rear mount). */
  rearAmmo: number;
  damage: DamageState;
  destroyed: boolean;
  disengaged: boolean;
}

export interface BattleState {
  turn: number;
  phase: BattlePhase;
  seed: number;
  columns: number;
  rows: number;
  aircraft: AircraftState[];
}

export interface AircraftDraft {
  id: string;
  side: Side;
  typeId: string;
  hex: Hex;
  heading: Direction;
  altitude?: number;
  energy?: number;
  ammo?: number;
  rearAmmo?: number;
  damage?: Partial<DamageState>;
  destroyed?: boolean;
  disengaged?: boolean;
}

export interface BattleDraft {
  columns: number;
  rows: number;
  aircraft: readonly AircraftDraft[];
  turn?: number;
  phase?: BattlePhase;
  seed?: number;
}

export function createDamageState(partial?: Partial<DamageState>): DamageState {
  return {
    engine: clampComponentDamage(partial?.engine ?? 0),
    wings: clampComponentDamage(partial?.wings ?? 0),
    controls: clampComponentDamage(partial?.controls ?? 0),
    pilot: clampComponentDamage(partial?.pilot ?? 0),
    observer: clampComponentDamage(partial?.observer ?? 0),
  };
}

export function createAircraft(draft: AircraftDraft): AircraftState {
  const damage = createDamageState(draft.damage);
  return {
    id: draft.id,
    side: draft.side,
    typeId: draft.typeId,
    hex: { q: draft.hex.q, r: draft.hex.r },
    heading: rotateDirection(draft.heading, 0),
    altitude: clampAltitude(draft.altitude ?? 2),
    energy: clampEnergy(draft.energy ?? 2),
    ammo: clampAmmo(draft.ammo ?? 0),
    rearAmmo: clampAmmo(draft.rearAmmo ?? 0),
    damage,
    destroyed: (draft.destroyed ?? false) || damage.pilot >= COMPONENT_DAMAGE_MAX,
    disengaged: draft.disengaged ?? false,
  };
}

export function createBattle(draft: BattleDraft): BattleState {
  return {
    turn: draft.turn ?? 1,
    phase: draft.phase ?? "planning",
    seed: draft.seed ?? 1,
    columns: draft.columns,
    rows: draft.rows,
    aircraft: draft.aircraft.map((aircraft) => createAircraft(aircraft)),
  };
}

export function cloneBattleState(state: BattleState): BattleState {
  return JSON.parse(JSON.stringify(state)) as BattleState;
}

export function getAircraft(state: BattleState, id: string): AircraftState | undefined {
  return state.aircraft.find((aircraft) => aircraft.id === id);
}

export function isAircraftActive(aircraft: AircraftState): boolean {
  return !aircraft.destroyed && !aircraft.disengaged;
}

export function livingAircraft(state: BattleState, side?: Side): AircraftState[] {
  return state.aircraft.filter(
    (aircraft) => isAircraftActive(aircraft) && (side === undefined || aircraft.side === side),
  );
}

export function aircraftAt(state: BattleState, hex: Hex): AircraftState | undefined {
  return state.aircraft.find(
    (aircraft) =>
      isAircraftActive(aircraft) && aircraft.hex.q === hex.q && aircraft.hex.r === hex.r,
  );
}
