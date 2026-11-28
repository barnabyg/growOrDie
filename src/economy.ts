import type { GameConfig } from "./config.js";
import type { GameState, PlayerPlan } from "./types.js";
import { TOLERANCE } from "./tolerance.js";

/** Rates depend only on technologies owned before this year's purchases. */
export function economyRates(state: GameState, config: GameConfig) {
  const owned = new Set(state.ownedTechnologies);
  return {
    fertilizer:
      config.fertilizerCostPerHectare *
      (owned.has("fertilizerWorks") ? config.fertilizerWorksCostMultiplier : 1),
    preparation:
      config.landPrepCostPerHectare *
      (owned.has("landSurvey") ? config.landSurveyCostMultiplier : 1),
    upkeep:
      config.storageUpkeepPerTonPerYear *
      (owned.has("granary") ? config.granaryUpkeepMultiplier : 1),
    trade: owned.has("tradeRoutes") ? config.tradeRoutesPriceMultiplier : 1,
  };
}

export function planCosts(
  state: GameState,
  plan: PlayerPlan,
  storageTons: number,
  config: GameConfig,
) {
  const rates = economyRates(state, config);
  const purchased = [
    ...new Set(
      (plan.purchaseTechnologies ?? []).filter(
        (id) => !state.ownedTechnologies.includes(id),
      ),
    ),
  ];
  const seeds = plan.cultivatedHectares * config.seedCostPerHectare;
  const fertilizer = plan.fertilizedHectares * rates.fertilizer;
  const preparation = plan.preparedHectares * rates.preparation;
  const technologies = purchased.reduce(
    (sum, id) => sum + config.technologyCosts[id],
    0,
  );
  const upkeep = storageTons * rates.upkeep;
  const settlement = settlerCount(plan) * config.settlementCostPerPerson;
  const civic = civicUpkeep(state, config);
  const production =
    seeds + fertilizer + preparation + technologies + settlement;
  return {
    seeds,
    fertilizer,
    preparation,
    technologies,
    settlement,
    civic,
    upkeep,
    production,
    total: production + civic + upkeep,
  };
}

/** Whole newcomers a plan funds; fractions are floored and negatives ignored. */
export function settlerCount(plan: Pick<PlayerPlan, "settlers">): number {
  const settlers = plan.settlers ?? 0;
  return Number.isFinite(settlers) ? Math.max(0, Math.floor(settlers)) : 0;
}

/** This Turn's mandatory Civic upkeep: only people above the founding
 * population are charged, so the opening is unaffected. */
export function civicUpkeep(
  state: Pick<GameState, "population">,
  config: GameConfig,
): number {
  return (
    Math.max(0, state.population - config.startingPopulation) *
    config.civicUpkeepPerPerson
  );
}

/** Old saves may have debt; Civic upkeep and upkeep on retained food are
 * unavoidable. Zero discretionary spending remains playable; only that
 * mandatory bill may increase existing debt. */
export function isAffordable(
  state: GameState,
  costs: ReturnType<typeof planCosts>,
  mandatoryStorageTons: number,
  config: GameConfig,
): boolean {
  const mandatoryUpkeep =
    mandatoryStorageTons * economyRates(state, config).upkeep +
    civicUpkeep(state, config);
  return (
    costs.total <= Math.max(state.budgetCoins, mandatoryUpkeep) + TOLERANCE &&
    costs.production <=
      Math.max(0, state.budgetCoins - mandatoryUpkeep) + TOLERANCE
  );
}
