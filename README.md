# Grow or Die

Manage an agriculture-based country year by year: grow the population while
surviving food shortfalls, random Events, and changing export prices.

![Grow or Die in Year 7: the header, the previous Year's report, the illustrated country and the production plan](docs/images/screenshot.png)

## Install and run

Use Git and Node.js **24.13.0 or later within major version 24**, with npm.
From a terminal:

```sh
git clone https://github.com/barnabyg/growOrDie.git
cd growOrDie
npm run play
```

On Windows, run `run.bat` from the repository folder instead (`.\run.bat` in
PowerShell, `run.bat` in Command Prompt, or double-click it in Explorer). It does
the same as `npm.cmd run play` and keeps the window open if a step fails.

`npm run play` installs dependencies when needed (`npm ci`), builds the game,
starts the server and opens http://127.0.0.1:8000 in your default browser. Add
`-- --no-open` (or set `NO_OPEN=1`) to skip the browser, and set `PORT` to use
another port. Stop the server with Ctrl+C. On native Windows PowerShell use
`npm.cmd` and `npx.cmd` in place of `npm` and `npx`.

The individual steps are `npm ci`, `npm run build` and `npm start`.
The server is for local development and binds only to loopback; see
[local server and static hosting](docs/local-server.md).

## Play a Year

A fresh run opens with a three-point **How this works** card where the Country
chronicle will be (above the plan on a phone); it disappears once the first
Harvest is committed. **How to play** in the header opens the full rules from
any screen.

A new run starts with 1,000 people and 400 prepared hectares out of 2,000 arable
hectares under the default configuration. Each Year has two decisions:

1. **Plan production and investment.** Cultivation costs seeds each year;
   fertilizer adds cost and multiplies Yield on the chosen hectares. Preparing
   land costs money once and makes it available for future cultivation.
   Technologies are one-off purchases whose benefits start next Year; click
   anywhere on a Technology card to select it. **Settle newcomers** pays
   200 coins a person to bring people in: they join at the end of the Year,
   on top of ordinary growth, if nobody starves, and the money is spent even
   if a Famine keeps them away. Every person above the founding 1,000 costs
   3 coins of mandatory Civic upkeep a Year. Once all Arable land is
   prepared, **Reclaim land** takes the place of **Prepare new land**: the
   first hectare costs 150 coins, each hectare reclaimed adds 1 coin to the
   price of the next, and the land is ready to cultivate next Year. The preview includes the
   mandatory Civic upkeep and upkeep for retained food and blocks unaffordable
   commitments. Select **Resolve harvest** to commit the plan. If the ordinary
   forecast falls short of Consumption, the button turns to a warning such as
   **Resolve with 250 t shortfall**; resolving is still allowed.
   Year 1 opens with all prepared land cultivated and fertilized.
   From Year 2, cultivation and fertilization start at the previous Year's
   values, reduced if needed to fit prepared land and the Budget (fertilizer is
   dropped before cultivation). Preparation, Land reclamation, Settlement and
   Technologies start at zero.
   The plan also looks one Year ahead: the food outlook states next Year's
   Consumption if everyone is fed, newcomers included, and **Prepare new land** says how many people
   the prepared land feeds when fully fertilized. When that falls short of next
   Year's Consumption it suggests how much land to prepare (or, once the land
   is full, reclaim) this Year, because new land only helps from next Year.
2. **Allocate the actual Surplus.** The game reveals one Event, Harvest,
   Consumption/Famine, available Surplus, and the applicable Export price.
   The Surplus is written out as a sum: Harvest plus opening Storage, less any
   Storage lost to a Flood and Consumption. Choose how much food to keep within
   the affordable Storage range, then confirm allocation. Last Year's Storage
   left after feeding everyone can't be exported, so it must stay stored; the
   permitted remainder of new food is exported automatically. Upkeep uses the
   current Budget; tax and export revenue fund the next Year along with unspent
   coins.
   Land prepared this Year appears in the country legend as arriving, for
   example **Prepared 400 ha (+136 ha next Year)**.

A new run opens on a viable plan: all 400 prepared hectares cultivated and
fertilized. That costs 2,000 coins before Storage upkeep and produces 1,600
tons before Events, against 1,000 tons of Consumption. Lowering fertilizer
shows the shortfall appear live, and weather can still cause one. Keeping food
provides a buffer but costs upkeep; exporting provides money instead. Storage
has no capacity limit, but a Flood destroys 25% of the food in Storage.

The Field journal interface pairs sliders with exact number inputs. **All prepared**
and **All cultivated** are shortcuts that fill an input without committing the
plan. Live food and Budget meters show the tradeoffs: one food bar
shows Harvest and opening Storage against a Consumption marker, shading any
shortfall, and the Drought outcome is always shown beneath it. Each
production input shows the most hectares affordable with the rest of the plan
and explains an overspend beside the
field that caused it, or on the Technology card when selecting that Technology
did. Cultivate and Fertilize mark the unaffordable part of their sliders;
the Prepare new land, Reclaim land and Settle newcomers sliders stop at the affordable
maximum, while their number inputs accept more and explain the overspend. Expand
**Weather scenarios** for ordinary, Drought, and Flood food balances. These are
possible outcomes, not a forecast of the hidden Event; they include opening
Storage, Flood losses, and currently owned Technologies. Purchases and newly
prepared land improve future Years only.

