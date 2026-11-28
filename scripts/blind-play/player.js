// Blind play: a model plays Grow or Die as a first-time player, through the
// real page, and keeps a journal of what it thinks is going on. The journal is
// the point: it shows whether the rules can be worked out from the page alone,
// where the words or numbers confuse, and which steps teach nothing. A run is
// a report to read, never a pass or a fail.

export const PROMPT_VERSION = "blind-player-v2";
export const DEFAULT_YEARS = 30;
/** Steps a run is given for each Year unless told otherwise. */
export const STEPS_PER_YEAR = 6;
/** Steps in a row without the page moving on before the player is told... */
export const STALL_WARNING = 6;
/** ...and before the run stops as stuck. */
export const STALL_STOP = 12;
/** How many of the latest steps the player is shown again. */
const RECENT_STEPS = 6;
const MAX_NOTES = 1_500;
const MAX_FIELD = 800;

export const PLAYER_PROMPT = [
  "You are playing a browser game called Grow or Die for the first time. You know nothing about it beyond what the page shows you.",
  "Each turn you are shown the page as a screen reader reads it, a numbered list of the controls on it with their current values, what happened in your last few steps, and your own notes. Set any number fields or checkboxes you want, then press one button or expandable section. A closed section hides what is inside it until you open it, and opening one takes a turn. A disabled control cannot be used.",
  "Play as a thoughtful newcomer would: try to understand how the game works, and play it as well as you can by your own judgment.",
  "With each choice keep an honest journal. Say how you now think the game works. Say what you expect your press to do. Say in asExpected whether what happened after your last step was what you expected it to do (true on your first step). Only when it was not, say exactly how it differed in difference; when it went as expected, leave difference empty and do not describe it. If anything confused you, contradicted something the page said, or seemed to have no purpose, say exactly what; otherwise leave that empty. Say whether your last step taught you anything new.",
  "Your notes are your only memory beyond the last few steps. Rewrite them each turn to hold what you have learned about how the game works, what has happened to your country, and what you mean to do.",
].join("\n\n");

const DEBRIEF_PROMPT =
  "You have just finished playing a browser game called Grow or Die for the first time. Answer from what you saw and noted while playing, and nothing else.";

const text = { type: "string" };
export const CHOICE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "understanding",
    "asExpected",
    "difference",
    "puzzled",
    "learned",
    "settings",
    "press",
    "expect",
    "notes",
  ],
  properties: {
    understanding: {
      ...text,
      description: "How you now think the game works.",
    },
    asExpected: {
      type: "boolean",
      description:
        "Whether what happened after your last step was what you expected; true on your first step.",
    },
    difference: {
      ...text,
      description:
        "Only when asExpected is false: exactly how what happened differed from what you expected. Empty otherwise.",
    },
    puzzled: {
      ...text,
      description:
        "What confused you, contradicted the page, or seemed to have no purpose; empty if nothing did.",
    },
    learned: {
      type: "boolean",
      description: "Whether your last step taught you anything new.",
    },
    settings: {
      type: "array",
      description:
        "Number fields and checkboxes to set before pressing, in order. Checkboxes take on or off.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["control", "value"],
        properties: { control: { type: "integer" }, value: text },
      },
    },
    press: {
      type: "integer",
      description: "The number of the button or section to press.",
    },
    expect: { ...text, description: "What you expect your press to do." },
    notes: { ...text, description: "Your rewritten notes." },
  },
};

export const DEBRIEF_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["howItWorks", "ending", "confusing", "explainBetter"],
  properties: {
    howItWorks: { ...text, description: "How the game works, as you see it." },
    ending: {
      ...text,
      description:
        "Why your run ended as it did, and what you could have done differently.",
    },
    confusing: { ...text, description: "The most confusing moment, or empty." },
    explainBetter: {
      ...text,
      description: "What the game should show or explain better, or empty.",
    },
  },
};

const clip = (value, limit) =>
  value.length > limit ? `${value.slice(0, limit)}…` : value;

