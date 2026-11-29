import {
  createLandscape,
  renderLandscape,
  settleLandscape,
  villageHouses,
} from "./landscape.js";
import { foodBarLayout, foodOutlook, landOutlook } from "./outlook.js";
import type { FoodOutlook } from "./outlook.js";
import { finishButton, resolveButton } from "./commit.js";
import type { CommitButtonState } from "./commit.js";
import { resourceHeader } from "./header.js";
import {
  milestoneMessage,
  outcomeHeadline,
  populationTransition,
  reportHeadline,
  surplusTerms,
} from "./outcome.js";
import { restartWarning } from "./restart.js";
import { fixedStorageText, storageRangeText } from "./storage-range.js";
import { GameSound } from "./sound.js";
import {
  affordableAmount,
  beginTurn,
  finishTurn,
  productionCosts,
  sliderMaximum,
} from "./turn.js";
import type { ProductionInput } from "./turn.js";
import {
  economyRates,
  landIsFull,
  reclaimableHectares,
  reclamationPrice,
} from "./economy.js";
import { carriedPlan } from "./carryover.js";
import { collapseSummary } from "./collapse.js";
import { CONFIG } from "./config.js";
import { eventIcon, eventSummary } from "./event-text.js";
import { floodStorageRisk } from "./storage-text.js";
import { technologyBenefit, technologyStatus } from "./technology.js";
import { chronicleRows, UNKNOWN } from "./chronicle.js";
import {
  coinRate,
  coins,
  cost,
  exactCoins,
  exactTons,
  formatCount,
  formatDecimal,
  hectares,
  newcomers,
  people,
  preparedLand,
  roundsToZero,
  tons,
} from "./format.js";
import type {
  GameState,
  PlayerPlan,
  TechnologyId,
  TurnResult,
  YearReport,
} from "./types.js";
import { overspendBlame } from "./overspend.js";
import { TOLERANCE } from "./tolerance.js";
import type { PlanChange } from "./overspend.js";
import { loadSave, newSave, persist } from "./persistence.js";
import type { SaveData } from "./persistence.js";

// DOM presentation around the deterministic simulation and durable two-decision Turn.

// One-off Technologies in display order (mirrors the Technologies section of index.html).
const TECHNOLOGY_IDS: TechnologyId[] = [
  "irrigation",
  "highYieldSeeds",
  "granary",
  "tradeRoutes",
  "landSurvey",
  "fertilizerWorks",
];
const TECHNOLOGY_NAMES: Record<TechnologyId, string> = {
  irrigation: "Irrigation",
  highYieldSeeds: "High-yield seeds",
  granary: "Granary",
  tradeRoutes: "Trade routes",
  landSurvey: "Land survey",
  fertilizerWorks: "Fertilizer works",
};

function el<T extends Element>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as unknown as T;
}

// Per-turn seed derived from the run seed so a given run is reproducible.
function turnSeed(runSeed: number, year: number): number {
  return (runSeed + year) >>> 0;
}

const loadedSave = loadSave();
let save: SaveData = loadedSave ?? newSave();
let readFailed = loadedSave === undefined;
let saveFailed = false;
let restartCandidate: SaveData | undefined;
let planEdited = false;
// The plan control changed most recently; an overspend is reported there.
let lastPlanChange: PlanChange | undefined;
const sound = new GameSound();

function text(id: string, value: string): void {
  el<HTMLElement>(id).textContent = value;
}

/** Fill a cost cell and hide its row when nothing is spent, so the spending
 * lists show only what this Year actually pays for; totals still count all. */
function costLine(id: string, amount: number, value: string): void {
  const cell = el<HTMLElement>(id);
  cell.textContent = value;
  const row = cell.parentElement;
  if (row) row.hidden = roundsToZero(amount);
}

/** "600 t Surplus" or "200 t shortfall"; `format` spells out the amount. */
function foodBalance(
  balance: number,
  format: (tons: number) => string = tons,
): string {
  return balance >= 0
    ? `${format(balance)} Surplus`
    : `${format(-balance)} shortfall`;
}

// Screen-reader text spells the unit out; a lone "t" may be read as a letter.
function spokenTons(n: number): string {
  return `${formatCount(n)} tons`;
}

function focusPanel(id: string): void {
  const panel = el<HTMLElement>(id);
  const heading = panel.querySelector<HTMLElement>("h2");
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  panel.scrollIntoView({ block: "start" });
}

function persistenceBlocked(): boolean {
  return readFailed || saveFailed || restartCandidate !== undefined;
}

function renderSaveStatus(): void {
  el<HTMLElement>("save-notice").hidden = !persistenceBlocked();
  el<HTMLElement>("save-status").textContent = readFailed
    ? "Could not read your saved run. Play is paused to protect it. Retry loading when browser storage is available."
    : restartCandidate
      ? "Restart was not saved. Your current run is still displayed and the previous save is unchanged. Retry to complete Restart."
      : saveFailed
        ? "Progress is not saved. This result is only in this tab; closing or reloading will lose it. Play is paused. Retry saving to continue."
        : "";
  el<HTMLButtonElement>("restart-btn").disabled = persistenceBlocked();
  el<HTMLButtonElement>("collapse-restart-btn").disabled = persistenceBlocked();
}

function renderStats(): void {
  const header = resourceHeader(save);
  text("stat-year", header.year);
  text("stat-population", header.population);
  text("stat-population-change", header.populationChange);
  text("stat-storage", header.storage);
  text("stat-budget", header.budget);
  el<HTMLElement>("stats-note").hidden = !header.opening;
  text("turn-status", header.status);
}

