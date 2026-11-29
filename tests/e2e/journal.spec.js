import { test, expect } from "@playwright/test";
import { startGameServer } from "../../server.js";

let server;
let origin;
test.beforeAll(async () => {
  server = await startGameServer({
    port: 0,
    modulesDirectory: process.env.TEST_GAME_MODULES,
  });
  origin = `http://127.0.0.1:${server.address().port}`;
});
test.afterAll(async () => {
  await new Promise((done) => server.close(done));
});

async function fixture(page, { runSeed = 5, state = {} } = {}) {
  await page.goto(origin);
  await page.evaluate(
    async ({ runSeed, state }) => {
      const { newSave, persist } = await import("/dist/persistence.js");
      const save = newSave(runSeed);
      Object.assign(save.state, state);
      persist(save);
    },
    { runSeed, state },
  );
  await page.reload();
}

const stored = (page) =>
  page.evaluate(() => localStorage.getItem("growOrDie.save.v1"));

test("a fresh run opens on the viable plan, a live forecast shows the shortfall without fertilizer, and previews do not alter the save", async ({
  page,
}) => {
  await fixture(page);
  const before = await stored(page);
  await expect(page.locator("#plan-hectares")).toHaveValue("400");
  await expect(page.locator("#plan-fertilizer-slider")).toHaveValue("400");
  await expect(page.locator("#confirm-btn")).toHaveText("Resolve harvest");
  await expect(page.locator("#confirm-btn")).not.toHaveClass(/warning/);
  await page.locator("#plan-fertilizer").fill("0");
  await expect(page.locator("#forecast-available")).toHaveText("800 t");
  await expect(page.locator("#forecast-balance")).toHaveText(
    "200 t shortfall before Events",
  );
  await page.locator("#fertilize-all-btn").click();
  await expect(page.locator("#forecast-available")).toHaveText("1,600 t");
  await expect(page.locator("#forecast-balance")).toHaveText(
    "600 t Surplus before Events",
  );
  await page.getByText("Weather scenarios", { exact: true }).click();
  await expect(page.locator("#forecast-drought-balance")).toHaveText(
    "200 t shortfall",
  );
  await expect(page.locator("#forecast-flood-harvest")).toHaveText("960 t");
  await page.locator("#plan-hectares-slider").press("Home");
  await expect(page.locator("#plan-hectares")).toHaveValue("0");
  await expect(page.locator("#plan-fertilizer")).toHaveValue("0");
  await expect(page.locator("#plan-fertilizer-slider")).toHaveAttribute(
    "max",
    "0",
  );
  await expect(page.locator("#land-cultivated")).toHaveText("0 ha");
  await page.locator("#plan-hectares").fill("125");
  await expect(page.locator("#plan-hectares-slider")).toHaveValue("125");
  // The caption names the picture; the hectares stay in the legend and the
  // landscape's accessible label.
  await expect(page.locator("#country-caption")).toHaveText("Plan preview.");
  await expect(page.locator("#land-cultivated")).toHaveText("125 ha");
  await expect(page.locator("#country-svg")).toHaveAttribute(
    "aria-label",
    "Plan preview: 125 of 2,000 ha cultivated (6%).",
  );
  await page.locator("#plan-prep").fill("100");
  await expect(page.locator("#plan-error")).toBeVisible();
  await expect(page.locator("#confirm-btn")).toBeDisabled();
  await expect(page.locator("#country-caption")).toContainText(
    "100 ha of new land available next Year",
  );
  expect(await stored(page)).toBe(before);
});

test("land prepared this Year shows as arriving during allocation and after reload", async ({
  page,
}) => {
  await fixture(page, { state: { budgetCoins: 20000 } });
  const prepared = page.locator("#land-prepared");
  await expect(prepared).toHaveText("400 ha");
  await page.locator("#plan-prep").fill("136");
  await page.locator("#confirm-btn").click();
  await expect(page.locator("#allocate-btn")).toBeVisible();
  await expect(prepared).toHaveText("400 ha (+136 ha next Year)");
  await page.reload();
  await expect(prepared).toHaveText("400 ha (+136 ha next Year)");
  await page.locator("#allocate-btn").click();
  await expect(prepared).toHaveText("536 ha");
});

const barBox = async (page, id) =>
  page.locator(`#${id}`).evaluate((node) => {
    const { x, width } = node.getBoundingClientRect();
    return { x, width };
  });

test("the food forecast is one labelled bar with a Consumption marker and a visible drought outcome", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); // settle bar widths
  await fixture(page);
  await page.locator("#plan-fertilizer").fill("0");
  const meter = page.locator("#forecast-food-meter");
  await expect(page.getByText("Green: Harvest")).toHaveCount(0);
  await expect(page.locator("#forecast-consumption-meter")).toHaveCount(0);
  await expect(meter).toHaveAccessibleDescription(
    "Available food 800 tons (Harvest 800 tons plus opening Storage 0 tons) against Consumption 1,000 tons: 200 tons shortfall before Events.",
  );
  await expect(page.locator("#forecast-harvest")).toHaveText("800 t");
  await expect(page.locator("#forecast-storage")).toHaveText("0 t");
  await expect(page.locator("#forecast-consumption")).toHaveText("1,000 t");
  await expect(page.locator("#forecast-drought-outcome")).toBeVisible();
  await expect(page.locator("#forecast-drought-outcome")).toHaveText(
    "Drought: 400 t Harvest · 600 t shortfall",
  );
  const bar = await barBox(page, "forecast-food-meter");
  const shortfall = await barBox(page, "forecast-shortfall-bar");
  expect(shortfall.width / bar.width).toBeCloseTo(0.2, 1);
  const marker = await barBox(page, "forecast-consumption-marker");
  expect(marker.x + marker.width / 2).toBeCloseTo(bar.x + bar.width, 0);

  await fixture(page, { state: { storageTons: 400 } });
  await expect(meter).toHaveAccessibleDescription(
    "Available food 2,000 tons (Harvest 1,600 tons plus opening Storage 400 tons) against Consumption 1,000 tons: 1,000 tons Surplus before Events.",
  );
  await expect(page.locator("#forecast-drought-outcome")).toHaveText(
    "Drought: 800 t Harvest · 200 t Surplus",
  );
  await expect(
    page.locator("details:has(.scenario-table)"),
  ).not.toHaveAttribute("open");
  const surplusBar = await barBox(page, "forecast-food-meter");
  const storage = await barBox(page, "forecast-storage-bar");
  expect(storage.width / surplusBar.width).toBeCloseTo(0.2, 1);
  expect((await barBox(page, "forecast-shortfall-bar")).width).toBe(0);
  const surplusMarker = await barBox(page, "forecast-consumption-marker");
  expect(surplusMarker.x + surplusMarker.width / 2).toBeCloseTo(
    surplusBar.x + surplusBar.width / 2,
    0,
  );
});

