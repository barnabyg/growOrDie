import { test, expect } from "@playwright/test";
import { startGameServer } from "../../server.js";
import { pageGame } from "../../scripts/blind-play.js";
import {
  applyChoice,
  readScreen,
  startRun,
} from "../../scripts/blind-play/page.js";
import { playBlind } from "../../scripts/blind-play/player.js";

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

const numbered = (screen, pattern, kind = "button") =>
  screen.controls.find(
    (control) => control.kind === kind && pattern.test(control.label),
  )?.number;

test("the player sees the plan's controls and not the run-ending ones", async ({
  page,
}) => {
  await startRun(page, origin, 5);
  const screen = await readScreen(page);
  expect(screen).toMatchObject({ year: 1, phase: "plan" });
  expect(screen.text).toContain('heading "Plan — Year 1"');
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
  const details = numbered(screen, /^Weather scenarios \(closed\)/, "summary");
  expect(
    await applyChoice(page, screen, {
      settings: [
        { control: numbered(screen, /^Fertilize$/, "number"), value: "1,00" },
        { control: 999, value: "1" },
        { control: numbered(screen, /^Granary/, "checkbox"), value: "yes" },
      ],
      press: details,
    }),
  ).toEqual([
    "There is no control 999.",
    'Set Granary · 2,500 coins · 50% less Storage upkeep to "on" or "off", not "yes".',
  ]);
  await expect(page.locator("#plan-fertilizer")).toHaveValue("100");
  screen = await readScreen(page);
  expect(screen.text).toContain("Ordinary");
  expect(
    screen.controls.find((control) => control.kind === "summary").label,
  ).toMatch(/\(open\)$/);

  const over = await applyChoice(page, screen, {
    settings: [
      {
        control: numbered(screen, /^Prepare new land$/, "number"),
        value: "1600",
      },
    ],
    press: numbered(screen, /^Resolve/),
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
      const fertilize = numbered(screen, /^Fertilize$/, "number");
      return {
        value: {
          understanding: "",
          lastStep: "",
          puzzled: "",
          learned: true,
          settings:
            fertilize === undefined
              ? []
              : [{ control: fertilize, value: "400" }],
          press: numbered(screen, /^(Resolve|Finish)/),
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
                  lastStep: "",
                  puzzled: "",
                  learned: false,
                  settings: [],
                  press: numbered(screen, /^(Resolve|Finish)/),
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