function renderPlan(state: GameState): void {
  el<HTMLElement>("plan-fert-yield").textContent = formatDecimal(
    CONFIG.fertilizerYieldMultiplier,
  );
  text(
    "orientation-fert-yield",
    formatDecimal(CONFIG.fertilizerYieldMultiplier),
  );
  text(
    "orientation-fert-price",
    coinRate(economyRates(state, CONFIG).fertilizer, "ha"),
  );
  text(
    "orientation-growth",
    `${formatDecimal(CONFIG.populationGrowthRate * 100)}%`,
  );
  text("plan-seed-price", coinRate(CONFIG.seedCostPerHectare, "ha"));
  el<HTMLElement>("plan-year").textContent = String(state.year);
  const maxHectares = state.preparedLandHectares;
  el<HTMLElement>("plan-max").textContent = formatCount(maxHectares);
  el<HTMLElement>("plan-fert-price").textContent = coinRate(
    economyRates(state, CONFIG).fertilizer,
    "ha",
  );
  const maxPrep = state.arableLandHectares - state.preparedLandHectares;
  el<HTMLElement>("plan-prep-max").textContent = hectares(maxPrep);
  el<HTMLElement>("plan-prep-price").textContent = coinRate(
    economyRates(state, CONFIG).preparation,
    "ha",
  );
  // Land reclamation takes the place of preparation once the land is full.
  const full = landIsFull(state);
  el<HTMLElement>("preparation-field").hidden = full;
  el<HTMLElement>("reclamation-field").hidden = !full;
  text("plan-reclaim-arable", hectares(state.arableLandHectares));
  text("plan-reclaim-price", coinRate(reclamationPrice(state, CONFIG), "ha"));
  text(
    "plan-reclaim-step",
    coins(CONFIG.landReclamationCostIncreasePerHectare),
  );
  el<HTMLElement>("plan-upkeep-price").textContent = coinRate(
    economyRates(state, CONFIG).upkeep,
    "t",
  );

  // Each Year opens with the previous Year's production, clamped to what fits.
  const opening = carriedPlan(state, save.eventLog.at(-1), CONFIG);
  const input = productionInput("plan-hectares");
  input.max = String(maxHectares);
  input.value = String(opening.cultivatedHectares);
  const fertilizerInput = productionInput("plan-fertilizer");
  fertilizerInput.max = String(maxHectares);
  fertilizerInput.value = String(opening.fertilizedHectares);
  const prepInput = productionInput("plan-prep");
  prepInput.max = String(maxPrep);
  prepInput.value = "0";
  productionInput("plan-reclaim").value = "0";
  // Settlement is a one-Year choice: every plan starts with nobody settling.
  productionInput("plan-settle").value = "0";
  text("plan-settle-price", coinRate(CONFIG.settlementCostPerPerson, "person"));

  const owned = new Set(state.ownedTechnologies);
  for (const id of TECHNOLOGY_IDS) {
    const checkbox = el<HTMLInputElement>(`tech-${id}`);
    text(`tech-${id}-cost`, exactCoins(CONFIG.technologyCosts[id]));
    text(`tech-${id}-benefit`, technologyBenefit(id, CONFIG));
    // Owned Technologies are locked in; unowned ones start unchecked each Turn.
    checkbox.checked = owned.has(id);
    checkbox.disabled = owned.has(id);
  }

  updatePlanPreview(state);
}

function clampedHectares(state: GameState, raw: number): number {
  const max = state.preparedLandHectares;
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(Math.floor(raw), max));
}

function readPlanInputs(state: GameState): PlayerPlan {
  const cultivatedHectares = clampedHectares(
    state,
    Number(productionInput("plan-hectares").value),
  );
  const rawFertilizer = Number(productionInput("plan-fertilizer").value);
  const fertilizedHectares = !Number.isFinite(rawFertilizer)
    ? 0
    : Math.max(0, Math.min(Math.floor(rawFertilizer), cultivatedHectares));
  const maxPrep = state.arableLandHectares - state.preparedLandHectares;
  const rawPrep = Number(productionInput("plan-prep").value);
  const preparedHectares = !Number.isFinite(rawPrep)
    ? 0
    : Math.max(0, Math.min(Math.floor(rawPrep), maxPrep));
  const reclaimedHectares = reclaimableHectares(state, {
    reclaimedHectares: Number(productionInput("plan-reclaim").value),
  });
  const rawSettlers = Number(productionInput("plan-settle").value);
  const settlers = !Number.isFinite(rawSettlers)
    ? 0
    : Math.max(0, Math.floor(rawSettlers));
  // Only unowned Technologies can be purchased this Turn.
  const purchaseTechnologies = TECHNOLOGY_IDS.filter(
    (id) =>
      !state.ownedTechnologies.includes(id) &&
      el<HTMLInputElement>(`tech-${id}`).checked,
  );
  return {
    cultivatedHectares,
    fertilizedHectares,
    preparedHectares,
    storeTons: 0,
    purchaseTechnologies,
    settlers,
    reclaimedHectares,
  };
}

