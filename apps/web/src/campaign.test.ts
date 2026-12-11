import { applyDuelMove, type BattleEvent } from "@aces/game-core";
import { getDuelProfile } from "@aces/game-data";
import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_SORTIES,
  CAMPAIGN_TUNING,
  activePilots,
  campaignFinished,
  campaignSummary,
  createCampaign,
  createSortieDuel,
  creditVictories,
  currentSortie,
  defaultFlyers,
  isValidFlight,
  parseCampaign,
  pilotMaxHits,
  pilotRank,
  promotions,
  recordSortie,
} from "./campaign";

describe("campaign", () => {
  it("starts with a named squadron at full strength and the first sortie", () => {
    const campaign = createCampaign(11, 3);
    expect(campaign.pilots.map((pilot) => pilot.typeId)).toEqual([
      ...CAMPAIGN_TUNING.startingSquadron,
    ]);
    expect(new Set(campaign.pilots.map((pilot) => pilot.name)).size).toBe(campaign.pilots.length);
    expect(campaign.pilots.every((pilot) => pilot.hits === 3)).toBe(true);
    expect(currentSortie(campaign)?.name).toBe(CAMPAIGN_SORTIES[0]?.name);
    expect(createCampaign(11, 3)).toEqual(campaign);
  });

  it("only accepts a flight of the right size from active pilots", () => {
    const campaign = createCampaign(11, 3);
    const flight = defaultFlyers(campaign);
    expect(flight).toHaveLength(CAMPAIGN_SORTIES[0]?.flyers ?? 0);
    expect(isValidFlight(campaign, flight)).toBe(true);
    expect(isValidFlight(campaign, flight.slice(0, 1))).toBe(false);
    expect(isValidFlight(campaign, [flight[0] ?? "", flight[0] ?? ""])).toBe(false);
    expect(isValidFlight(campaign, ["nobody", flight[0] ?? ""])).toBe(false);
  });

  it("builds the sortie with pilot ids, carried damage and the sortie's enemies", () => {
    const campaign = createCampaign(11, 3);
    const flight = defaultFlyers(campaign);
    campaign.pilots[0]!.hits = 1;
    const duel = createSortieDuel(campaign, flight, 5);
    const allied = duel.battle.aircraft.filter((aircraft) => aircraft.side === "allied");
    expect(allied.map((aircraft) => aircraft.id).sort()).toEqual([...flight].sort());
    expect(duel.battle.aircraft.filter((aircraft) => aircraft.side === "central")).toHaveLength(
      CAMPAIGN_SORTIES[0]?.central.length ?? 0,
    );
    expect(duel.hits[campaign.pilots[0]!.id]).toBe(1);
  });

  it("credits the last hit before each kill", () => {
    const events: BattleEvent[] = [
      { type: "hit", shooterId: "a", targetId: "x", quality: "good", stepIndex: 0 },
      { type: "hit", shooterId: "b", targetId: "x", quality: "good", stepIndex: 0 },
      { type: "destroyed", aircraftId: "x", reason: "catastrophic", stepIndex: 0 },
      { type: "hit", shooterId: "a", targetId: "y", quality: "good", stepIndex: 0 },
    ];
    expect(creditVictories(events)).toEqual({ b: 1 });
  });

  it("carries damage, repairs, loses the downed and enlists rookies", () => {
    const campaign = createCampaign(11, 3);
    const flight = defaultFlyers(campaign);
    const [first, second] = flight;
    const duel = createSortieDuel(campaign, flight, 5);
    duel.hits[first!] = 1;
    duel.battle.aircraft.find((aircraft) => aircraft.id === second)!.destroyed = true;
    const resting = campaign.pilots.find((pilot) => !flight.includes(pilot.id))!;
    resting.hits = 1;
    const next = recordSortie(campaign, flight, duel, "victory", { [first!]: 1 });
    const pilot = (id: string) => next.pilots.find((entry) => entry.id === id)!;
    expect(pilot(first!).hits).toBe(1 + CAMPAIGN_TUNING.repairWhenFlown);
    expect(pilot(first!).victories).toBe(1);
    expect(pilot(first!).sorties).toBe(1);
    expect(pilot(second!).lost).toBe(true);
    expect(pilot(resting.id).hits).toBe(3);
    expect(next.nextSortie).toBe(1);
    expect(next.results).toEqual([{ outcome: "victory", victories: 1, lost: 1 }]);
    expect(activePilots(next).length).toBeGreaterThanOrEqual(CAMPAIGN_SORTIES[1]?.flyers ?? 0);
    expect(campaign.nextSortie).toBe(0);
  });

  it("promotes by victories: veterans repair fully, aces fly with an extra heart", () => {
    const campaign = createCampaign(11, 3);
    const flight = defaultFlyers(campaign);
    const [first, second] = flight;
    campaign.pilots.find((pilot) => pilot.id === second)!.victories = 4;
    const duel = createSortieDuel(campaign, flight, 5);
    duel.hits[first!] = 1;
    duel.hits[second!] = 1;
    const next = recordSortie(campaign, flight, duel, "victory", { [first!]: 2, [second!]: 1 });
    const pilot = (id: string) => next.pilots.find((entry) => entry.id === id)!;
    expect(pilotRank(pilot(first!))).toBe("veteran");
    expect(pilot(first!).hits).toBe(3);
    expect(pilotRank(pilot(second!))).toBe("ace");
    expect(pilotMaxHits(pilot(second!))).toBe(3 + CAMPAIGN_TUNING.aceExtraHits);
    expect(pilot(second!).hits).toBe(4);
    expect(
      promotions(campaign, next).map(({ pilot: promoted, rank }) => [promoted.id, rank]),
    ).toEqual([
      [first, "veteran"],
      [second, "ace"],
    ]);
    const nextFlight = [first!, second!, ...defaultFlyers(next)]
      .filter((id, index, all) => all.indexOf(id) === index)
      .slice(0, currentSortie(next)!.flyers);
    expect(createSortieDuel(next, nextFlight, 9).hits[second!]).toBe(4);
    expect(pilotRank({ victories: 0 })).toBe("rookie");
  });

  it("always has enough pilots to fly, and ends after the last sortie", () => {
    let campaign = createCampaign(3, 2);
    for (const sortie of CAMPAIGN_SORTIES) {
      expect(activePilots(campaign).length).toBeGreaterThanOrEqual(sortie.flyers);
      const flight = defaultFlyers(campaign);
      const duel = createSortieDuel(campaign, flight, 9);
      for (const aircraft of duel.battle.aircraft) {
        if (aircraft.side === "allied") {
          aircraft.destroyed = true;
        }
      }
      campaign = recordSortie(campaign, flight, duel, "defeat", {});
    }
    expect(campaignFinished(campaign)).toBe(true);
    expect(currentSortie(campaign)).toBeUndefined();
    expect(campaignSummary(campaign).wins).toBe(0);
    expect(campaignSummary(campaign).rating).toMatch(/Withdrawn/);
  });

  it("plays a sortie move with carried damage", () => {
    const campaign = createCampaign(11, 3);
    const duel = createSortieDuel(campaign, defaultFlyers(campaign), 5);
    const mover = duel.battle.aircraft.find((aircraft) => aircraft.side === "allied")!;
    const maneuver = getDuelProfile(mover.typeId)?.maneuverIds[0] ?? "straight";
    expect(() => applyDuelMove(duel, mover.id, maneuver, getDuelProfile)).not.toThrow();
  });

  it("round-trips through JSON and rejects bad saves", () => {
    const campaign = createCampaign(11, 4);
    expect(parseCampaign(JSON.stringify(campaign))).toEqual(campaign);
    expect(parseCampaign(null)).toBeUndefined();
    expect(parseCampaign("not json")).toBeUndefined();
    expect(parseCampaign(JSON.stringify({ ...campaign, version: 2 }))).toBeUndefined();
    expect(parseCampaign(JSON.stringify({ ...campaign, difficulty: 9 }))).toBeUndefined();
    expect(
      parseCampaign(JSON.stringify({ ...campaign, pilots: [{ id: "x", typeId: "zeppelin" }] })),
    ).toBeUndefined();
  });
});