for (const colorScheme of ["light", "dark"]) {
  test(`food bar segments and the Consumption marker meet 3:1 contrast in ${colorScheme} mode`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await fixture(page);
    const ratios = await page.evaluate(() => {
      const rgb = (id, property = "background-color") =>
        getComputedStyle(document.querySelector(id))
          .getPropertyValue(property)
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number);
      const luminance = (channels) => {
        const [r, g, b] = channels.map((value) => {
          const c = value / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const contrast = (a, b) => {
        const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (high + 0.05) / (low + 0.05);
      };
      const surround = rgb("#production");
      return Object.fromEntries(
        [
          "#forecast-harvest-bar",
          "#forecast-storage-bar",
          "#forecast-shortfall-bar",
          "#forecast-consumption-marker",
        ].map((id) => [id, contrast(rgb(id), surround)]),
      );
    });
    for (const ratio of Object.values(ratios)) {
      expect(ratio).toBeGreaterThanOrEqual(3);
    }
  });
}

test("production inputs show the affordable maximum and an inline overspend message", async ({
  page,
}) => {
  await fixture(page);
  await expect(page.locator("#plan-hectares-affordable")).toHaveText(
    "Up to 400 ha affordable",
  );
  await expect(page.locator("#plan-fertilizer-affordable")).toHaveText(
    "Up to 400 ha affordable",
  );
  await expect(page.locator("#plan-prep-affordable")).toHaveText(
    "Up to 33 ha affordable",
  );
  const prepSlider = page.locator("#plan-prep-slider");
  const affordableShare = (id) =>
    page
      .locator(`#${id}-range`)
      .evaluate((node) => node.style.getPropertyValue("--affordable"));
  // The Prepare slider spans only the affordable hectares, so none of its
  // track is drawn as unaffordable; the number input still accepts more.
  await expect(prepSlider).toHaveAttribute("max", "33");
  await expect(page.locator("#plan-prep")).toHaveAttribute("max", "1600");
  expect(Number(await affordableShare("plan-prep"))).toBe(1);
  expect(Number(await affordableShare("plan-hectares"))).toBe(1);
  // A fully affordable range draws no red band at all, not even past the
  // thumb at the end of the track (#83).
  const bandShown = (id) =>
    page
      .locator(`#${id}-range`)
      .evaluate((node) => getComputedStyle(node, "::after").content !== "none");
  for (const id of ["plan-hectares", "plan-fertilizer", "plan-prep"]) {
    expect(await bandShown(id)).toBe(false);
  }
  await prepSlider.press("End");
  await expect(page.locator("#plan-prep")).toHaveValue("33");
  await prepSlider.press("ArrowLeft");
  await expect(page.locator("#plan-prep")).toHaveValue("32");
  await expect(page.locator("#plan-prep-error")).toBeHidden();

  await page.locator("#plan-prep").fill("100");
  const inline = page.locator("#plan-prep-error");
  await expect(inline).toBeVisible();
  await expect(inline).toHaveText(
    "Over Budget: at most 33 ha is affordable with the rest of this plan.",
  );
  await expect(page.locator("#plan-prep-affordable")).toHaveText(
    "Up to 33 ha affordable",
  );
  await expect(page.locator("#plan-prep")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#plan-prep")).toHaveAccessibleDescription(
    /Over Budget: at most 33 ha/,
  );
  await expect(prepSlider).toHaveAccessibleDescription(/at most 33 ha/);
  await expect(page.locator("#plan-hectares-error")).toBeHidden();
  await expect(page.locator("#plan-fertilizer-error")).toBeHidden();
  await expect(page.locator("#plan-hectares-affordable")).toHaveText(
    "Up to 0 ha affordable",
  );
  expect(await bandShown("plan-hectares")).toBe(true);
  await expect(page.locator("#plan-error")).toBeVisible();
  await expect(page.locator("#confirm-btn")).toBeDisabled();

  // The slider's range does not shrink to the over-Budget entry.
  await expect(prepSlider).toHaveAttribute("max", "33");

  await page.locator("#plan-prep").fill("0");
  await expect(inline).toBeHidden();
  expect(await bandShown("plan-hectares")).toBe(false);
  await expect(page.locator("#plan-prep")).toHaveAttribute(
    "aria-invalid",
    "false",
  );
  await expect(page.locator("#plan-prep")).not.toHaveAccessibleDescription(
    /Over Budget/,
  );
  await expect(page.locator("#confirm-btn")).toBeEnabled();
});

test("selecting an unaffordable Technology shows the overspend on its card", async ({
  page,
}) => {
  await fixture(page);
  const checkbox = page.locator("#tech-highYieldSeeds");
  const message = page.locator("#tech-highYieldSeeds-error");
  await expect(message).toBeHidden();
  await expect(checkbox).toHaveAttribute("aria-invalid", "false");

  // The suggested plan leaves 2,000 of 4,000 coins; High-yield seeds costs 3,000.
  await techCard(page, "highYieldSeeds").locator(".tech-benefit").click();
  await expect(checkbox).toBeChecked();
  await expect(message).toBeVisible();
  await expect(message).toHaveText("Over Budget by 1,000 coins");
  await expect(checkbox).toHaveAttribute("aria-invalid", "true");
  await expect(checkbox).toHaveAccessibleDescription(
    /Over Budget by 1,000 coins/,
  );
  for (const id of ["plan-hectares", "plan-fertilizer", "plan-prep"]) {
    await expect(page.locator(`#${id}-error`)).toBeHidden();
    await expect(page.locator(`#${id}`)).toHaveAttribute(
      "aria-invalid",
      "false",
    );
  }
  await expect(page.locator("#plan-error")).toBeVisible();
  await expect(page.locator("#confirm-btn")).toBeDisabled();

  // "Need N coins more" is information, not an error: muted, while only the
  // overspend on the selected card uses the danger colour.
  await expect(page.locator("#tech-irrigation-status")).toHaveText(/^Need/);
  const colors = await page.evaluate(() => {
    const color = (selector) =>
      getComputedStyle(document.querySelector(selector)).color;
    return {
      need: color("#tech-irrigation-status"),
      muted: color("#plan-hectares-affordable"),
      overspend: color("#tech-highYieldSeeds-error"),
      danger: color("#plan-error"),
    };
  });
  expect(colors.need).toBe(colors.muted);
  expect(colors.overspend).toBe(colors.danger);
  expect(colors.need).not.toBe(colors.danger);

  // A production change that keeps the plan over Budget moves the message.
  await page.locator("#plan-prep").fill("10");
  await expect(message).toBeHidden();
  await expect(page.locator("#plan-prep-error")).toBeVisible();
  await page.locator("#plan-prep").fill("0");

  // Selecting it again blames the card; deselecting it clears the message.
  await checkbox.press("Space");
  await checkbox.press("Space");
  await expect(message).toBeVisible();
  await expect(page.locator("#plan-prep-error")).toBeHidden();
  await checkbox.press("Space");
  await expect(checkbox).not.toBeChecked();
  await expect(message).toBeHidden();
  await expect(checkbox).toHaveAttribute("aria-invalid", "false");
  await expect(checkbox).not.toHaveAccessibleDescription(/Over Budget/);
  await expect(page.locator("#confirm-btn")).toBeEnabled();
});

test("a production shortcut that overspends does not blame an earlier Technology", async ({
  page,
}) => {
  await fixture(page);
  await page.locator("#plan-fertilizer").fill("0");
  // 800 coins of seeds plus Granary's 2,500 fit the 4,000-coin Budget.
  await page.locator("#tech-granary").check();
  await expect(page.locator("#plan-error")).toBeHidden();
  // All cultivated adds 1,200 coins of fertilizer, taking the plan over Budget.
  await page.locator("#fertilize-all-btn").click();
  await expect(page.locator("#plan-error")).toBeVisible();
  await expect(page.locator("#tech-granary-error")).toBeHidden();
  await expect(page.locator("#tech-granary")).toHaveAttribute(
    "aria-invalid",
    "false",
  );
  await expect(page.locator("#plan-fertilizer-error")).toBeVisible();
});

test("the allocation slider preserves retained-food bounds and agrees with saved accounting", async ({
  page,
}) => {
  await fixture(page, { runSeed: 29, state: { storageTons: 2000 } });
  await expect(page.locator("#forecast-flood-balance")).toHaveText(
    "1,460 t Surplus",
  );
  await page.locator("#confirm-btn").click();
  await expect(page.locator("#allocation-event")).toContainText("Flood");
  await expect(page.locator("#stats-note")).toBeVisible();
  await expect(page.locator("#allocation-title")).toBeFocused();
  await expect(page.locator("#plan-store-range")).toHaveText(
    "500 t–1,460 t affordable · 500 t of last Year's Storage is left after feeding everyone and can't be exported, so it must stay",
  );
  await expect(page.locator("#plan-store-slider")).toHaveAttribute(
    "min",
    "500",
  );
  const pending = await stored(page);
  await page.locator("#plan-store").fill("499");
  await expect(page.locator("#allocation-error")).toBeVisible();
  await expect(page.locator("#allocate-btn")).toBeDisabled();
  await page.locator("#store-min-btn").click();
  await expect(page.locator("#plan-store")).toHaveValue("500");
  await expect(page.locator("#plan-store-slider")).toHaveValue("500");
  await page.locator("#plan-store").fill("600");
  await expect(page.locator("#allocation-exported")).toHaveText("860 t");
  await expect(page.locator("#allocation-income")).toHaveText("8,600 coins");
  await expect(page.locator("#allocation-upkeep")).toHaveText("600 coins");
  await expect(page.locator("#allocation-next-budget")).toHaveText(
    "14,200 coins",
  );
  expect(await stored(page)).toBe(pending);
  await page.reload();
  expect(await stored(page)).toBe(pending);
  await page.locator("#plan-store").fill("600");
  await page.locator("#allocate-btn").click();
  await expect(page.locator("#report-title")).toBeFocused();
  await expect(page.locator("#stat-budget")).toHaveText("14,200 coins");
  await expect(page.locator("#stat-storage")).toHaveText("600 t");
  await expect(page.locator("#stats-note")).toBeHidden();
});

test("allocation defaults to the minimum Storage and previews both extremes", async ({
  page,
}) => {
  await fixture(page);
  await page.locator("#confirm-btn").click();
  const pending = await stored(page);
  const checkDefault = async () => {
    await expect(page.locator("#plan-store")).toHaveValue("0");
    await expect(page.locator("#plan-store-slider")).toHaveValue("0");
    await expect(page.locator("#plan-store")).toHaveAttribute("max", "600");
    await expect(page.locator("#allocation-exported")).toHaveText("600 t");
    await expect(page.locator("#allocation-next-budget")).toHaveText(
      "12,200 coins",
    );
    await expect(page.locator("#store-min-outcome")).toHaveText("0 t kept");
    await expect(page.locator("#store-max-outcome")).toHaveText("600 t kept");
  };
  await checkDefault();
  await page.locator("#store-max-btn").click();
  await expect(page.locator("#plan-store")).toHaveValue("600");
  await expect(page.locator("#allocation-next-budget")).toHaveText(
    "5,600 coins",
  );
  await expect(page.locator("#store-min-outcome")).toHaveText("0 t kept");
  expect(await stored(page)).toBe(pending);
  await page.reload();
  expect(await stored(page)).toBe(pending);
  await checkDefault();
  await page.locator("#allocate-btn").click();
  await expect(page.locator("#stat-budget")).toHaveText("12,200 coins");
  await expect(page.locator("#stat-storage")).toHaveText("0 t");
});

test("each outcome screen has one headline led by the key number and a readable stat row", async ({
  page,
}) => {
  const fontSize = async (id) =>
    Number.parseFloat(
      await page
        .locator(id)
        .evaluate((node) => getComputedStyle(node).fontSize),
    );
  await fixture(page);
  await page.locator("#confirm-btn").click();
  await expect(page.locator("#allocation-title")).toBeFocused();
  await expect(page.locator("#allocation-outcome-lead")).toHaveText(
    "+50 people",
  );
  // The Population transition joins the Famine outcome instead of a stat.
  await expect(page.locator("#allocation-famine")).toHaveText(
    "No famine · 1,000 → 1,050",
  );
  // The Event is stated once, as supporting context.
  await expect(page.locator("#allocation-event")).toHaveText("No event");
  await expect(page.locator("#allocation")).not.toContainText(
    /ordinary year|people are fed/i,
  );
  await expect(page.locator("#allocation h3")).toHaveCount(0);
  expect(await fontSize("#allocation-outcome-lead")).toBeGreaterThanOrEqual(24);
  const statSize = await fontSize("#allocation-harvest");
  expect(statSize).toBeGreaterThanOrEqual(16);
  expect(await fontSize("#allocation-price")).toBe(statSize);

  await page.locator("#allocate-btn").click();
  await expect(page.locator("#report-title")).toBeFocused();
  await expect(page.locator("#report-outcome-lead")).toHaveText("+50 people");
  await expect(page.locator("#report-famine")).toHaveText("No famine");
  // While planning the report is a compact strip: the header already shows
  // Population, Storage and Budget.
  await expect(page.locator("#report-event-summary")).toHaveText("No event");
  await expect(page.locator("#report-stats")).toBeHidden();

  // Famine leads with the shortfall in tons and names it in words.
  await fixture(page);
  await page.locator("#plan-hectares").fill("300");
  await page.locator("#plan-fertilizer").fill("0");
  await page.locator("#confirm-btn").click();
  await expect(page.locator("#allocation-outcome-lead")).toHaveText(
    "400 t shortfall",
  );
  await expect(page.locator("#allocation-famine")).toHaveText(
    /^Partial famine · /,
  );
  await page.locator("#allocate-btn").click();
  await expect(page.locator("#report-outcome-lead")).toHaveText(
    "400 t shortfall",
  );
  await expect(page.locator("#report-famine")).toHaveText("Partial famine");
});

test("the next Year carries the previous plan forward and Resolve warns about a forecast shortfall", async ({
  page,
}) => {
  await fixture(page);
  const confirm = page.locator("#confirm-btn");
  await page.locator("#plan-fertilizer").fill("0");
  await expect(confirm).toHaveText("Resolve with 200 t shortfall");
  await expect(confirm).toHaveClass(/warning/);
  await expect(confirm).toBeEnabled();
  await page.locator("#fertilize-all-btn").click();
  await expect(confirm).toHaveText("Resolve harvest");
  await expect(confirm).not.toHaveClass(/warning/);
  await confirm.click();
  await page.locator("#store-min-btn").click();
  await page.locator("#allocate-btn").click();
  await expect(page.locator("#stat-year")).toHaveText("2");
  await expect(page.locator("#plan-hectares")).toHaveValue("400");
  await expect(page.locator("#plan-fertilizer")).toHaveValue("400");
  await expect(page.locator("#plan-fertilizer-slider")).toHaveValue("400");
  await expect(page.locator("#plan-prep")).toHaveValue("0");
  await expect(confirm).toHaveText("Resolve harvest");
  await expect(confirm).not.toHaveClass(/warning/);
  await page.locator("#plan-fertilizer").fill("0");
  await expect(page.locator("#forecast-balance")).toHaveText(
    "250 t shortfall before Events",
  );
  await expect(confirm).toHaveText("Resolve with 250 t shortfall");
  await expect(confirm).toHaveClass(/warning/);
  await expect(confirm).toBeEnabled();
  await page.reload();
  await expect(page.locator("#plan-fertilizer")).toHaveValue("400");
  await page.locator("#plan-fertilizer").fill("0");
  await confirm.click();
  await expect(page.locator("#allocation")).toBeVisible();
});

test("the Storage helper names the Budget left when it limits Storage", async ({
  page,
}) => {
  await fixture(page);
  await page.locator("#tech-irrigation").check();
  await page.locator("#confirm-btn").click();
  await expect(page.locator("#allocation-surplus")).toHaveText("600 t");
  await expect(page.locator("#plan-store")).toBeDisabled();
  await expect(page.locator("#plan-store-range")).toHaveText(
    "None of the Surplus is affordable: your plan left 0 coins for upkeep at 1 coin/t",
  );

  await fixture(page, { state: { budgetCoins: 4014 } });
  await page.locator("#tech-irrigation").check();
  await page.locator("#confirm-btn").click();
  await expect(page.locator("#plan-store-range")).toHaveText(
    "0 t–14 t affordable: your plan left 14 coins for upkeep at 1 coin/t",
  );
});

test("Technology cards and landmarks respect next-Turn timing", async ({
  page,
}) => {
  await fixture(page, { state: { budgetCoins: 10000 } });
  await page.locator("#tech-highYieldSeeds").check();
  await page.locator("#tech-irrigation").check();
  await expect(page.locator("#tech-highYieldSeeds-status")).toContainText(
    "Selected",
  );
  await expect(page.locator("#forecast-ordinary-harvest")).toHaveText(
    "1,600 t",
  );
  await expect(page.locator("#forecast-drought-harvest")).toHaveText("800 t");
  await expect(page.locator("#landmark-irrigation")).toHaveAttribute(
    "display",
    "none",
  );
  await page.locator("#confirm-btn").click();
  await page.locator("#allocate-btn").click();
  await page.locator("#fertilize-all-btn").click();
  await expect(page.locator("#tech-highYieldSeeds-status")).toHaveText("Owned");
  await expect(page.locator("#landmark-irrigation")).not.toHaveAttribute(
    "display",
    "none",
  );
  await expect(page.locator("#forecast-ordinary-harvest")).toHaveText(
    "2,400 t",
  );
  await expect(page.locator("#forecast-drought-harvest")).toHaveText("1,800 t");
  await page.reload();
  await expect(page.locator("#country-technologies")).toContainText(
    "High-yield seeds",
  );
  await expect(page.locator("#tech-highYieldSeeds")).toBeDisabled();
});

test("keyboard reaches every Technology before Resolve harvest, and Technologies hide during allocation", async ({
  page,
}) => {
  await fixture(page);
  const technologies = await page
    .locator("#technologies input[type=checkbox]")
    .evaluateAll((inputs) => inputs.map((input) => input.id));
  expect(technologies.length).toBeGreaterThan(0);
  const reached = [];
  await page.locator("#plan-prep").focus();
  for (let i = 0; i < 100; i++) {
    await page.keyboard.press("Tab");
    const id = await page.evaluate(() => document.activeElement?.id);
    if (id === "confirm-btn") break;
    if (technologies.includes(id)) reached.push(id);
  }
  await expect(page.locator("#confirm-btn")).toBeFocused();
  expect(reached).toEqual(technologies);
  await page.locator("#confirm-btn").click();
  await expect(page.locator("#allocation")).toBeVisible();
  await expect(page.locator("#technologies")).toBeHidden();
});

const techCard = (page, id) =>
  page.locator(".tech-row").filter({ has: page.locator(`#tech-${id}`) });

test("Technology cards are concise and toggle from anywhere except when Owned", async ({
  page,
}) => {
  await fixture(page, {
    state: { budgetCoins: 4000, ownedTechnologies: ["granary"] },
  });
  await page.locator("#plan-fertilizer").fill("0");
  const irrigation = techCard(page, "irrigation");
  await expect(irrigation.locator(".tech-name")).toHaveText("Irrigation");
  await expect(irrigation.locator(".tech-cost")).toHaveText("2,000 coins");
  await expect(irrigation.locator(".tech-benefit")).toHaveText(
    "50% less Yield lost to drought",
  );
  for (const row of await page.locator(".tech-row").all()) {
    await expect(row.locator(".tech-benefit")).toHaveCount(1);
    await expect(row).not.toContainText("starts next");
  }
  // Affordable, unselected cards carry no status line.
  await expect(page.locator("#tech-irrigation-status")).toBeHidden();
  const checkbox = page.getByRole("checkbox", {
    name: "Irrigation",
    exact: true,
  });
  await expect(checkbox).toHaveAccessibleDescription(
    /2,000 coins.*50% less Yield lost to drought/,
  );

  // 800 coins of seeds leave 3,200: High-yield seeds leaves 200 for the rest.
  await techCard(page, "highYieldSeeds").locator(".tech-benefit").click();
  await expect(page.locator("#tech-highYieldSeeds")).toBeChecked();
  await expect(page.locator("#tech-highYieldSeeds-status")).toHaveText(
    "Selected",
  );
  await expect(page.locator("#tech-irrigation-status")).toHaveText(
    "Need 1,800 coins more",
  );
  await expect(irrigation).toHaveClass(/unaffordable/);
  await techCard(page, "highYieldSeeds").locator(".tech-cost").click();
  await expect(page.locator("#tech-highYieldSeeds")).not.toBeChecked();
  await expect(page.locator("#tech-highYieldSeeds-status")).toBeHidden();

  // Clicking the card's padding (top-left corner) toggles it as well.
  await irrigation.click({ position: { x: 4, y: 4 } });
  await expect(checkbox).toBeChecked();
  await checkbox.press("Space");
  await expect(checkbox).not.toBeChecked();

  const granary = techCard(page, "granary");
  await expect(page.locator("#tech-granary-status")).toHaveText("Owned");
  // Playwright treats a disabled control's label as disabled; force a real click.
  await granary.locator(".tech-benefit").click({ force: true });
  await expect(page.locator("#tech-granary")).toBeChecked();
  await expect(page.locator("#tech-granary")).toBeDisabled();
  await expect(page.locator("#plan-tech-cost")).toHaveText("0 coins");
});

for (const colorScheme of ["light", "dark"]) {
  test(`Technology cost and status text meet WCAG AA contrast in ${colorScheme} mode`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ colorScheme });
    const page = await context.newPage();
    await fixture(page, {
      state: { budgetCoins: 4000, ownedTechnologies: ["granary"] },
    });
    await page.locator("#tech-highYieldSeeds").check();
    await expect(page.locator("#tech-irrigation-status")).toHaveText(/^Need/);
    const ratios = await page.evaluate(() => {
      const luminance = (value) => {
        const [r, g, b] = value
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map((c) => {
            const s = Number(c) / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const backdrop = (node) => {
        for (let n = node; n; n = n.parentElement) {
          const bg = getComputedStyle(n).backgroundColor;
          if (bg !== "rgba(0, 0, 0, 0)") return bg;
        }
        return getComputedStyle(document.body).backgroundColor;
      };
      return [
        "#tech-irrigation-cost",
        "#tech-irrigation-status",
        "#tech-highYieldSeeds-cost",
        "#tech-highYieldSeeds-status",
        "#tech-granary-cost",
        "#tech-granary-status",
      ].map((selector) => {
        const node = document.querySelector(selector);
        const [hi, lo] = [
          luminance(getComputedStyle(node).color),
          luminance(backdrop(node)),
        ].sort((x, y) => y - x);
        return { selector, ratio: (hi + 0.05) / (lo + 0.05) };
      });
    });
    for (const { selector, ratio } of ratios) {
      expect(ratio, selector).toBeGreaterThanOrEqual(4.5);
    }
    await context.close();
  });
}

test("Collapse replaces planning and supports a confirmed restart without losing history on cancellation", async ({
  page,
}) => {
  await fixture(page);
  await page.locator("#plan-hectares-slider").press("Home");
  await page.locator("#confirm-btn").click();
  await page.locator("#allocate-btn").click();
  await expect(page.locator("#collapse-title")).toBeFocused();
  await expect(page.locator("#production")).toBeHidden();
  await expect(page.locator("#technologies")).toBeHidden();
  await expect(page.locator("#collapse-summary")).toBeVisible();
  await expect(page.locator("#turn-status")).toHaveText(/^Run complete/);
  const collapsed = await stored(page);
  await page.locator("#collapse-restart-btn").click();
  await expect(page.locator("#restart-dialog")).toContainText(
    "Its chronicle of 1 Year will be cleared.",
  );
  await page.keyboard.press("Escape");
  await expect(page.locator("#collapse-restart-btn")).toBeFocused();
  expect(await stored(page)).toBe(collapsed);
  await page.reload();
  await expect(page.locator("#production")).toBeHidden();
  // Only the Collapse panel and the chronicle describe the final Year; its
  // detailed accounting moves into the Collapse panel's disclosure.
  await expect(page.locator("#report")).toBeHidden();
  const details = page.locator("#collapse-summary #report-details");
  await expect(details).toBeVisible();
  await expect(page.locator("#collapse-summary")).toHaveText(
    /Final Score[\s\S]*Harvest, Event & Budget details[\s\S]*Start a new run/,
  );
  await details.locator("summary").click();
  await expect(page.locator("#report-available")).toBeVisible();
  // The header and headline are gone after Collapse, so the details keep the
  // Population change here.
  await expect(page.locator("#report-pop-change")).toHaveText(
    "1,000 → 0 (-1,000)",
  );
  await page.locator("#collapse-restart-btn").click();
  await page.locator("#restart-confirm-btn").click();
  await expect(page.locator("#production")).toBeVisible();
  await expect(page.locator("#plan-title")).toBeFocused();
  await expect(page.locator("#stat-year")).toHaveText("1");
  await expect(page.locator("#event-log tbody tr")).toHaveCount(0);
});

for (const { name, runSeed, state, hectares, cause, event, score } of [
  {
    name: "total Famine",
    runSeed: 5,
    state: {},
    hectares: "0",
    cause:
      "Total famine: Harvest 0 t and 0 t stored against 1,000 t needed. No one could be fed, so the population reached zero.",
    event: null,
    score: "1,000",
  },
  {
    name: "a fall below half the starting population",
    runSeed: 5,
    state: { population: 1277, highestPopulation: 1300, storageTons: 73 },
    hectares: "100",
    cause:
      "Partial famine: Harvest 200 t and 73 t stored against 1,277 t needed. Population fell from 1,277 to 273, below half the starting 1,000.",
    event: null,
    score: "1,300",
  },
  {
    name: "a flood that leaves the population below half",
    runSeed: 43,
    state: { storageTons: 200 },
    hectares: "100",
    cause:
      "Partial famine: Harvest 120 t and 150 t stored against 1,000 t needed. Population fell from 1,000 to 270, below half the starting 1,000.",
    event: /^Flood: /,
    score: "1,000",
  },
]) {
  test(`the Collapse summary explains ${name} with the final Year's food figures`, async ({
    page,
  }) => {
    await fixture(page, { runSeed, state });
    await expect(page.locator("#milestone-meter")).toBeVisible();
    await page.locator("#plan-hectares").fill(hectares);
    await page.locator("#plan-fertilizer").fill("0");
    await page.locator("#confirm-btn").click();
    await page.locator("#allocate-btn").click();
    await expect(page.locator("#collapse-summary")).toBeVisible();
    await expect(page.locator("#collapse-cause")).toHaveText(cause);
    if (event) await expect(page.locator("#collapse-event")).toHaveText(event);
    else await expect(page.locator("#collapse-event")).toBeHidden();
    await expect(page.locator("#collapse-length")).toHaveText("1 Year");
    await expect(page.locator("#collapse-score")).toHaveText(score);
    await expect(page.locator("#milestone-meter")).toBeHidden();
    await page.reload();
    await expect(page.locator("#collapse-cause")).toHaveText(cause);
    await expect(page.locator("#milestone-meter")).toBeHidden();
    const collapsed = await stored(page);
    await page.locator("#collapse-restart-btn").click();
    await page.locator("#restart-cancel-btn").click();
    expect(await stored(page)).toBe(collapsed);
    await expect(page.locator("#collapse-cause")).toHaveText(cause);
    await page.locator("#collapse-restart-btn").click();
    await page.locator("#restart-confirm-btn").click();
    await expect(page.locator("#collapse-summary")).toBeHidden();
    await expect(page.locator("#milestone-meter")).toBeVisible();
  });
}

test("a doubling celebrates a Milestone and advances the next population goal", async ({
  page,
}) => {
  await fixture(page, {
    state: {
      population: 1950,
      highestPopulation: 1950,
      preparedLandHectares: 2000,
      budgetCoins: 20000,
    },
  });
  await expect(page.locator("#milestone-target")).toHaveText("2,000 people");
  await page.locator("#confirm-btn").click();
  await page.locator("#allocate-btn").click();
  // The report headline names the Milestone, with the change as context.
  await expect(page.locator("#report-outcome-lead")).toHaveText(
    "2,000 people — Milestone reached",
  );
  await expect(page.locator("#report-famine")).toHaveText("+98 people");
  await expect(page.locator("#report")).toHaveClass(/milestone/);
  await expect(page.locator("#report-hero-icon")).toHaveAttribute(
    "href",
    "#icon-trophy",
  );
  await expect(page.locator("#milestone-banner")).toHaveText(
    "Your population has doubled since Year 1.",
  );
  await expect(page.locator("#milestone-score")).toHaveText("2,048");
  await expect(page.locator("#milestone-target")).toHaveText("4,000 people");
  // The meter refills toward the next target and settles on the final value.
  await expect
    .poll(() =>
      page
        .locator("#milestone-progress")
        .evaluate((node) => [node.value, node.max]),
    )
    .toEqual([2048, 4000]);
  await expect(page.locator("#milestone-meter")).not.toHaveClass(/celebrate/);
  await page.reload();
  await expect(page.locator("#milestone-target")).toHaveText("4,000 people");

  // The next ordinary Year leads with the Population change again.
  await page.locator("#confirm-btn").click();
  await page.locator("#allocate-btn").click();
  await expect(page.locator("#report-year")).toHaveText("2");
  await expect(page.locator("#report-outcome-lead")).toHaveText(
    /^\+\d+ people$/,
  );
  await expect(page.locator("#report-famine")).toHaveText("No famine");
  await expect(page.locator("#report")).not.toHaveClass(/milestone/);
  await expect(page.locator("#milestone-banner")).toBeHidden();
});

test("with reduced motion the Milestone meter shows its final state at once", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await fixture(page, {
    state: {
      population: 1950,
      highestPopulation: 1950,
      preparedLandHectares: 2000,
      budgetCoins: 20000,
    },
  });
  await page.locator("#confirm-btn").click();
  await page.locator("#allocate-btn").click();
  await expect(page.locator("#milestone-banner")).toBeVisible();
  // Read synchronously after the commit: no frame of animation runs.
  expect(
    await page.locator("#milestone-progress").evaluate((node) => ({
      value: node.value,
      max: node.max,
      celebrating: node.parentElement.classList.contains("celebrate"),
      bannerAnimation: getComputedStyle(
        document.querySelector("#milestone-banner"),
      ).animationName,
    })),
  ).toEqual({
    value: 2048,
    max: 4000,
    celebrating: false,
    bannerAnimation: "none",
  });
});

