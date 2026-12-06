import type { AircraftState, DamageState, FiringOpportunity, ManeuverDefinition, ManeuverResult } from "@aces/game-core";
import { ENERGY_MAX, getManeuver } from "@aces/game-core";
import { HEADING_LABELS, SIDE_LABELS } from "./aircraft-marker";
import { formatAltitudeChange, formatAltitudeExact, formatEnergyPips } from "./altitude-presentation";

export function renderSelectedStats(root: HTMLElement, aircraft: AircraftState, compact: boolean): void {
  const energy = `ENERGY ${formatEnergyPips(aircraft.energy, ENERGY_MAX)} ${String(aircraft.energy)}`;
  const altitude = formatAltitudeExact(aircraft.altitude);
  const heading = HEADING_LABELS[aircraft.heading];
  const damage = damageSummary(aircraft.damage);
  if (compact) {
    root.textContent = [
      SIDE_LABELS[aircraft.side],
      altitude,
      energy,
      `AMMO ${String(aircraft.ammo)}`,
      heading,
      damage,
    ].join("  ·  ");
    return;
  }
  root.replaceChildren();
  appendLine(root, SIDE_LABELS[aircraft.side], "hud-kicker");
  appendLine(root, altitude, "hud-alt");
  appendLine(root, energy, "hud-energy");
  appendLine(root, `AMMO ${String(aircraft.ammo)}`);
  appendLine(root, `HDG ${heading}`);
  appendLine(root, `DMG ${damage}`);
}

export function renderManeuverPreviewCopy(
  aircraft: AircraftState,
  maneuver: ManeuverDefinition,
  result: ManeuverResult,
): string {
  return [
    maneuver.name.toUpperCase(),
    formatAltitudeChange(aircraft.altitude, result.final.altitude),
    `ENERGY ${formatEnergyPips(aircraft.energy, ENERGY_MAX)} → ${formatEnergyPips(result.final.energy, ENERGY_MAX)}`,
    `HDG ${HEADING_LABELS[aircraft.heading]} → ${HEADING_LABELS[result.final.heading]}`,
  ].join("\n");
}

export function renderQueuePreviewCopy(
  aircraft: AircraftState,
  maneuverIds: readonly string[],
  result: ManeuverResult,
): string {
  const names = maneuverIds
    .map((id) => getManeuver(id)?.name.toUpperCase() ?? id.toUpperCase())
    .join(" → ");
  return [
    names,
    formatAltitudeChange(aircraft.altitude, result.final.altitude),
    `ENERGY ${formatEnergyPips(aircraft.energy, ENERGY_MAX)} → ${formatEnergyPips(result.final.energy, ENERGY_MAX)}`,
    `HDG ${HEADING_LABELS[aircraft.heading]} → ${HEADING_LABELS[result.final.heading]}`,
  ].join("\n");
}

export function renderDockPrimary(aircraft: AircraftState, callsign: string, typeName: string): string {
  return [
    callsign,
    typeName,
    formatAltitudeExact(aircraft.altitude),
    `ENERGY ${formatEnergyPips(aircraft.energy, ENERGY_MAX)}`,
    `AMMO ${String(aircraft.ammo)}`,
  ].join("  ·  ");
}

/** Compact slot readout e.g. `2/3 · Straight → Dive · —`. */
export function formatManeuverQueueSlots(maneuverIds: readonly string[], slots: number): string {
  const filled = maneuverIds.length;
  const parts: string[] = [];
  for (let i = 0; i < slots; i += 1) {
    const id = maneuverIds[i];
    parts.push(id === undefined ? "—" : (getManeuver(id)?.name ?? id));
  }
  return `${String(filled)}/${String(slots)} · ${parts.join(" → ")}`;
}

export function renderDockOrder(queueLine: string | undefined, blockedHint: string | undefined): string {
  if (blockedHint !== undefined && queueLine === undefined) {
    return blockedHint;
  }
  if (queueLine === undefined) {
    return "Tap aircraft → pick maneuver";
  }
  return queueLine;
}

export function renderFiringCopy(shots: readonly FiringOpportunity[], names: ReadonlyMap<string, string>): string {
  if (shots.length === 0) {
    return "No firing solution";
  }
  return shots
    .map((shot) => {
      const name = names.get(shot.targetId) ?? shot.targetId;
      const alt =
        shot.altitudeDelta === 0 ? "same ALT" : shot.altitudeDelta === 1 ? "ALT ±1" : "ALT blocked";
      return `${shot.quality.toUpperCase()} → ${name}  r${String(shot.range)}  ${alt}`;
    })
    .join("\n");
}

export function damageSummary(damage: DamageState): string {
  const parts: string[] = [];
  if (damage.engine > 0) {
    parts.push(`engine ${String(damage.engine)}`);
  }
  if (damage.wings > 0) {
    parts.push(`wings ${String(damage.wings)}`);
  }
  if (damage.controls > 0) {
    parts.push(`controls ${String(damage.controls)}`);
  }
  if (damage.pilot > 0) {
    parts.push(`pilot ${String(damage.pilot)}`);
  }
  return parts.length === 0 ? "intact" : parts.join(", ");
}

function appendLine(root: HTMLElement, text: string, className?: string): void {
  const line = document.createElement("div");
  if (className !== undefined) {
    line.className = className;
  }
  line.textContent = text;
  root.append(line);
}
