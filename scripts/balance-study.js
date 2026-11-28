import { CONFIG } from "../dist/config.js";
import { createNewGame } from "../dist/simulation.js";
import { estimateHarvestTons } from "../dist/simulation.js";
import { landIsFull } from "../dist/economy.js";
import {
  affordableAmount,
  beginTurn,
  finishTurn,
  productionCosts,
} from "../dist/turn.js";

// Tuning experiments may override configuration values without editing the
// source, e.g. BALANCE_OVERRIDES='{"settlementCostPerPerson":30}'.
Object.assign(CONFIG, JSON.parse(process.env.BALANCE_OVERRIDES ?? "{}"));

const HORIZON = 40;
const RUN_SEEDS = [0, 3, 4, 29, 43, 100, 250, 999, 2026, 12345];

const policies = {
  reserve: {
    description:
      "Fully fertilize, buy defensive/yield technology, expand 25 ha/year, and retain up to one year's population in Storage.",
    fertilizer: "all",
    prepTarget: 25,
    storageYears: 1,
    technologyOrder: [
      "irrigation",
      "granary",
      "highYieldSeeds",
      "fertilizerWorks",
      "landSurvey",
      "tradeRoutes",
    ],
    priority: "technology",
    settleMargin: 0.9,
    reserveYears: 1,
  },
  reserveNoStorage: {
    description:
      "Use the reserve policy's inputs and Technology order, but export every optional ton to isolate Storage value.",
    fertilizer: "all",
    prepTarget: 25,
    storageYears: 0,
    technologyOrder: [
      "irrigation",
      "granary",
      "highYieldSeeds",
      "fertilizerWorks",
      "landSurvey",
      "tradeRoutes",
    ],
    priority: "technology",
    settleMargin: 0.9,
    reserveYears: 1,
  },
  growth: {
    description:
      "Fully fertilize, expand up to 100 ha/year before investing, buy growth technology, and export every optional ton.",
    fertilizer: "all",
    prepTarget: 100,
    storageYears: 0,
    technologyOrder: [
      "landSurvey",
      "highYieldSeeds",
      "fertilizerWorks",
      "irrigation",
      "tradeRoutes",
      "granary",
    ],
    priority: "land",
    settleMargin: 1.0,
    reserveYears: 0.5,
  },
  export: {
    description:
      "Fully fertilize, buy yield/trade technology before moderate expansion, and export every optional ton.",
    fertilizer: "all",
    prepTarget: 50,
    storageYears: 0,
    technologyOrder: [
      "highYieldSeeds",
      "fertilizerWorks",
      "tradeRoutes",
      "landSurvey",
      "irrigation",
      "granary",
    ],
    priority: "technology",
    settleMargin: 1.0,
    reserveYears: 1,
  },
  lean: {
    description:
      "Fertilize only enough for 5% growth in an ordinary year, expand 50 ha/year, prefer enabling technology, and retain a quarter-year reserve.",
    fertilizer: "minimum",
    prepTarget: 50,
    storageYears: 0.25,
    technologyOrder: [
      "landSurvey",
      "highYieldSeeds",
      "fertilizerWorks",
      "irrigation",
      "granary",
      "tradeRoutes",
    ],
    priority: "land",
    settleMargin: 0.8,
    reserveYears: 0.25,
  },
  growthNoSettlement: {
    description:
      "Use the growth policy but never fund Settlement or Land reclamation, as a counterfactual for holding cash.",
    fertilizer: "all",
    prepTarget: 100,
    storageYears: 0,
    technologyOrder: [
      "landSurvey",
      "highYieldSeeds",
      "fertilizerWorks",
      "irrigation",
      "tradeRoutes",
      "granary",
    ],
    priority: "land",
  },
  growthReclaimOnly: {
    description:
      "Use the growth policy, never fund Settlement, but spend spare cash on Land reclamation once the land is full, as a counterfactual for reclaiming land to export.",
    fertilizer: "all",
    prepTarget: 100,
    storageYears: 0,
    technologyOrder: [
      "landSurvey",
      "highYieldSeeds",
      "fertilizerWorks",
      "irrigation",
      "tradeRoutes",
      "granary",
    ],
    priority: "land",
    reclaimOnly: true,
    reserveYears: 0.5,
  },
  noTechnology: {
    description:
      "Fully fertilize, expand up to 50 ha/year, buy no Technology, and export every optional ton.",
    fertilizer: "all",
    prepTarget: 50,
    storageYears: 0,
    technologyOrder: [],
    priority: "land",
    settleMargin: 1.0,
    reserveYears: 0.5,
  },
};

