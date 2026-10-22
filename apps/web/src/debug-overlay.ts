export const DEBUG_FLAG_KEYS = [
  "hex",
  "ids",
  "heading",
  "altitude",
  "energy",
  "paths",
  "arcs",
  "step",
  "seed",
  "visual",
  "front",
  "terrain",
  "particles",
  "ai",
] as const;

export type DebugFlagKey = (typeof DEBUG_FLAG_KEYS)[number];

export type DebugFlags = { overlay: boolean } & Record<DebugFlagKey, boolean>;

export const DEBUG_FLAG_LABELS: Record<DebugFlagKey, string> = {
  hex: "Axial coordinates",
  ids: "Aircraft IDs",
  heading: "Heading",
  altitude: "Altitude",
  energy: "Energy",
  paths: "Planned paths",
  arcs: "All firing arcs",
  step: "Execution step",
  seed: "RNG seed",
  visual: "Presentation seed",
  front: "Front paths",
  terrain: "Terrain regions",
  particles: "Particle counts",
  ai: "AI scores",
};

const STORAGE_KEY = "aces-debug-flags";

export function emptyDebugFlags(overlay = false): DebugFlags {
  return {
    overlay,
    hex: false,
    ids: false,
    heading: false,
    altitude: false,
    energy: false,
    paths: false,
    arcs: false,
    step: false,
    seed: false,
    visual: false,
    front: false,
    terrain: false,
    particles: false,
    ai: false,
  };
}

export function parseDebugQuery(search: string): Partial<DebugFlags> {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const next: Partial<DebugFlags> = {};
  if (params.has("aiDebug")) {
    next.overlay = true;
    next.ai = true;
  }
  if (!params.has("debug")) {
    return next;
  }
  const raw = params.get("debug") ?? "1";
  next.overlay = true;
  if (raw === "" || raw === "1" || raw === "true") {
    next.seed = true;
    next.ids = true;
    next.step = true;
    return next;
  }
  for (const token of raw.split(",")) {
    const key = token.trim();
    if (isDebugFlagKey(key)) {
      next[key] = true;
    }
  }
  return next;
}

export function mergeDebugFlags(
  base: DebugFlags,
  patch: Partial<DebugFlags>,
): DebugFlags {
  return { ...base, ...patch };
}

export function loadStoredDebugFlags(): Partial<DebugFlags> {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return {};
    }
    const record = parsed as Record<string, unknown>;
    const next: Partial<DebugFlags> = {};
    if (record.overlay === true) {
      next.overlay = true;
    }
    for (const key of DEBUG_FLAG_KEYS) {
      if (record[key] === true) {
        next[key] = true;
      }
    }
    return next;
  } catch {
    return {};
  }
}

export function storeDebugFlags(flags: DebugFlags): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(flags));
  } catch {
    // Ignore quota / private-mode failures.
  }
}

export function initialDebugFlags(search = window.location.search): DebugFlags {
  return mergeDebugFlags(
    mergeDebugFlags(emptyDebugFlags(), loadStoredDebugFlags()),
    parseDebugQuery(search),
  );
}

export function isDebugFlagKey(value: string): value is DebugFlagKey {
  return DEBUG_FLAG_KEYS.some((key) => key === value);
}

export function debugAircraftLine(
  flags: DebugFlags,
  aircraft: { id: string; heading: number; altitude: number; energy: number },
  callsign: string,
  visualScale?: number,
): string {
  const parts: string[] = [callsign];
  if (flags.ids) {
    parts.push(aircraft.id);
  }
  if (flags.heading) {
    parts.push(`H${String(aircraft.heading)}`);
  }
  if (flags.altitude) {
    parts.push(`ALT ${String(aircraft.altitude)}`);
    if (visualScale !== undefined) {
      parts.push(`SCALE ${visualScale.toFixed(2)}`);
    }
  }
  if (flags.energy) {
    parts.push(`E${String(aircraft.energy)}`);
  }
  return parts.join(" ");
}

export interface DebugOverlayHandles {
  setFlags(flags: DebugFlags): void;
  setMeta(text: string): void;
  setAiText(text: string): void;
}

export function bindDebugOverlay(
  initial: DebugFlags,
  onChange: (flags: DebugFlags) => void,
): DebugOverlayHandles | undefined {
  const toggle = document.getElementById("debug-toggle-btn");
  const panel = document.getElementById("debug-panel");
  const form = document.getElementById("debug-flags");
  const meta = document.getElementById("debug-meta");
  const ai = document.getElementById("ai-debug");
  if (
    !(toggle instanceof HTMLButtonElement) ||
    panel === null ||
    !(form instanceof HTMLFormElement)
  ) {
    return undefined;
  }

  let flags = initial;
  form.replaceChildren();
  for (const key of DEBUG_FLAG_KEYS) {
    const label = document.createElement("label");
    label.className = "debug-flag";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = key;
    input.checked = flags[key];
    input.addEventListener("change", () => {
      flags = { ...flags, [key]: input.checked };
      storeDebugFlags(flags);
      onChange(flags);
    });
    const text = document.createElement("span");
    text.textContent = DEBUG_FLAG_LABELS[key];
    label.append(input, text);
    form.append(label);
  }

  const syncChrome = (): void => {
    panel.hidden = !flags.overlay;
    toggle.classList.toggle("selected", flags.overlay);
    document.body.classList.toggle("debug-open", flags.overlay);
  };

  toggle.addEventListener("click", (event) => {
    event.stopPropagation();
    flags = { ...flags, overlay: !flags.overlay };
    storeDebugFlags(flags);
    syncChrome();
    onChange(flags);
  });

  syncChrome();

  return {
    setFlags(next) {
      flags = next;
      for (const key of DEBUG_FLAG_KEYS) {
        const input = form.elements.namedItem(key);
        if (input instanceof HTMLInputElement) {
          input.checked = next[key];
        }
      }
      syncChrome();
    },
    setMeta(text) {
      if (meta !== null) {
        meta.textContent = text;
      }
    },
    setAiText(text) {
      if (ai === null) {
        return;
      }
      if (!flags.ai || text === "") {
        ai.hidden = true;
        ai.textContent = "";
        return;
      }
      ai.hidden = false;
      ai.textContent = text;
    },
  };
}