function updatePlanPreview(state: GameState): void {
  const plan = readPlanInputs(state);

  // Keep each input's max in sync with the others (fertilizer <= cultivated).
  const fertilizerInput = productionInput("plan-fertilizer");
  fertilizerInput.max = String(plan.cultivatedHectares);
  if (fertilizerInput.valueAsNumber > plan.cultivatedHectares) {
    fertilizerInput.value = String(plan.fertilizedHectares);
  }
  for (const id of PRODUCTION_INPUT_IDS) {
    const value = plan[PRODUCTION_INPUTS[id]] ?? 0;
    const input = productionInput(id);
    if (Number.isFinite(input.valueAsNumber) && input.valueAsNumber !== value) {
      input.value = String(value);
    }
    const slider = el<HTMLInputElement>(`${id}-slider`);
    slider.max = String(
      sliderMaximum(state, plan, PRODUCTION_INPUTS[id], CONFIG),
    );
    slider.value = String(value);
  }

  const costs = productionCosts(state, plan, CONFIG);
  const seedCost = costs.seeds;
  const fertilizerCost = costs.fertilizer;
  const prepCost = costs.preparation;
  const technologyCost = costs.technologies;
  const totalCost = costs.total;
  costLine("plan-seed-cost", seedCost, coins(seedCost));
  costLine("plan-fert-cost", fertilizerCost, coins(fertilizerCost));
  costLine("plan-prep-cost", prepCost, coins(prepCost));
  costLine("plan-tech-cost", technologyCost, coins(technologyCost));
  costLine("plan-settle-cost", costs.settlement, coins(costs.settlement));
  costLine("plan-reclaim-cost", costs.reclamation, coins(costs.reclamation));
  costLine("plan-civic-cost", costs.civic, coins(costs.civic));
  el<HTMLElement>("plan-total-cost").textContent = coins(totalCost);

  const remaining = state.budgetCoins - totalCost;
  const remainingEl = el<HTMLElement>("plan-remaining");
  remainingEl.textContent = coins(remaining);
  remainingEl.classList.toggle("overspend", remaining < 0);
  const complete = PRODUCTION_INPUT_IDS.every(
    (id) => productionInput(id).value !== "",
  );
  const outlook = foodOutlook(state, plan, CONFIG);
  const balance = outlook.ordinary.balanceTons;
  const resolve = resolveButton({
    balanceTons: balance,
    complete,
    affordable: costs.affordable,
    locked: state.collapsed || persistenceBlocked(),
  });
  renderCommitButton("confirm-btn", "confirm-label", resolve);

  costLine("plan-upkeep-cost", costs.upkeep, coins(costs.upkeep));
  el<HTMLElement>("budget-summary").classList.toggle(
    "over-budget",
    !costs.affordable,
  );
  el<HTMLElement>("budget-bar").style.width =
    `${Math.min(100, (totalCost / Math.max(1, state.budgetCoins)) * 100)}%`;
  el<HTMLElement>("budget-meter").setAttribute(
    "aria-label",
    `Planned spending ${coins(totalCost)}; opening Budget ${coins(state.budgetCoins)}`,
  );
  const error = el<HTMLElement>("plan-error");
  error.hidden = complete && costs.affordable;
  error.textContent = !complete
    ? "Enter a number in each hectares field."
    : `Plan exceeds the available Budget. Reduce spending before resolving.`;
  const limits = productionLimits(state, plan);
  const blame = overspendBlame({
    overBudget: complete && !costs.affordable,
    lastChange: lastPlanChange,
    overInputs: limits.filter((l) => l.value > l.max).map((l) => l.input),
    selectedTechnologies: plan.purchaseTechnologies ?? [],
  });
  renderProductionLimits(limits, blame.inputs);
  for (const id of TECHNOLOGY_IDS) {
    const checkbox = el<HTMLInputElement>(`tech-${id}`);
    const status = technologyStatus({
      owned: state.ownedTechnologies.includes(id),
      selected: checkbox.checked,
      shortfall: CONFIG.technologyCosts[id] - Math.max(0, remaining),
    });
    const row = checkbox.closest(".tech-row");
    for (const kind of ["selected", "owned", "unaffordable"] as const) {
      row?.classList.toggle(kind, status.kind === kind);
    }
    const statusEl = el<HTMLElement>(`tech-${id}-status`);
    statusEl.textContent = status.text;
    statusEl.hidden = status.text === "";
    renderFieldError(
      `tech-${id}`,
      id === blame.technology
        ? `Over Budget by ${exactCoins(-remaining)}`
        : undefined,
    );
  }
  renderOutlook(state, outlook);
  renderLandOutlook(state, plan);
  if (!save.pendingTurn) {
    renderCommitBar(resolve, [
      {
        label: "Food",
        value: foodBalance(balance),
        alert: balance < 0 ? "shortfall" : undefined,
      },
      {
        label: "Budget after plan",
        value: coins(remaining),
        alert: remaining < 0 ? "overspend" : undefined,
      },
    ]);
  }
  if (!save.pendingTurn && !state.collapsed) {
    renderCountry(
      state,
      planEdited || save.eventLog.length === 0 ? plan : undefined,
    );
  }
}

// Production input element ids and the plan field each one edits.
const PRODUCTION_INPUTS = {
  "plan-hectares": "cultivatedHectares",
  "plan-fertilizer": "fertilizedHectares",
  "plan-prep": "preparedHectares",
  "plan-reclaim": "reclaimedHectares",
  "plan-settle": "settlers",
} as const satisfies Record<string, ProductionInput>;
type ProductionInputId = keyof typeof PRODUCTION_INPUTS;
const PRODUCTION_INPUT_IDS = Object.keys(
  PRODUCTION_INPUTS,
) as ProductionInputId[];

function productionInput(id: ProductionInputId): HTMLInputElement {
  return el<HTMLInputElement>(id);
}

interface ProductionLimit {
  id: ProductionInputId;
  input: ProductionInput;
  max: number;
  value: number;
}

// Each production input's affordable maximum alongside its planned value.
function productionLimits(
  state: GameState,
  plan: PlayerPlan,
): ProductionLimit[] {
  return PRODUCTION_INPUT_IDS.map((id) => {
    const input = PRODUCTION_INPUTS[id];
    return {
      id,
      input,
      max: affordableAmount(state, plan, input, CONFIG),
      value: plan[input] ?? 0,
    };
  });
}

/** Show a control's inline error, linked to it by aria-describedby, or clear
 * it when `message` is undefined. */
function renderFieldError(
  controlId: string,
  message: string | undefined,
): void {
  const error = el<HTMLElement>(`${controlId}-error`);
  error.hidden = message === undefined;
  // Hidden text still counts in aria-describedby, so clear it as well.
  error.textContent = message ?? "";
  el<HTMLInputElement>(controlId).setAttribute(
    "aria-invalid",
    String(message !== undefined),
  );
}

/** Show each input's affordable maximum, tint the unaffordable slider range and
 * put the overspend message at the blamed inputs (see `overspendBlame`). */
function renderProductionLimits(
  limits: readonly ProductionLimit[],
  blamed: readonly ProductionInput[],
): void {
  for (const { id, input, max } of limits) {
    const amount = input === "settlers" ? newcomers(max) : hectares(max);
    text(`${id}-affordable`, `Up to ${amount} affordable`);
    const range = Number(el<HTMLInputElement>(`${id}-slider`).max);
    const share = range > 0 ? Math.min(1, max / range) : 1;
    const wrapper = el<HTMLElement>(`${id}-range`);
    wrapper.style.setProperty("--affordable", String(share));
    wrapper.toggleAttribute("data-unaffordable", share < 1);
    renderFieldError(
      id,
      blamed.includes(input)
        ? `Over Budget: at most ${amount} ${input === "settlers" && max !== 1 ? "are" : "is"} affordable with the rest of this plan.`
        : undefined,
    );
  }
}

