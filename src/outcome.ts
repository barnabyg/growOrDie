import {
  famineLabel,
  formatCount,
  people,
  signedCount,
  tons,
} from "./format.js";
import type { YearReport } from "./types.js";

/** Headline text shared by the allocation and Year report outcome screens. */

export interface OutcomeHeadline {
  // The key number: Population change, or the food shortfall during Famine.
  lead: string;
  // Plain-language Famine outcome, so Famine never relies on colour alone.
  context: string;
  famine: boolean;
}

type OutcomeReport = Pick<
  YearReport,
  | "famine"
  | "populationStart"
  | "populationEnd"
  | "consumptionTons"
  | "availableFoodTons"
>;

export function outcomeHeadline(report: OutcomeReport): OutcomeHeadline {
  const famine = report.famine !== "none";
  const change = report.populationEnd - report.populationStart;
  const lead = famine
    ? `${tons(Math.max(0, report.consumptionTons - report.availableFoodTons))} shortfall`
    : `${signedCount(change)} ${Math.abs(change) === 1 ? "person" : "people"}`;
  return { lead, context: famineLabel(report.famine), famine };
}

export interface ReportHeadline extends OutcomeHeadline {
  milestone: boolean;
}

/** The Year report's headline. A Milestone Year leads with the doubling
 * reached, e.g. "2,000 people — Milestone reached", and keeps the Population
 * change as context; every other Year matches the outcome headline. */
export function reportHeadline(
  report: OutcomeReport & Pick<YearReport, "milestoneLevel">,
  startingPopulation: number,
): ReportHeadline {
  const headline = outcomeHeadline(report);
  if (report.milestoneLevel === null) return { ...headline, milestone: false };
  const threshold = startingPopulation * 2 ** report.milestoneLevel;
  // A Milestone Year has no Famine, so the outcome lead is the Population change.
  return {
    lead: `${people(threshold)} — Milestone reached`,
    context: headline.lead,
    famine: headline.famine,
    milestone: true,
  };
}

/** The Milestone banner in plain words, e.g. "Your population has doubled
 * since Year 1." */
export function milestoneMessage(level: number): string {
  const growth =
    level === 1
      ? "doubled"
      : level === 2
        ? "quadrupled"
        : `grown ${formatCount(2 ** level)}-fold`;
  return `Your population has ${growth} since Year 1.`;
}

/** Every term of the allocation Surplus written as a sum, so the figure can be
 * checked: Harvest plus opening Storage, less any Flood loss and Consumption,
 * e.g. "960 t Harvest + 2,000 t opening Storage - 500 t lost to Flood -
 * 1,000 t Consumption = 1,460 t Surplus". A Famine ends in a shortfall. */
export function surplusTerms(
  report: Pick<
    YearReport,
    | "harvestTons"
    | "availableFoodTons"
    | "storageDestroyedTons"
    | "consumptionTons"
  >,
): string {
  const survivingStorage = report.availableFoodTons - report.harvestTons;
  const openingStorage = survivingStorage + report.storageDestroyedTons;
  const balance = report.availableFoodTons - report.consumptionTons;
  const terms = [
    `${tons(report.harvestTons)} Harvest`,
    `+ ${tons(openingStorage)} opening Storage`,
    ...(report.storageDestroyedTons > 0
      ? [`- ${tons(report.storageDestroyedTons)} lost to Flood`]
      : []),
    `- ${tons(report.consumptionTons)} Consumption`,
    balance >= 0
      ? `= ${tons(balance)} Surplus`
      : `= ${tons(-balance)} shortfall`,
  ];
  return terms.join(" ");
}

/** Population before and after the Year with its signed change, e.g.
 * "1,000 → 1,050 (+50)", naming any Settlement newcomers within it. */
export function populationTransition(
  report: Pick<
    YearReport,
    "populationStart" | "populationEnd" | "settlersArrived"
  >,
): string {
  const arrived = report.settlersArrived ?? 0;
  const settled =
    arrived > 0
      ? `, incl. ${formatCount(arrived)} ${arrived === 1 ? "newcomer" : "newcomers"}`
      : "";
  return `${formatCount(report.populationStart)} → ${formatCount(report.populationEnd)} (${signedCount(report.populationEnd - report.populationStart)}${settled})`;
}
