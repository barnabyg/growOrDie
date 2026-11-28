import { describe, expect, it } from "vitest";
import { CONFIG } from "../src/config.js";
import { floodStorageRisk, oldFoodMustStay } from "../src/storage-text.js";

describe("Storage rules text", () => {
  it("states the flood loss to Storage from the default configuration", () => {
    expect(floodStorageRisk(CONFIG)).toBe(
      "A Flood destroys 25% of the food in Storage.",
    );
  });

  it("follows a tuned flood loss, keeping meaningful decimals", () => {
    expect(
      floodStorageRisk({ ...CONFIG, floodStorageLossFraction: 0.125 }),
    ).toBe("A Flood destroys 12.5% of the food in Storage.");
    expect(
      floodStorageRisk({ ...CONFIG, floodStorageLossFraction: 0.15 }),
    ).toBe("A Flood destroys 15% of the food in Storage.");
  });

  it("explains where the Storage minimum comes from", () => {
    expect(oldFoodMustStay(115)).toBe(
      "115 t of last Year's Storage is left after feeding everyone and can't be exported, so it must stay",
    );
    expect(oldFoodMustStay(512.5)).toBe(
      "512.5 t of last Year's Storage is left after feeding everyone and can't be exported, so it must stay",
    );
  });
});
