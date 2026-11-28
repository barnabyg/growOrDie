import { describe, expect, it } from "vitest";
import { CONFIG } from "../src/config.js";
import {
  milestoneMessage,
  outcomeHeadline,
  populationTransition,
  reportHeadline,
  surplusTerms,
} from "../src/outcome.js";
import { newSave } from "../src/persistence.js";
import { beginTurn } from "../src/turn.js";

const fed = {
  famine: "none" as const,
  populationStart: 1000,
  populationEnd: 1050,
  consumptionTons: 1000,
  availableFoodTons: 1600,
};

describe("outcome headline", () => {
  it("leads with the Population change when everyone is fed", () => {
    expect(outcomeHeadline(fed)).toEqual({
      lead: "+50 people",
      context: "No famine",
      famine: false,
    });
  });

  it("uses the singular and handles no change", () => {
    expect(outcomeHeadline({ ...fed, populationEnd: 1001 }).lead).toBe(
      "+1 person",
    );
    expect(outcomeHeadline({ ...fed, populationEnd: 1000 }).lead).toBe(
      "+0 people",
    );
  });

  it("leads with the shortfall in tons during Famine", () => {
    expect(
      outcomeHeadline({
        famine: "partial",
        populationStart: 1000,
        populationEnd: 900,
        consumptionTons: 1000,
        availableFoodTons: 800,
      }),
    ).toEqual({
      lead: "200 t shortfall",
      context: "Partial famine",
      famine: true,
    });
  });

  it("states a Total famine as the whole Consumption missing", () => {
    expect(
      outcomeHeadline({
        famine: "total",
        populationStart: 1000,
        populationEnd: 0,
        consumptionTons: 1000,
        availableFoodTons: 0,
      }),
    ).toEqual({
      lead: "1,000 t shortfall",
      context: "Total famine",
      famine: true,
    });
  });

  it("agrees with a resolved Harvest", () => {
    const state = newSave(5).state;
    const plan = {
      cultivatedHectares: 300,
      fertilizedHectares: 0,
      preparedHectares: 0,
      storeTons: 0,
      purchaseTechnologies: [],
    };
    const { report } = beginTurn(state, plan, 6, CONFIG).result;
    expect(report.famine).toBe("partial");
    expect(outcomeHeadline(report).lead).toBe(
      `${report.consumptionTons - report.availableFoodTons} t shortfall`,
    );
  });
});

describe("Population change", () => {
  it("shows start, end and signed change", () => {
    expect(populationTransition(fed)).toBe("1,000 → 1,050 (+50)");
    expect(
      populationTransition({ populationStart: 1000, populationEnd: 880 }),
    ).toBe("1,000 → 880 (-120)");
    expect(
      populationTransition({ populationStart: 1000, populationEnd: 1000 }),
    ).toBe("1,000 → 1,000 (+0)");
  });

  it("names Settlement newcomers within the change", () => {
    expect(
      populationTransition({
        populationStart: 1200,
        populationEnd: 1290,
        settlersArrived: 30,
      }),
    ).toBe("1,200 → 1,290 (+90, incl. 30 newcomers)");
    expect(
      populationTransition({
        populationStart: 1000,
        populationEnd: 1051,
        settlersArrived: 1,
      }),
    ).toBe("1,000 → 1,051 (+51, incl. 1 newcomer)");
  });
});

describe("Surplus terms", () => {
  it("adds opening Storage to the Harvest before taking Consumption", () => {
    // Issue #104's Year 20: the Surplus equals the Harvest because opening
    // Storage exactly covered Consumption.
    expect(
      surplusTerms({
        harvestTons: 12000,
        availableFoodTons: 14529,
        storageDestroyedTons: 0,
        consumptionTons: 2529,
      }),
    ).toBe(
      "12,000 t Harvest + 2,529 t opening Storage - 2,529 t Consumption = 12,000 t Surplus",
    );
  });

  it("shows Storage lost to a Flood as its own term", () => {
    expect(
      surplusTerms({
        harvestTons: 960,
        availableFoodTons: 2460,
        storageDestroyedTons: 500,
        consumptionTons: 1000,
      }),
    ).toBe(
      "960 t Harvest + 2,000 t opening Storage - 500 t lost to Flood - 1,000 t Consumption = 1,460 t Surplus",
    );
  });

  it("ends in a shortfall during Famine", () => {
    expect(
      surplusTerms({
        harvestTons: 800,
        availableFoodTons: 800,
        storageDestroyedTons: 0,
        consumptionTons: 1000,
      }),
    ).toBe(
      "800 t Harvest + 0 t opening Storage - 1,000 t Consumption = 200 t shortfall",
    );
  });
});

describe("Year report headline", () => {
  it("names the Milestone and keeps the Population change as context", () => {
    expect(
      reportHeadline(
        {
          ...fed,
          populationStart: 1950,
          populationEnd: 2048,
          milestoneLevel: 1,
        },
        1000,
      ),
    ).toEqual({
      lead: "2,000 people — Milestone reached",
      context: "+98 people",
      famine: false,
      milestone: true,
    });
  });

  it("names the highest doubling crossed", () => {
    expect(
      reportHeadline(
        {
          ...fed,
          populationStart: 3900,
          populationEnd: 4100,
          milestoneLevel: 2,
        },
        1000,
      ).lead,
    ).toBe("4,000 people — Milestone reached");
  });

  it("matches the outcome headline on other Years", () => {
    expect(reportHeadline({ ...fed, milestoneLevel: null }, 1000)).toEqual({
      ...outcomeHeadline(fed),
      milestone: false,
    });
  });
});

describe("Milestone message", () => {
  it("says in words how far the population has grown since Year 1", () => {
    expect(milestoneMessage(1)).toBe(
      "Your population has doubled since Year 1.",
    );
    expect(milestoneMessage(2)).toBe(
      "Your population has quadrupled since Year 1.",
    );
    expect(milestoneMessage(3)).toBe(
      "Your population has grown 8-fold since Year 1.",
    );
  });
});
