import type { GameConfig } from "./config.js";
import { exactTons, formatDecimal } from "./format.js";

/** Player-facing statements of the Storage rules, built from configuration so
 * the page explains them before the player meets them. */

/** The share of stored food a Flood destroys, for the Storage choice and the
 * Weather scenarios. */
export function floodStorageRisk(
  config: Pick<GameConfig, "floodStorageLossFraction">,
): string {
  return `A Flood destroys ${formatDecimal(config.floodStorageLossFraction * 100)}% of the food in Storage.`;
}

/** Why the Storage choice has a minimum: old Storage left over after
 * Consumption can't be exported, so it stays in Storage. */
export function oldFoodMustStay(minStoreTons: number): string {
  return `${exactTons(minStoreTons)} of last Year's Storage is left after feeding everyone and can't be exported, so it must stay`;
}
