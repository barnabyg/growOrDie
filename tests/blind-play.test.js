import { describe, expect, test } from "vitest";
import { readOptions } from "../scripts/blind-play.js";
import {
  createOpenAiModel,
  OPENAI_RESPONSES_URL,
  readResponse,
  responsesBody,
} from "../scripts/blind-play/model.js";
import {
  CHOICE_SCHEMA,
  checkChoice,
  describeControl,
  PLAYER_PROMPT,
  playBlind,
  renderJournal,
  STALL_STOP,
  STALL_WARNING,
} from "../scripts/blind-play/player.js";

const REQUEST = {
  instructions: "Play.",
  input: "The page.",
  name: "choose",
  description: "Choose.",
  schema: { type: "object" },
};

function reply(value, status = 200) {
  return {
    ok: status < 400,
    status,
    json: async () => value,
    text: async () => JSON.stringify(value),
  };
}

const answered = (args) => ({
  output: [
    { type: "reasoning" },
    { type: "function_call", name: "choose", arguments: JSON.stringify(args) },
  ],
  usage: { input_tokens: 12, output_tokens: 3 },
});

describe("OpenAI model", () => {
  test("asks through one strict tool it must call", () => {
    const body = responsesBody(REQUEST, {
      model: "m",
      reasoningEffort: "low",
    });
    expect(body).toMatchObject({
      model: "m",
      reasoning: { effort: "low" },
      instructions: "Play.",
      input: [{ role: "user", content: "The page." }],
      tools: [{ type: "function", name: "choose", strict: true }],
      tool_choice: { type: "function", name: "choose" },
      store: false,
    });
    expect(responsesBody(REQUEST, { model: "m" })).not.toHaveProperty(
      "reasoning",
    );
  });

  test("reads the tool call's arguments and the usage", () => {
    expect(readResponse(answered({ a: 1 }), "choose")).toEqual({
      value: { a: 1 },
      usage: { inputTokens: 12, outputTokens: 3 },
    });
    expect(() => readResponse({ output: [] }, "choose")).toThrow(
      "did not answer with choose",
    );
    expect(() =>
      readResponse(
        { output: [{ type: "function_call", name: "choose", arguments: "{" }] },
        "choose",
      ),
    ).toThrow("not JSON");
  });

  test("retries a rate limit, then fails on a client error", async () => {
    const calls = [];
    const replies = [reply({}, 429), reply(answered({ ok: true }))];
    const model = createOpenAiModel({
      apiKey: "test-key",
      model: "m",
      fetch: async (url, init) => {
        calls.push({ url, init });
        return replies.shift();
      },
      wait: async () => {},
    });
    expect((await model.ask(REQUEST)).value).toEqual({ ok: true });
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe(OPENAI_RESPONSES_URL);
    expect(calls[0].init.headers.authorization).toBe("Bearer test-key");

    const failing = createOpenAiModel({
      apiKey: "test-key",
      model: "m",
      fetch: async () => reply({ error: "bad" }, 400),
    });
    await expect(failing.ask(REQUEST)).rejects.toThrow("OpenAI answered 400");
  });
});

const CHOICE = {
  understanding: "Plant to feed people.",
  lastStep: "",
  puzzled: "",
  learned: true,
  settings: [],
  press: 1,
  expect: "The year moves on.",
  notes: "notes",
};

describe("checkChoice", () => {
  test("accepts the schema's shape and clips long text", () => {
    const choice = checkChoice({ ...CHOICE, notes: "n".repeat(5_000) });
    expect(choice.notes.length).toBeLessThan(1_600);
    expect(Object.keys(choice).sort()).toEqual(
      [...CHOICE_SCHEMA.required].sort(),
    );
  });

  test("rejects a choice missing a part", () => {
    expect(() => checkChoice({ ...CHOICE, press: "1" })).toThrow("no press");
    expect(() =>
      checkChoice({ ...CHOICE, settings: [{ control: 1, value: 2 }] }),
    ).toThrow("bad settings");
    expect(() => checkChoice(null)).toThrow("no object");
  });
});

test("controls are listed with what the player needs to use them", () => {
  expect(
    describeControl({
      number: 2,
      kind: "number",
      label: "Cultivate",
      value: "400",
      min: "0",
      max: "400",
      disabled: false,
    }),
  ).toBe("2. [number field] Cultivate (value 400, min 0, max 400)");
  expect(
    describeControl({
      number: 9,
      kind: "checkbox",
      label: "Granary",
      checked: true,
      disabled: true,
    }),
  ).toBe("9. [checkbox] Granary (on, disabled)");
});

/**
 * A pretend game: `plan` then `allocate` each Year, moving on whenever the
 * player presses control 1, and collapsing at `collapseYear`.
 */
function fakeGame({ collapseYear = Infinity } = {}) {
  let year = 1;
  let phase = "plan";
  return {
    read: async () => ({
      year,
      phase,
      text: `Year ${year} ${phase}`,
      errors: [],
      status: "",
      controls: [
        { number: 1, id: "go", kind: "button", label: "Go", disabled: false },
        {
          number: 2,
          id: "look",
          kind: "summary",
          label: "Look",
          disabled: false,
        },
      ],
    }),
    async apply(_screen, choice) {
      if (choice.press === 3) return ["There is no control 3 to press."];
      if (choice.press !== 1) return [];
      if (phase === "plan") {
        phase = year === collapseYear ? "collapsed" : "allocate";
      } else {
        phase = "plan";
        year += 1;
      }
      return [];
    },
  };
}

