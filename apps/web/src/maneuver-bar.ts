import type { ManeuverDefinition, ManeuverResult } from "@aces/game-core";

export function renderManeuverBar(
  root: HTMLElement,
  maneuvers: readonly { definition: ManeuverDefinition; result: ManeuverResult }[],
  selectedId: string | undefined,
  onSelect: (id: string) => void,
  disabled = false,
): void {
  root.replaceChildren();
  root.hidden = maneuvers.length === 0;

  for (const { definition, result } of maneuvers) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "maneuver-btn";
    if (definition.id === selectedId) {
      button.classList.add("selected");
    }

    const title = document.createElement("span");
    title.className = "maneuver-title";
    title.textContent = definition.name;

    const detail = document.createElement("span");
    detail.className = "maneuver-detail";
    detail.textContent = formatDeltas(result);

    button.disabled = disabled;
    button.append(title, detail);
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      onSelect(definition.id);
    });
    root.append(button);
  }
}

function formatDeltas(result: ManeuverResult): string {
  const altitude = formatDelta("ALT", result.altitudeDelta);
  const energy = formatDelta("E", result.energyDelta);
  return `${altitude}  ${energy}`;
}

function formatDelta(label: string, value: number): string {
  if (value > 0) {
    return `${label}+${String(value)}`;
  }
  if (value < 0) {
    return `${label}${String(value)}`;
  }
  return `${label} 0`;
}