function isAffordable(state, plan) {
  return productionCosts(state, plan, CONFIG).affordable;
}

function basePlan(state, policy) {
  const cultivatedHectares = state.preparedLandHectares;
  const highYieldMultiplier = state.ownedTechnologies.includes("highYieldSeeds")
    ? CONFIG.highYieldSeedsYieldMultiplier
    : 1;
  const ordinaryUnfertilizedYield =
    cultivatedHectares * CONFIG.baseYieldPerHectare * highYieldMultiplier;
  const yieldAddedPerFertilizedHectare =
    CONFIG.baseYieldPerHectare *
    (CONFIG.fertilizerYieldMultiplier - 1) *
    highYieldMultiplier;
  const targetYield = state.population * (1 + CONFIG.populationGrowthRate);
  const minimumFertilizer = Math.max(
    0,
    Math.ceil(
      (targetYield - ordinaryUnfertilizedYield) /
        yieldAddedPerFertilizedHectare,
    ),
  );
  return {
    cultivatedHectares,
    fertilizedHectares:
      policy.fertilizer === "all"
        ? cultivatedHectares
        : Math.min(cultivatedHectares, minimumFertilizer),
    preparedHectares: 0,
    storeTons: 0,
    purchaseTechnologies: [],
  };
}

function nextTechnology(state, policy) {
  return policy.technologyOrder.find(
    (technology) => !state.ownedTechnologies.includes(technology),
  );
}

function maximizePreparation(state, plan, target) {
  const available = state.arableLandHectares - state.preparedLandHectares;
  for (let hectares = Math.min(target, available); hectares >= 0; hectares--) {
    const candidate = { ...plan, preparedHectares: hectares };
    if (isAffordable(state, candidate)) return candidate;
  }
  return plan;
}

function choosePlan(state, policy) {
  let plan = basePlan(state, policy);
  if (!isAffordable(state, plan)) {
    while (plan.fertilizedHectares > 0 && !isAffordable(state, plan)) {
      plan.fertilizedHectares--;
    }
  }

  const technology = nextTechnology(state, policy);
  if (policy.priority === "land") {
    plan = maximizePreparation(state, plan, policy.prepTarget);
  }
  if (technology) {
    const candidate = { ...plan, purchaseTechnologies: [technology] };
    if (isAffordable(state, candidate)) plan = candidate;
  }
  if (policy.priority === "technology") {
    plan = maximizePreparation(state, plan, policy.prepTarget);
  }
  return reclaim(state, settle(state, plan, policy), policy);
}

/** The spare cash left after the policy's reserve and this plan. */
function spareCoins(state, plan, policy) {
  const costs = productionCosts(state, plan, CONFIG);
  const grown = Math.round(
    state.population * (1 + CONFIG.populationGrowthRate),
  );
  const reserve =
    costs.total * policy.reserveYears +
    grown * policy.storageYears * CONFIG.storageUpkeepPerTonPerYear;
  return Math.max(0, state.budgetCoins - costs.total - reserve);
}

/** Land reclamation: once all Arable land is prepared, spend whatever spare
 * cash Settlement left on reclaimed land, which next Year's Settlement then
 * fills. Policies that never settle never reclaim, except the reclaim-only
 * counterfactual. */
function reclaim(state, plan, policy) {
  if (
    (policy.settleMargin === undefined && !policy.reclaimOnly) ||
    !landIsFull(state)
  )
    return plan;
  const spare = spareCoins(state, plan, policy);
  // Largest hectares whose rising cost fits both the spare cash and the
  // Budget; the cost grows with the hectares, so bisect.
  let low = 0;
  let high = affordableAmount(state, plan, "reclaimedHectares", CONFIG);
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const cost = productionCosts(
      state,
      { ...plan, reclaimedHectares: mid },
      CONFIG,
    ).reclamation;
    if (cost <= spare) low = mid;
    else high = mid - 1;
  }
  const reclaimedHectares = low;
  return reclaimedHectares > 0 ? { ...plan, reclaimedHectares } : plan;
}

