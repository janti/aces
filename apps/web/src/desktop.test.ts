import { describe, expect, it } from "vitest";
import { desktopBridge } from "./desktop";

describe("desktopBridge", () => {
  it("finds the Electron bridge and ignores anything else", () => {
    const quit = (): void => undefined;
    expect(desktopBridge({ acesDesktop: { quit } })?.quit).toBe(quit);
    expect(desktopBridge({})).toBeUndefined();
    expect(desktopBridge({ acesDesktop: { quit: "no" } })).toBeUndefined();
    expect(desktopBridge(undefined)).toBeUndefined();
  });
});