test("mobile puts decisions before the landscape, respects reduced motion, and tolerates blocked audio", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.addInitScript(() => {
    window.AudioContext = class {
      constructor() {
        throw new Error("Audio blocked");
      }
    };
  });
  await fixture(page);
  const plan = await page.locator("#production").boundingBox();
  const country = await page.locator(".country").boundingBox();
  expect(plan.y).toBeLessThan(country.y);
  const soundButton = page.locator("#sound-btn");
  await expect(soundButton).toHaveAccessibleName("Sound");
  await expect(soundButton).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#sound-state")).toHaveText("Off");
  await soundButton.click();
  await expect(soundButton).toHaveAttribute("aria-pressed", "true");
  await expect(soundButton).toHaveAccessibleName("Sound");
  await expect(page.locator("#sound-state")).toHaveText("On");
  await page.locator("#confirm-btn").click();
  await expect(page.locator("#event-reveal")).toHaveCSS(
    "animation-name",
    "none",
  );
  await page.locator("#allocate-btn").click();
  await expect(page.locator("#stat-population")).toHaveText("1,050");
  await soundButton.click();
  await expect(soundButton).toHaveAttribute("aria-pressed", "false");
  await expect(soundButton).toHaveAccessibleName("Sound");
  await expect(page.locator("#sound-state")).toHaveText("Off");
  expect(errors).toEqual([]);
});

