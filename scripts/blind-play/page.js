// The game as the blind player meets it: the real page in a browser, read as
// its accessibility tree and a numbered list of the controls on screen, and
// changed only through those controls.

export const SAVE_KEY = "growOrDie.save.v1";

/**
 * Controls the player is never offered: Restart and Start a new run would end
 * the run under test, Sound changes nothing it can perceive, and the pinned
 * commit bar repeats the in-page commit buttons on narrow screens.
 */
export const LEFT_OUT = [
  "restart-btn",
  "collapse-restart-btn",
  "sound-btn",
  "commit-bar-btn",
];

/**
 * @typedef {{ number: number, id: string, kind: "number" | "checkbox" |
 *   "button" | "summary", label: string, value?: string, min?: string,
 *   max?: string, checked?: boolean, disabled: boolean }} Control
 * @typedef {{ year: number, phase: "plan" | "allocate" | "collapsed" |
 *   "unknown", text: string, controls: Control[], errors: string[],
 *   status: string }} Screen
 */

/** Reads the controls on screen; runs in the page. */
function listControls(leftOut) {
  const text = (node) => (node?.textContent ?? "").replace(/\s+/g, " ").trim();
  const byIds = (ids) =>
    (ids ?? "")
      .split(/\s+/)
      .map((id) => text(document.getElementById(id)))
      .filter(Boolean)
      .join(" · ");
  const labelOf = (element) => {
    if (element.matches("input[type=checkbox]")) {
      return [
        byIds(element.getAttribute("aria-labelledby")),
        byIds(element.getAttribute("aria-describedby")),
      ]
        .filter(Boolean)
        .join(" · ");
    }
    if (element.matches("input")) {
      return (
        text(document.querySelector(`label[for="${element.id}"]`)) ||
        element.getAttribute("aria-label") ||
        element.id
      );
    }
    return text(element);
  };
  const candidates = document.querySelectorAll(
    "button, summary, input[type=number], input[type=checkbox]",
  );
  const controls = [];
  for (const element of candidates) {
    if (element.id && leftOut.includes(element.id)) continue;
    if (!element.checkVisibility({ visibilityProperty: true })) continue;
    if (element.closest("[hidden], dialog:not([open])")) continue;
    if (!element.id) {
      // Summaries have no ids; name them by their place on the page.
      window.blindSummaries = (window.blindSummaries ?? 0) + 1;
      element.id = `blind-summary-${window.blindSummaries}`;
    }
    const kind = element.matches("summary")
      ? "summary"
      : element.matches("input[type=number]")
        ? "number"
        : element.matches("input[type=checkbox]")
          ? "checkbox"
          : "button";
    const control = {
      id: element.id,
      kind,
      label: labelOf(element),
      disabled: Boolean(element.disabled),
    };
    if (kind === "number") {
      control.value = element.value;
      if (element.min) control.min = element.min;
      if (element.max) control.max = element.max;
    }
    if (kind === "checkbox") control.checked = element.checked;
    if (kind === "summary") {
      control.label = `${control.label} (${element.parentElement?.open ? "open" : "closed"})`;
    }
    controls.push(control);
  }
  const errors = [...document.querySelectorAll("[role=alert], .field-error")]
    .filter((element) => element.checkVisibility() && text(element))
    .map(text);
  const visible = (id) => document.getElementById(id)?.hidden === false;
  return {
    year: Number(text(document.getElementById("stat-year"))) || 0,
    phase: visible("collapse-summary")
      ? "collapsed"
      : visible("allocation")
        ? "allocate"
        : visible("production")
          ? "plan"
          : "unknown",
    controls,
    errors,
    status: text(document.getElementById("turn-status")),
  };
}

/** What the player can see and do on `page` now. @returns {Promise<Screen>} */
export async function readScreen(page) {
  const found = await page.evaluate(listControls, LEFT_OUT);
  const text = await page.locator("body").ariaSnapshot();
  return {
    ...found,
    text,
    controls: found.controls.map((control, index) => ({
      number: index + 1,
      ...control,
    })),
  };
}

/** Opens the game at `origin` with a fresh save for `seed`. */
export async function startRun(page, origin, seed) {
  await page.goto(origin);
  await page.evaluate(
    async ({ seed, key }) => {
      localStorage.removeItem(key);
      const { newSave, persist } = await import("/dist/persistence.js");
      if (!persist(newSave(seed))) throw new Error("Could not save the run.");
    },
    { seed, key: SAVE_KEY },
  );
  await page.reload();
  await page.locator("#stat-year").filter({ hasText: /\d/ }).waitFor();
}

/**
 * Carries out a choice on `screen`: values set in order, then one press.
 * Returns what went wrong, or an empty list when every part was done.
 * @param {{ settings: { control: number, value: string }[], press: number }} choice
 */
export async function applyChoice(page, screen, choice) {
  const problems = [];
  const control = (number) =>
    screen.controls.find((item) => item.number === number);
  const locate = (item) => page.locator(`[id="${item.id}"]`);
  for (const { control: number, value } of choice.settings) {
    const item = control(number);
    if (!item) {
      problems.push(`There is no control ${number}.`);
    } else if (item.disabled) {
      problems.push(`${item.label} (${number}) is disabled.`);
    } else if (item.kind === "number") {
      const cleaned = value.replace(/[,\s]/g, "");
      if (!/^\d+(\.\d+)?$/.test(cleaned)) {
        problems.push(`"${value}" is not a number for ${item.label}.`);
      } else {
        await locate(item).fill(cleaned);
      }
    } else if (item.kind === "checkbox") {
      if (!/^(on|off)$/.test(value)) {
        problems.push(`Set ${item.label} to "on" or "off", not "${value}".`);
      } else {
        await locate(item).setChecked(value === "on");
      }
    } else {
      problems.push(`${item.label} (${number}) is pressed, not set.`);
    }
  }
  const pressed = control(choice.press);
  if (!pressed) {
    problems.push(`There is no control ${choice.press} to press.`);
  } else if (pressed.kind === "number" || pressed.kind === "checkbox") {
    problems.push(`${pressed.label} (${choice.press}) is set, not pressed.`);
  } else {
    // Settings can change whether the press is allowed, so ask the page now.
    const target = locate(pressed);
    if (await target.isDisabled()) {
      problems.push(`${pressed.label} (${choice.press}) is disabled.`);
    } else {
      await target.click();
    }
  }
  return problems;
}
