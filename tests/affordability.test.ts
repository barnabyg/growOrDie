import { describe, expect, it } from "vitest";
import { CONFIG } from "../src/config.js";
import { createNewGame, resolveTurn } from "../src/simulation.js";
import { isAffordable, planCosts } from "../src/economy.js";
import {
  affordableAmount,
  productionCosts,
  sliderMaximum,
} from "../src/turn.js";
import type { PlayerPlan } from "../src/types.js";
const calm = {
  ...CONFIG,
  eventNothingProbability: 1,
  eventDroughtProbability: 0,
  eventFloodProbability: 0,
  eventPriceShockProbability: 0,
};
it("blocks the 4600-coin commitment against 4000 including upkeep", () => {
  const state = createNewGame(CONFIG);
  const plan = {
    cultivatedHectares: 400,
    fertilizedHectares: 400,
    preparedHectares: 0,
    storeTons: 600,
    purchaseTechnologies: ["irrigation" as const],
  };
  const costs = planCosts(state, plan, 600, CONFIG);
  expect(costs.total).toBe(4600);
  expect(isAffordable(state, costs, 0, CONFIG)).toBe(false);
  expect(() => resolveTurn(state, plan, 1, calm)).toThrow("budget");
});
it("permits mandatory retained food and zero spending to recover legacy debt", () => {
  const state = {
    ...createNewGame(CONFIG),
    budgetCoins: -600,
    storageTons: 2000,
  };
  const result = resolveTurn(
    state,
    {
      cultivatedHectares: 0,
      fertilizedHectares: 0,
      preparedHectares: 0,
      storeTons: 1000,
    },
    1,
    calm,
  );
  expect(result.state.storageTons).toBe(1000);
  expect(result.report.budgetSpentCoins).toBe(1000);
  expect(result.state.budgetCoins).toBeGreaterThan(state.budgetCoins);
});
describe("affordable hectares for one production input", () => {
  const year1 = createNewGame(CONFIG);
  const suggested: PlayerPlan = {
    cultivatedHectares: 400,
    fertilizedHectares: 400,
    preparedHectares: 0,
    storeTons: 0,
  };
  const empty = { ...suggested, cultivatedHectares: 0, fertilizedHectares: 0 };
  it("keeps the other choices and fits the remaining Budget", () => {
    expect(affordableAmount(year1, suggested, "preparedHectares", CONFIG)).toBe(
      33,
    );
    expect(
      affordableAmount(year1, suggested, "cultivatedHectares", CONFIG),
    ).toBe(400);
    expect(
      affordableAmount(year1, suggested, "fertilizedHectares", CONFIG),
    ).toBe(400);
  });
  it("returns zero when the rest of the plan already exceeds the Budget", () => {
    const plan = { ...suggested, preparedHectares: 100 };
    expect(affordableAmount(year1, plan, "cultivatedHectares", CONFIG)).toBe(0);
    expect(affordableAmount(year1, plan, "fertilizedHectares", CONFIG)).toBe(0);
    expect(affordableAmount(year1, plan, "preparedHectares", CONFIG)).toBe(33);
  });
  it("lets fertilization fall with reduced cultivation", () => {
    const plan = { ...suggested, preparedHectares: 60 };
    expect(affordableAmount(year1, plan, "cultivatedHectares", CONFIG)).toBe(
      80,
    );
    const at = { ...plan, cultivatedHectares: 80, fertilizedHectares: 80 };
    const over = { ...plan, cultivatedHectares: 81, fertilizedHectares: 81 };
    expect(productionCosts(year1, at, CONFIG).affordable).toBe(true);
    expect(productionCosts(year1, over, CONFIG).affordable).toBe(false);
  });
  it("is limited by available land", () => {
    const rich = { ...year1, budgetCoins: 1_000_000 };
    const plan = { ...suggested, cultivatedHectares: 250 };
    expect(affordableAmount(rich, plan, "cultivatedHectares", CONFIG)).toBe(
      400,
    );
    expect(affordableAmount(rich, plan, "fertilizedHectares", CONFIG)).toBe(
      250,
    );
    expect(affordableAmount(rich, plan, "preparedHectares", CONFIG)).toBe(1600);
  });
  it("reserves mandatory upkeep and includes Technology purchases and discounts", () => {
    const stocked = { ...year1, storageTons: 2000 };
    expect(affordableAmount(stocked, empty, "preparedHectares", CONFIG)).toBe(
      50,
    );
    const buying = { ...empty, purchaseTechnologies: ["irrigation" as const] };
    expect(affordableAmount(year1, buying, "preparedHectares", CONFIG)).toBe(
      33,
    );
    const surveyed = { ...year1, ownedTechnologies: ["landSurvey" as const] };
    expect(affordableAmount(surveyed, empty, "preparedHectares", CONFIG)).toBe(
      133,
    );
  });
  it("matches the Resolve gate exactly at the boundary", () => {
    for (const budgetCoins of [1234, 2500, 3999]) {
      const state = { ...year1, budgetCoins };
      const max = affordableAmount(state, empty, "preparedHectares", CONFIG);
      const at = { ...empty, preparedHectares: max };
      const over = { ...empty, preparedHectares: max + 1 };
      expect(productionCosts(state, at, CONFIG).affordable).toBe(true);
      expect(productionCosts(state, over, CONFIG).affordable).toBe(false);
    }
  });
});