// Counts "Year <n>" mentions in text currently rendered inside the viewport.
const visibleYearMentions = (page, year) =>
  page.evaluate((year) => {
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    const parts = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!node.textContent.trim() || !parent?.checkVisibility()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.bottom <= 0 || box.top >= innerHeight || box.width === 0) {
        continue;
      }
      parts.push(node.textContent.trim());
    }
    return (
      parts.join(" ").match(new RegExp(`\\bYear\\s+${year}\\b`, "g")) ?? []
    ).length;
  }, year);

for (const width of [390, 1280]) {
  test(`the ${width}px header shows four resources, one opening note and the Year at most twice`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    const labels = page.locator(".stats .stat .label");
    const primary = ["Year", "Population", "Storage", "Budget"];
    await expect(labels).toHaveText(primary);
    await expect(page.locator("#stat-population-change")).toHaveText("");
    await expect(page.locator(".turn-steps")).toHaveCount(0);
    await expect(page.locator("#milestone-score")).toHaveText("1,000");
    expect(await visibleYearMentions(page, 1)).toBeLessThanOrEqual(2);
    await page.locator("#confirm-btn").click();
    await expect(page.locator("#stats-note")).toBeVisible();
    await expect(page.locator("#stats-note")).toHaveText(/Opening values/);
    await expect(labels).toHaveText(primary);
    await expect(page.locator("#allocation-price")).toBeVisible();
    await page.evaluate(() => scrollTo(0, 0));
    expect(await visibleYearMentions(page, 1)).toBeLessThanOrEqual(2);
    await page.locator("#allocate-btn").click();
    await expect(page.locator("#stats-note")).toBeHidden();
    await expect(page.locator("#stat-population")).toHaveText("1,050");
    await expect(page.locator("#stat-population-change")).toHaveText(
      "+50 last Year",
    );
    await page.evaluate(() => scrollTo(0, 0));
    expect(await visibleYearMentions(page, 2)).toBeLessThanOrEqual(2);
  });
}

