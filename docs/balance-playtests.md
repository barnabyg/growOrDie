# Balance and strategic-depth study

This study addresses issue #26 against the balance configuration at commit
`33a0ecb`. It records evidence; it does not change the balance. The economy and
interaction correctness fixes through issues #10, #12, #17, #21, and #22 were
already present when the study was run on 10 September 2026.

## Method

The automated study runs six deterministic policies for 40 Turns on run seeds
`0`, `3`, `4`, `29`, `43`, `100`, `250`, `999`, `2026`, and `12345`. It uses the
production/allocation boundary (`beginTurn` and `finishTurn`), including
affordability and Storage bounds, rather than calling the lower-level simulation
with impossible plans.

Run it from a clean checkout with Node.js 24.13 or later:

```powershell
npm.cmd ci
npm.cmd run build
node scripts/balance-study.js > balance-study.json
```

The JSON contains the aggregate table, every seed/policy result, the first three
opening plans, Technology purchase years, and the following measures:

- **Survival:** Turns completed before Collapse, capped at 40.
- **Peak population:** the game's Score.
- **Milestone:** the first Turn that reaches a population of 2,000.
- **Bad Event absorbed:** a Drought or Flood that does not reduce population.
- **Recovered:** after a population-reducing Drought or Flood, population returns
  to at least its pre-Event value within five Turns.
- **Storage upkeep:** cumulative upkeep paid, excluding the export income forgone
  by retaining food.

These policies are intentionally simple and inspectable, not optimal agents:

| Policy              | Production and investment                                                                                              | Allocation                         |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Reserve             | Fully fertilize; buy Irrigation, Granary, High-yield seeds, then cost and trade Technologies; prepare up to 25 ha/Turn | Retain up to one year's population |
| Reserve, no Storage | Same plan as Reserve, as a Storage counterfactual                                                                      | Export every optional ton          |
| Growth              | Fully fertilize; prepare up to 100 ha before buying land, yield, cost, defensive, and trade Technologies               | Export every optional ton          |
| Export              | Fully fertilize; buy yield/cost/trade Technologies before preparing up to 50 ha                                        | Export every optional ton          |
| Lean                | Fertilize only enough for 5% growth in an ordinary Turn; prepare up to 50 ha before Technologies                       | Retain a quarter-year reserve      |
| No Technology       | Fully fertilize and prepare up to 50 ha; never buy Technology                                                          | Export every optional ton          |

For a concrete opening, seed 43 produced these first three plans. Entries are
`cultivated/fertilized/prepared hectares; purchase; stored tons`:

| Policy        | Year 1                   | Year 2                | Year 3                          |
| ------------- | ------------------------ | --------------------- | ------------------------------- |
| Reserve       | 400/400/0; Irrigation; 0 | 400/400/25; none; 340 | 425/425/25; Granary; 601        |
| Growth        | 400/400/33; none; 0      | 433/433/28; none; 0   | 461/461/100; Land survey; 0     |
| Export        | 400/400/33; none; 0      | 433/433/28; none; 0   | 461/461/50; High-yield seeds; 0 |
| Lean          | 400/125/47; none; 0      | 447/0/27; none; 11    | 474/0/50; none; 174             |
| No Technology | 400/400/33; none; 0      | 433/433/28; none; 0   | 461/461/50; none; 0             |

## Automated outcomes

| Policy              | Reached 40 Turns | Mean peak population | Mean final Budget | First milestone, mean Turn | Bad-Event outcomes                | Mean Storage upkeep |
| ------------------- | ---------------: | -------------------: | ----------------: | -------------------------: | --------------------------------- | ------------------: |
| Reserve             |            10/10 |                6,415 |         1,051,605 |                       16.9 | 121 absorbed + 5 recovered / 126  |              54,072 |
| Reserve, no Storage |            10/10 |                5,709 |         1,234,160 |                       16.9 | 110 absorbed + 11 recovered / 126 |                   0 |
| Growth              |            10/10 |                5,722 |         3,175,594 |                       19.2 | 116 absorbed + 10 recovered / 126 |                   0 |
| Export              |            10/10 |                5,722 |         2,441,576 |                       19.2 | 116 absorbed + 10 recovered / 126 |                   0 |
| Lean                |             8/10 |                3,148 |           815,047 |                       28.1 | 90 absorbed + 1 recovered / 103   |               6,949 |
| No Technology       |            10/10 |                4,766 |           906,900 |                       19.3 | 97 absorbed + 23 recovered / 126  |                   0 |

