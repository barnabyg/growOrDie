import type { GameConfig } from "./config.js";
import { landIsFull, reclaimableHectares, settlerCount } from "./economy.js";
import { estimateHarvestTons } from "./simulation.js";
import { TOLERANCE } from "./tolerance.js";
import type { GameState, PlayerPlan } from "./types.js";

/** Food for one weather scenario. */
export interface FoodScenario {
  harvestTons: number;
  /** Opening Storage that survives the scenario. */
  storageTons: number;
  availableFoodTons: number;
  /** Available food minus Consumption; negative is a shortfall. */
  balanceTons: number;
}

export interface FoodOutlook {
  consumptionTons: number;
  ordinary: FoodScenario;
  drought: FoodScenario;
  flood: FoodScenario;
}

/** Possible food outcomes, not a prediction of the hidden Event. Newly bought
 * Technologies and newly prepared land cannot improve this year's production. */
export function foodOutlook(
  state: GameState,
  plan: PlayerPlan,
  config: GameConfig,
): FoodOutlook {
  const harvest = estimateHarvestTons(
    config,
    plan.cultivatedHectares,
    plan.fertilizedHectares,
    state.ownedTechnologies.includes("highYieldSeeds"),
  );
  const consumption = state.population * config.consumptionPerPerson;
  const droughtMultiplier = state.ownedTechnologies.includes("irrigation")
    ? 1 -
      (1 - config.droughtYieldMultiplier) *
        config.irrigationDroughtLossMultiplier
    : config.droughtYieldMultiplier;
  const scenario = (yieldMultiplier: number, storageLoss = 0): FoodScenario => {
    const harvestTons = harvest * yieldMultiplier;
    const storageTons = state.storageTons * (1 - storageLoss);
    return {
      harvestTons,
      storageTons,
      availableFoodTons: harvestTons + storageTons,
      balanceTons: harvestTons + storageTons - consumption,
    };
  };
  return {
    consumptionTons: consumption,
    ordinary: scenario(1),
    drought: scenario(droughtMultiplier),
    flood: scenario(
      config.floodYieldMultiplier,
      config.floodStorageLossFraction,
    ),
  };
}

/** Widths for the single food bar, as percentages of the larger of available
 * food and Consumption: Harvest, then opening Storage, then any shortfall up to
 * the Consumption marker. */
export function foodBarLayout(
  outlook: Pick<FoodOutlook, "consumptionTons" | "ordinary">,
) {
  const { harvestTons, storageTons, availableFoodTons } = outlook.ordinary;
  const scale = Math.max(1, availableFoodTons, outlook.consumptionTons);
  const percent = (tons: number) => (tons / scale) * 100;
  return {
    harvestPercent: percent(harvestTons),
    storagePercent: percent(storageTons),
    shortfallPercent: percent(
      Math.max(0, outlook.consumptionTons - availableFoodTons),
    ),
    consumptionPercent: percent(outlook.consumptionTons),
  };
}

/** What prepared land can do next Year, derived from configuration and owned
 * Technology only (never a forecast of Events): next Year's Consumption if
 * everyone is fed this Year, how many people the land prepared by then feeds
 * when fully fertilized, and the least land to prepare this Year to keep up. */
export interface LandOutlook {
  nextConsumptionTons: number;
  /** Prepared land next Year: today's plus this plan's preparation and Land
   * reclamation. */
  preparedHectares: number;
  /** People that land feeds when fully cultivated and fertilized. */
  peopleFed: number;
  /** Hectares to prepare this Year so prepared land covers next Year's
   * Consumption; 0 when it already does, capped at unprepared land. Once the
   * land is full, these are the hectares to reclaim instead. */
  keepUpHectares: number;
  /** True when unprepared land remains but even all Arable land, fully
   * fertilized, cannot grow next Year's Consumption, however much is prepared
   * this Year. Land reclamation opens only once that land is prepared. */
  outgrowsLand: boolean;
}

export function landOutlook(
  state: GameState,
  plan: PlayerPlan,
  config: GameConfig,
): LandOutlook {
  const seeds = state.ownedTechnologies.includes("highYieldSeeds");
  const tonsPerHectare = estimateHarvestTons(config, 1, 1, seeds);
  // Population grows exactly as the simulation grows it in a fed Year,
  // including any Settlement newcomers.
  const nextConsumptionTons =
    (Math.round(state.population * (1 + config.populationGrowthRate)) +
      settlerCount(plan)) *
    config.consumptionPerPerson;
  const preparedHectares =
    state.preparedLandHectares +
    plan.preparedHectares +
    reclaimableHectares(state, plan);
  const peopleFed =
    config.consumptionPerPerson > 0
      ? Math.floor(
          (preparedHectares * tonsPerHectare) / config.consumptionPerPerson,
        )
      : 0;
  const missingTons =
    nextConsumptionTons - state.preparedLandHectares * tonsPerHectare;
  // Once the land is full, Land reclamation has no upper limit, so the
  // hectares needed are not capped.
  const full = landIsFull(state);
  const available = full
    ? Number.POSITIVE_INFINITY
    : state.arableLandHectares - state.preparedLandHectares;
  const keepUpHectares =
    missingTons <= 0
      ? 0
      : tonsPerHectare > 0
        ? Math.min(
            available,
            Math.ceil(missingTons / tonsPerHectare - TOLERANCE),
          )
        : full
          ? 0
          : available;
  const outgrowsLand =
    !full &&
    nextConsumptionTons > state.arableLandHectares * tonsPerHectare + TOLERANCE;
  return {
    nextConsumptionTons,
    preparedHectares,
    peopleFed,
    keepUpHectares,
    outgrowsLand,
  };
}
