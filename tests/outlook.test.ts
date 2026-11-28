import { describe, expect, it } from "vitest";
import { CONFIG } from "../src/config.js";
import { foodBarLayout, foodOutlook, landOutlook } from "../src/outlook.js";
import { createNewGame, resolveTurn } from "../src/simulation.js";
import type { PlayerPlan } from "../src/types.js";

const plan: PlayerPlan = {
  cultivatedHectares: 400,
  fertilizedHectares: 400,
  preparedHectares: 0,
  storeTons: 0,
};

describe("food outlook", () => {
  it("exposes the starting plan's food shortfall without changing the state", () => {
    const state = createNewGame(CONFIG);
    const original = structuredClone(state);
    const outlook = foodOutlook(
      state,
      { ...plan, fertilizedHectares: 0 },
      CONFIG,
    );
    expect(outlook.consumptionTons).toBe(1000);
    expect(outlook.ordinary.harvestTons).toBe(800);
    expect(outlook.ordinary.balanceTons).toBe(-200);
    expect(state).toEqual(original);
  });

  it("shows adverse scenarios and includes surviving food after a Flood", () => {
    const state = { ...createNewGame(CONFIG), storageTons: 2000 };
    const outlook = foodOutlook(state, plan, CONFIG);
    expect(outlook.ordinary.availableFoodTons).toBe(3600);
    expect(outlook.drought.harvestTons).toBe(800);
    expect(outlook.flood.storageTons).toBe(1500);
    expect(outlook.flood.harvestTons).toBe(960);
    expect(outlook.flood.balanceTons).toBe(1460);
  });

  it("ignores queued purchases and land preparation until the next Turn", () => {
    const state = createNewGame(CONFIG);
    const outlook = foodOutlook(
      state,
      {
        ...plan,
        preparedHectares: 100,
        purchaseTechnologies: ["irrigation", "highYieldSeeds"],
      },
      CONFIG,
    );
    expect(outlook.ordinary.harvestTons).toBe(1600);
    expect(outlook.drought.harvestTons).toBe(800);
  });

  it("matches actual food accounting under tuned rules and owned Technologies", () => {
    const config = {
      ...CONFIG,
      baseYieldPerHectare: 3,
      fertilizerYieldMultiplier: 1.75,
      highYieldSeedsYieldMultiplier: 1.3,
      irrigationDroughtLossMultiplier: 0.2,
      floodStorageLossFraction: 0.4,
    };
    const state = {
      ...createNewGame(config),
      budgetCoins: 20000,
      storageTons: 2000,
      ownedTechnologies: ["irrigation", "highYieldSeeds"] as const,
    };
    const game = { ...state, ownedTechnologies: [...state.ownedTechnologies] };
    const outlook = foodOutlook(game, plan, config);
    for (const event of ["ordinary", "drought", "flood"] as const) {
      const result = resolveTurn(game, plan, 1, {
        ...config,
        eventNothingProbability: event === "ordinary" ? 1 : 0,
        eventDroughtProbability: event === "drought" ? 1 : 0,
        eventFloodProbability: event === "flood" ? 1 : 0,
        eventPriceShockProbability: 0,
      });
      expect(outlook[event].harvestTons).toBe(result.report.harvestTons);
      expect(outlook[event].availableFoodTons).toBe(
        result.report.availableFoodTons,
      );
    }
  });
});

describe("food bar layout", () => {
  it("scales a surplus to available food with Consumption marked inside it", () => {
    const state = { ...createNewGame(CONFIG), storageTons: 400 };
    const bar = foodBarLayout(foodOutlook(state, plan, CONFIG));
    expect(bar).toEqual({
      harvestPercent: 80,
      storagePercent: 20,
      shortfallPercent: 0,
      consumptionPercent: 50,
    });
  });

  it("shades the gap up to the Consumption marker when food falls short", () => {
    const state = { ...createNewGame(CONFIG), storageTons: 100 };
    const bar = foodBarLayout(
      foodOutlook(state, { ...plan, fertilizedHectares: 0 }, CONFIG),
    );
    expect(bar).toEqual({
      harvestPercent: 80,
      storagePercent: 10,
      shortfallPercent: 10,
      consumptionPercent: 100,
    });
  });

  it("stays finite when there is no food and no Consumption", () => {
    const bar = foodBarLayout({
      consumptionTons: 0,
      ordinary: {
        harvestTons: 0,
        storageTons: 0,
        availableFoodTons: 0,
        balanceTons: 0,
      },
    });
    expect(bar).toEqual({
      harvestPercent: 0,
      storagePercent: 0,
      shortfallPercent: 0,
      consumptionPercent: 0,
    });
  });
});

