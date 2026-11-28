import { describe, expect, it } from "vitest";
import { fixedStorageText, storageRangeText } from "../src/storage-range.js";

const range = {
  minTons: 0,
  maxTons: 600,
  surplusTons: 600,
  budgetLeftCoins: 1000,
  upkeepPerTon: 1,
};

describe("Storage range helper", () => {
  it("names the Budget left and upkeep when the plan left nothing for Storage", () => {
    expect(storageRangeText({ ...range, maxTons: 0, budgetLeftCoins: 0 })).toBe(
      "None of the Surplus is affordable: your plan left 0 coins for upkeep at 1 coin/t",
    );
  });

  it("names the Budget left and upkeep when it caps part of the Surplus", () => {
    expect(
      storageRangeText({
        ...range,
        maxTons: 13.6,
        surplusTons: 4327,
        budgetLeftCoins: 13.6,
      }),
    ).toBe(
      "0 t–13.6 t affordable: your plan left 14 coins for upkeep at 1 coin/t",
    );
  });

  it("keeps the old-food clause separate when the Budget caps Storage", () => {
    expect(
      storageRangeText({
        ...range,
        minTons: 500,
        maxTons: 500,
        surplusTons: 1460,
        budgetLeftCoins: 0,
      }),
    ).toBe(
      "500 t affordable: your plan left 0 coins for upkeep at 1 coin/t · 500 t of last Year's Storage is left after feeding everyone and can't be exported, so it must stay",
    );
  });

  it("says there is nothing to store when there is no Surplus", () => {
    expect(
      storageRangeText({
        ...range,
        maxTons: 0,
        surplusTons: 0,
        budgetLeftCoins: 0,
      }),
    ).toBe("No affordable Surplus to store");
  });

  it("gives only the range when the whole Surplus is affordable", () => {
    expect(storageRangeText(range)).toBe("0 t–600 t affordable");
    expect(
      storageRangeText({
        ...range,
        minTons: 500,
        maxTons: 1460,
        surplusTons: 1460,
      }),
    ).toBe(
      "500 t–1,460 t affordable · 500 t of last Year's Storage is left after feeding everyone and can't be exported, so it must stay",
    );
  });

  it("treats rounding noise at the Surplus as unlimited", () => {
    expect(
      storageRangeText({
        ...range,
        maxTons: 600 - 1e-12,
        budgetLeftCoins: 600,
      }),
    ).toBe("0 t–600 t affordable");
  });
});

describe("fixed Storage sentence", () => {
  it("states surviving old food and the next Budget when there is no Surplus", () => {
    expect(
      fixedStorageText({
        storableTons: 0,
        keptTons: 73,
        exportTons: 0,
        exportIncomeCoins: 0,
        nextBudgetCoins: 4892,
      }),
    ).toBe(
      "No new food to store this Year. 73 t of old food stays in Storage; next-Year Budget 4,892 coins.",
    );
  });

  it("leaves out old food when none must stay", () => {
    expect(
      fixedStorageText({
        storableTons: 0,
        keptTons: 0,
        exportTons: 0,
        exportIncomeCoins: 0,
        nextBudgetCoins: 4892,
      }),
    ).toBe("No Surplus to store this Year. Next-Year Budget 4,892 coins.");
  });

  it("says the Surplus is exported when the Budget cannot keep any of it", () => {
    expect(
      fixedStorageText({
        storableTons: 600,
        keptTons: 0,
        exportTons: 600,
        exportIncomeCoins: 6000,
        nextBudgetCoins: 6200,
      }),
    ).toBe(
      "None of the Surplus is affordable to keep this Year. 600 t is exported for 6,000 coins; next-Year Budget 6,200 coins.",
    );
  });
});
