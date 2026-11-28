# Blind play

Blind play has a live language model play Grow or Die as a first-time player,
through the real page, and keep a journal. It answers what the unit tests,
browser tests and the [balance study](balance-playtests.md) cannot: whether a
newcomer can work out how the game works from what the page shows, where the
words or numbers confuse, and which Years teach the player nothing.

```powershell
$env:OPENAI_API_KEY = '<your key>'
npm.cmd run blind-play -- --model <model-id> --live --seed 5
```

The command builds the game, serves it on a free loopback port, opens it in
headless Chromium with a fresh save for the seed, and plays until a stop. It
prints where the journal was written.

## What the player sees and does

- **The page as a screen reader reads it**: Playwright's accessibility snapshot
  of the whole page. Closed sections (_How to play_, _Weather scenarios_,
  _Spending breakdown_, the Year report's details) stay closed until the player
  opens one, which takes a step. The country illustration and the food and
  budget meters appear only by their accessible names and captions.
- **A numbered list of controls** with their current values: number fields
  (with min and max), Technology checkboxes (with cost and benefit), buttons and
  sections. The range sliders duplicate the number fields and are left out, as
  are _Restart run_, _Start a new run_ and _Sound_, so a run is one country from
  Year 1.
- **Its last six steps and its own notes**, which it rewrites each step and
  which are its only longer memory.

Each step it may set number fields and checkboxes, then presses one button or
section. A setting or press that cannot be made (a missing control, a value that
is not a number, a disabled button) is not made, and the player is told so on
the next step.

Each step's result says whether the page moved on to another Year or phase. When
it did not, the result says what changed instead: the number fields and
checkboxes whose values changed (for example
`Settings applied: Fertilize 0 → 400. Still Year 2, the plan.`) and any section
opened or closed, or that no field or section changed.

## The journal

With each step the player says how it now thinks the game works, what it
expects its press to do, whether what happened after its previous step was what
it expected (`asExpected`) and, only when it was not, how it differed
(`difference`), what puzzled it, and whether its previous step taught it
anything. Both answers speak of the previous step, and the journal charges them
to it. At the end it is asked how the game works, why the run ended as it
did, what confused it most and what the game should show or explain better.

## Stops

A run stops at Collapse, after `--years` Years (default 30), after
`--max-steps` steps (default six a Year), when the page has not moved on for 12
steps in a row (the player is warned once at six), or on a model error.

## Output

Each run writes to `.scratch/blind-play/seed<n>-<time>/`, or `--output`, which
Git ignores:

- `journal.md`: the run's outcome, the debrief, then every surprise (the steps
  whose outcome the player said it did not expect), puzzle and
  choice that could not be made, the Years whose steps taught nothing, and the
  full step log.
- `report.json`: the same, with each setting and press by element id, so a run
  can be followed against the page.

## Options

| Option                   | Meaning                                       |
| ------------------------ | --------------------------------------------- |
| `--model <id>`           | OpenAI model to play (required)               |
| `--live`                 | Confirms that the run calls the provider      |
| `--seed <n>`             | Run seed, as for the game's saves (default 0) |
| `--years <n>`            | Stop after this many Years (default 30)       |
| `--max-steps <n>`        | Stop after this many steps (default 6 a Year) |
| `--reasoning-effort <e>` | Sent to the model as `reasoning.effort`       |
| `--output <dir>`         | Where to write the report                     |
| `--headed`               | Show the browser while the model plays        |

Each report records its prompt version. `blind-player-v2` asks for
`asExpected` and `difference` in place of v1's `lastStep`, whose answers often
described steps that went as expected; compare runs only within one version.

## Limits

- **Only when asked for.** A run calls the OpenAI Responses API and costs
  money: it needs `--live` and `OPENAI_API_KEY`. No test suite, gate or CI job
  makes a run. The tests in `tests/blind-play.test.js` and
  `tests/e2e/blind-play.spec.js` drive the loop with a scripted player.
- **A report, not a verdict.** Runs differ from one to the next, even on the
  same seed. Read two or three before changing the game on what one says.
- **Text only.** The player does not see colours, the illustration or the
  meters' shapes, only their text. Visual clarity still needs a person.