test("the plan looks one Year ahead: next Year's Consumption and the land needed to keep up", async ({
  page,
}) => {
  await fixture(page);
  await expect(page.locator("#forecast-next-year")).toHaveText(
    "Next Year: about 1,050 t Consumption if everyone is fed",
  );
  await expect(page.locator("#plan-prep-capacity")).toHaveText(
    "Fully fertilized, 400 ha feeds 1,600 people",
  );
  await expect(page.locator("#plan-prep-keep-up")).toBeHidden();

  // 1,950 people grow to 2,048: 400 ha grow 1,600 t, so 112 ha more are needed.
  await fixture(page, {
    state: { population: 1950, highestPopulation: 1950, budgetCoins: 20000 },
  });
  await expect(page.locator("#forecast-next-year")).toHaveText(
    "Next Year: about 2,048 t Consumption if everyone is fed",
  );
  const keepUp = page.locator("#plan-prep-keep-up");
  await expect(keepUp).toHaveText(
    "Prepare at least 112 ha this Year to keep up",
  );
  await expect(page.locator("#plan-prep")).toHaveAccessibleDescription(
    /Prepare at least 112 ha/,
  );
  await page.locator("#plan-prep").fill("112");
  await expect(keepUp).toBeHidden();
  await expect(page.locator("#plan-prep-capacity")).toHaveText(
    "Fully fertilized, 512 ha next Year feeds 2,048 people",
  );

  // Even all arable land falls short: say so, and point at reclamation.
  await fixture(page, {
    state: { population: 20000, highestPopulation: 20000, budgetCoins: 50000 },
  });
  await expect(keepUp).toHaveText(
    "Even all Arable land, fully fertilized, cannot grow next Year's Consumption; once it is all prepared you can reclaim more",
  );

  // With every hectare prepared, Reclaim land takes over the outlook.
  await fixture(page, {
    state: {
      population: 8000,
      highestPopulation: 8000,
      preparedLandHectares: 2000,
      budgetCoins: 50000,
    },
  });
  await expect(page.locator("#plan-prep")).toBeHidden();
  const reclaimKeepUp = page.locator("#plan-reclaim-keep-up");
  // 8,000 people grow to 8,400: 2,000 ha grow 8,000 t, so 100 ha more.
  await expect(reclaimKeepUp).toHaveText(
    "Reclaim at least 100 ha this Year to keep up",
  );
  await page.locator("#plan-reclaim").fill("100");
  await expect(reclaimKeepUp).toBeHidden();
  await expect(page.locator("#plan-reclaim-capacity")).toHaveText(
    "Fully fertilized, 2,100 ha next Year feeds 8,400 people",
  );
});