The two Lean failures were seeds 0 and 29. Both collapsed below half the starting
population after Turn 2 with a peak population of 1,000. Every other run reached
the horizon, and every horizon survivor reached the first growth milestone.

### Investment, Storage, and Technology

The opening creates a real investment-versus-survival constraint. Fully
fertilizing 400 ha and buying Irrigation spends the entire 4,000-coin opening
Budget. Even after a successful harvest, no money remains for Storage upkeep in
that allocation. Land-first policies instead prepare only 33 ha in the opening
because that is the most their remaining 2,000 coins can fund.

Storage had measurable defensive value in the matched Reserve comparison. It
raised mean peak population by 706 (12.4%) and absorbed 11 more bad Events. It
did not change survival or average first-milestone timing in this sample, and it
reduced mean final Budget by 182,555 before counting its 54,072 mean upkeep
separately. Retention therefore trades cash for a higher population ceiling, but
the cash sacrifice does not threaten the mature Reserve economy.

Technology also had measurable value without being necessary for survival. The
Export policy and its No-Technology control use the same full-input, 50-ha
expansion shape. Technology raised mean peak population from 4,766 to 5,722 and
mean final Budget from 906,900 to 2,441,576. It increased immediately absorbed
bad Events from 97 to 116. Nevertheless, the no-Technology control survived all
ten seeds and reached the first milestone at almost the same mean time (19.3
versus 19.2).

The configured discounts have understandable long-run break-even points:

- Land survey costs 2,000 and saves 30 coins per prepared hectare, so it repays
  after about 67 ha.
- Fertilizer works costs 2,500 and saves 1.5 coins per fertilized hectare-Turn,
  so it repays after about 1,667 hectare-Turns.
- Granary costs 2,500 and saves 0.5 coin per stored ton-Turn, so it repays after
  5,000 ton-Turns.
- At a 10-coin export price, Trade routes adds 2 coins per exported ton and
  repays after 1,500 exported tons.

All are reachable in the studied policies. High-yield seeds and Irrigation are
primarily food-security and Score purchases rather than pure cost discounts.

### Dominance and milestones

No policy dominated across every reported objective. Reserve earned the highest
mean Score and Event absorption, while Growth accumulated roughly three times
as much final cash. The Growth and Export policies produced identical survival,
Score, milestone, and Event outcomes on every paired seed; Growth merely ended
with 30% more cash. This is evidence that, once full fertilization is funded,
the tested 50-versus-100-ha expansion and early Technology-order choice do not
create different population decisions over 40 Turns.

Budget growth is the strongest verified balance concern. All fully fertilized
strategies survived every run, final mean Budgets ranged from 906,900 without
Technology to 3,175,594 for Growth, and a strategy buying no Technology still
reached the milestone in every seed. The opening is constrained, but the mature
economy loses financial pressure well before the 40-Turn horizon.

The Lean result is not by itself a balance defect. It deliberately holds only an
ordinary-year margin and therefore exposes itself to hidden Events before it can
fund resilience. Its two early collapses demonstrate that opening risk is real.

## Hands-on browser playtest

I also played eight Turns through the real page, choosing a Reserve-style plan
Turn by Turn rather than replaying a generated policy. This browser-created run
used the following observable Event trail: none, Flood, none, Flood, none,
Drought, Drought, upward price shock.

