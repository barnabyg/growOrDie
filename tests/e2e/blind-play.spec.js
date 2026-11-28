import { test, expect } from "@playwright/test";
import { startGameServer } from "../../server.js";
import { pageGame } from "../../scripts/blind-play.js";
import {
  applyChoice,
  readScreen,
  startRun,
} from "../../scripts/blind-play/page.js";
import { describeResult, playBlind } from "../../scripts/blind-play/player.js";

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

// Match on element ids, which other work on the page's wording leaves alone.
const numbered = (screen, id) =>
  screen.controls.find((control) => control.id === id)?.number;
// Sections have no ids of their own; match them on a stable label prefix.
const section = (screen, pattern) =>
  screen.controls.find(
    (control) => control.kind === "summary" && pattern.test(control.label),
  )?.number;
// The commit button of whichever phase is on screen.
const commit = (screen) =>
  numbered(screen, "confirm-btn") ?? numbered(screen, "allocate-btn");

test("the player sees the plan's controls and not the run-ending ones", async ({
  page,
}) => {
  await startRun(page, origin, 5);
  const screen = await readScreen(page);
  expect(screen).toMatchObject({ year: 1, phase: "plan" });
  expect(screen.text).toContain('heading "Plan · Year 1"');
  const ids = screen.controls.map((control) => control.id);
  expect(ids).toEqual(
    expect.arrayContaining([
      "plan-hectares",
      "plan-fertilizer",
      "plan-prep",
      "tech-granary",
      "confirm-btn",
    ]),
  );
  for (const id of ["restart-btn", "sound-btn", "plan-hectares-slider"]) {
    expect(ids).not.toContain(id);
  }
  expect(screen.controls.find((c) => c.id === "plan-hectares")).toMatchObject({
    kind: "number",
    label: "Cultivate",
    value: "400",
    min: "0",
  });
  expect(screen.controls.find((c) => c.id === "tech-granary").label).toMatch(
    /^Granary · .*coins/,
  );
  expect(screen.controls.map((c) => c.number)).toEqual(
    screen.controls.map((_, index) => index + 1),
  );
});

test("a choice sets fields, opens sections and reports what it could not do", async ({
  page,
}) => {
  await startRun(page, origin, 5);
  let screen = await readScreen(page);
  const details = section(screen, /^Weather scenarios \(closed\)/);
  const problems = await applyChoice(page, screen, {
    settings: [
      { control: numbered(screen, "plan-fertilizer"), value: "1,00" },
      { control: 999, value: "1" },
      { control: numbered(screen, "tech-granary"), value: "yes" },
    ],
    press: details,
  });
  expect(problems).toEqual([
    "There is no control 999.",
    expect.stringMatching(/^Set Granary\b.* to "on" or "off", not "yes"\.$/),
  ]);
  await expect(page.locator("#plan-fertilizer")).toHaveValue("100");
  const before = screen;
  screen = await readScreen(page);
  expect(describeResult(before, screen, problems)).toMatch(
    /Settings applied: Fertilize \d+ → 100\. Opened Weather scenarios\. Still Year 1, the plan\.$/,
  );
  expect(screen.text).toContain("Ordinary");
  expect(
    screen.controls.find((control) => control.kind === "summary").label,
  ).toMatch(/\(open\)$/);

  const over = await applyChoice(page, screen, {
    settings: [{ control: numbered(screen, "plan-prep"), value: "1600" }],
    press: numbered(screen, "confirm-btn"),
  });
  expect(over).toEqual([expect.stringMatching(/^Resolve.*is disabled\.$/)]);
  expect((await readScreen(page)).errors.join(" ")).not.toBe("");
});

test("a scripted player plays the real game to the Year limit", async ({
  page,
}) => {
  await startRun(page, origin, 5);
  const game = pageGame(page);
  const model = {
    async ask(request) {
      if (request.name === "debrief") {
        return {
          value: {
            howItWorks: "",
            ending: "",
            confusing: "",
            explainBetter: "",
          },
        };
      }
      const screen = await game.read();
      const fertilize = numbered(screen, "plan-fertilizer");
      return {
        value: {
          understanding: "",
          asExpected: true,
          difference: "",
          puzzled: "",
          learned: true,
          settings:
            fertilize === undefined
              ? []
              : [{ control: fertilize, value: "400" }],
          press: commit(screen),
          expect: "",
          notes: "",
        },
      };
    },
  };
  const report = await playBlind({ game, model, seed: 5, years: 2 });
  expect(report.stopped).toBe("year-limit");
  expect(report.steps.map((step) => [step.year, step.phase])).toEqual([
    [1, "plan"],
    [1, "allocate"],
    [2, "plan"],
    [2, "allocate"],
  ]);
  expect(report.steps.every((step) => step.problems.length === 0)).toBe(true);
  expect(report.final).toMatchObject({ year: 3, phase: "plan" });
  expect(report.final.population).toBeGreaterThan(1000);
});

test("Collapse ends the run", async ({ page }) => {
  // Seed 0 rolls a drought in Year 1; an unfertilized Harvest collapses.
  await startRun(page, origin, 0);
  const game = pageGame(page);
  const report = await playBlind({
    game,
    model: {
      async ask(request) {
        const screen = await game.read();
        return {
          value:
            request.name === "debrief"
              ? { howItWorks: "", ending: "", confusing: "", explainBetter: "" }
              : {
                  understanding: "",
                  asExpected: true,
                  difference: "",
                  puzzled: "",
                  learned: false,
                  // Year 1 opens fertilized; leave the land unfertilized.
                  settings: numbered(screen, "plan-fertilizer")
                    ? [
                        {
                          control: numbered(screen, "plan-fertilizer"),
                          value: "0",
                        },
                      ]
                    : [],
                  press: commit(screen),
                  expect: "",
                  notes: "",
                },
        };
      },
    },
    seed: 0,
  });
  expect(report.stopped).toBe("collapsed");
  expect(report.final.phase).toBe("collapsed");
});