for (const width of [1280, 390]) {
  test(`at ${width}px while planning the Year report is a compact strip that repeats no figure`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    // A Famine Year leaves Population below its peak.
    await fixture(page, {
      state: { population: 1100, highestPopulation: 1300 },
    });
    await page.locator("#plan-hectares").fill("300");
    await page.locator("#plan-fertilizer").fill("0");
    await page.locator("#confirm-btn").click();
    await page.locator("#allocate-btn").click();
    await expect(page.locator("#report-title")).toHaveText("Report · Year 1");
    const strip = page.locator("#report-headline");
    await expect(page.locator("#report-event-summary")).not.toBeEmpty();
    const figures = (value) => value.match(/\d[\d,]*/g) ?? [];
    // Neither the header's resources nor the country panel's Score (the peak)
    // are repeated in the strip.
    const elsewhere = [
      ...figures(await page.locator("#stat-population").textContent()),
      ...figures(await page.locator("#stat-storage").textContent()),
      ...figures(await page.locator("#stat-budget").textContent()),
      ...figures(await page.locator("#milestone-score").textContent()),
    ];
    const stripFigures = figures(await strip.innerText());
    expect(stripFigures.length).toBeGreaterThan(0);
    expect(stripFigures.filter((figure) => elsewhere.includes(figure))).toEqual(
      [],
    );
    const plan = await page.locator("#plan-title").boundingBox();
    const box = await strip.boundingBox();
    if (width === 1280) {
      const lineHeight = await page
        .locator("#report-famine")
        .evaluate((node) => node.getBoundingClientRect().height);
      expect(box.height).toBeLessThanOrEqual(2.5 * lineHeight);
    } else {
      // A phone keeps the strip before the plan.
      expect(box.y).toBeLessThan(plan.y);
    }
  });
}