/** The model's choice, checked against the schema it was given. */
export function checkChoice(value) {
  const fail = (what) => {
    throw new Error(`The model's choice had ${what}.`);
  };
  if (value === null || typeof value !== "object") fail("no object");
  for (const key of ["understanding", "difference", "puzzled", "expect"]) {
    if (typeof value[key] !== "string") fail(`no ${key}`);
  }
  if (typeof value.notes !== "string") fail("no notes");
  if (typeof value.asExpected !== "boolean") fail("no asExpected");
  if (typeof value.learned !== "boolean") fail("no learned");
  if (!Number.isInteger(value.press)) fail("no press");
  if (
    !Array.isArray(value.settings) ||
    !value.settings.every(
      (item) =>
        item &&
        Number.isInteger(item.control) &&
        typeof item.value === "string",
    )
  ) {
    fail("bad settings");
  }
  return {
    understanding: clip(value.understanding, MAX_FIELD),
    asExpected: value.asExpected,
    difference: clip(value.difference, MAX_FIELD),
    puzzled: clip(value.puzzled, MAX_FIELD),
    learned: value.learned,
    settings: value.settings.map(({ control, value }) => ({ control, value })),
    press: value.press,
    expect: clip(value.expect, MAX_FIELD),
    notes: clip(value.notes, MAX_NOTES),
  };
}

/** The debrief, checked against its schema. */
export function checkDebrief(value) {
  const keys = ["howItWorks", "ending", "confusing", "explainBetter"];
  if (
    value === null ||
    typeof value !== "object" ||
    keys.some((key) => typeof value[key] !== "string")
  ) {
    throw new Error("The model's debrief was not complete.");
  }
  return Object.fromEntries(
    keys.map((key) => [key, clip(value[key], MAX_FIELD * 2)]),
  );
}

/** One control as the player's list shows it. */
export function describeControl(control) {
  const kind = {
    number: "number field",
    checkbox: "checkbox",
    button: "button",
    summary: "section",
  }[control.kind];
  const details = [];
  if (control.kind === "number") {
    details.push(`value ${control.value || "empty"}`);
    if (control.min !== undefined) details.push(`min ${control.min}`);
    if (control.max !== undefined) details.push(`max ${control.max}`);
  }
  if (control.kind === "checkbox") details.push(control.checked ? "on" : "off");
  if (control.disabled) details.push("disabled");
  const suffix = details.length ? ` (${details.join(", ")})` : "";
  return `${control.number}. [${kind}] ${control.label}${suffix}`;
}

const PHASES = {
  plan: "the plan",
  allocate: "the harvest allocation",
  collapsed: "the Collapse summary",
  unknown: "an unrecognised screen",
};

const SECTION_STATE = / \((open|closed)\)$/;

/**
 * What changed on a screen that did not move on: number fields and checkboxes
 * whose values differ, and sections opened or closed, matched by element id.
 */
function changesOnScreen(before, after) {
  const settings = [];
  const sections = [];
  for (const old of before.controls) {
    const now = after.controls.find((control) => control.id === old.id);
    if (!now) continue;
    // A checkbox's label runs on into its cost and benefit; its name is enough.
    const name = old.label.split(" · ")[0];
    if (old.kind === "number" && old.value !== now.value) {
      settings.push(
        `${name} ${old.value || "empty"} → ${now.value || "empty"}`,
      );
    } else if (old.kind === "checkbox" && old.checked !== now.checked) {
      const state = (checked) => (checked ? "on" : "off");
      settings.push(`${name} ${state(old.checked)} → ${state(now.checked)}`);
    } else if (old.kind === "summary") {
      const was = old.label.match(SECTION_STATE)?.[1];
      const is = now.label.match(SECTION_STATE)?.[1];
      if (was && is && was !== is) {
        const section = old.label.replace(SECTION_STATE, "");
        sections.push(`${is === "open" ? "Opened" : "Closed"} ${section}.`);
      }
    }
  }
  return [
    ...(settings.length ? [`Settings applied: ${settings.join(", ")}.`] : []),
    ...sections,
  ];
}

/** What a choice did, in a line, from the screens before and after it. */
export function describeResult(before, after, problems) {
  const parts = [...problems];
  if (after.year !== before.year || after.phase !== before.phase) {
    parts.push(
      `The page moved on to Year ${after.year}, ${PHASES[after.phase]}.`,
    );
  } else {
    const changes = changesOnScreen(before, after);
    const where = `Year ${after.year}, ${PHASES[after.phase]}.`;
    parts.push(
      ...(changes.length
        ? [...changes, `Still ${where}`]
        : [`No field or section changed; still ${where}`]),
    );
  }
  if (after.errors.length) parts.push(`It shows: ${after.errors.join(" / ")}`);
  return parts.join(" ");
}

/** A step as the player's recent history shows it. */
function recall(step) {
  const set = step.settings.length
    ? `set ${step.settings.map((s) => `${s.label} to ${s.value}`).join(", ")}; `
    : "";
  return `Step ${step.number} (Year ${step.year}): ${set}pressed "${step.pressed}". You expected: ${step.expect} Then: ${step.result}`;
}

