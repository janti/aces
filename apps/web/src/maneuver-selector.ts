import { AIRCRAFT_PORTRAIT_SIZE } from "./aircraft-view";
import { PRESENTATION } from "./presentation-tuning";
import { maneuverSlot, type ManeuverOption } from "./maneuver-options";

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface PlacedManeuver {
  id: string;
  x: number;
  y: number;
}

export function worldToScreen(
  worldX: number,
  worldY: number,
  scrollX: number,
  scrollY: number,
  zoom: number,
  viewWidth: number,
  viewHeight: number,
  viewportX: number,
  viewportY: number,
): ScreenPoint {
  return {
    x: viewportX + (worldX - (scrollX + viewWidth / 2)) * zoom + viewWidth / 2,
    y: viewportY + (worldY - (scrollY + viewHeight / 2)) * zoom + viewHeight / 2,
  };
}

export function maneuverRingRadii(
  visualScale: number,
  zoom: number,
  buttonSize: number = PRESENTATION.maneuverUi.buttonSize,
): { innerRadius: number; outerRadius: number } {
  const planeRadius =
    (AIRCRAFT_PORTRAIT_SIZE / 2) * visualScale * PRESENTATION.aircraftBaseScale * Math.max(zoom, 0.01);
  const gap = PRESENTATION.maneuverUi.ringGap;
  const innerRadius = planeRadius + buttonSize / 2 + gap;
  const outerRadius = innerRadius + buttonSize + gap;
  return { innerRadius, outerRadius };
}

export function layoutManeuverSelector(
  origin: ScreenPoint,
  ids: readonly string[],
  innerRadius: number,
  outerRadius: number,
): PlacedManeuver[] {
  return ids.map((id) => {
    const slot = maneuverSlot(id);
    const radius = slot.ring === 0 ? innerRadius : outerRadius;
    const radians = (slot.angleDeg * Math.PI) / 180;
    return {
      id,
      x: origin.x + Math.cos(radians) * radius,
      y: origin.y + Math.sin(radians) * radius,
    };
  });
}

export function renderManeuverSelector(
  root: HTMLElement,
  options: readonly ManeuverOption[],
  layout: readonly PlacedManeuver[],
  selectedId: string | undefined,
  onSelect: (id: string) => void,
  disabled: boolean,
): void {
  root.replaceChildren();
  if (options.length === 0) {
    root.hidden = true;
    return;
  }
  root.hidden = false;
  const byId = new Map(layout.map((item) => [item.id, item]));
  const size = PRESENTATION.maneuverUi.buttonSize;
  for (const option of options) {
    const point = byId.get(option.definition.id);
    if (point === undefined) {
      continue;
    }
    const slot = maneuverSlot(option.definition.id);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "maneuver-radial-btn";
    button.dataset.maneuverId = option.definition.id;
    if (option.definition.id === selectedId) {
      button.classList.add("selected");
    }
    button.style.left = `${String(point.x - size / 2)}px`;
    button.style.top = `${String(point.y - size / 2)}px`;
    button.style.width = `${String(size)}px`;
    button.style.height = `${String(size)}px`;

    const icon = document.createElement("span");
    icon.className = "maneuver-icon";
    icon.textContent = slot.icon;

    const label = document.createElement("span");
    label.className = "maneuver-radial-label";
    label.textContent = slot.short;

    button.append(icon, label);
    if (option.blocked !== undefined) {
      button.disabled = true;
      button.classList.add("blocked");
      const reason = document.createElement("span");
      reason.className = "maneuver-reason";
      reason.textContent = option.blocked;
      button.append(reason);
      button.setAttribute("aria-label", `${option.definition.name}, ${option.blocked}`);
    } else {
      button.disabled = disabled;
      button.setAttribute("aria-label", option.definition.name);
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        onSelect(option.definition.id);
      });
    }
    root.append(button);
  }
}

export function positionManeuverSelector(root: HTMLElement, layout: readonly PlacedManeuver[]): void {
  const size = PRESENTATION.maneuverUi.buttonSize;
  const byId = new Map(layout.map((item) => [item.id, item]));
  for (const node of root.querySelectorAll(".maneuver-radial-btn")) {
    if (!(node instanceof HTMLElement)) {
      continue;
    }
    const point = byId.get(node.dataset.maneuverId ?? "");
    if (point === undefined) {
      continue;
    }
    node.style.left = `${String(point.x - size / 2)}px`;
    node.style.top = `${String(point.y - size / 2)}px`;
  }
}