The illustrated country distinguishes prepared, cultivated, and unprepared land.
Changing production shows a labelled plan preview; a committed Harvest shows the
actual cultivation and weather. Parcels and settlement buildings are visual
representations of the aggregate state, not extra regions or rules. Faded houses
show Population lost since its peak. Owned Technologies add landmarks. The
caption names the picture (plan preview or which Year's harvest) and leaves the
hectares to the legend. Score and the next Milestone share one line above a
population meter; a Milestone marks each doubling of the starting Population
(2,000, 4,000, 8,000 people…), celebrated only the first time it is reached, so
regrowing past it after a Famine does not celebrate it again.

The header shows the Year, Population with its latest change, Storage and
Budget, plus a one-line status saying what to do next. Score appears beside the
Milestone meter; the export price appears during allocation. After resolving, a
single **Opening values** note marks the header as this Year's opening resources,
separate from the actual outcome. Allocation shows Export, its income, upkeep and the
next-Year Budget in one live sentence. Allocation opens at the minimum Storage, so surplus
is exported unless you choose to keep it. **Set to minimum** respects surviving
old food; **Set to maximum** respects the affordable range. Each fills in the
Storage field and shows the food it keeps before you choose. When there is
nothing to choose, such as in a Famine Year, one sentence states any old food
that stays and the next-Year Budget instead of the Storage controls. Allocation and the
Year report each lead with one headline: the Population change (such as
**+50 people**), or the shortfall in tons during Famine, followed by the Famine
outcome in words. On a Year that reaches a Milestone, the Year report leads
with the Milestone instead (such as **2,000 people — Milestone reached**), with
the Population change beneath and a banner saying how far the population has
grown since Year 1. Allocation states the Event once beneath it, and the other
figures share one readable stat row. While planning, the Year report is a
compact strip (headline, Famine outcome and Event)
because the header already shows Population, Storage and Budget. Detailed accounting is under **Harvest, Event & Budget details**, grouped as Food, Spending and Income above the next-Year Budget; costs the Year did not pay are left out, as they are in the plan's **Spending breakdown**.
Earlier outcomes remain in the **Country chronicle**, a table of Year, Event,
Harvest, Population change and Budget, newest first, with Famine Years labelled
in text. Collapse replaces planning
with a run summary and a confirmed **Start a new run** action. The summary
states the cause using the final Year's Harvest, stored food and Consumption,
names the final Year's Event only when one occurred, and gives the run length in
Years and the Score, with the final Year's detailed accounting in a
disclosure beneath; the Year report and Milestone progress are hidden. The header keeps the final
Year played. On mobile, the
current decision appears before a compact landscape, and a bar pinned to the
bottom of the screen keeps the food balance, Budget after the plan and
**Resolve harvest** in view while planning (Storage kept, next-Year Budget and
**Finish year** while allocating); it steps aside while the in-page button
is on screen. Optional synthesized sound
starts off in every tab; the header's **Sound** toggle shows On or Off and can
mute it immediately. Animations respect reduced motion. See
[interface checks](docs/field-journal-ui.md) for manual examples.

Meeting Consumption grows population. A shortfall causes Famine and population
loss; no food means total Famine. **Score** records peak population, and doubling
milestones are celebrated. **Collapse** ends play below half the starting
population, including zero; there is no fixed winning population.

Progress saves after harvest commitment and allocation. Reloading during
allocation preserves the rolled outcome. The latest report returns on reload;
the Country chronicle summarises earlier outcomes. **Restart run** sits at the
foot of the page and opens an in-page dialog stating what the new run will
replace, including the chronicle and any pending harvest. **Keep playing** or
Escape leaves the run untouched. Storage
failures show a warning and Retry and pause further advances. Legacy summaries
remain readable without invented details; see [saved games and recovery](docs/saves.md).

## Development and checks

After `npm ci`, install the browser used by verification:

```sh
npx playwright install chromium
npm run verify
```

On a Linux host missing browser system libraries, use
`npx playwright install --with-deps chromium` (system package installation may
require administrator access). `npm run verify` is the complete non-mutating
check: formatting, lint, types, static analysis, unit/HTTP/browser tests,
dependency/security/package checks, and a fresh build. It requires registry
access for the vulnerability audit. See [verification](docs/verification.md)
for the live dashboard and focused commands.

Balance settings live in `src/config.ts`; purchase descriptions and effects read
those settings. The simulation is deterministic for a given state, plan, seed,
and configuration. All four Event probabilities are explicit, finite values
between 0 and 1, summing to 1 within floating-point tolerance; invalid settings
throw rather than silently changing the shock probability.
The reproducible policy results and hands-on observations are recorded in the
[balance and strategic-depth study](docs/balance-playtests.md).
[Blind play](docs/blind-play.md) (`npm run blind-play`) has a live model play
the game as a first-time player and keep a journal of what confused it; it runs
only when asked for.

The two-decision Turn, Field journal interface, responsive layout, outcome
history, storage-failure recovery, and configuration-driven descriptions are
implemented. Open issues
in the [tracker](https://github.com/barnabyg/growOrDie/issues) describe remaining
work; the app has no backend, accounts, multiplayer, or cloud synchronization.
Use [CONTEXT.md](CONTEXT.md) for terminology, [ADRs](docs/adr/) for decisions,
and [AGENTS.md](AGENTS.md) for contributor guidance.
