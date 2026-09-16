export const LAYOUT_MODES = ["phone-landscape", "tablet", "desktop"] as const;
export type LayoutMode = (typeof LAYOUT_MODES)[number];

export const HUD_COLLAPSED_STORAGE_KEY = "aces.hudCollapsed";
export const CHROME_COLLAPSED_STORAGE_KEY = "aces.chromeCollapsed";

export interface CameraInsets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Phone landscape is short and wide. Desktop and tablet keep the map full-bleed. */
export function layoutMode(width: number, height: number): LayoutMode {
  if (width > height && height <= 520) {
    return "phone-landscape";
  }
  if (width >= 1100) {
    return "desktop";
  }
  return "tablet";
}

export function cameraInsets(mode: LayoutMode): CameraInsets {
  if (mode === "phone-landscape") {
    return { left: 0, right: 0, top: 0, bottom: 110 };
  }
  if (mode === "desktop") {
    return { left: 0, right: 0, top: 0, bottom: 128 };
  }
  return { left: 0, right: 0, top: 0, bottom: 132 };
}

export function cameraFitStrategy(mode: LayoutMode): "contain" | "readable" | "cover" {
  const strategy = {
    "phone-landscape": "contain",
    tablet: "contain",
    desktop: "contain",
  } as const;
  return strategy[mode];
}

export function readHudCollapsed(): boolean {
  try {
    const stored = localStorage.getItem(HUD_COLLAPSED_STORAGE_KEY);
    if (stored === null) {
      return true;
    }
    return stored === "1";
  } catch {
    return true;
  }
}

export function applyHudCollapsed(collapsed: boolean): void {
  document.body.classList.toggle("hud-collapsed", collapsed);
  try {
    localStorage.setItem(HUD_COLLAPSED_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    // Storage can be unavailable in private windows; the class still applies.
  }
  syncHudToggleButton();
}

export function readChromeCollapsed(): boolean {
  try {
    const stored = localStorage.getItem(CHROME_COLLAPSED_STORAGE_KEY);
    if (stored === null) {
      return true;
    }
    return stored === "1";
  } catch {
    return true;
  }
}

export function applyChromeCollapsed(collapsed: boolean): void {
  document.body.classList.toggle("chrome-collapsed", collapsed);
  try {
    localStorage.setItem(CHROME_COLLAPSED_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    // Storage can be unavailable in private windows; the class still applies.
  }
  syncChromeToggleButton();
}

export function applyLayoutMode(width: number, height: number): LayoutMode {
  const mode = layoutMode(width, height);
  document.body.dataset.layout = mode;
  return mode;
}

function syncHudToggleButton(): void {
  const button = document.getElementById("hud-toggle");
  if (!(button instanceof HTMLButtonElement)) {
    return;
  }
  const collapsed = document.body.classList.contains("hud-collapsed");
  button.setAttribute("aria-expanded", collapsed ? "false" : "true");
  button.setAttribute("aria-label", collapsed ? "Show briefing" : "Hide briefing");
  button.textContent = collapsed ? "INFO" : "HIDE";
}

function syncChromeToggleButton(): void {
  const button = document.getElementById("chrome-toggle");
  if (!(button instanceof HTMLButtonElement)) {
    return;
  }
  const collapsed = document.body.classList.contains("chrome-collapsed");
  button.setAttribute("aria-expanded", collapsed ? "false" : "true");
  button.setAttribute("aria-label", collapsed ? "Show camera and battle buttons" : "Hide camera and battle buttons");
  button.textContent = collapsed ? "MENU" : "HIDE";
}