/** Everything the player is shown for one choice. */
export function playerInput({ screen, notes, steps, warning, problems }) {
  const recent = steps.slice(-RECENT_STEPS).map(recall);
  return [
    `Your notes:\n${notes || "(none yet)"}`,
    `Your last steps:\n${recent.length ? recent.join("\n") : "(this is your first step)"}`,
    ...(warning ? [warning] : []),
    ...(problems.length
      ? [`Your last choice could not be fully made: ${problems.join(" ")}`]
      : []),
    `The page now, as a screen reader reads it:\n${screen.text}`,
    `Controls:\n${screen.controls.map(describeControl).join("\n")}`,
  ].join("\n\n");
}

/**
 * Plays one run. `game` reads the page and carries out choices on it; `model`
 * answers the player's questions.
 * @param {{ game: { read(): Promise<import("./page.js").Screen>,
 *   apply(screen: import("./page.js").Screen, choice: object): Promise<string[]>,
 *   summary?(): Promise<object> },
 *   model: import("./model.js").StructuredModel, seed: number,
 *   years?: number, maxSteps?: number }} options
 */
export async function playBlind({
  game,
  model,
  seed,
  years = DEFAULT_YEARS,
  maxSteps = years * STEPS_PER_YEAR,
}) {
  const steps = [];
  const usage = { calls: 0, inputTokens: 0, outputTokens: 0 };
  const count = (answer) => {
    usage.calls += 1;
    usage.inputTokens += answer.usage?.inputTokens ?? 0;
    usage.outputTokens += answer.usage?.outputTokens ?? 0;
  };
  let notes = "";
  let problems = [];
  let stalled = 0;
  let warned = false;
  let stopped = "step-limit";
  let error;
  let screen = await game.read();
  while (true) {
    if (screen.phase === "collapsed") {
      stopped = "collapsed";
      break;
    }
    if (screen.year > years) {
      stopped = "year-limit";
      break;
    }
    if (steps.length >= maxSteps) break;
    let warning = "";
    if (stalled >= STALL_WARNING && !warned) {
      warned = true;
      warning = `Note: your last ${stalled} steps have not moved the game on.`;
    }
    let choice;
    try {
      const answer = await model.ask({
        instructions: PLAYER_PROMPT,
        input: playerInput({ screen, notes, steps, warning, problems }),
        name: "choose",
        description: "Choose what to do next and keep your journal.",
        schema: CHOICE_SCHEMA,
      });
      count(answer);
      choice = checkChoice(answer.value);
    } catch (failure) {
      stopped = "model-error";
      error = failure instanceof Error ? failure.message : String(failure);
      break;
    }
    problems = await game.apply(screen, choice);
    const after = await game.read();
    const label = (number) =>
      screen.controls.find((control) => control.number === number)?.label ??
      `control ${number}`;
    const moved = after.year !== screen.year || after.phase !== screen.phase;
    steps.push({
      number: steps.length + 1,
      year: screen.year,
      phase: screen.phase,
      settings: choice.settings.map((setting) => ({
        control: setting.control,
        id: screen.controls.find((c) => c.number === setting.control)?.id,
        label: label(setting.control),
        value: setting.value,
      })),
      pressed: label(choice.press),
      pressedId: screen.controls.find((c) => c.number === choice.press)?.id,
      understanding: choice.understanding,
      asExpected: choice.asExpected,
      difference: choice.difference,
      puzzled: choice.puzzled,
      learned: choice.learned,
      expect: choice.expect,
      problems,
      result: describeResult(screen, after, problems),
    });
    notes = choice.notes;
    stalled = moved ? 0 : stalled + 1;
    screen = after;
    if (stalled >= STALL_STOP) {
      stopped = "stuck";
      break;
    }
  }
  let debrief;
  if (stopped !== "model-error") {
    try {
      const answer = await model.ask({
        instructions: DEBRIEF_PROMPT,
        input: [
          `Your notes at the end:\n${notes || "(none)"}`,
          `Your last steps:\n${steps.slice(-RECENT_STEPS).map(recall).join("\n")}`,
          `The page at the end:\n${screen.text}`,
        ].join("\n\n"),
        name: "debrief",
        description: "Say what you made of the game.",
        schema: DEBRIEF_SCHEMA,
      });
      count(answer);
      debrief = checkDebrief(answer.value);
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure);
    }
  }
  return {
    promptVersion: PROMPT_VERSION,
    seed,
    ...(model.identity ? { model: model.identity } : {}),
    years,
    maxSteps,
    stopped,
    ...(error ? { error } : {}),
    final: {
      year: screen.year,
      phase: screen.phase,
      ...(game.summary ? await game.summary() : {}),
    },
    steps,
    notes,
    ...(debrief ? { debrief } : {}),
    usage,
  };
}

