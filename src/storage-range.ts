import { coinRate, coins, exactTons } from "./format.js";
import { TOLERANCE } from "./tolerance.js";

export interface StorageRange {
  minTons: number; // old food that must stay
  maxTons: number; // most food the Budget left can keep
  surplusTons: number; // food available to keep before the Budget limit
  budgetLeftCoins: number; // Budget the plan left for extra Storage upkeep
  upkeepPerTon: number;
}

/** The allocation helper line: the affordable Storage range, why the Budget
 * caps it when it does, and any old food that must stay. */
export function storageRangeText(range: StorageRange): string {
  if (range.surplusTons <= TOLERANCE) return "No affordable Surplus to store";
  const parts = [storageLimit(range)];
  if (range.minTons > 0)
    parts.push(
      `${exactTons(range.minTons)} of last Year's Storage is left after feeding everyone and can't be exported, so it must stay`,
    );
  return parts.join(" · ");
}

/** The affordable range, naming the Budget left and upkeep rate when the
 * Budget rather than the Surplus sets the maximum. */
function storageLimit(range: StorageRange): string {
  const { minTons, maxTons } = range;
  const span = `${exactTons(minTons)}–${exactTons(maxTons)} affordable`;
  if (maxTons >= range.surplusTons - TOLERANCE) return span;
  const affordable =
    maxTons - minTons > TOLERANCE
      ? span
      : minTons > 0
        ? `${exactTons(minTons)} affordable`
        : "None of the Surplus is affordable";
  return `${affordable}: your plan left ${coins(range.budgetLeftCoins)} for upkeep at ${coinRate(range.upkeepPerTon, "t")}`;
}