for (const width of [1280, 390]) {
  test(`at ${width}px the allocation screen states each outcome figure once`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    await page.locator("#confirm-btn").click();
    await expect(page.locator("#allocation")).toBeVisible();
    const stats = page.locator(".allocation-stats > div");
    await expect(stats.locator("dt")).toHaveText([
      "Harvest",
      "Consumption",
      "Actual Surplus",
      "Export price",
    ]);
    const boxes = await stats.evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect()),
    );
    const rows = new Set(boxes.map((box) => Math.round(box.top)));
    const widths = new Set(boxes.map((box) => Math.round(box.width)));
    // One line at 1,280 px; two even columns on a phone.
    expect(rows.size).toBe(width === 1280 ? 1 : 2);
    expect(widths.size).toBe(1);

    // The result is one live sentence.
    await expect(page.locator("#allocation-totals")).toHaveText(
      "Export 600 t for 6,000 coins · upkeep 0 coins → next-Year Budget 12,200 coins",
    );
    await page.locator("#store-max-btn").click();
    await expect(page.locator("#allocation-totals")).toHaveText(
      "Export 0 t for 0 coins · upkeep 600 coins → next-Year Budget 5,600 coins",
    );
    if (width !== 1280) return;
    // Budget and Population figures appear once in the allocation panel.
    const text = await page.locator("#allocation").innerText();
    for (const figure of ["5,600 coins", "1,050", "6,000"])
      expect(text.split(figure).length - 1, figure).toBeLessThanOrEqual(1);
    expect(text).not.toContain("next Budget");
  });
}

