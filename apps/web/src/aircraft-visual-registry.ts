import { artIdForType, type AircraftArtId } from "./aircraft-art";

export interface AircraftVisual {
  readonly artId: AircraftArtId;
  readonly textureKey?: string;
}

/** Presentation registry. Add future types here; combat never branches on these ids. */
const VISUAL_BY_TYPE: Readonly<Record<string, AircraftVisual>> = {
  "sopwith-camel": { artId: "camel", textureKey: "aircraft-camel" },
  "albatros-dv": { artId: "albatros", textureKey: "aircraft-albatros" },
  /** Vector art only for Checkpoint 3 — distinctive two-seater silhouette. */
  re8: { artId: "re8" },
};

export const AIRCRAFT_TEXTURE_MANIFEST: readonly { key: string; url: string }[] = [
  { key: "aircraft-camel", url: "assets/aircraft/camel-top.png" },
  { key: "aircraft-albatros", url: "assets/aircraft/albatros-top.png" },
];

export function visualForTypeId(typeId: string): AircraftVisual {
  return VISUAL_BY_TYPE[typeId] ?? { artId: artIdForType(typeId) };
}
