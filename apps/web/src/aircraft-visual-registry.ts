import { artIdForType, type AircraftArtId } from "./aircraft-art";

export interface AircraftVisual {
  readonly artId: AircraftArtId;
  readonly textureKey?: string;
  /** Map label letter: C1, S1, A1, D1. */
  readonly callsign?: string;
}

/** Presentation registry. Add future types here; combat never branches on these ids. */
const VISUAL_BY_TYPE: Readonly<Record<string, AircraftVisual>> = {
  "sopwith-camel": { artId: "camel", textureKey: "aircraft-camel", callsign: "C" },
  "albatros-dv": { artId: "albatros", textureKey: "aircraft-albatros", callsign: "A" },
  "spad-xiii": { artId: "generic", textureKey: "aircraft-spad", callsign: "S" },
  "fokker-dr1": { artId: "generic", textureKey: "aircraft-dr1", callsign: "D" },
  /** Vector art only for Checkpoint 3 — distinctive two-seater silhouette. */
  re8: { artId: "re8" },
};

export const AIRCRAFT_TEXTURE_MANIFEST: readonly { key: string; url: string }[] = [
  { key: "aircraft-camel", url: "assets/aircraft/camel-top.png" },
  { key: "aircraft-albatros", url: "assets/aircraft/albatros-top.png" },
  { key: "aircraft-spad", url: "assets/aircraft/spad-top.png" },
  { key: "aircraft-dr1", url: "assets/aircraft/fokker-dr1-top.png" },
];

export function visualForTypeId(typeId: string): AircraftVisual {
  return VISUAL_BY_TYPE[typeId] ?? { artId: artIdForType(typeId) };
}

/** Public URL of a type's top-down sprite, for HTML menus; undefined for vector-only types. */
export function textureUrlForType(typeId: string): string | undefined {
  const key = visualForTypeId(typeId).textureKey;
  return AIRCRAFT_TEXTURE_MANIFEST.find((item) => item.key === key)?.url;
}