/** Settlement: after the rest of the plan, spend spare cash on newcomers, but
 * only as many as next Year's ordinary fully fertilized Harvest on the land
 * prepared by then can feed (times the policy's food margin), and keep a cash
 * reserve of `reserveYears` times this Year's spending plus the upkeep on the
 * policy's Storage target. */
function settle(state, plan, policy) {
  if (policy.settleMargin === undefined) return plan;
  const seeds =
    state.ownedTechnologies.includes("highYieldSeeds") ||
    plan.purchaseTechnologies.includes("highYieldSeeds");
  const capacityTons = estimateHarvestTons(
    CONFIG,
    state.preparedLandHectares + plan.preparedHectares,
    state.preparedLandHectares + plan.preparedHectares,
    seeds,
  );
  const grown = Math.round(
    state.population * (1 + CONFIG.populationGrowthRate),
  );
  const room = Math.max(
    0,
    Math.floor(
      (capacityTons * policy.settleMargin) / CONFIG.consumptionPerPerson -
        grown,
    ),
  );
  const spare = spareCoins(state, plan, policy);
  let settlers = Math.min(
    room,
    CONFIG.settlementCostPerPerson > 0
      ? Math.floor(spare / CONFIG.settlementCostPerPerson)
      : room,
  );
  while (settlers > 0 && !isAffordable(state, { ...plan, settlers }))
    settlers--;
  return settlers > 0 ? { ...plan, settlers } : plan;
}

function run(seed, name, policy) {
  let state = createNewGame(CONFIG);
  let storageUpkeepCoins = 0;
  let settlementCoins = 0;
  let civicUpkeepCoins = 0;
  let settlersArrived = 0;
  let reclaimedHectares = 0;
  let finalCarryOverCoins = 0;
  let landFullYear = null;
  let reclamationCoins = 0;
  let famineYearsAfterTen = 0;
  let eventCount = 0;
  let absorbedEventCount = 0;
  let recoveredEventCount = 0;
  const recoveryChecks = [];
  const milestoneYears = [];
  const technologyYears = {};
  const opening = [];

  while (!state.collapsed && state.year <= HORIZON) {
    const plan = choosePlan(state, policy);
    const pending = beginTurn(state, plan, (seed + state.year) >>> 0, CONFIG);
    const targetStorage = pending.result.state.population * policy.storageYears;
    const storage = Math.max(
      pending.minStoreTons,
      Math.min(pending.maxStoreTons, targetStorage),
    );
    const { state: next, report } = finishTurn(pending, storage, CONFIG);

    if (state.year <= 3) {
      opening.push({
        year: state.year,
        cultivate: plan.cultivatedHectares,
        fertilize: plan.fertilizedHectares,
        prepare: plan.preparedHectares,
        technology: plan.purchaseTechnologies[0] ?? "none",
        store: Math.round(storage),
        settle: plan.settlers ?? 0,
      });
    }
    for (const technology of report.technologiesPurchased) {
      technologyYears[technology] = state.year;
    }
    if (report.milestoneLevel !== null) milestoneYears.push(state.year);
    storageUpkeepCoins += report.storageUpkeepCoins;
    settlementCoins += report.settlementCostCoins ?? 0;
    civicUpkeepCoins += report.civicUpkeepCoins ?? 0;
    settlersArrived += report.settlersArrived ?? 0;
    reclaimedHectares += report.reclaimedHectares ?? 0;
    finalCarryOverCoins = report.budgetCarryOverCoins;
    if (
      landFullYear === null &&
      state.preparedLandHectares >= state.arableLandHectares
    )
      landFullYear = state.year;
    reclamationCoins += report.reclamationCostCoins ?? 0;
    if (state.year > 10 && report.famine !== "none") famineYearsAfterTen++;
    for (const check of recoveryChecks) {
      if (
        !check.recovered &&
        state.year <= check.deadline &&
        next.population >= check.populationBefore
      ) {
        check.recovered = true;
        recoveredEventCount++;
      }
    }
    if (report.event === "drought" || report.event === "flood") {
      eventCount++;
      if (report.populationEnd >= report.populationStart) {
        absorbedEventCount++;
      } else {
        recoveryChecks.push({
          deadline: state.year + 5,
          populationBefore: report.populationStart,
          recovered: false,
        });
      }
    }
    state = next;
  }

  return {
    policy: name,
    seed,
    survivedYears: Math.min(HORIZON, state.year - 1),
    collapsed: state.collapsed,
    failureCause: state.collapseCause ?? "horizon",
    peakPopulation: state.highestPopulation,
    finalPopulation: state.population,
    finalBudgetCoins: Math.round(state.budgetCoins),
    finalCarryOverCoins: Math.round(finalCarryOverCoins),
    landFullYear,
    finalStorageTons: Math.round(state.storageTons),
    firstMilestoneYear: milestoneYears[0] ?? null,
    milestoneYears,
    settlersArrived,
    settlementCoins: Math.round(settlementCoins),
    reclaimedHectares,
    reclamationCoins: Math.round(reclamationCoins),
    civicUpkeepCoins: Math.round(civicUpkeepCoins),
    famineYearsAfterTen,
    badEvents: eventCount,
    badEventsAbsorbed: absorbedEventCount,
    recoveredWithinFiveYears: recoveredEventCount,
    storageUpkeepCoins: Math.round(storageUpkeepCoins),
    technologyYears,
    opening,
  };
}

