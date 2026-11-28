import type { GameConfig } from "./config.js";
import type {
  GameState,
  PendingTurn,
  PlayerPlan,
  TurnResult,
} from "./types.js";
import {
  economyRates,
  isAffordable,
  landIsFull,
  planCosts,
  reclamationPrice,
} from "./economy.js";
import { resolveTurn } from "./simulation.js";
import { TOLERANCE } from "./tolerance.js";

/** Reserve the worst-case unavoidable bill before revealing the event. A flood
 * can destroy reserves, but can never increase this minimum retained quantity. */
export function productionCosts(
  state: GameState,
  plan: PlayerPlan,
  config: GameConfig,
) {
  const retained = Math.max(
    0,
    state.storageTons - state.population * config.consumptionPerPerson,
  );
  const costs = planCosts(state, plan, retained, config);
  return {
    ...costs,
    retained,
    affordable: isAffordable(state, costs, retained, config),
  };
}

export type ProductionInput =
  | "cultivatedHectares"
  | "fertilizedHectares"
  | "preparedHectares"
  | "reclaimedHectares"
  | "settlers";

/** Most units the Budget could buy at `price` on its own, ignoring the rest of
 * the plan: the upper end of the affordable search. A free unit is capped at
 * `fallback`. */
function budgetLimit(state: GameState, price: number, fallback: number) {
  return price > 0
    ? Math.floor(Math.max(0, state.budgetCoins) / price)
    : Math.floor(fallback);
}

/** Largest whole amount (hectares, or newcomers for Settlement) for one
 * production input that keeps the plan within Budget, holding the other
 * choices fixed (reduced cultivation also limits fertilization, as in the plan
 * controls). It is capped by the land available to that input and is 0 when
 * the rest of the plan is already unaffordable. */
export function affordableAmount(
  state: GameState,
  plan: PlayerPlan,
  input: ProductionInput,
  config: GameConfig,
): number {
  const limit = Math.floor(
    input === "cultivatedHectares"
      ? state.preparedLandHectares
      : input === "fertilizedHectares"
        ? plan.cultivatedHectares
        : input === "preparedHectares"
          ? state.arableLandHectares - state.preparedLandHectares
          : input === "reclaimedHectares"
            ? landIsFull(state)
              ? // The price only rises, so the current price bounds the search.
                budgetLimit(
                  state,
                  reclamationPrice(state, config),
                  state.arableLandHectares,
                )
              : 0
            : budgetLimit(
                state,
                config.settlementCostPerPerson,
                state.population,
              ),
  );
  const fits = (hectares: number) =>
    productionCosts(
      state,
      {
        ...plan,
        [input]: hectares,
        ...(input === "cultivatedHectares" && {
          fertilizedHectares: Math.min(plan.fertilizedHectares, hectares),
        }),
      },
      config,
    ).affordable;
  if (limit <= 0 || !fits(0)) return 0;
  // Spending only grows with the amount, so search for the affordable boundary.
  let low = 0;
  let high = limit;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fits(mid)) low = mid;
    else high = mid - 1;
  }
  return low;
}

/** Where a production slider's track ends. Cultivate and Fertilize span their
 * land. Prepare ends at the affordable maximum (at least 1 ha while
 * unprepared land remains), because all unprepared land would leave the
 * affordable part only a few pixels wide; Settlement and, once the land is
 * full, Land reclamation likewise end at the affordable amount (at least 1).
 * The number input still accepts any amount and reports an overspend. */
export function sliderMaximum(
  state: GameState,
  plan: PlayerPlan,
  input: ProductionInput,
  config: GameConfig,
): number {
  if (input === "cultivatedHectares")
    return Math.floor(state.preparedLandHectares);
  if (input === "fertilizedHectares") return plan.cultivatedHectares;
  if (input === "settlers")
    return Math.max(1, affordableAmount(state, plan, input, config));
  if (input === "reclaimedHectares")
    return landIsFull(state)
      ? Math.max(1, affordableAmount(state, plan, input, config))
      : 0;
  const unprepared = Math.floor(
    state.arableLandHectares - state.preparedLandHectares,
  );
  if (unprepared <= 0) return 0;
  return Math.max(1, affordableAmount(state, plan, input, config));
}

export function beginTurn(
  state: GameState,
  plan: PlayerPlan,
  seed: number,
  config: GameConfig,
): PendingTurn {
  if (state.collapsed) throw new Error("This run has collapsed");
  if (!productionCosts(state, plan, config).affordable)
    throw new Error("Plan exceeds available budget including mandatory upkeep");
  const committedPlan = {
    ...plan,
    purchaseTechnologies: [...(plan.purchaseTechnologies ?? [])],
    storeTons: 0,
  };
  const result = resolveTurn(state, committedPlan, seed, config);
  const minStoreTons = result.state.storageTons;
  const surplus = Math.max(
    0,
    result.report.availableFoodTons - result.report.consumptionTons,
  );
  const rate = economyRates(state, config).upkeep;
  const remaining = Math.max(
    0,
    state.budgetCoins - result.report.budgetSpentCoins,
  );
  const maxStoreTons =
    rate > 0 ? Math.min(surplus, minStoreTons + remaining / rate) : surplus;
  return {
    plan: committedPlan,
    result,
    storageUpkeepPerTon: rate,
    minStoreTons,
    maxStoreTons,
  };
}

/** Allocation is pure arithmetic over the durable outcome; it never draws RNG. */
export function finishTurn(
  pending: PendingTurn,
  storeTons: number,
  _config: GameConfig,
): TurnResult {
  if (
    !Number.isFinite(storeTons) ||
    storeTons < pending.minStoreTons ||
    storeTons > pending.maxStoreTons + TOLERANCE
  )
    throw new Error("Storage allocation is outside affordable bounds");
  const { state, report } = pending.result;
  const additionalStorage = storeTons - pending.minStoreTons;
  const extraUpkeep = additionalStorage * pending.storageUpkeepPerTon;
  const lostExports = additionalStorage * report.exportPriceCoins;
  return {
    state: {
      ...state,
      storageTons: storeTons,
      budgetCoins: state.budgetCoins - extraUpkeep - lostExports,
    },
    report: {
      ...report,
      storageUpkeepCoins: report.storageUpkeepCoins + extraUpkeep,
      exportTons: Math.max(0, report.exportTons - additionalStorage),
      exportIncomeCoins: Math.max(0, report.exportIncomeCoins - lostExports),
      budgetSpentCoins: report.budgetSpentCoins + extraUpkeep,
      budgetCarryOverCoins: report.budgetCarryOverCoins - extraUpkeep,
      budgetRevenueCoins: report.budgetRevenueCoins - lostExports,
    },
  };
}
