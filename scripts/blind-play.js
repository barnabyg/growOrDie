// Blind play: a live model plays Grow or Die as a first-time player through
// the real page and keeps a journal. Runs only when asked for; see
// docs/blind-play.md.
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { startGameServer } from "../server.js";
import { createOpenAiModel } from "./blind-play/model.js";
import {
  applyChoice,
  readScreen,
  SAVE_KEY,
  startRun,
} from "./blind-play/page.js";
import {
  DEFAULT_YEARS,
  playBlind,
  renderJournal,
  STEPS_PER_YEAR,
} from "./blind-play/player.js";

const USAGE = `Usage: npm run blind-play -- --model <model-id> --live [options]

  --model <id>              OpenAI model to play (required)
  --live                    Confirm that the run calls the provider (required)
  --seed <n>                Run seed (default 0)
  --years <n>               Stop after this many Years (default ${DEFAULT_YEARS})
  --max-steps <n>           Stop after this many steps (default ${STEPS_PER_YEAR} a Year)
  --reasoning-effort <e>    Sent as reasoning.effort
  --output <dir>            Where to write the report (default .scratch/blind-play/seed<n>-<time>)
  --headed                  Show the browser

Needs OPENAI_API_KEY in the environment.`;

/** The run's options from `argv`, or a message saying what is wrong. */
export function readOptions(argv, env) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        model: { type: "string" },
        live: { type: "boolean", default: false },
        seed: { type: "string", default: "0" },
        years: { type: "string", default: String(DEFAULT_YEARS) },
        "max-steps": { type: "string" },
        "reasoning-effort": { type: "string" },
        output: { type: "string" },
        headed: { type: "boolean", default: false },
        help: { type: "boolean", default: false },
      },
    }));
  } catch (error) {
    return { error: `${error.message}\n\n${USAGE}` };
  }
  if (values.help) return { error: USAGE };
  if (!values.live) {
    return {
      error: `Blind play calls a model provider: pass --live.\n\n${USAGE}`,
    };
  }
  if (!values.model) return { error: `Pass --model.\n\n${USAGE}` };
  if (!env.OPENAI_API_KEY) return { error: "Set OPENAI_API_KEY." };
  const whole = (text, least) => {
    const number = Number(text);
    return Number.isInteger(number) && number >= least ? number : undefined;
  };
  const seed = whole(values.seed, 0);
  const years = whole(values.years, 1);
  const maxSteps =
    values["max-steps"] === undefined
      ? years * STEPS_PER_YEAR
      : whole(values["max-steps"], 1);
  if (seed === undefined) return { error: "--seed must be a whole number." };
  if (years === undefined) return { error: "--years must be at least 1." };
  if (maxSteps === undefined)
    return { error: "--max-steps must be at least 1." };
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return {
    model: values.model,
    reasoningEffort: values["reasoning-effort"],
    seed,
    years,
    maxSteps,
    headed: values.headed,
    output: resolve(
      values.output ?? join(".scratch", "blind-play", `seed${seed}-${stamp}`),
    ),
  };
}

/** The game on `page`, as the player loop drives it. */
export function pageGame(page) {
  return {
    read: () => readScreen(page),
    async apply(screen, choice) {
      const problems = await applyChoice(page, screen, choice);
      // Let the page finish updating before it is read again.
      await page.waitForTimeout(150);
      return problems;
    },
    async summary() {
      const save = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) ?? "null"),
        SAVE_KEY,
      );
      return save?.state
        ? {
            population: save.state.population,
            highestPopulation: save.state.highestPopulation,
          }
        : {};
    },
  };
}

async function main() {
  const options = readOptions(process.argv.slice(2), process.env);
  if (options.error) {
    console.error(options.error);
    process.exitCode = 2;
    return;
  }
  const model = createOpenAiModel({
    apiKey: process.env.OPENAI_API_KEY,
    model: options.model,
    reasoningEffort: options.reasoningEffort,
  });
  const server = await startGameServer({ port: 0 });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: !options.headed });
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await startRun(page, origin, options.seed);
    console.log(
      `Blind play: seed ${options.seed}, up to ${options.years} Years, ${options.model}`,
    );
    const report = await playBlind({
      game: pageGame(page),
      model,
      seed: options.seed,
      years: options.years,
      maxSteps: options.maxSteps,
    });
    await mkdir(options.output, { recursive: true });
    await writeFile(
      join(options.output, "report.json"),
      `${JSON.stringify(report, null, 2)}\n`,
    );
    await writeFile(join(options.output, "journal.md"), renderJournal(report));
    console.log(
      `Stopped: ${report.stopped} at Year ${report.final.year} after ${report.steps.length} steps.`,
    );
    console.log(`Journal: ${join(options.output, "journal.md")}`);
    if (report.stopped === "model-error") process.exitCode = 1;
  } finally {
    await browser.close();
    await new Promise((done) => server.close(done));
  }
}

if (resolve(process.argv[1] ?? "") === resolve(import.meta.filename)) {
  await main();
}