function renderOutlook(state: GameState, outlook: FoodOutlook): void {
  const { ordinary, drought, consumptionTons } = outlook;
  const bar = foodBarLayout(outlook);
  text("forecast-available", tons(ordinary.availableFoodTons));
  text("forecast-harvest", tons(ordinary.harvestTons));
  text("forecast-storage", tons(ordinary.storageTons));
  text("forecast-consumption", tons(consumptionTons));
  text(
    "forecast-balance",
    `${foodBalance(ordinary.balanceTons)} before Events`,
  );
  el<HTMLElement>("forecast-balance").classList.toggle(
    "shortfall",
    ordinary.balanceTons < 0,
  );
  text(
    "forecast-drought-outcome",
    `Drought: ${tons(drought.harvestTons)} Harvest · ${foodBalance(drought.balanceTons)}`,
  );
  el<HTMLElement>("forecast-harvest-bar").style.width =
    `${bar.harvestPercent}%`;
  el<HTMLElement>("forecast-storage-bar").style.width =
    `${bar.storagePercent}%`;
  el<HTMLElement>("forecast-shortfall-bar").style.width =
    `${bar.shortfallPercent}%`;
  el<HTMLElement>("forecast-consumption-marker").style.left =
    `${bar.consumptionPercent}%`;
  text(
    "forecast-food-description",
    `Available food ${spokenTons(ordinary.availableFoodTons)} (Harvest ${spokenTons(ordinary.harvestTons)} plus opening Storage ${spokenTons(ordinary.storageTons)}) against Consumption ${spokenTons(consumptionTons)}: ${foodBalance(ordinary.balanceTons, spokenTons)} before Events.`,
  );
  for (const scenario of ["ordinary", "drought", "flood"] as const) {
    text(`forecast-${scenario}-harvest`, tons(outlook[scenario].harvestTons));
    text(
      `forecast-${scenario}-balance`,
      foodBalance(outlook[scenario].balanceTons),
    );
  }
  const floodLossTons = state.storageTons - outlook.flood.storageTons;
  text(
    "forecast-flood-note",
    `${floodStorageRisk(CONFIG)} ${Math.round(floodLossTons) > 0 ? `Flood scenario includes ${tons(floodLossTons)} of opening Storage lost. ` : ""}Purchases and new land preparation take effect next Year.`,
  );
}

/** Look ahead one Year: next Year's Consumption, what prepared land can feed
 * and, when it falls short, the preparation needed this Year to keep up. */
function renderLandOutlook(state: GameState, plan: PlayerPlan): void {
  const land = landOutlook(state, plan, CONFIG);
  text(
    "forecast-next-year",
    `Next Year: about ${tons(land.nextConsumptionTons)} Consumption if everyone is fed`,
  );
  // Once the land is full the same outlook sits under Reclaim land.
  const full = landIsFull(state);
  const field = full ? "plan-reclaim" : "plan-prep";
  const added = full ? (plan.reclaimedHectares ?? 0) : plan.preparedHectares;
  text(
    `${field}-capacity`,
    `Fully fertilized, ${hectares(land.preparedHectares)}${added > 0 ? " next Year" : ""} feeds ${people(land.peopleFed)}`,
  );
  const hint = el<HTMLElement>(`${field}-keep-up`);
  // Even preparing every hectare cannot keep up: say so rather than fall
  // silent; reclamation opens once that land is prepared.
  const message = land.outgrowsLand
    ? "Even all Arable land, fully fertilized, cannot grow next Year's Consumption; once it is all prepared you can reclaim more"
    : added < land.keepUpHectares
      ? `${full ? "Reclaim" : "Prepare"} at least ${hectares(land.keepUpHectares)} this Year to keep up`
      : "";
  hint.hidden = message === "";
  hint.textContent = message;
}

function renderCommitButton(
  buttonId: string,
  labelId: string,
  view: CommitButtonState,
): void {
  const button = el<HTMLButtonElement>(buttonId);
  button.disabled = view.disabled;
  button.classList.toggle("warning", view.warning);
  text(labelId, view.label);
}

interface CommitBarValue {
  label: string;
  value: string;
  alert?: "shortfall" | "overspend" | undefined;
}

/** Fill the mobile pinned bar (shown by CSS below the breakpoint) with two
 * summary values and the state of the in-page commit button it stands in
 * for. Hidden after Collapse. */
function renderCommitBar(
  button: CommitButtonState,
  values: readonly [CommitBarValue, CommitBarValue],
): void {
  el<HTMLElement>("commit-bar").hidden = save.state.collapsed;
  values.forEach(({ label, value, alert }, i) => {
    text(`commit-bar-label-${i}`, label);
    const valueEl = el<HTMLElement>(`commit-bar-value-${i}`);
    valueEl.textContent = value;
    valueEl.classList.remove("shortfall", "overspend");
    if (alert) valueEl.classList.add(alert);
  });
  renderCommitButton("commit-bar-btn", "commit-bar-action", button);
}

