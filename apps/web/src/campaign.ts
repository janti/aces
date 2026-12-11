/**
 * Campaign: a short series of sorties flown by one squadron. Pilots keep their
 * damage and victories between sorties; a pilot shot down is gone, and rookies
 * fill the gaps. Pure and serializable (saved to localStorage by the scene).
 */
import { createRng, type BattleEvent, type DuelState } from "@aces/game-core";
import { isAiDifficulty, type AiDifficulty } from "@aces/game-ai";
import { ALBATROS_DV, FOKKER_DR1, SOPWITH_CAMEL, SPAD_XIII, getDuelProfile } from "@aces/game-data";
import { boardForFlightSize, createRosterBattle, memberIds, withClouds } from "./prototype-battle";

export interface SortieDefinition {
  readonly name: string;
  readonly brief: string;
  /** How many of your pilots fly. */
  readonly flyers: number;
  /** Enemy type ids. */
  readonly central: readonly string[];
}

export const CAMPAIGN_SORTIES: readonly SortieDefinition[] = [
  {
    name: "Dawn patrol",
    brief: "Two Albatroses are working the lines at first light. Break them up.",
    flyers: 2,
    central: [ALBATROS_DV.id, ALBATROS_DV.id],
  },
  {
    name: "Line patrol",
    brief: "An Albatros flies with a new Fokker triplane. Watch the triplane's turns.",
    flyers: 2,
    central: [ALBATROS_DV.id, FOKKER_DR1.id],
  },
  {
    name: "Jasta at noon",
    brief: "A full flight is up. Take three and keep together.",
    flyers: 3,
    central: [ALBATROS_DV.id, ALBATROS_DV.id, FOKKER_DR1.id],
  },
  {
    name: "Triplane trouble",
    brief: "Two triplanes lead this flight. Stay out of a turning fight you cannot win.",
    flyers: 3,
    central: [ALBATROS_DV.id, FOKKER_DR1.id, FOKKER_DR1.id],
  },
  {
    name: "The big show",
    brief: "Everything the Jasta has is in the air. Send the whole squadron.",
    flyers: 4,
    central: [ALBATROS_DV.id, ALBATROS_DV.id, ALBATROS_DV.id, FOKKER_DR1.id],
  },
];

export const CAMPAIGN_TUNING = {
  startingSquadron: [SOPWITH_CAMEL.id, SOPWITH_CAMEL.id, SPAD_XIII.id, SOPWITH_CAMEL.id],
  replacementType: SOPWITH_CAMEL.id,
  /** Hit points repaired after a sortie for a pilot who flew it; resting pilots repair fully. */
  repairWhenFlown: 1,
  /** Victories that make a pilot a veteran: repaired fully after every sortie. */
  veteranVictories: 2,
  /** Victories that make a pilot an ace: also flies with one extra hit point. */
  aceVictories: 5,
  aceExtraHits: 1,
} as const;

export type PilotRank = "rookie" | "veteran" | "ace";

/** Badge text and the perk the rank brings, for the briefing and the help. */
export const RANK_INFO: Readonly<Record<PilotRank, { label: string; perk: string }>> = {
  rookie: { label: "", perk: "" },
  veteran: { label: "VETERAN", perk: "Repaired fully after every sortie" },
  ace: { label: "ACE", perk: "Repaired fully after every sortie, and one extra heart" },
};

const PILOT_NAMES = [
  "Ashby",
  "Barrow",
  "Carver",
  "Dunmore",
  "Ellis",
  "Fenwick",
  "Garland",
  "Hale",
  "Ingram",
  "Jessop",
  "Kemble",
  "Lowther",
  "Marsh",
  "Norcott",
  "Orme",
  "Pryce",
  "Rennick",
  "Selby",
  "Thorne",
  "Whitlow",
] as const;

export interface CampaignPilot {
  id: string;
  name: string;
  typeId: string;
  /** Hit points the aircraft has left; repaired between sorties. */
  hits: number;
  victories: number;
  sorties: number;
  lost: boolean;
}

export type SortieOutcome = "victory" | "defeat" | "draw";

export interface SortieResult {
  outcome: SortieOutcome;
  victories: number;
  lost: number;
}

export interface CampaignState {
  version: 1;
  seed: number;
  difficulty: AiDifficulty;
  pilots: CampaignPilot[];
  /** Index into CAMPAIGN_SORTIES of the next sortie to fly. */
  nextSortie: number;
  results: SortieResult[];
  /** Pilots ever enlisted; numbers ids and picks names. */
  enlisted: number;
}

export function maxHitsFor(typeId: string): number {
  return getDuelProfile(typeId)?.hitPoints ?? 1;
}

export function createCampaign(seed: number, difficulty: AiDifficulty): CampaignState {
  const state: CampaignState = {
    version: 1,
    seed,
    difficulty,
    pilots: [],
    nextSortie: 0,
    results: [],
    enlisted: 0,
  };
  for (const typeId of CAMPAIGN_TUNING.startingSquadron) {
    enlist(state, typeId);
  }
  return state;
}

