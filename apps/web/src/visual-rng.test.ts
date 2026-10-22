import { describe, expect, it } from "vitest";
import { createVisualRng, presentationSeed } from "./visual-rng";

describe("presentationSeed", () => {
  it("mixes the battle seed into a separate visual stream", () => {
    expect(presentationSeed(1)).not.toBe(1);
    expect(presentationSeed(1)).toBe(presentationSeed(1));
    expect(createVisualRng(presentationSeed(1)).next()).not.toBe(createVisualRng(1).next());
  });
});