function renderAllocation(): void {
  const pending = save.pendingTurn;
  el<HTMLElement>("allocation").hidden = !pending;
  el<HTMLElement>("production").hidden = !!pending || save.state.collapsed;
  el<HTMLElement>("technologies").hidden = !!pending || save.state.collapsed;
  if (!pending) return;
  const { report } = pending.result;
  el<HTMLElement>("allocation-year").textContent = String(report.year);
  const headline = outcomeHeadline(report);
  text("allocation-outcome-lead", headline.lead);
  // The Population transition joins the Famine outcome, so the headline's
  // change is not repeated in a stat of its own.
  text(
    "allocation-famine",
    `${headline.context} · ${formatCount(report.populationStart)} → ${formatCount(report.populationEnd)}`,
  );
  el<HTMLElement>("event-reveal").classList.toggle("famine", headline.famine);
  el<HTMLElement>("allocation-event").textContent = eventSummary(report);
  el<SVGUseElement>("allocation-event-icon").setAttribute(
    "href",
    `#icon-${eventIcon(report.event)}`,
  );
  el<HTMLElement>("allocation-harvest").textContent = tons(report.harvestTons);
  el<HTMLElement>("allocation-consumption").textContent = tons(
    report.consumptionTons,
  );
  el<HTMLElement>("allocation-surplus").textContent = tons(
    Math.max(0, report.availableFoodTons - report.consumptionTons),
  );
  text("allocation-surplus-terms", surplusTerms(report));
  el<HTMLElement>("allocation-price").textContent = coinRate(
    report.exportPriceCoins,
    "t",
    2,
  );
  const input = el<HTMLInputElement>("plan-store");
  input.min = String(pending.minStoreTons);
  input.max = String(pending.maxStoreTons);
  input.value = String(pending.minStoreTons);
  input.disabled = pending.minStoreTons === pending.maxStoreTons;
  const slider = el<HTMLInputElement>("plan-store-slider");
  slider.min = input.min;
  slider.max = input.max;
  slider.value = input.value;
  slider.disabled = input.disabled;
  for (const [id, storeTons] of [
    ["store-min", pending.minStoreTons],
    ["store-max", pending.maxStoreTons],
  ] as const) {
    el<HTMLButtonElement>(`${id}-btn`).disabled =
      input.disabled || persistenceBlocked();
    // The resulting Budget is in the live result sentence, not on the chips.
    text(`${id}-outcome`, `${exactTons(storeTons)} kept`);
  }
  text("plan-upkeep-price", coinRate(pending.storageUpkeepPerTon, "t"));
  text("plan-store-flood", floodStorageRisk(CONFIG));
  text(
    "plan-store-range",
    storageRangeText({
      minTons: pending.minStoreTons,
      maxTons: pending.maxStoreTons,
      surplusTons: Math.max(
        0,
        report.availableFoodTons - report.consumptionTons,
      ),
      budgetLeftCoins: Math.max(0, report.budgetCarryOverCoins),
      upkeepPerTon: pending.storageUpkeepPerTon,
    }),
  );
  updateAllocationPreview();
}

function updateAllocationPreview(): void {
  const pending = save.pendingTurn;
  if (!pending) return;
  const input = el<HTMLInputElement>("plan-store");
  const value = input.valueAsNumber;
  const valid =
    Number.isFinite(value) &&
    value >= pending.minStoreTons &&
    value <= pending.maxStoreTons;
  const finish = finishButton({ valid, locked: persistenceBlocked() });
  renderCommitButton("allocate-btn", "allocate-label", finish);
  el<HTMLElement>("allocation-error").hidden = valid;
  el<HTMLElement>("allocation-totals").hidden = !valid;
  const slider = el<HTMLInputElement>("plan-store-slider");
  if (Number.isFinite(value))
    slider.value = String(
      Math.max(pending.minStoreTons, Math.min(pending.maxStoreTons, value)),
    );
  if (!valid) {
    el<HTMLElement>("allocation-preview").textContent =
      "Choose storage within the affordable range.";
    text("allocation-error", "Choose Storage within the affordable range.");
    renderCommitBar(finish, [
      { label: "Storage kept", value: "—" },
      { label: "Next-year Budget", value: "—" },
    ]);
    return;
  }
  const { report, state } = finishTurn(pending, value, CONFIG);
  // With nothing to choose, one sentence replaces the Storage controls.
  const fixed = pending.maxStoreTons - pending.minStoreTons <= TOLERANCE;
  el<HTMLElement>("storage-controls").hidden = fixed;
  el<HTMLElement>("allocation-fixed").hidden = !fixed;
  text(
    "allocation-fixed",
    fixed
      ? fixedStorageText({
          storableTons: Math.max(
            0,
            pending.result.report.availableFoodTons -
              pending.result.report.consumptionTons -
              pending.minStoreTons,
          ),
          keptTons: value,
          exportTons: report.exportTons,
          exportIncomeCoins: report.exportIncomeCoins,
          nextBudgetCoins: state.budgetCoins,
        })
      : "",
  );
  text("allocation-exported", tons(report.exportTons));
  text("allocation-income", coins(report.exportIncomeCoins));
  text("allocation-upkeep", coins(report.storageUpkeepCoins));
  text("allocation-next-budget", coins(state.budgetCoins));
  el<HTMLElement>("allocation-preview").textContent =
    `Upkeep ${coins(report.storageUpkeepCoins)} · total spending ${coins(report.budgetSpentCoins)} · carry-over ${coins(report.budgetCarryOverCoins)} · export ${tons(report.exportTons)} for ${coins(report.exportIncomeCoins)}`;
  renderCommitBar(finish, [
    { label: "Storage kept", value: exactTons(value) },
    { label: "Next-year Budget", value: coins(state.budgetCoins) },
  ]);
}