const results = [];
for (const [name, policy] of Object.entries(policies)) {
  for (const seed of RUN_SEEDS) results.push(run(seed, name, policy));
}

const summary = Object.keys(policies).map((policy) => {
  const runs = results.filter((result) => result.policy === policy);
  return {
    policy,
    description: policies[policy].description,
    survivedHorizon: runs.filter((run) => !run.collapsed).length,
    medianSurvivalYears: runs
      .map((run) => run.survivedYears)
      .sort((left, right) => left - right)[Math.floor(runs.length / 2)],
    meanPeakPopulation: Math.round(
      runs.reduce((sum, run) => sum + run.peakPopulation, 0) / runs.length,
    ),
    meanFinalBudgetCoins: Math.round(
      runs.reduce((sum, run) => sum + run.finalBudgetCoins, 0) / runs.length,
    ),
    milestoneRuns: runs.filter((run) => run.firstMilestoneYear !== null).length,
    meanFirstMilestoneYear:
      Math.round(
        (runs
          .filter((run) => run.firstMilestoneYear !== null)
          .reduce((sum, run) => sum + run.firstMilestoneYear, 0) /
          Math.max(
            1,
            runs.filter((run) => run.firstMilestoneYear !== null).length,
          )) *
          10,
      ) / 10,
    badEventOutcomes: `${runs.reduce((sum, run) => sum + run.badEventsAbsorbed, 0)} absorbed + ${runs.reduce((sum, run) => sum + run.recoveredWithinFiveYears, 0)} recovered within five years / ${runs.reduce((sum, run) => sum + run.badEvents, 0)} total`,
    maxFinalBudgetCoins: Math.max(...runs.map((run) => run.finalBudgetCoins)),
    meanFinalCarryOverCoins: Math.round(
      runs.reduce((sum, run) => sum + run.finalCarryOverCoins, 0) / runs.length,
    ),
    maxFinalCarryOverCoins: Math.max(
      ...runs.map((run) => run.finalCarryOverCoins),
    ),
    landFullRuns: runs.filter((run) => run.landFullYear !== null).length,
    meanSettlersArrived: Math.round(
      runs.reduce((sum, run) => sum + run.settlersArrived, 0) / runs.length,
    ),
    meanReclaimedHectares: Math.round(
      runs.reduce((sum, run) => sum + run.reclaimedHectares, 0) / runs.length,
    ),
    meanCivicUpkeepCoins: Math.round(
      runs.reduce((sum, run) => sum + run.civicUpkeepCoins, 0) / runs.length,
    ),
    famineYearsAfterTen: runs.reduce(
      (sum, run) => sum + run.famineYearsAfterTen,
      0,
    ),
    meanStorageUpkeepCoins: Math.round(
      runs.reduce((sum, run) => sum + run.storageUpkeepCoins, 0) / runs.length,
    ),
  };
});

console.log(
  JSON.stringify(
    {
      horizon: HORIZON,
      seeds: RUN_SEEDS,
      summary,
      results,
    },
    null,
    2,
  ),
);
