import { famineLabel, formatCount, signedCount, tons } from "./format.js";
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

/** Population before and after the Year with its signed change, e.g. "1,000 → 1,050 (+50)". */
export function populationTransition(
  report: Pick<YearReport, "populationStart" | "populationEnd">,
): string {
  return `${formatCount(report.populationStart)} → ${formatCount(report.populationEnd)} (${signedCount(report.populationEnd - report.populationStart)})`;
}