function renderReport(result: TurnResult): void {
  const { report, state } = result;
  const section = el<HTMLElement>("report");
  // After Collapse the Collapse panel tells the final Year; only the report's
  // details disclosure moves there (see renderCollapse).
  section.hidden = !!save.pendingTurn || state.collapsed;
  section.classList.toggle("famine", report.famine !== "none");
  if (el<HTMLElement>("report-year").textContent !== String(report.year)) {
    el<HTMLDetailsElement>("report-details").open = false;
  }

  el<HTMLElement>("report-year").textContent = String(report.year);
  el<HTMLElement>("report-event").textContent = eventSummary(report);
  text("report-event-summary", eventSummary(report));
  el<SVGUseElement>("report-event-icon").setAttribute(
    "href",
    `#icon-${eventIcon(report.event)}`,
  );
  el<HTMLElement>("report-harvest").textContent = tons(report.harvestTons);
  el<HTMLElement>("report-consumption").textContent = tons(
    report.consumptionTons,
  );
  el<HTMLElement>("report-available").textContent = tons(
    report.availableFoodTons,
  );

  // A Milestone Year leads with the Milestone in gold beside a trophy.
  const headline = reportHeadline(report, CONFIG.startingPopulation);
  section.classList.toggle("milestone", headline.milestone);
  text("report-outcome-lead", headline.lead);
  text("report-famine", headline.context);
  el<SVGUseElement>("report-hero-icon").setAttribute(
    "href",
    headline.milestone ? "#icon-trophy" : "#icon-people",
  );
  el<HTMLElement>("milestone-banner").hidden = report.milestoneLevel === null;
  text(
    "milestone-text",
    report.milestoneLevel === null
      ? ""
      : milestoneMessage(report.milestoneLevel),
  );

  el<HTMLElement>("report-pop-row").hidden = !state.collapsed;
  text("report-pop-change", populationTransition(report));
  const settled = report.settlementCostCoins ?? 0;
  costLine(
    "report-settlement",
    settled,
    report.famine === "none"
      ? `${cost(settled)} (${newcomers(report.settlersArrived ?? 0)})`
      : `${cost(settled)} (nobody came: Famine)`,
  );
  const civic = report.civicUpkeepCoins ?? 0;
  costLine("report-civic", civic, cost(civic));
  const reclaimed = report.reclamationCostCoins ?? 0;
  costLine(
    "report-reclamation",
    reclaimed,
    `${cost(reclaimed)} (${hectares(report.reclaimedHectares ?? 0)})`,
  );
  costLine("report-seeds", report.seedCostCoins, cost(report.seedCostCoins));
  costLine(
    "report-fertilizer",
    report.fertilizerCostCoins,
    cost(report.fertilizerCostCoins),
  );
  costLine(
    "report-prep",
    report.landPrepCostCoins,
    cost(report.landPrepCostCoins),
  );
  costLine(
    "report-upkeep",
    report.storageUpkeepCoins,
    cost(report.storageUpkeepCoins),
  );
  costLine(
    "report-technologies",
    report.technologyCostCoins,
    `${cost(report.technologyCostCoins)} (${report.technologiesPurchased.map((id) => TECHNOLOGY_NAMES[id]).join(", ")})`,
  );
  // A Technology bought for nothing (a tuned price) is still named.
  el<HTMLElement>("report-technologies").parentElement?.toggleAttribute(
    "hidden",
    report.technologiesPurchased.length === 0,
  );
  // A Year that paid for nothing drops the Spending heading as well.
  const spending = el<HTMLTableSectionElement>("report-spending");
  spending.hidden = [...spending.rows].slice(1).every((row) => row.hidden);
  el<HTMLElement>("report-export").textContent =
    `${tons(report.exportTons)} for +${coins(report.exportIncomeCoins)}`;
  el<HTMLElement>("report-carryover").textContent = coins(
    report.budgetCarryOverCoins,
  );
  el<HTMLElement>("report-tax").textContent =
    `+${coins(report.budgetRevenueCoins)}`;
  el<HTMLElement>("report-new-budget").textContent = coins(state.budgetCoins);
}

function renderCollapse(state: GameState): void {
  const section = el<HTMLElement>("collapse-summary");
  // The final Year's detailed accounting sits beneath Run length and Score.
  const details = el<HTMLDetailsElement>("report-details");
  if (!state.collapsed) {
    section.hidden = true;
    el<HTMLElement>("report").append(details);
    return;
  }
  section.hidden = false;
  section.insertBefore(details, el("collapse-restart-btn"));
  const summary = collapseSummary(save, CONFIG.startingPopulation);
  text("collapse-cause", summary.cause);
  text("collapse-event", summary.event);
  el<HTMLElement>("collapse-event").hidden = summary.event === "";
  text("collapse-length", summary.runLength);
  text("collapse-score", summary.score);
}

function render(): void {
  const latest = save.eventLog.at(-1)?.result;
  if (latest) renderReport(latest);
  else el<HTMLElement>("report").hidden = true;
  renderStats();
  renderPlan(save.state);
  renderCountry(
    save.state,
    !save.pendingTurn &&
      !save.state.collapsed &&
      (planEdited || save.eventLog.length === 0)
      ? readPlanInputs(save.state)
      : undefined,
  );
  renderAllocation();
  renderCollapse(save.state);
  renderEventLog();
  renderSaveStatus();
}

function renderCountry(state: GameState, preview?: PlayerPlan): void {
  const latest = save.eventLog.at(-1);
  const cultivated =
    preview?.cultivatedHectares ??
    save.pendingTurn?.plan.cultivatedHectares ??
    latest?.cultivatedHectares;
  const year = save.pendingTurn?.result.report.year ?? latest?.year;
  const fraction =
    cultivated !== undefined && state.arableLandHectares > 0
      ? Math.min(1, cultivated / state.arableLandHectares)
      : 0;
  const last = save.pendingTurn?.result.report ?? save.eventLog.at(-1);
  const population =
    save.pendingTurn?.result.report.populationEnd ?? state.population;
  renderLandscape(
    el<SVGSVGElement>("country-svg"),
    state,
    cultivated,
    preview ? "none" : (last?.event ?? "none"),
    population,
  );
  // The caption says only what the legend cannot: which picture this is, land
  // arriving next Year and faded houses. The hectares stay in the legend; the
  // landscape's accessible label keeps the cultivated share.
  const picture = preview
    ? "Plan preview"
    : cultivated === undefined
      ? year === undefined
        ? "No harvest resolved yet"
        : `Year ${year}: cultivation was not recorded in this legacy save`
      : save.pendingTurn
        ? "This Year's harvest"
        : `Year ${year} harvest`;
  const share =
    cultivated === undefined
      ? ""
      : `: ${formatCount(cultivated)} of ${formatCount(state.arableLandHectares)} ha cultivated (${Math.round(fraction * 100)}%)`;
  const arriving = preview
    ? preview.preparedHectares + (preview.reclaimedHectares ?? 0)
    : 0;
  const notes = [
    ...(arriving > 0
      ? [`${hectares(arriving)} of new land available next Year.`]
      : []),
    ...(villageHouses(population, state.highestPopulation).faded > 0
      ? ["Faded houses show Population lost since its peak."]
      : []),
  ];
  el<HTMLElement>("country-caption").textContent = [
    `${picture}.`,
    ...notes,
  ].join(" ");
  el<SVGElement>("country-svg").setAttribute(
    "aria-label",
    [`${picture}${share}.`, ...notes].join(" "),
  );
  text(
    "land-cultivated",
    cultivated === undefined ? "Unknown" : hectares(cultivated),
  );
  text(
    "land-prepared",
    preparedLand(
      state.preparedLandHectares,
      save.pendingTurn
        ? save.pendingTurn.result.state.preparedLandHectares -
            state.preparedLandHectares
        : 0,
    ),
  );
  text(
    "land-unprepared",
    hectares(state.arableLandHectares - state.preparedLandHectares),
  );
  const level = Math.max(
    1,
    Math.floor(
      Math.log2(
        Math.max(1, state.highestPopulation / CONFIG.startingPopulation),
      ),
    ) + 1,
  );
  const threshold = CONFIG.startingPopulation * 2 ** level;
  // Milestone progress is a planning aid; the Collapse summary carries the Score.
  el<HTMLElement>("milestone-meter").hidden = state.collapsed;
  text("milestone-target", `${formatCount(threshold)} people`);
  text("milestone-score", formatCount(state.highestPopulation));
  const progress = el<HTMLProgressElement>("milestone-progress");
  cancelAnimationFrame(meterAnimation);
  el<HTMLElement>("milestone-meter").classList.remove("celebrate");
  progress.max = threshold;
  progress.value = Math.min(population, threshold);
  progress.setAttribute(
    "aria-valuetext",
    `${formatCount(population)} of ${formatCount(threshold)} people`,
  );
  const landmarks = el<HTMLElement>("country-technologies");
  landmarks.hidden = state.ownedTechnologies.length === 0;
  landmarks.textContent = `In your landscape: ${state.ownedTechnologies.map((id) => TECHNOLOGY_NAMES[id]).join(", ")}`;
}

