# Sparecut

[Try the cutting table](https://pmn123.github.io/demo-lab/sparecut/). Select **Preview turn** to watch the pieces move into position and the gift tag rotate. Check the cut guide before saving.

Sparecut arranges rectangular pieces around damaged areas of leftover paper and looks for a layout that opens the fewest new sheets. It can test whether rotating just one copy would help.

Open [index.html](index.html) locally in a desktop browser. Keep the scripts, stylesheet and icon together. The planner works offline. **Save** downloads a JSON project and **Open** restores one. Unsaved edits last only in this tab.

## Try one change

The example gift drive needs exactly 192 cm². An 18 × 12 cm scrap with a 6 × 4 cm corner missing has exactly that much surface left. Shape still matters.

| Constraint | Pieces cut from scraps in this plan | Minimum new sheets |
| --- | ---: | ---: |
| All orientations fixed | 6 of 7 | 1 |
| Allow one tag to turn | 7 of 7 | 0 |
| Allow the same turn but mark one more cell damaged | 5 of 7 | 1 |

Select **Why?** for the search details, then **Preview turn** and **Apply turn**. Tag B3 now fits as a 4 × 6 cm piece. **Cut guide** gives offsets from the upper left. **Save SVG** exports a diagram in physical units. Verify the printed scale before cutting.

## Plan a job

Choose **Projects → New project**. Set whole centimeters or inches, size the scraps and new stock, then mark all damaged cells. Enter widths, heights and quantities. Set each row's rotation permission to **None**, **One** or **Any**. Use the [sample projects](examples/) to try other layouts. The results report is test output, separate from the project files.

The grid supports up to four scraps, six groups, 24 pieces and 32 units per edge. The solver allows shared edges and interior cuts. Include trim and bleed in the dimensions. Blade width and cut order are outside the model.

## What the search proves

[The solver](solver.js) encodes occupied cells as bit masks, tries scarce placements first and removes redundant permutations of identical pieces and sheets. It checks each returned layout. A minimum is proven when all lower sheet counts are impossible or the layout reaches the area lower bound. If the search budget runs out, a feasible layout may still have an unknown minimum. A timeout alone cannot establish impossibility.

Run the following with Node.js 22. No packages are required.

```sh
node test/behaviour.cjs
node test/oracle.cjs
node test/evidence.cjs
```

The tests cover 13 regression groups and 1,350 small comparisons with an independent enumerator, including all 64 damage masks of a 3 × 2 scrap. The final command regenerates [the numerical examples](examples/results.json) on standard output.

## About the example

The gift drive is a simulated job. The sheet counts come from a deterministic search over the marked grid. They describe this layout only. No real-world savings have been measured.

The [12 Days of AI submission](https://devpost.com/software/sparecut) includes the walkthrough and development credits.
