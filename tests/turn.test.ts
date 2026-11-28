import { expect, it } from "vitest";
import { CONFIG } from "../src/config.js";
import { createNewGame } from "../src/simulation.js";
import { newSave, parseSave } from "../src/persistence.js";
import { TOLERANCE } from "../src/tolerance.js";
import { beginTurn, finishTurn } from "../src/turn.js";
const plan = {
  cultivatedHectares: 400,
  fertilizedHectares: 400,
  preparedHectares: 0,
  storeTons: 0,
};
const calm = {
  ...CONFIG,
  eventNothingProbability: 1,
  eventDroughtProbability: 0,
  eventFloodProbability: 0,
  eventPriceShockProbability: 0,
};
it("reveals one durable harvest then allocates without rerolling or mutating", () => {
  const state = createNewGame(CONFIG);
  const pending = beginTurn(state, plan, 0, calm);
  expect(state.year).toBe(1);
  expect(pending.result.report.harvestTons).toBe(1600);
  expect(pending.maxStoreTons).toBe(600);
  const saved = JSON.stringify(pending);
  const final = finishTurn(JSON.parse(saved), 400, calm);
  expect(final.state.year).toBe(2);
  expect(final.report.exportTons).toBe(200);
  expect(final.report.budgetSpentCoins).toBe(2400);
  expect(JSON.stringify(pending)).toBe(saved);
  expect(finishTurn(pending, 400, calm)).toEqual(final);
});
it("caps post-harvest storage at the remaining current budget, not export revenue", () => {
  const pending = beginTurn(
    createNewGame(CONFIG),
    { ...plan, purchaseTechnologies: ["irrigation"] },
    0,
    calm,
  );
  expect(pending.maxStoreTons).toBe(0);
  expect(() => finishTurn(pending, 600, calm)).toThrow("affordable");
  expect(finishTurn(pending, 0, calm).report.budgetCarryOverCoins).toBe(0);
});
it("retains only surviving old food after a flood", () => {
  const config = {
    ...calm,
    eventNothingProbability: 0,
    eventFloodProbability: 1,
  };
  const pending = beginTurn(
    { ...createNewGame(CONFIG), storageTons: 2000 },
    { ...plan, cultivatedHectares: 0, fertilizedHectares: 0 },
    0,
    config,
  );
  expect(pending.minStoreTons).toBe(500);
  expect(pending.maxStoreTons).toBe(500);
  expect(finishTurn(pending, 500, config).report.exportTons).toBe(0);
});
it("reserves mandatory upkeep before accepting production", () => {
  const state = { ...createNewGame(CONFIG), storageTons: 5000 };
  expect(() => beginTurn(state, plan, 0, calm)).toThrow("budget");
  expect(
    beginTurn(
      state,
      { ...plan, cultivatedHectares: 0, fertilizedHectares: 0 },
      0,
      calm,
    ).minStoreTons,
  ).toBe(4000);
});

it("reloads a committed outcome and rejects corruption instead of rerolling", () => {
  const save = newSave(0);
  const pendingTurn = beginTurn(save.state, plan, 1, calm);
  const saved = { ...save, pendingTurn };
  expect(parseSave(JSON.stringify(saved))).toEqual(saved);
  expect(
    parseSave(
      JSON.stringify({
        ...saved,
        pendingTurn: { ...pendingTurn, maxStoreTons: 999999 },
      }),
    ),
  ).toBeNull();
  expect(
    parseSave(
      JSON.stringify({
        ...saved,
        pendingTurn: {
          ...pendingTurn,
          result: {
            ...pendingTurn.result,
            report: { ...pendingTurn.result.report, exportIncomeCoins: -1 },
          },
        },
      }),
    ),
  ).toBeNull();
});

it("freezes storage pricing and checks committed ownership across reload", () => {
  const save = newSave(0);
  const pendingTurn = beginTurn(save.state, plan, 1, calm);
  expect(
    finishTurn(pendingTurn, 400, { ...calm, storageUpkeepPerTonPerYear: 99 }),
  ).toEqual(finishTurn(pendingTurn, 400, calm));
  const corrupt = {
    ...save,
    pendingTurn: {
      ...pendingTurn,
      result: {
        ...pendingTurn.result,
        state: { ...pendingTurn.result.state, ownedTechnologies: ["granary"] },
      },
    },
  };
  expect(parseSave(JSON.stringify(corrupt))).toBeNull();
});

