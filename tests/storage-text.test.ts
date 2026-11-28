import { describe, expect, it } from "vitest";
import { CONFIG } from "../src/config.js";
import { floodStorageRisk } from "../src/storage-text.js";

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
});
