import { describe, expect, it } from "vitest";
import { visualForTypeId } from "./aircraft-visual-registry";

describe("visualForTypeId", () => {
  it("looks up Camel and Albatros textures from the registry", () => {
    expect(visualForTypeId("sopwith-camel")).toEqual({ artId: "camel", textureKey: "aircraft-camel" });
    expect(visualForTypeId("albatros-dv")).toEqual({ artId: "albatros", textureKey: "aircraft-albatros" });
  });

  it("uses distinctive vector art for the R.E.8 two-seater", () => {
    expect(visualForTypeId("re8")).toEqual({ artId: "re8" });
  });

  it("falls back to generic vector art for unknown types", () => {
    expect(visualForTypeId("se5a")).toEqual({ artId: "generic" });
  });
});