it("accepts Storage within the shared tolerance of the maximum, and no further", () => {
  const pending = beginTurn(createNewGame(CONFIG), plan, 0, calm);
  expect(() =>
    finishTurn(pending, pending.maxStoreTons + TOLERANCE / 2, calm),
  ).not.toThrow();
  expect(() =>
    finishTurn(pending, pending.maxStoreTons + TOLERANCE * 2, calm),
  ).toThrow("outside affordable bounds");
});

it("reloads a committed Year with Settlement and Civic upkeep, and rejects tampered costs", () => {
  const config = {
    ...calm,
    civicUpkeepPerPerson: 3,
    settlementCostPerPerson: 20,
  };
  const save = newSave(0);
  save.state = {
    ...save.state,
    population: 1_200,
    highestPopulation: 1_200,
    storageTons: 400,
    budgetCoins: 10_000,
  };
  const pendingTurn = beginTurn(
    save.state,
    { ...plan, settlers: 50 },
    1,
    config,
  );
  expect(pendingTurn.result.report.civicUpkeepCoins).toBe(600);
  expect(pendingTurn.result.report.settlementCostCoins).toBe(1_000);
  expect(pendingTurn.result.state.population).toBe(1_310);
  const saved = { ...save, pendingTurn };
  expect(parseSave(JSON.stringify(saved))).toEqual(saved);
  const tamper = (report: object, plan: object = pendingTurn.plan) =>
    parseSave(
      JSON.stringify({
        ...saved,
        pendingTurn: {
          ...pendingTurn,
          plan,
          result: {
            ...pendingTurn.result,
            report: { ...pendingTurn.result.report, ...report },
          },
        },
      }),
    );
  expect(tamper({ settlementCostCoins: 0 })).toBeNull();
  expect(tamper({ civicUpkeepCoins: -1 })).toBeNull();
  expect(tamper({ settlersArrived: 999 })).toBeNull();
  expect(tamper({}, { ...pendingTurn.plan, settlers: -1 })).toBeNull();
});

it("leaves Storage room only for the Budget left after Civic upkeep", () => {
  const config = { ...calm, civicUpkeepPerPerson: 3 };
  const state = {
    ...createNewGame(CONFIG),
    population: 1_200,
    budgetCoins: 2_700,
  };
  const pending = beginTurn(state, plan, 0, config);
  // 2_700 - 2_000 production - 600 Civic upkeep leaves 100 coins: 100 t at 1 coin/t.
  expect(pending.maxStoreTons).toBe(100);
});

it("reloads a committed Year with Land reclamation, and rejects tampered land", () => {
  const config = { ...calm, landReclamationCostPerHectare: 150 };
  const save = newSave(0);
  save.state = {
    ...save.state,
    arableLandHectares: 400,
    budgetCoins: 10_000,
  };
  const pendingTurn = beginTurn(
    save.state,
    { ...plan, reclaimedHectares: 20 },
    1,
    config,
  );
  // 20 ha at 150, 151 … 169 coins.
  expect(pendingTurn.result.report.reclamationCostCoins).toBe(3_190);
  expect(pendingTurn.result.state.arableLandHectares).toBe(420);
  const saved = { ...save, pendingTurn };
  expect(parseSave(JSON.stringify(saved))).toEqual(saved);
  const tamper = (
    report: object,
    plan: object = pendingTurn.plan,
    state: object = {},
  ) =>
    parseSave(
      JSON.stringify({
        ...saved,
        pendingTurn: {
          ...pendingTurn,
          plan,
          result: {
            state: { ...pendingTurn.result.state, ...state },
            report: { ...pendingTurn.result.report, ...report },
          },
        },
      }),
    );
  expect(tamper({ reclamationCostCoins: 0 })).toBeNull();
  expect(tamper({ reclaimedHectares: 30 })).toBeNull();
  expect(tamper({}, pendingTurn.plan, { arableLandHectares: 500 })).toBeNull();
  expect(tamper({}, { ...pendingTurn.plan, reclaimedHectares: -1 })).toBeNull();
});
