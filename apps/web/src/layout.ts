export const LAYOUT_MODES = ["phone-landscape", "tablet", "desktop"] as const;
export type LayoutMode = (typeof LAYOUT_MODES)[number];

export interface CameraInsets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Phone landscape is short and wide. Desktop gets a persistent side panel. */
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
    return { left: 8, right: 8, top: 48, bottom: 110 };
  }
  if (mode === "desktop") {
    return { left: 300, right: 12, top: 12, bottom: 128 };
  }
  return { left: 12, right: 88, top: 12, bottom: 132 };
}

export function cameraFitStrategy(mode: LayoutMode): "contain" | "readable" {
  return mode === "phone-landscape" ? "readable" : "contain";
}

export function applyLayoutMode(width: number, height: number): LayoutMode {
  const mode = layoutMode(width, height);
  document.body.dataset.layout = mode;
  return mode;
}