const STOPS = {
  collapsed: "the country collapsed",
  "year-limit": "it reached the Year limit",
  "step-limit": "it reached the step limit",
  stuck: `the page did not move on for ${STALL_STOP} steps`,
  "model-error": "the model failed",
};

/** The report as a journal to read. */
export function renderJournal(report) {
  const lines = [`# Blind play: seed ${report.seed}`, ""];
  const model = report.model
    ? `${report.model.provider} ${report.model.model}`
    : "scripted";
  const final = report.final;
  lines.push(
    `- Model: ${model} · prompt ${report.promptVersion}`,
    `- Stopped because ${STOPS[report.stopped]}${report.error ? `: ${report.error}` : ""}`,
    `- Reached Year ${final.year}${final.population === undefined ? "" : ` · population ${final.population} · peak ${final.highestPopulation}`}`,
    `- ${report.steps.length} steps · ${report.usage.calls} model calls · ${report.usage.inputTokens} input and ${report.usage.outputTokens} output tokens`,
    "",
  );
  if (report.debrief) {
    const d = report.debrief;
    lines.push(
      "## What the player made of it",
      "",
      `**How the game works:** ${d.howItWorks}`,
      "",
      `**Why it ended as it did:** ${d.ending}`,
      "",
      `**Most confusing:** ${d.confusing || "(nothing)"}`,
      "",
      `**What the game should explain better:** ${d.explainBetter || "(nothing)"}`,
      "",
    );
  }
  const listed = (title, entries) => {
    lines.push(`## ${title}`, "");
    lines.push(...(entries.length ? entries : ["(none)"]), "");
  };
  listed(
    "Surprises",
    report.steps
      // `asExpected` speaks of the step before; name that step.
      .filter((step) => !step.asExpected && step.number > 1)
      .map(
        (step) =>
          `- After step ${step.number - 1} (Year ${report.steps[step.number - 2]?.year}): ${step.difference || "(no difference given)"}`,
      ),
  );
  listed(
    "Puzzled",
    report.steps
      .filter((step) => step.puzzled)
      .map(
        (step) => `- Step ${step.number} (Year ${step.year}): ${step.puzzled}`,
      ),
  );
  listed(
    "Choices that could not be made",
    report.steps
      .filter((step) => step.problems.length)
      .map(
        (step) =>
          `- Step ${step.number} (Year ${step.year}): ${step.problems.join(" ")}`,
      ),
  );
  const byYear = new Map();
  for (const step of report.steps) {
    const entry = byYear.get(step.year) ?? { steps: 0, nothing: 0 };
    entry.steps += 1;
    byYear.set(step.year, entry);
    // `learned` speaks of the step before; charge it to that step's Year.
    if (!step.learned && step.number > 1) {
      byYear.get(report.steps[step.number - 2].year).nothing += 1;
    }
  }
  listed(
    "Steps that taught nothing",
    [...byYear]
      .filter(([, entry]) => entry.nothing > 0)
      .map(
        ([year, entry]) =>
          `- Year ${year}: ${entry.nothing} of ${entry.steps} steps`,
      ),
  );
  lines.push("## Steps", "");
  for (const step of report.steps) {
    lines.push(
      `### Step ${step.number} · Year ${step.year} · ${step.phase}`,
      "",
    );
    if (step.settings.length) {
      lines.push(
        `- Set: ${step.settings.map((s) => `${s.label} → ${s.value}`).join("; ")}`,
      );
    }
    lines.push(
      `- Pressed: ${step.pressed}`,
      `- Thinks: ${step.understanding}`,
      `- Expects: ${step.expect}`,
      ...(step.number > 1
        ? [`- Step before went as expected: ${step.asExpected ? "yes" : "no"}`]
        : []),
      ...(step.difference ? [`- How it differed: ${step.difference}`] : []),
      ...(step.puzzled ? [`- Puzzled: ${step.puzzled}`] : []),
      `- Learned from the step before: ${step.learned ? "yes" : "no"}`,
      `- Result: ${step.result}`,
      "",
    );
  }
  lines.push("## Notes at the end", "", report.notes || "(none)", "");
  return lines.join("\n");
}
