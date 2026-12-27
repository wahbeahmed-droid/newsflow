> **Note:** the public page was redesigned in step 3.1 (right-aligned blocks grouped by genre, sounds, ticker). Read `step-3.1-guide.md` for how it works now. This guide still explains the original ideas: SVG, pointer events, localStorage and realtime.

# Step 2 guide: the public flow chart

In step 1 you built the place where news goes in. Step 2 builds the page where people read it: the home page at `/`.

## What you get

- One row per story, with a dot for each development, oldest on the left and newest on the right.
- Drag the chart sideways to move through time. Zoom with the + and − buttons, or Ctrl/Cmd + scroll.
- Click a dot to see its title, summary, time and a link to the full story.
- Pin stories with the star. Pinned stories stay at the top. Pins are saved in your browser only, so there are no accounts.
- Filters for category, pinned only, and closed stories.
- Dot styles show status: red is breaking, solid blue is confirmed, hollow is developing, dashed is unverified.
- An amber ring marks anything published since your last visit.
- The chart updates by itself when you publish in the control panel.

## How to try it

1. Pull or copy the new code (see "Getting the update" below), then run `npm run dev`.
2. In `/admin`, create two or three stories and publish several developments to each. Give them different times using the "When it happened" box, such as a few hours or days apart, so the dots spread out.
3. Open http://localhost:3000. Open it in a second window next to `/admin`, publish another development, and watch it appear without refreshing.
4. Click the star on a story, then reload the page. It stays pinned, because it was saved in `localStorage`.

## Getting the update

If you use the zip, replace your project files with the new ones, but keep your own `.env.local` file. Then run `npm install` again in case dependencies changed (they did not this time).

If you use git, the repo from this step is a new commit. Download the new zip, copy its files over your project folder (keeping `.env.local`), then run:

    git add .
    git commit -m "Step 2: public flow chart"
    git push

## How it works

### New files

| File | What it does |
| --- | --- |
| `components/FlowChart.tsx` | The whole chart: loading data, pan, zoom, pins, filters, drawing. |
| `lib/time.ts` | Small helper functions for the time axis labels. |
| `app/page.tsx` | Now just shows the `FlowChart` component. |

### Key ideas

**1. A time window, not a fixed picture.** The chart keeps just two numbers:
- `right`: the time at the right edge of the screen.
- `msPerPx`: how many milliseconds one pixel stands for. This is the zoom level.

Everything else is calculated from those. The left edge is `right - width * msPerPx`. To draw a dot, `xOf(time)` converts its time into a pixel position. To pan, you change `right`. To zoom, you change `msPerPx`. This "two numbers describe the view" idea is how most maps and timelines work.

**2. SVG.** The chart is drawn with SVG, a way to draw shapes with HTML-style tags: `<circle>` for dots, `<line>` for lines, `<text>` for labels. Because React treats these like any other tags, redrawing happens automatically whenever `right` or `msPerPx` changes.

**3. Pointer events for dragging.** When you press down on the chart, we remember where the mouse was and what `right` was. While you move, we shift `right` by the distance moved times `msPerPx`. When you let go, we forget it. Pointer events work for mouse, touch and pen with the same code.

**4. Zooming around the cursor.** If we only changed `msPerPx`, the chart would zoom toward the right edge. To zoom around the mouse, we first work out which moment is under the cursor, then pick a new `right` that keeps that moment in the same place.

**5. localStorage.** Browsers let a page store small pieces of text that survive reloads. We store the list of pinned story ids as JSON under the key `newsflow:pinned`. Nothing is sent to a server, so each visitor's pins are private to their own browser. The catch: if someone clears their browser data or switches devices, the pins are gone.

**6. Realtime.** In `FlowChart.tsx` the call to `supabase.channel(...).on("postgres_changes", ...)` asks Supabase to tell the page when rows in `developments` or `stories` change. When it does, we reload the data. This works because `schema.sql` added those tables to Supabase's realtime publication.

**7. `useMemo`.** Some values, such as grouping developments by story, are expensive to recalculate. `useMemo` remembers the result and only recalculates when the inputs change.

## Troubleshooting

- **The page says "No stories to show"**: you may not have published anything yet, or a filter is hiding it. Click "Show closed" and check the category filter.
- **Dots are bunched on the right edge**: all your test items were created at nearly the same time. Use the "When it happened" box to spread them out.
- **Realtime does not update**: in Supabase, open Database, then Replication, and check that `stories` and `developments` are in the `supabase_realtime` publication. If not, re-run the last line of `schema.sql`.
- **Ctrl + scroll zooms the whole page instead**: some browsers capture it. Use the + and − buttons.

## Things to try on your own

- Change `ROW_H` at the top of `FlowChart.tsx` to make rows taller or shorter.
- Change the dot colors in the `fill` and `stroke` lines.
- In `lib/time.ts`, add a new entry to `STEPS` and see how the axis changes.

## Words you learned

SVG, props and state, pointer events, localStorage, realtime subscription, memoization.