function enlist(state: CampaignState, typeId: string): void {
  const rng = createRng((state.seed + state.enlisted * 7919) >>> 0);
  const taken = new Set(state.pilots.map((pilot) => pilot.name));
  const free = PILOT_NAMES.filter((name) => !taken.has(`Lt. ${name}`));
  const pool = free.length > 0 ? free : PILOT_NAMES;
  const name = pool[rng.nextInt(pool.length)] ?? "Smith";
  state.enlisted += 1;
  state.pilots.push({
    id: `pilot-${String(state.enlisted)}`,
    name: `Lt. ${name}`,
    typeId,
    hits: maxHitsFor(typeId),
    victories: 0,
    sorties: 0,
    lost: false,
  });
}

export function currentSortie(state: CampaignState): SortieDefinition | undefined {
  return CAMPAIGN_SORTIES[state.nextSortie];
}

export function campaignFinished(state: CampaignState): boolean {
  return state.nextSortie >= CAMPAIGN_SORTIES.length;
}

export function activePilots(state: CampaignState): CampaignPilot[] {
  return state.pilots.filter((pilot) => !pilot.lost);
}

export function isAce(pilot: CampaignPilot): boolean {
  return pilot.victories >= CAMPAIGN_TUNING.aceVictories;
}

export function pilotRank(pilot: Pick<CampaignPilot, "victories">): PilotRank {
  if (pilot.victories >= CAMPAIGN_TUNING.aceVictories) {
    return "ace";
  }
  return pilot.victories >= CAMPAIGN_TUNING.veteranVictories ? "veteran" : "rookie";
}

/** Hit points this pilot flies with when fully repaired: the type's, plus the ace's extra. */
export function pilotMaxHits(pilot: Pick<CampaignPilot, "typeId" | "victories">): number {
  return maxHitsFor(pilot.typeId) + (pilotRank(pilot) === "ace" ? CAMPAIGN_TUNING.aceExtraHits : 0);
}

/** Pilots whose rank went up between two campaign states, with the new rank. */
export function promotions(
  before: CampaignState,
  after: CampaignState,
): { pilot: CampaignPilot; rank: PilotRank }[] {
  const order: PilotRank[] = ["rookie", "veteran", "ace"];
  return after.pilots.flatMap((pilot) => {
    const previous = before.pilots.find((entry) => entry.id === pilot.id);
    const rank = pilotRank(pilot);
    return previous !== undefined && order.indexOf(rank) > order.indexOf(pilotRank(previous))
      ? [{ pilot, rank }]
      : [];
  });
}

/** Suggested flight for the next sortie: the healthiest pilots, then the most victories. */
export function defaultFlyers(state: CampaignState): string[] {
  const sortie = currentSortie(state);
  if (sortie === undefined) {
    return [];
  }
  return [...activePilots(state)]
    .sort((a, b) => b.hits - a.hits || b.victories - a.victories || a.id.localeCompare(b.id))
    .slice(0, sortie.flyers)
    .map((pilot) => pilot.id);
}

/** Whether `flyerIds` is a legal flight for the next sortie. */
export function isValidFlight(state: CampaignState, flyerIds: readonly string[]): boolean {
  const sortie = currentSortie(state);
  if (sortie === undefined || flyerIds.length !== sortie.flyers) {
    return false;
  }
  const active = new Set(activePilots(state).map((pilot) => pilot.id));
  return new Set(flyerIds).size === flyerIds.length && flyerIds.every((id) => active.has(id));
}

/** The duel for the next sortie: your chosen pilots (with their damage) against the sortie's enemies. */
export function createSortieDuel(
  state: CampaignState,
  flyerIds: readonly string[],
  seed: number,
): DuelState {
  const sortie = currentSortie(state);
  if (sortie === undefined || !isValidFlight(state, flyerIds)) {
    throw new Error("Not a valid flight for this sortie");
  }
  const pilots = flyerIds
    .map((id) => state.pilots.find((pilot) => pilot.id === id))
    .filter((pilot): pilot is CampaignPilot => pilot !== undefined);
  const enemies = memberIds(sortie.central).map((id, index) => ({
    id,
    typeId: sortie.central[index] ?? "",
  }));
  const { columns, rows } = boardForFlightSize(Math.max(pilots.length, enemies.length));
  const battle = createRosterBattle(
    columns,
    rows,
    pilots.map((pilot) => ({ id: pilot.id, typeId: pilot.typeId })),
    enemies,
    seed,
  );
  const duel = withClouds(battle);
  for (const pilot of pilots) {
    duel.hits[pilot.id] = Math.max(1, Math.min(pilot.hits, pilotMaxHits(pilot)));
  }
  return duel;
}

