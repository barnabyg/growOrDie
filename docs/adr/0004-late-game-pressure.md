# Late-game pressure: Civic upkeep and Settlement

Issue #102 and the balance study (#26) found that once all six Technologies are
owned and the land is fully fertilized, around Year 8–10, cash has no use. The
Budget grows by 80,000–100,000 coins a Year against about 7,000 coins of
production, fully fertilized policies end Year 40 holding 0.9–3.2 million
coins, and the only limit on the Score is the fixed 5% growth of a fed Year.
Droughts and floods stop threatening Famine because the population never
approaches what the land can feed.

## Intent

- **Cash buys Score.** From Year 10 to Year 40 every spare coin should be worth
  people: the player can always turn money into faster growth, so holding cash
  is a choice with a visible cost.
- **A large country costs money every Year.** Civic upkeep grows with the
  population, so a mature economy runs near break-even instead of piling up
  cash. A fully fertilized balance-study policy that spends its spare cash
  should end Year 40 below **100,000 coins**.
- **Milestones come faster, and the land sets the pace.** A strong player
  should reach the first Milestone (2,000 people) around Year 10–14 instead of
  17–19, and later doublings sooner still, until the population nears what the
  Arable land can feed. Past that point growth needs reclaimed land, which costs
  more than the original land, so it slows down without stopping. Near the
  limit of the land, Droughts and Floods threaten Famine again, so Storage and
  spending choices stay real in the last Years.
- **The opening is unchanged.** Years 1–3 keep their investment-versus-survival
  tension: Civic upkeep charges nothing for the founding population and
  Settlement costs money the opening does not have.

## Decision

**Civic upkeep** is a mandatory annual bill, charged at production commitment,
of a fixed number of coins per person above the founding population. Like the
upkeep on food that must stay in Storage, it is reserved before any
discretionary spending and may push a short Budget into debt rather than be
skipped.

**Settlement** is a production choice: the player funds a whole number of
newcomers at a per-person price, paid at commitment like seeds and fertilizer.
The newcomers join at the end of the Year on top of ordinary growth, but only
in a Year without Famine; in a Famine Year nobody comes and the money is spent.
Newcomers count towards the Score and Milestones and eat from the next Year.

**Land reclamation** is a production choice that becomes available once every
Arable hectare is prepared. The player pays a per-hectare price, above the
price of preparing ordinary land, that rises by a fixed step for every hectare
already reclaimed, and the reclaimed hectares join both the
Arable and the prepared land at the end of the Year, so they can be cultivated
from the next Year like newly prepared land. Reclamation does not depend on the
Year's weather. It gives spare cash a use after the land is full: without it,
Settlement stops once the population reaches what the fixed land can feed, and
the first blind play of Civic upkeep and Settlement ended Year 30 holding
146,000–233,000 coins. Keeping it closed until the land is full leaves the
opening and middle game unchanged. The price must rise: a fully fertilized
hectare earns 35–68 coins a Year in exports and needs nobody to farm it, so at
a flat price reclaimed land pays for itself within a few Years and turns the
sink into a source of cash.

## Rejected alternatives

- **A cap on Budget or loss of unspent Budget** removes hoarding but gives cash
  no use, so it adds no decision.
- **Events that scale with the country** add risk but no new choice, and would
  make the hidden Event, not the player, decide the late game.
- **A recurring cost alone** restores scarcity but leaves the plan unchanged
  from Year to Year.
- **Higher Civic upkeep once the land is full** was measured: raising it from
  3 to 3.5 or 4 coins a person barely moved the study Budgets, and it would
  only take cash away rather than give it a use.
- **Food imports** to feed people beyond the land would be a second, opposite
  use of the export market and a recurring bill with no lasting asset; land is
  simpler to reason about and already part of the plan.

All the prices live in the configuration block and are tuned with
`scripts/balance-study.js`; the results are recorded in
`docs/balance-playtests.md`.