// The running Milestone meter animation frame, cancelled by any later render.
let meterAnimation = 0;

/** Fill the Milestone meter to the target just reached, then reset it and fill
 * to the new value toward the next target. Reduced motion keeps the final state
 * that renderCountry already drew. */
function celebrateMilestone(report: YearReport): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const meter = el<HTMLElement>("milestone-meter");
  const progress = el<HTMLProgressElement>("milestone-progress");
  const final = { value: progress.value, max: progress.max };
  // Fill from the Year's opening Population to the threshold just reached.
  const reached = CONFIG.startingPopulation * 2 ** (report.milestoneLevel ?? 0);
  const from = {
    value: Math.min(report.populationStart, reached),
    max: reached,
  };
  const phase = 600; // ms for each of the fill and the refill
  const start = performance.now();
  meter.classList.add("celebrate");
  const step = (now: number): void => {
    const t = Math.min(1, (now - start) / phase);
    if (t < 1) {
      progress.max = from.max;
      progress.value = from.value + (from.max - from.value) * t;
    } else {
      const u = Math.min(1, (now - start - phase) / phase);
      progress.max = final.max;
      progress.value = final.value * u;
      if (u >= 1) {
        meter.classList.remove("celebrate");
        return;
      }
    }
    meterAnimation = requestAnimationFrame(step);
  };
  meterAnimation = requestAnimationFrame(step);
}

function renderEventLog(): void {
  const table = el<HTMLTableElement>("event-log");
  const body = table.tBodies[0];
  if (!body) return;
  const rows = chronicleRows(save.eventLog);
  body.textContent = "";
  table.hidden = rows.length === 0;
  // A committed Harvest awaiting allocation has already begun the story.
  el<HTMLElement>("empty-history").hidden =
    rows.length > 0 || save.pendingTurn !== undefined;
  for (const row of rows) {
    const tr = document.createElement("tr");
    tr.classList.add(row.eventType);
    if (row.famine) tr.classList.add("famine");
    const year = document.createElement("th");
    year.scope = "row";
    year.textContent = row.year;
    tr.appendChild(year);
    const cells: [string, string][] = [
      ["event-cell", row.event],
      ["harvest-cell", row.harvest],
      ["population-cell", row.population],
      ["budget-cell", row.budget],
    ];
    for (const [className, value] of cells) {
      const cell = document.createElement("td");
      cell.className = className;
      cell.textContent = value;
      if (value === UNKNOWN) cell.classList.add("unknown");
      tr.appendChild(cell);
    }
    if (row.famine) {
      const tag = document.createElement("span");
      tag.className = "famine-tag";
      tag.textContent = row.famine;
      tr.querySelector(".population-cell")?.appendChild(tag);
    }
    body.appendChild(tr);
  }
}

function confirmPlan(): void {
  if (persistenceBlocked() || save.state.collapsed || save.pendingTurn) return;
  const plan = readPlanInputs(save.state);
  if (!productionCosts(save.state, plan, CONFIG).affordable) return;
  save.pendingTurn = beginTurn(
    save.state,
    plan,
    turnSeed(save.runSeed, save.state.year),
    CONFIG,
  );
  planEdited = false;
  saveFailed = !persist(save);
  render();
  void sound.play("harvest");
  focusPanel("allocation");
}

function confirmAllocation(): void {
  const pending = save.pendingTurn;
  if (!pending || persistenceBlocked()) return;
  const amount = el<HTMLInputElement>("plan-store").valueAsNumber;
  if (
    !Number.isFinite(amount) ||
    amount < pending.minStoreTons ||
    amount > pending.maxStoreTons
  )
    return;
  const result = finishTurn(pending, amount, CONFIG);
  save.state = result.state;
  planEdited = false;
  delete save.pendingTurn;
  save.eventLog.push({
    year: result.report.year,
    event: result.report.event,
    summary: eventSummary(result.report),
    cultivatedHectares: pending.plan.cultivatedHectares,
    result,
  });
  saveFailed = !persist(save);
  renderReport(result);
  render();
  if (result.report.milestoneLevel !== null && !save.state.collapsed)
    celebrateMilestone(result.report);
  void sound.play(
    result.report.milestoneLevel !== null
      ? "milestone"
      : result.report.famine === "none"
        ? "growth"
        : "famine",
  );
  focusPanel(save.state.collapsed ? "collapse-summary" : "report");
}

/** Open How to play from any screen and move focus to it. */
function openHelp(): void {
  const help = el<HTMLDetailsElement>("how-to-play");
  help.open = true;
  const summary = help.querySelector<HTMLElement>("summary");
  summary?.focus({ preventScroll: true });
  help.scrollIntoView({ block: "nearest" });
}

// The button that opened the Restart dialog; focus returns there when it closes.
let restartOpener: HTMLButtonElement | undefined;

function restart(event: MouseEvent): void {
  if (persistenceBlocked()) return;
  restartOpener = event.currentTarget as HTMLButtonElement;
  text("restart-warning", restartWarning(save));
  const dialog = el<HTMLDialogElement>("restart-dialog");
  dialog.returnValue = "";
  dialog.showModal();
  // Keeping the run is the safe default.
  el<HTMLButtonElement>("restart-cancel-btn").focus();
}

