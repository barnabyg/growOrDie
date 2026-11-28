# Responsive layout verification

The Field journal interface retains all eight layout regression combinations
below. On small screens, the current production or allocation decision appears
before a compact landscape; Collapse replaces the planning controls. Within the
plan, Technologies follow production and precede the spending summary and
Resolve harvest at every width, so the commit button closes the whole plan. Sliders,
exact number inputs, forecasts, Technology cards and report cells wrap to the
available width.

Below the 840 px breakpoint a compact commit bar is pinned to the bottom of the
viewport. While planning it shows the ordinary food balance, Budget after the
plan and Resolve harvest; while allocating it shows Storage kept, the
next-Year Budget and Finish year (both values read "—" while the Storage entry
is invalid). The values update live. The bar is compact: tight line spacing, no
decorative arrow in its button, and the button on its own row when space runs
short, so at 320 px with doubled text it stays near a third of a 900 px
viewport. Its button mirrors the in-page commit
button exactly: the same label (including the shortfall warning text), warning
style and disabled state, and it commits the same decision. The page reserves
the bar's measured height as bottom padding and scroll padding, so the last
content can scroll clear of it and an input receiving focus is scrolled above
it. While the in-page Resolve harvest or Finish year button is fully on screen,
the bar steps aside (an IntersectionObserver hides it without collapsing its
space, so the reserved padding stays the same and nothing jumps); as soon as
that button is even partly scrolled out of view, the bar returns with the
current values and mirrored button. If keyboard focus is on the bar's own
button, the bar stays so focus is never lost. On a short allocation screen whose Finish
year button fits in the first screen, the bar therefore stays hidden. The bar is
not shown at wider widths or after Collapse. Additional browser checks cover mobile dark mode, reduced
motion and unavailable audio. See [Field journal manual checks](field-journal-ui.md)
for the current interface. The issue reproduction below describes the earlier
presentation and the regression checks it established.

Issue #16 was reproduced in Chromium with a 320 px viewport and a 377 px page
scroll width. Technology rows could not wrap and the mobile grid retained its
content's minimum width.

The mobile grid now permits shrinking, Technology details stack beneath their
label, and report cells wrap long values. Desktop retains its two-column layout;
Technology rows wrap when enlarged text needs additional space. Content is not
hidden to suppress overflow.

The browser regression in `tests/e2e/layout.spec.js` passed at 320, 390, 760, and
1280 px, each with 100% and 200% root text size. All eight combinations check
that page scroll width does not exceed viewport width on fresh, allocation,
completed-report, Owned-Technology, and Collapse screens. They also check that
Technology fields have positive width, remain inside the viewport, and do not
overlap, and that Technologies appear below production and above the spending
summary and Resolve harvest. At 320 and 390 px (and 760 px) the commit bar must
span the viewport bottom without overflowing or taking half the screen during
planning, allocation and the report; it must be absent at 1,280 px and after
Collapse. `tests/e2e/commit-bar.spec.js` checks live values, mirrored disabled
and warning states, committing from the bar, uncovered focused inputs and page
end at 390 px, and that the bar hides while the in-page commit button is fully
visible (with unchanged bottom padding) and returns when it scrolls out, on
both the plan and allocation screens. `tests/e2e/polish.spec.js` checks at 390 px that no label row
touches the control below it on the plan, allocation and report screens, and
that no visible text renders below 13 px. The test operates labelled inputs and buttons through a seeded run.
Fresh-screen screenshots at 390 and 1280 px were visually inspected on
9 September 2026: mobile details are readable and the desktop country/content
columns remain side by side.

For manual verification, run `npm.cmd run build`, then `npm.cmd start`, and open
http://127.0.0.1:8000 in a disposable browser profile. Use responsive mode at the
widths above; repeat with enlarged text. Choose 400 cultivated hectares, 400
fertilized hectares, and Irrigation, then resolve and allocate the harvest.
Check the report and the Owned status on the Irrigation card. Resolve subsequent years with zero
cultivation until Collapse. Expect readable labels, costs, benefits, reports, and
buttons without horizontal page scrolling or clipped text. Below 840 px, the
pinned bar should follow every production and Storage change, match the
in-page button's label, colour and disabled state, and never hide the input
being edited or the How to play footer. Scroll to the end of the plan: once
Resolve harvest is fully visible the bar should disappear without the page
jumping, and reappear when you scroll back up; the same applies to Finish year. At 1280 px and normal
text size, expect the country beside the planning panels, with the Country
chronicle directly beneath the country instead of an empty left column. While
planning after a completed Year, the Year report spans both columns above the
country and the plan; after Collapse the Collapse panel replaces it.
`tests/e2e/country.spec.js` checks that arrangement on the plan, allocation,
report and Collapse screens, and that the two columns end within 400 px of each
other on every one of them.

## Full-screen layout on large screens

From 1,800 px wide, the game fills the whole window and the page no longer
scrolls. The root text size scales with the window (never below the browser's
default), so a maximized window on a 4K screen looks the same at 100%, 150% or
200% display scaling, with text and controls growing to match. Slider thumbs are
drawn at the same scale because the browser's own are a fixed pixel size.

The header becomes a single row with a status line beneath it. Below it are
three columns: Your country on the left, with the landscape taking all the
height its panel has left; the current decision in the middle; and the latest
Year report above the Country chronicle on the right. The plan splits into two
columns: production and the food outlook, then Technologies, the spending summary
and Resolve harvest. After Collapse, its summary, with the final Year's
details disclosure, takes the middle column. How to play and Restart run share a slim footer, and How to play
opens over the panels rather than moving them.

Anything that outgrows its share of the window, such as an expanded disclosure,
scrolls inside its own panel or plan column, so Resolve harvest stays on screen.
A column that scrolls says so: it draws a thin scrollbar even where the system
would use hidden overlay scrollbars (as Chrome does on Windows 11), and a soft
shadow along its bottom edge disappears once the end is reached. Weather
scenarios and Spending breakdown open exclusively, so opening one closes the
other and a single disclosure rarely forces a scroll. While the chronicle is
short the right column's panel shrinks to its content instead of standing as a
tall, mostly empty panel; a long chronicle scrolls inside it.
Narrower windows keep the layouts described above. `tests/e2e/wide.spec.js`
checks 1,920 x 930, 2,560 x 1,310 and 3,840 x 2,020 windows on the plan,
allocation, report and Collapse screens: no page scrolling, columns spanning the
window, a landscape over a quarter of the width and 40% of the height, and commit
and Restart buttons fully visible, including with disclosures open. At 1,920 x
930 and 2,560 x 1,310 it also checks that the plan disclosures are exclusive,
that every overflowing column draws a scrollbar, and that the Year 1 chronicle
panel is no taller than its content.

For manual verification, run `.\run.bat` in the repository root and maximize the
browser window, or press F11. Expect no page scrollbar on any screen.

Automated enlarged-text checks set the root font size to 32 px; they do not
emulate every browser's text-only zoom setting. Physical mobile devices and other
browser engines have not been manually tested.