| Turn | Key choice and outcome                                                                                                                                                      |
| ---: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|    1 | Fertilized all 400 ha and bought Irrigation. Harvest was 1,600 t, population grew to 1,050, Budget became 10,200, but the opening spend made Storage unaffordable.          |
|    2 | Fertilized all, prepared 25 ha, and bought Granary. A Flood cut Harvest to 960 t; partial Famine reduced population to 960.                                                 |
|    3 | Bought High-yield seeds. An ordinary 1,700 t Harvest restored population to 1,008 and funded 740 t Storage.                                                                 |
|    4 | Bought Fertilizer works. A Flood destroyed 185 stored tons, but 1,530 t Harvest plus reserves avoided Famine; population reached 1,058.                                     |
|    5 | Prepared 25 ha and bought Land survey. Stored 1,111 t after a 2,550 t Harvest; exports lifted Budget to 17,130.                                                             |
|    6 | Prepared 25 ha and bought Trade routes. Irrigation limited a Drought loss to 25%; 2,025 t Harvest still supported growth to 1,167.                                          |
|    7 | Prepared 25 ha. A second Drought still allowed growth to 1,225; Budget reached 37,018.                                                                                      |
|    8 | Prepared 25 ha. A price shock plus Trade routes offered 16.80 coins/t. Keeping 1,286 t still exported 1,714 t for 28,795 coins; population reached 1,286 and Budget 67,814. |

### Clarity and decision quality observations

Verified from the page:

- Cost, affordability, Technology timing, Storage range, upkeep, and forgone
  exports are shown with concrete numbers. The allocation preview made the
  price-shock choice especially legible.
- The event log and reports made recovery from the Turn-2 Famine easy to follow.
  The Turn-4 Flood visibly consumed 185 stored tons, so Storage did not feel
  cosmetic.
- The planning screen does not show expected Harvest or next Consumption. The
  default plan cultivates all land but fertilizes zero hectares; in the opening,
  that ordinary Harvest is only 800 t against 1,000 t Consumption. A new player
  must derive this risk from the Yield labels or learn it after committing.
- By Turn 8, the reserve plan owned every Technology, had survived two Floods and
  two consecutive Droughts, and held 67,814 coins. Retaining a full reserve during
  the 16.80-coin price shock had a clearly displayed opportunity cost, but the
  accumulated Budget made that sacrifice feel inconsequential.

Subjective observations, not verified defects:

- The first four Turns produced meaningful tension: an opening Technology ruled
  out Storage, the first Flood caused a Famine, and the next investments visibly
  improved recovery.
- After High-yield seeds and the two cost-reduction Technologies came online,
  the decisions became procedural: fully fertilize, prepare land, and retain the
  target reserve. The Event reveal remained readable but stopped forcing a plan
  change.
- Reaching the first milestone takes 15–20 Turns for the robust automated
  policies. That may feel slow without an intermediate goal, but this is a pacing
  preference that needs more human players before tuning.

## Conclusions and targeted follow-up

The evidence supports two findings:

1. **Planning clarity gap:** show an ordinary-year Harvest estimate alongside
   next Consumption before commitment. This would expose the dangerous default
   opening without forecasting the hidden Event.
2. **Late-game financial pressure gap:** study a recurring late-game cost or
   additional money sink before changing individual prices. Raising Storage
   upkeep alone would not address the no-Storage Growth policy's 3.18-million
   mean final Budget.

No numerical tuning is recommended from ten seeds and one human run. In
particular, the data does not justify weakening Storage or Technologies: both
had measurable value, and no single policy dominated both Score and Budget.
A follow-up balance experiment should first define the intended value of cash at
Turn 20–40 and the desired milestone pace, then rerun this exact seed set plus a
larger random sample. Additional human playtests should compare the current page
with an ordinary-Harvest/Consumption preview and record whether players can
explain their opening risk before resolving it.

## Limits

- Ten curated seeds expose known Event patterns but are not a statistical sample
  of the full seed space.
- Deterministic policies do not adapt to price or recent Events and cannot measure
  fun, surprise, or player learning.
- The 40-Turn cap measures medium-term safety, not indefinite survival.
- Final Budget is not part of the current Score, so cash dominance and game-goal
  dominance are different claims.
- The hands-on run's random seed is not displayed by the game; its observable
  Event trail and decisions are recorded, while exact seed reproduction comes
  from the automated study.

## Follow-up: late-game pressure (#102)