describe("production slider range", () => {
  const opening: PlayerPlan = {
    cultivatedHectares: 400,
    fertilizedHectares: 400,
    preparedHectares: 0,
    storeTons: 0,
  };

  it("ends the Prepare slider at the affordable maximum, not all unprepared land", () => {
    const state = createNewGame(CONFIG);
    // 2,000 coins left at 60 coins/ha: 33 ha, not 1,600 ha.
    expect(sliderMaximum(state, opening, "preparedHectares", CONFIG)).toBe(33);
  });

  it("keeps at least 1 ha of Prepare track while unprepared land remains", () => {
    const state = { ...createNewGame(CONFIG), budgetCoins: 2_000 };
    expect(affordableAmount(state, opening, "preparedHectares", CONFIG)).toBe(
      0,
    );
    expect(sliderMaximum(state, opening, "preparedHectares", CONFIG)).toBe(1);
    const full = { ...state, preparedLandHectares: 2_000 };
    expect(sliderMaximum(full, opening, "preparedHectares", CONFIG)).toBe(0);
  });

  it("never runs past unprepared land", () => {
    const state = {
      ...createNewGame(CONFIG),
      budgetCoins: 1_000_000,
      preparedLandHectares: 1_990,
    };
    expect(sliderMaximum(state, opening, "preparedHectares", CONFIG)).toBe(10);
  });

  it("leaves Cultivate and Fertilize spanning their land", () => {
    const state = { ...createNewGame(CONFIG), budgetCoins: 500 };
    expect(sliderMaximum(state, opening, "cultivatedHectares", CONFIG)).toBe(
      400,
    );
    expect(sliderMaximum(state, opening, "fertilizedHectares", CONFIG)).toBe(
      400,
    );
  });

  it("ends the Settlement slider at the newcomers the rest of the plan leaves affordable", () => {
    // 20,000 - 800 seeds - 1,200 fertilizer - 600 Civic upkeep = 17,400 coins.
    const state = {
      ...createNewGame(CONFIG),
      population: 1_200,
      budgetCoins: 20_000,
    };
    const plan = { ...opening, fertilizedHectares: 400 };
    const config = {
      ...CONFIG,
      civicUpkeepPerPerson: 3,
      settlementCostPerPerson: 200,
    };
    expect(affordableAmount(state, plan, "settlers", config)).toBe(87);
    expect(sliderMaximum(state, plan, "settlers", config)).toBe(87);
    const broke = { ...state, budgetCoins: 2_600 };
    expect(affordableAmount(broke, plan, "settlers", config)).toBe(0);
    expect(sliderMaximum(broke, plan, "settlers", config)).toBe(1);
  });

  it("ends the Land reclamation slider at the affordable hectares once the land is full", () => {
    // 20,000 - 800 seeds - 1,200 fertilizer = 18,000 coins. Each hectare is a
    // coin dearer than the last: 92 ha cost 17,986 coins, 93 ha 18,228.
    const full = {
      ...createNewGame(CONFIG),
      arableLandHectares: 400,
      budgetCoins: 20_000,
    };
    const plan = { ...opening, fertilizedHectares: 400 };
    const config = {
      ...CONFIG,
      landReclamationCostPerHectare: 150,
      landReclamationCostIncreasePerHectare: 1,
    };
    expect(affordableAmount(full, plan, "reclaimedHectares", config)).toBe(92);
    expect(sliderMaximum(full, plan, "reclaimedHectares", config)).toBe(92);
    const open = { ...full, arableLandHectares: 2_000 };
    expect(affordableAmount(open, plan, "reclaimedHectares", config)).toBe(0);
    expect(sliderMaximum(open, plan, "reclaimedHectares", config)).toBe(0);
  });
});