/** A player that presses `presses` in turn (the last one thereafter). */
function scripted(presses, { debrief = true } = {}) {
  const inputs = [];
  let index = 0;
  return {
    inputs,
    identity: { provider: "test", model: "scripted" },
    async ask(request) {
      inputs.push(request);
      if (request.name === "debrief") {
        if (!debrief) throw new Error("no debrief");
        return {
          value: {
            howItWorks: "Feed people.",
            ending: "Ran out of Years.",
            confusing: "",
            explainBetter: "Storage.",
          },
        };
      }
      const press = presses[Math.min(index, presses.length - 1)];
      index += 1;
      return {
        value: { ...CHOICE, press, puzzled: press === 2 ? "Why look?" : "" },
        usage: { inputTokens: 100, outputTokens: 10 },
      };
    },
  };
}

describe("playBlind", () => {
  test("plays to the Year limit and asks for a debrief", async () => {
    const model = scripted([1]);
    const report = await playBlind({
      game: fakeGame(),
      model,
      seed: 7,
      years: 2,
    });
    expect(report.stopped).toBe("year-limit");
    expect(report.final).toMatchObject({ year: 3, phase: "plan" });
    expect(report.steps).toHaveLength(4);
    expect(report.steps[0]).toMatchObject({
      year: 1,
      phase: "plan",
      pressed: "Go",
      pressedId: "go",
      result: "The page moved on to Year 1, the harvest allocation.",
    });
    expect(report.debrief.explainBetter).toBe("Storage.");
    expect(report.usage).toEqual({
      calls: 5,
      inputTokens: 400,
      outputTokens: 40,
    });
    expect(model.inputs[0].instructions).toBe(PLAYER_PROMPT);
    expect(model.inputs[1].input).toContain('Step 1 (Year 1): pressed "Go"');
  });

  test("stops at Collapse", async () => {
    const report = await playBlind({
      game: fakeGame({ collapseYear: 2 }),
      model: scripted([1]),
      seed: 0,
    });
    expect(report.stopped).toBe("collapsed");
    expect(report.final).toMatchObject({ year: 2, phase: "collapsed" });
  });

  test("warns once, then stops a player that never moves on", async () => {
    const model = scripted([2]);
    const report = await playBlind({ game: fakeGame(), model, seed: 0 });
    expect(report.stopped).toBe("stuck");
    expect(report.steps).toHaveLength(STALL_STOP);
    const warned = model.inputs.filter((request) =>
      request.input.includes("have not moved the game on"),
    );
    expect(warned).toHaveLength(1);
    expect(model.inputs[STALL_WARNING].input).toContain(
      `your last ${STALL_WARNING} steps`,
    );
  });

  test("tells the player when its choice could not be made", async () => {
    const model = scripted([3, 1]);
    const report = await playBlind({
      game: fakeGame(),
      model,
      seed: 0,
      years: 1,
    });
    expect(report.steps[0].problems).toEqual([
      "There is no control 3 to press.",
    ]);
    expect(model.inputs[1].input).toContain(
      "Your last choice could not be fully made: There is no control 3",
    );
  });

  test("stops on a model error and keeps the steps made", async () => {
    let calls = 0;
    const report = await playBlind({
      game: fakeGame(),
      model: {
        async ask() {
          calls += 1;
          if (calls > 2) throw new Error("timeout");
          return { value: CHOICE };
        },
      },
      seed: 0,
    });
    expect(report.stopped).toBe("model-error");
    expect(report.error).toBe("timeout");
    expect(report.steps).toHaveLength(2);
    expect(report).not.toHaveProperty("debrief");
  });

  test("stops at the step limit", async () => {
    const report = await playBlind({
      game: fakeGame(),
      model: scripted([2]),
      seed: 0,
      maxSteps: 3,
    });
    expect(report.stopped).toBe("step-limit");
    expect(report.steps).toHaveLength(3);
  });
});

test("the journal leads with the debrief, then the puzzles", async () => {
  const report = await playBlind({
    game: fakeGame(),
    model: scripted([2, 1]),
    seed: 4,
    years: 1,
  });
  const journal = renderJournal(report);
  expect(journal).toContain("# Blind play: seed 4");
  expect(journal).toContain("Stopped because it reached the Year limit");
  expect(journal).toContain(
    "**What the game should explain better:** Storage.",
  );
  expect(journal).toContain("- Step 1 (Year 1): Why look?");
  expect(journal.indexOf("## Puzzled")).toBeLessThan(
    journal.indexOf("## Steps\n"),
  );
});

describe("readOptions", () => {
  const env = { OPENAI_API_KEY: "test-key" };

  test("needs --live, a model and a key", () => {
    expect(readOptions(["--model", "m"], env).error).toContain("pass --live");
    expect(readOptions(["--live"], env).error).toContain("Pass --model");
    expect(readOptions(["--live", "--model", "m"], {}).error).toBe(
      "Set OPENAI_API_KEY.",
    );
    expect(
      readOptions(["--live", "--model", "m", "--years", "0"], env).error,
    ).toContain("--years");
  });

  test("gives defaults", () => {
    const options = readOptions(["--live", "--model", "m"], env);
    expect(options).toMatchObject({
      model: "m",
      seed: 0,
      years: 30,
      maxSteps: 180,
      headed: false,
    });
    expect(options.output).toMatch(/[\\/]\.scratch[\\/]blind-play[\\/]seed0-/);
  });
});