Issue #102 confirmed finding 2 in blind play: by Year 9 the plan never changed
and the Budget passed 2,000,000 coins. [ADR 0004](adr/0004-late-game-pressure.md)
records the intended pressure before tuning: cash should buy Score from Year 10
to 40, a large country should cost money every Year, a fully fertilized policy
that spends its spare cash should end Year 40 below **100,000 coins**, and a
strong player should reach the first Milestone around Year 10–14.

Two mechanics implement it, both in the configuration block:

- **Civic upkeep:** 3 coins a Year for each person above the founding 1,000, a
  mandatory bill at commitment. The opening pays nothing.
- **Settlement:** 200 coins for each newcomer. Newcomers join at the end of a
  Year without Famine, on top of ordinary growth; in a Famine Year the money is
  spent and nobody comes.

### Method changes

The study keeps the same ten seeds, 40-Year horizon and policies, and adds a
Settlement rule to each: after the rest of its plan, a policy spends spare cash
on newcomers, but only as many as next Year's ordinary, fully fertilized
Harvest on the land prepared by then can feed (90% of it for Reserve, 80% for
Lean, all of it otherwise), and it keeps a cash reserve of one Year's spending
(half a Year for Growth and No Technology, a quarter for Lean) plus the upkeep on
its Storage target. A new **Growth, no Settlement** counterfactual plays Growth
without ever settling. The JSON now also reports Settlement and Civic upkeep
spent, newcomers, every Milestone Year, the highest final Budget and Famine
Years after Year 10. `BALANCE_OVERRIDES` takes JSON configuration overrides for
tuning sweeps without editing the source:

```powershell
$env:BALANCE_OVERRIDES = '{"civicUpkeepPerPerson":3,"settlementCostPerPerson":200}'
node scripts/balance-study.js > balance-study.json
Remove-Item Env:BALANCE_OVERRIDES
```

### Tuning sweep

Mean final Budget of the Growth policy and its mean first Milestone Year, from
the sweep run on 28 November 2026 (all other spending policies follow the same
trend):

| Civic upkeep (coins/person) | Settlement 10 | Settlement 50 | Settlement 100 | Settlement 200 | Settlement 300 |
| --------------------------: | ------------- | ------------- | -------------- | -------------- | -------------- |
|                           2 | 536,052; 6.2  | 116,420; 7.3  | 75,481; 8.3    | —              | —              |
|                           3 | 254,114; 6.2  | 88,502; 7.3   | 76,818; 8.3    | 75,605; 9.8    | 74,736; 10.7   |
|                         3.5 | 150,844; 6.2  | 83,397; 7.4   | 78,666; 8.3    | 76,759; 9.8    | 76,830; 10.7   |

Cheap Settlement brings the first Milestone in Year 3–6, far ahead of the
intended pace; Civic upkeep below 3 coins leaves the mature economy in profit.
3 coins and 200 coins meet both targets with the least change to the opening.

### Results

| Policy                | Reached 40 Years | Mean peak population | Mean final Budget | Highest final Budget | Milestones (2,000 / 4,000 / 8,000): runs, mean Year | Newcomers, mean | Famine Years after Year 10 | Bad-Event outcomes              |
| --------------------- | ---------------: | -------------------: | ----------------: | -------------------: | --------------------------------------------------- | --------------: | -------------------------: | ------------------------------- |
| Reserve               |            10/10 |                8,147 |            68,771 |              112,951 | 10, 11.0 / 10, 20.7 / 7, 36.1                       |           1,336 |                         25 | 100 absorbed + 14 recovered/126 |
| Reserve, no Storage   |            10/10 |                6,765 |            63,343 |               91,660 | 10, 10.2 / 10, 21.8 / 1, 38.0                       |           2,720 |                         47 | 75 absorbed + 30 recovered/126  |
| Growth                |            10/10 |               11,931 |            75,605 |              120,057 | 10, 9.8 / 10, 14.7 / 10, 22.3                       |           6,285 |                         46 | 75 absorbed + 26 recovered/126  |
| Export                |            10/10 |               10,725 |            90,939 |              133,446 | 10, 9.9 / 10, 16.8 / 10, 29.0                       |           4,532 |                         40 | 78 absorbed + 30 recovered/126  |
| Lean                  |             8/10 |                5,429 |            29,035 |               54,983 | 8, 17.3 / 8, 27.9 / 1, 40.0                         |           1,436 |                         18 | 71 absorbed + 12 recovered/103  |
| No Technology         |            10/10 |                5,410 |            51,341 |               79,793 | 10, 13.8 / 10, 28.4 / 0                             |           2,122 |                         59 | 55 absorbed + 54 recovered/126  |
| Growth, no Settlement |            10/10 |                5,722 |         2,992,008 |            3,888,258 | 10, 19.2 / 10, 33.5 / 0                             |               0 |                          0 | 116 absorbed + 10 recovered/126 |