for (const width of [1280, 390]) {
  test(`at ${width}px an allocation with nothing to choose is one sentence and the commit button`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    // No Harvest: the Surplus is old food that must stay, so nothing is chosen.
    await fixture(page, { state: { storageTons: 2000 } });
    await page.locator("#plan-hectares").fill("0");
    await page.locator("#confirm-btn").click();
    await expect(page.locator("#allocation")).toBeVisible();
    const sentence = page.locator("#allocation-fixed");
    await expect(sentence).toHaveText(
      /^No new food to store this Year\. 1,000 t of old food stays in Storage; next-Year Budget [\d,]+ coins\.$/,
    );
    for (const id of [
      "plan-store-slider",
      "plan-store",
      "store-min-btn",
      "store-max-btn",
      "plan-store-range",
      "allocation-totals",
    ])
      await expect(page.locator(`#${id}`), id).toBeHidden();
    await expect(page.locator("#allocation-harvest")).toHaveText("0 t");
    await expect(page.locator("#allocate-btn")).toBeEnabled();
    if (width === 390) {
      // The short screen shows Finish year in the page, so the pinned bar
      // steps aside instead of stacking an identical button beneath it.
      await expect(page.locator("#allocate-btn")).toBeInViewport({ ratio: 1 });
      await expect(page.locator("#commit-bar")).toBeHidden();
      await expect(page.locator("#commit-bar-btn")).toHaveText("Finish year");
    }
    await page.locator("#allocate-btn").click();
    await expect(page.locator("#stat-storage")).toHaveText("1,000 t");

    // A Famine Year has no old food left to keep.
    await fixture(page);
    await page.locator("#plan-hectares").fill("300");
    await page.locator("#plan-fertilizer").fill("0");
    await page.locator("#confirm-btn").click();
    await expect(sentence).toHaveText(
      /^No Surplus to store this Year\. Next-Year Budget [\d,]+ coins\.$/,
    );
    await expect(page.locator("#plan-store-slider")).toBeHidden();
  });
}
