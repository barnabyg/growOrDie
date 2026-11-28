import { coinRate, coins, exactTons, tons } from "./format.js";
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

export interface FixedStorage {
  storableTons: number; // new food in the Surplus, beyond old food that must stay
  keptTons: number; // the only Storage amount allowed (old food that must stay)
  exportTons: number;
  exportIncomeCoins: number;
  nextBudgetCoins: number;
}

/** The whole allocation when there is nothing to choose (the minimum and
 * maximum Storage are equal): one sentence in place of the Storage controls. */
export function fixedStorageText(fixed: FixedStorage): string {
  // A Surplus made only of old food that must stay has no new food to store;
  // saying "No Surplus" would contradict the Surplus in the stat row.
  const reason =
    fixed.storableTons > TOLERANCE
      ? "None of the Surplus is affordable to keep this Year."
      : fixed.keptTons > TOLERANCE
        ? "No new food to store this Year."
        : "No Surplus to store this Year.";
  const outcomes = [
    ...(fixed.keptTons > TOLERANCE
      ? [`${exactTons(fixed.keptTons)} of old food stays in Storage`]
      : []),
    ...(fixed.exportTons > TOLERANCE
      ? [
          `${tons(fixed.exportTons)} is exported for ${coins(fixed.exportIncomeCoins)}`,
        ]
      : []),
    `next-Year Budget ${coins(fixed.nextBudgetCoins)}`,
  ].join("; ");
  return `${reason} ${outcomes.charAt(0).toUpperCase()}${outcomes.slice(1)}.`;
}