describe("land outlook", () => {
  const growing = (population: number) => ({
    ...createNewGame(CONFIG),
    population,
  });

  it("states next Year's Consumption if everyone is fed, rounded as the simulation grows Population", () => {
    const state = growing(1341);
    const outlook = landOutlook(state, plan, CONFIG);
    expect(outlook.nextConsumptionTons).toBe(1408);
    const next = resolveTurn(state, plan, 1, CONFIG);
    if (next.report.famine === "none")
      expect(next.state.population * CONFIG.consumptionPerPerson).toBe(1408);
  });

  it("counts Settlement newcomers in next Year's Consumption", () => {
    const state = {
      ...createNewGame(CONFIG),
      storageTons: 500,
      budgetCoins: 30_000,
    };
    const settled = { ...plan, settlers: 120.6 };
    const outlook = landOutlook(state, settled, CONFIG);
    expect(outlook.nextConsumptionTons).toBe(1_170);
    const next = resolveTurn(state, settled, 1, CONFIG);
    if (next.report.famine === "none")
      expect(next.state.population * CONFIG.consumptionPerPerson).toBe(1_170);
  });

  it("says how many people prepared land feeds when fully fertilized", () => {
    const outlook = landOutlook(createNewGame(CONFIG), plan, CONFIG);
    expect(outlook.preparedHectares).toBe(400);
    expect(outlook.peopleFed).toBe(1600);
    expect(outlook.keepUpHectares).toBe(0);
  });

  it("counts land prepared this Year towards next Year's capacity", () => {
    const outlook = landOutlook(
      createNewGame(CONFIG),
      { ...plan, preparedHectares: 50 },
      CONFIG,
    );
    expect(outlook.preparedHectares).toBe(450);
    expect(outlook.peopleFed).toBe(1800);
  });

  it("names the preparation needed when next Year's Consumption outgrows prepared land", () => {
    // 1,950 people grow to 2,048: 400 ha grow 1,600 t, 112 ha more cover 448 t.
    const outlook = landOutlook(growing(1950), plan, CONFIG);
    expect(outlook.nextConsumptionTons).toBe(2048);
    expect(outlook.keepUpHectares).toBe(112);
  });

  it("uses owned High-yield seeds and tuned configuration", () => {
    const config = { ...CONFIG, consumptionPerPerson: 2 };
    const state = {
      ...growing(1300),
      ownedTechnologies: ["highYieldSeeds" as const],
    };
    const outlook = landOutlook(state, plan, config);
    // 400 ha × 2 t × 2 × 1.5 = 2,400 t feeds 1,200 people eating 2 t each.
    expect(outlook.peopleFed).toBe(1200);
    expect(outlook.nextConsumptionTons).toBe(2730);
    // 6 t per hectare: 330 t more needs 55 ha.
    expect(outlook.keepUpHectares).toBe(55);
  });

  it("caps the preparation needed at the unprepared land", () => {
    const outlook = landOutlook(growing(20_000), plan, CONFIG);
    expect(outlook.keepUpHectares).toBe(1600);
    expect(outlook.outgrowsLand).toBe(true);
  });

  it("names the Land reclamation needed once no unprepared land is left", () => {
    const state = { ...growing(8_000), preparedLandHectares: 2_000 };
    const outlook = landOutlook(state, plan, CONFIG);
    // 2,000 ha grow 8,000 t against 8,400 t next Year: 100 ha more at 4 t.
    expect(outlook.keepUpHectares).toBe(100);
    expect(outlook.outgrowsLand).toBe(false);
    expect(landOutlook(growing(1950), plan, CONFIG).outgrowsLand).toBe(false);
  });

  it("counts land reclaimed this Year towards next Year's capacity", () => {
    const state = { ...growing(8_000), preparedLandHectares: 2_000 };
    const outlook = landOutlook(
      state,
      { ...plan, reclaimedHectares: 40 },
      CONFIG,
    );
    expect(outlook.preparedHectares).toBe(2_040);
    expect(outlook.peopleFed).toBe(8_160);
  });
});
