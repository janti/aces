import { describe, expect, it } from "vitest";
import { createRng, createSequenceRng } from "./rng";

describe("createRng", () => {
  it("repeats the same sequence for the same seed", () => {
    const a = createRng(42);
    const b = createRng(42);
    expect([a.next(), a.next(), a.nextInt(10)]).toEqual([b.next(), b.next(), b.nextInt(10)]);
  });

  it("replays a fixed sequence without Math.random", () => {
    const rng = createSequenceRng([0.1, 0.9]);
    expect(rng.next()).toBe(0.1);
    expect(rng.next()).toBe(0.9);
    expect(rng.nextInt(4)).toBe(3);
  });
});