Compared with the #26 study:

- **Cash now has a use.** Every policy that settles ends Year 40 with a mean
  Budget between 29,035 and 90,939 coins, down from 0.8–3.2 million. What is
  left is mostly the cash reserve each policy deliberately keeps. Single runs
  of Reserve, Growth and Export end between 112,951 and 133,446 coins, so the
  100,000-coin target holds for policy means, not for every seed.
- **Score rewards spending.** Growth's mean peak rose from 5,722 to 11,931 and
  Reserve's from 6,415 to 8,147. The fully fertilized policies with
  Technology reach the first Milestone by Year 10–11 instead of 17–19 (No
  Technology by 13.8, Lean by 17.3), and Growth and Export reach 8,000 people in
  every run. The opening barely moves: Year 1 of every run repeats its #26
  plan, and 61 of 70 Year 2 plans do too. In the other nine, Year 2's 150
  coins of Civic upkeep delay Growth's Land survey by a Year (three runs), or
  a policy settles 1–23 newcomers with spare coins (six runs).
- **The land and Events matter again.** Settling policies now run near what
  their land can feed, so Droughts and Floods cost people again. In #26 the
  fully fertilized policies came through 97–121 of 126 bad Events without
  losing anyone; now 55–100 do, and each settling policy records 18–59 Famine
  Years after Year 10 across its ten runs. Storage regains value: Reserve
  absorbs 100 bad Events against 75 without Storage.
- **Hoarding is still possible, but now costs Score.** Growth without
  Settlement ends with almost the same cash as before (Civic upkeep takes only
  176,347 coins over 40 Years from its small population) and peaks at half of
  Growth's population. Final Budget is still not part of the
  Score, so this is a dominated strategy rather than a balance failure; a
  player who ignores Settlement meets the #26 late game.

### Blind play

Three blind play runs on 28 November 2026 (`gpt-6-luna`, prompt
`blind-player-v2`, 30 Years each) used seed 5, the seed of the #102 run, and
seeds 43 and 2026. The #102 run used `blind-player-v1`, so its "learned"
answers are not compared here; its plan and Budget are.

| Seed | Peak population | Population at Year 31 | Budget at Year 31 | Years 11–30 with a new Settlement amount | Last Settlement | Famine after Year 10                      |
| ---: | --------------: | --------------------: | ----------------: | ---------------------------------------: | --------------: | ----------------------------------------- |
|    5 |          10,940 |                10,940 |           199,332 |                                       10 |         Year 20 | Partial Famines in Years 25 and 26        |
|   43 |          11,345 |                11,345 |          190,991¹ |                                       14 |         Year 26 | None; Year 31 forecasts Drought shortfall |
| 2026 |          10,597 |                 9,450 |           232,508 |                                       10 |         Year 28 | Year 29 Drought: 10,597 → 9,000 people    |

¹ Carry-over of 145,611 coins plus 45,380 coins of tax; the player kept all of
Year 30's surplus, so there was no export income.

The #102 run on seed 5 reached 4,324 people with 2,236,376 coins and changed
nothing in its plan after Year 10. Now every run chose a new number of
newcomers in 10–14 of Years 11–30, weighing it against the food outlook and
the Budget, and every run chose Storage amounts against Drought and Flood
forecasts in the last ten Years. Populations near what 2,000 ha can feed made
Droughts cost people again.