// Escape and "Keep playing" leave the run, including a pending allocation,
// untouched; only "Restart run" replaces it.
function closeRestartDialog(): void {
  const opener = restartOpener;
  restartOpener = undefined;
  if (
    el<HTMLDialogElement>("restart-dialog").returnValue === "restart" &&
    !persistenceBlocked()
  ) {
    restartCandidate = newSave();
    retryPersistence();
  }
  if (persistenceBlocked()) el<HTMLButtonElement>("retry-save-btn").focus();
  else if (opener?.checkVisibility() && !opener.disabled) opener.focus();
  else focusPanel("production");
}

// Keep Tab and Shift+Tab cycling between the dialog's two actions.
function trapRestartFocus(event: KeyboardEvent): void {
  if (event.key !== "Tab") return;
  const first = el<HTMLButtonElement>("restart-cancel-btn");
  const last = el<HTMLButtonElement>("restart-confirm-btn");
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function retryPersistence(): void {
  if (readFailed) {
    const loaded = loadSave();
    readFailed = loaded === undefined;
    if (!readFailed) save = loaded ?? newSave();
  } else if (restartCandidate) {
    if (persist(restartCandidate)) {
      save = restartCandidate;
      planEdited = false;
      restartCandidate = undefined;
      el<HTMLElement>("report").hidden = true;
    }
  } else {
    saveFailed = !persist(save);
  }
  render();
}

function init(): void {
  createLandscape(el<SVGSVGElement>("country-svg"));
  el<HTMLButtonElement>("retry-save-btn").addEventListener(
    "click",
    retryPersistence,
  );
  for (const id of PRODUCTION_INPUT_IDS) {
    productionInput(id).addEventListener("input", () => {
      planEdited = true;
      lastPlanChange = PRODUCTION_INPUTS[id];
      updatePlanPreview(save.state);
    });
    el<HTMLInputElement>(`${id}-slider`).addEventListener("input", () => {
      productionInput(id).value = el<HTMLInputElement>(`${id}-slider`).value;
      planEdited = true;
      lastPlanChange = PRODUCTION_INPUTS[id];
      updatePlanPreview(save.state);
    });
  }
  for (const techId of TECHNOLOGY_IDS) {
    el<HTMLInputElement>(`tech-${techId}`).addEventListener("change", () => {
      lastPlanChange = techId;
      updatePlanPreview(save.state);
    });
  }
  el<HTMLInputElement>("plan-store").addEventListener(
    "input",
    updateAllocationPreview,
  );
  el<HTMLInputElement>("plan-store-slider").addEventListener("input", () => {
    el<HTMLInputElement>("plan-store").value =
      el<HTMLInputElement>("plan-store-slider").value;
    updateAllocationPreview();
  });
  for (const [id, bound] of [
    ["store-min-btn", "minStoreTons"],
    ["store-max-btn", "maxStoreTons"],
  ] as const) {
    el<HTMLButtonElement>(id).addEventListener("click", () => {
      if (!save.pendingTurn) return;
      el<HTMLInputElement>("plan-store").value = String(
        save.pendingTurn[bound],
      );
      updateAllocationPreview();
    });
  }
  el<HTMLButtonElement>("cultivate-all-btn").addEventListener("click", () => {
    productionInput("plan-hectares").value = String(
      save.state.preparedLandHectares,
    );
    planEdited = true;
    lastPlanChange = "cultivatedHectares";
    updatePlanPreview(save.state);
  });
  el<HTMLButtonElement>("fertilize-all-btn").addEventListener("click", () => {
    productionInput("plan-fertilizer").value = String(
      readPlanInputs(save.state).cultivatedHectares,
    );
    planEdited = true;
    lastPlanChange = "fertilizedHectares";
    updatePlanPreview(save.state);
  });
  for (const id of ["help-btn", "orientation-help-btn"]) {
    el<HTMLButtonElement>(id).addEventListener("click", openHelp);
  }
  el<HTMLButtonElement>("sound-btn").addEventListener("click", () => {
    sound.setEnabled(!sound.enabled);
    el<HTMLButtonElement>("sound-btn").setAttribute(
      "aria-pressed",
      String(sound.enabled),
    );
    text("sound-state", sound.enabled ? "On" : "Off");
    void sound.play("growth");
  });
  el<HTMLButtonElement>("allocate-btn").addEventListener(
    "click",
    confirmAllocation,
  );
  el<HTMLButtonElement>("confirm-btn").addEventListener("click", confirmPlan);
  el<HTMLButtonElement>("commit-bar-btn").addEventListener("click", () => {
    if (save.pendingTurn) confirmAllocation();
    else confirmPlan();
  });
  // Reserve the pinned bar's height (0 while CSS hides it) so it never covers
  // the end of the page or an input scrolled into view.
  const commitBar = el<HTMLElement>("commit-bar");
  new ResizeObserver(() => {
    document.documentElement.style.setProperty(
      "--commit-bar-height",
      `${Math.ceil(commitBar.getBoundingClientRect().height)}px`,
    );
  }).observe(commitBar);
  // While the in-page commit button is fully on screen the bar would only
  // repeat it, so CSS hides the bar but keeps its reserved height.
  const FULLY_VISIBLE = 0.99; // tolerates sub-pixel rounding
  const inPageVisible = new Set<Element>();
  const inPageObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.intersectionRatio >= FULLY_VISIBLE)
          inPageVisible.add(entry.target);
        else inPageVisible.delete(entry.target);
      }
      commitBar.classList.toggle("in-page-visible", inPageVisible.size > 0);
    },
    { threshold: [0, FULLY_VISIBLE] },
  );
  for (const id of ["confirm-btn", "allocate-btn"])
    inPageObserver.observe(el(id));
  el<HTMLButtonElement>("restart-btn").addEventListener("click", restart);
  el<HTMLButtonElement>("collapse-restart-btn").addEventListener(
    "click",
    restart,
  );
  const restartDialog = el<HTMLDialogElement>("restart-dialog");
  restartDialog.addEventListener("close", closeRestartDialog);
  restartDialog.addEventListener("keydown", trapRestartFocus);
  render();
  settleLandscape(el<SVGSVGElement>("country-svg"));
}

init();