/** Victories per shooter: the last aircraft to hit each one that went down. */
export function creditVictories(events: readonly BattleEvent[]): Record<string, number> {
  const lastHit = new Map<string, string>();
  const credit: Record<string, number> = {};
  for (const event of events) {
    if (event.type === "hit") {
      lastHit.set(event.targetId, event.shooterId);
    } else if (event.type === "destroyed") {
      const shooter = lastHit.get(event.aircraftId);
      if (shooter !== undefined) {
        credit[shooter] = (credit[shooter] ?? 0) + 1;
      }
    }
  }
  return credit;
}

/**
 * Close the sortie: carry damage, credit victories, lose pilots who were shot
 * down, repair, enlist rookies so the next sortie can be flown, and move on.
 */
export function recordSortie(
  state: CampaignState,
  flyerIds: readonly string[],
  finalDuel: DuelState,
  outcome: SortieOutcome,
  victories: Readonly<Record<string, number>>,
): CampaignState {
  const next: CampaignState = {
    ...state,
    pilots: state.pilots.map((pilot) => ({ ...pilot })),
    results: [...state.results],
  };
  let won = 0;
  let lost = 0;
  for (const pilot of next.pilots) {
    if (pilot.lost) {
      continue;
    }
    if (!flyerIds.includes(pilot.id)) {
      pilot.hits = pilotMaxHits(pilot);
      continue;
    }
    pilot.sorties += 1;
    const credit = victories[pilot.id] ?? 0;
    pilot.victories += credit;
    won += credit;
    // After the credit, so a pilot promoted this sortie already repairs as the new rank.
    const max = pilotMaxHits(pilot);
    const aircraft = finalDuel.battle.aircraft.find((entry) => entry.id === pilot.id);
    if (aircraft?.destroyed === true) {
      pilot.lost = true;
      pilot.hits = 0;
      lost += 1;
      continue;
    }
    const left = finalDuel.hits[pilot.id] ?? pilot.hits;
    pilot.hits =
      pilotRank(pilot) === "rookie" ? Math.min(max, left + CAMPAIGN_TUNING.repairWhenFlown) : max;
  }
  next.results.push({ outcome, victories: won, lost });
  next.nextSortie += 1;
  const upcoming = currentSortie(next);
  if (upcoming !== undefined) {
    while (activePilots(next).length < upcoming.flyers) {
      enlist(next, CAMPAIGN_TUNING.replacementType);
    }
  }
  return next;
}

export interface CampaignSummary {
  wins: number;
  victories: number;
  lost: number;
  rating: string;
  best: CampaignPilot | undefined;
}

export function campaignSummary(state: CampaignState): CampaignSummary {
  const wins = state.results.filter((result) => result.outcome === "victory").length;
  const victories = state.results.reduce((sum, result) => sum + result.victories, 0);
  const lost = state.results.reduce((sum, result) => sum + result.lost, 0);
  const best = [...state.pilots].sort(
    (a, b) => b.victories - a.victories || Number(a.lost) - Number(b.lost),
  )[0];
  const rating =
    wins === CAMPAIGN_SORTIES.length && lost === 0
      ? "Legendary: every sortie won, nobody lost"
      : wins >= 4
        ? "Crack squadron"
        : wins >= 3
          ? "Holding the line"
          : wins >= 1
            ? "Hard-pressed"
            : "Withdrawn from the front";
  return { wins, victories, lost, rating, best: best?.victories === 0 ? undefined : best };
}

export const CAMPAIGN_STORAGE_KEY = "aces-campaign-v1";

/** Parse a saved campaign; anything malformed or from another version gives undefined. */
export function parseCampaign(json: string | null): CampaignState | undefined {
  if (json === null) {
    return undefined;
  }
  try {
    const value: unknown = JSON.parse(json);
    if (!isRecord(value) || value.version !== 1) {
      return undefined;
    }
    const { seed, difficulty, pilots, nextSortie, results, enlisted } = value;
    if (
      typeof seed !== "number" ||
      typeof difficulty !== "number" ||
      !isAiDifficulty(difficulty) ||
      typeof nextSortie !== "number" ||
      nextSortie < 0 ||
      nextSortie > CAMPAIGN_SORTIES.length ||
      typeof enlisted !== "number" ||
      !Array.isArray(pilots) ||
      !pilots.every(isPilot) ||
      !Array.isArray(results) ||
      !results.every(isResult)
    ) {
      return undefined;
    }
    return {
      version: 1,
      seed,
      difficulty,
      pilots: pilots.map((pilot) => ({ ...pilot })),
      nextSortie,
      results: results.map((result) => ({ ...result })),
      enlisted,
    };
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPilot(value: unknown): value is CampaignPilot {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.typeId === "string" &&
    getDuelProfile(value.typeId) !== undefined &&
    typeof value.hits === "number" &&
    typeof value.victories === "number" &&
    typeof value.sorties === "number" &&
    typeof value.lost === "boolean"
  );
}

function isResult(value: unknown): value is SortieResult {
  return (
    isRecord(value) &&
    (value.outcome === "victory" || value.outcome === "defeat" || value.outcome === "draw") &&
    typeof value.victories === "number" &&
    typeof value.lost === "number"
  );
}