Findings:

- **Cash piles up again once the land is full.** Settlement stops when next
  Year's Harvest cannot feed more people, around Year 20–28. From then on tax
  still exceeds Civic upkeep (4 against 3 coins a person), exports add more,
  and the Budget grows again. Every run ended above 100,000 coins at Year 31,
  about a tenth of the #102 run's Budget but above the ADR's target. The
  deterministic study policies stay under it on average because they keep a
  fixed cash reserve and settle up to the land's limit every Year.
- **Old food is eaten first, and that surprised a player.** In seed 2026 the
  player kept 5,115 t in Year 27, then chose to keep no new surplus in Year
  28, expecting the old reserve to stay. Because Consumption draws on opening
  Storage before the new Harvest, the reserve was gone, and the Year 29
  Drought caused a Famine. This is existing behaviour, but the late game now
  makes it matter.
- **Budget arithmetic at allocation was hard to follow.** The same player could
  not reconcile next Year's Budget with spending and carry-over because the
  allocation screen does not show tax revenue on its own.
- **Players asked whether the weather scenarios include owned Technologies**
  (seed 5) and to separate this Year's surplus allocation from Storage carried
  over (seed 43).

### Land reclamation

The blind play above showed cash piling up once all 2,000 ha were prepared, so
[ADR 0004](adr/0004-late-game-pressure.md) adds **Land reclamation**: once
every Arable hectare is prepared, the player can pay to add land that is both
Arable and prepared at the end of the Year. The first hectare costs 150 coins,
and every hectare already reclaimed adds 1 coin to the price of the next.

The study gives every policy that settles a reclamation rule: once the land is
full, it spends whatever spare cash Settlement left, beyond its reserve, on
reclaimed land, which the next Year's Settlement fills. A new **Growth, reclaim
only** counterfactual plays Growth, never settles, but reclaims land with its
spare cash. The JSON now also reports hectares reclaimed and their cost, the
Year the land filled, and the final carry-over: the coins left unspent at the
end of Year 40, before that Year's tax and export income.

Results with reclamation, compared with a flat 150-coin price
(`BALANCE_OVERRIDES='{"landReclamationCostIncreasePerHectare":0}'`):

| Policy                | Land full (runs, mean Year) | Hectares reclaimed, mean (highest) | Mean peak population | Mean final Budget | Highest final Budget | Mean (highest) final carry-over | Flat price: mean final Budget |
| --------------------- | --------------------------- | ---------------------------------: | -------------------: | ----------------: | -------------------: | ------------------------------: | ----------------------------: |
| Reserve               | 0                           |                              0 (0) |                8,147 |            68,771 |              112,951 |                 39,868 (81,007) |                        68,771 |
| Reserve, no Storage   | 0                           |                              0 (0) |                6,765 |            63,343 |               91,660 |                 21,083 (34,128) |                        63,343 |
| Growth                | 10, 19.0                    |                          141 (239) |               12,188 |            80,740 |              124,986 |                 16,895 (20,516) |                        83,645 |
| Export                | 10, 34.5                    |                           28 (202) |               10,799 |            92,197 |              133,446 |                 32,593 (44,296) |                        93,029 |
| Lean                  | 8, 34.3                     |                              0 (0) |                5,429 |            29,035 |               54,983 |                   4,447 (7,949) |                        29,035 |
| No Technology         | 10, 34.7                    |                              0 (0) |                5,410 |            51,341 |               79,793 |                  9,852 (12,429) |                        51,341 |
| Growth, no Settlement | 10, 19.0                    |                              0 (0) |                5,722 |         2,992,008 |            3,888,258 |           2,898,428 (3,758,469) |                     2,992,008 |
| Growth, reclaim only  | 10, 19.0                    |                      3,228 (3,886) |                5,722 |           344,586 |              509,466 |                 17,372 (18,792) |                   176,803,156 |

Findings:

- **The study policies barely need it.** Most fill the land only in Years 34–35,
  or never, and a settling economy near its land runs close to break-even (4
  coins of tax against 3 of Civic upkeep and about 0.6 of seed and fertilizer
  a person), so there is little spare cash to reclaim with. Growth fills its
  land by Year 19 and reclaims 141 ha on average; its mean peak rises from
  11,931 to 12,188 people and its mean final Budget from 75,605 to 80,740
  coins. Export reclaims 28 ha (peak 10,799, Budget 92,197); the other
  policies reclaim nothing and their figures in the Results table above are
  unchanged.
- **The price has to rise.** A fully fertilized hectare exports 35–68 coins of
  food a Year and needs nobody to farm it. At a flat 150 coins, Growth,
  reclaim only, reinvests its exports into 2.9 million hectares and ends Year
  40 with 177 million coins on average. With the rising price it reclaims
  3,228 ha and ends with 344,586: about a tenth of Growth, no Settlement's
  Budget, with the same peak population of 5,722. Steps of 0.5, 2 and 4 coins
  left that Budget at 475,582, 261,989 and 211,026 coins and changed at most
  2,020 coins of Growth's mean final Budget; 1 coin keeps reclaimed land
  affordable for a player who fills it with people.
- **The 100,000-coin target is a carry-over target in practice.** The Budget a
  Year opens with includes that Year's tax, about 4 coins a person, and export
  income, so a country of 12,000 people opens each Year with about 50,000
  coins however carefully it spends. Every settling policy ends Year 40 with
  at most 81,007 coins unspent, but single runs of Reserve, Growth and Export
  still open Year 41 with 112,951–133,446 coins.

#### Blind play with Land reclamation

Three more blind play runs (`gpt-6-luna`, prompt `blind-player-v2`, 30 Years,
seeds 5, 43 and 2026) on the same build:

| Seed | Land full from | Hectares reclaimed (Year) | Population at Year 31 | Budget at Year 31 | Years 11–30 with a new Settlement amount | Famine after Year 10 |
| ---: | -------------- | ------------------------- | --------------------: | ----------------: | ---------------------------------------: | -------------------- |
|    5 | Year 9         | none                      |                10,268 |            69,833 |                                       14 | Year 25 Flood        |
|   43 | Year 24        | none                      |                 9,857 |            64,794 |                                       16 | None                 |
| 2026 | Year 12        | 776 (23), 100 (29)        |                12,212 |           232,446 |                                       10 | Year 23 Flood        |

Findings:

- **Only one player reclaimed land, and the price did its job there.** In seed
  2026 the player reclaimed 776 ha in Year 23 for 417,100 coins, the most it
  could afford, then 100 ha in Year 29 at 926 coins a hectare for 97,550. Both
  times it gave food security as the reason. The rising price is what kept the
  second purchase small.
- **Reclaimed land refilled the Budget through exports.** After reclamation,
  seed 2026 farmed 2,776 ha for about 11,000 people and exported the
  difference. Its expected Budget grew from 88,246 coins in Year 25 to 348,278
  in Year 28, when it settled 1,000 newcomers. It ended Year 30 with 232,446
  coins, against 232,508 in the earlier run on the same seed.
- **The two players who did not reclaim ended below 100,000 coins**, but
  because of their own choices, not reclamation. In seed 5 the player settled
  500 newcomers in Year 30 and stored the whole surplus instead of exporting it.
  In seed 43 the player kept settling up to the affordable limit. Both mention
  Reclaim land in their plans and chose Settlement and Storage instead.
- **Late-game decisions held up.** Each run chose a new Settlement amount in
  10–16 of Years 11–30, and Floods still caused Famines after Year 10.
- **New confusions:** In seed 43 the player could not see how the 92 newcomers
  made up part of a +557 population change, because the chronicle shows only
  the total. In seed 2026 the player took the plan's 43,702-coin spending for
  seed and fertilizer alone, missing the mandatory Civic upkeep within it.

Overall, Land reclamation gives cash a use once the land is full, and the rising
price stops reclaimed land from compounding without limit. It does not stop a
player who exports from accumulating cash, because export income itself is not
limited. Holding the Budget under 100,000 coins for every player would take a
limit on export income, which is outside ADR 0004's decision.
