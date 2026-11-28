import type { GameConfig } from "./config.js";
import { formatDecimal } from "./format.js";

/** Player-facing statements of the Storage rules, built from configuration so
 * the page explains them before the player meets them. */

/** The share of stored food a Flood destroys, for the Storage choice and the
 * Weather scenarios. */
export function floodStorageRisk(
  config: Pick<GameConfig, "floodStorageLossFraction">,
): string {
  return `A Flood destroys ${formatDecimal(config.floodStorageLossFraction * 100)}% of the food in Storage.`;
}
