# Step 3.1 guide: the new public page, admin upgrades and automatic cleanup

This update changes three things: the public page at `/`, the control panel at `/admin`, and how long feed items live.

## Do this first

1. **Database job.** In Supabase open **SQL Editor**, paste `supabase/migrations/003_auto_delete_old_feed_items.sql` and click **Run**. It deletes old feed items now and then every 30 minutes. If it complains about `pg_cron`, open **Database**, then **Extensions**, switch on `pg_cron`, and run the file again.
2. Copy the new files over your project (keep `.env.local`) and run `npm install` (nothing new this time, but it is a good habit) and `npm run dev`.

## The public page (`/`)

**Layout**
- One row per story. Each development is a rectangular block holding its time, headline and source.
- Blocks follow each other in time order with no time axis, pushed against the **right edge**, so the newest news is always on the right. If a story has more blocks than fit, that row scrolls and starts at the right end.
- Stories are grouped by genre. Each genre has its own color on its header bar and on the left edge of each story. Pinned stories collect in a "Pinned" group at the top.

**Block colors**
| Color | Meaning |
| --- | --- |
| Red, glowing | Happened in the last hour |
| Blue | Older than an hour and confirmed |
| Grey with a dashed edge | Older than an hour and not confirmed (developing or unverified) |

Blocks change color by themselves: the page re-checks the clock every 30 seconds.

**Popup.** Clicking a block opens a small popup next to it with the summary and the link. Click outside it, press Escape, or press ×, to close it.

**Sounds and banner**
- A new development on an existing story plays a short two-note chime.
- The first development of a brand new story plays a deeper, dramatic sound, and a red pulsing banner slides up from the bottom for 8 seconds with the story's headline. If several arrive together they queue up and show one after another.
- The **sound button** (top right) turns sound on and off. Browsers refuse to play sound until you have clicked on the page once, so the button pulses and says "Enable sound" at first. Click it once. Your mute choice is remembered.
- **To hear them without publishing anything**, open the page with `?test=1` at the end, for example `http://localhost:3000/?test=1`. Two extra buttons appear to play each sound and the banner.

**Ticker.** A bar at the very bottom scrolls through every headline from the last hour, forever.

**Background.** Slowly drifting blurred blue shapes behind frosted-glass panels. It switches itself off for visitors whose system is set to "reduce motion".

## The control panel (`/admin`)

- **Edit a published development:** each item under "Latest developments" has an **edit** link next to **delete**. It loads the item into the Edit column. Change anything (even the story it belongs to), then press **Save changes**, or **Cancel**. The public page updates by itself.
- **Your name** shows at the top right (your email, until you set a name). Click it to choose a display name.
- **Open public page** opens `/` in a new tab.
- **Dark mode** switch. Your choice is remembered, and the first time it follows your computer's light/dark setting.

## Feed cleanup (24 hours)

Feed items older than 24 hours are removed in three ways, so nothing lingers:
1. **Skipped on arrival.** `/api/ingest` ignores feed entries already older than 24 hours, so they are never added just to be deleted.
2. **Deleted on refresh.** Every refresh from the control panel also deletes old rows.
3. **Deleted by the database.** The scheduled job from the migration runs every 30 minutes even if the control panel is closed.

Only the *Feed* list is affected. Developments you published stay forever, because publishing copies the title and link into its own row.

One limitation: an item whose feed gives no date is counted from the moment it was first seen. After 24 hours it is deleted, and if the feed still lists it, it can come back as new. This is rare.

## How it works

**CSS modules.** `FlowChart.module.css` holds the page's styles. Each class name is made unique automatically, so styles from one component cannot leak into another. In the component you write `styles.block` instead of `"block"`. CSS is better than inline styles here because only CSS can do animations (`@keyframes`) and hover effects.

**The color rule** is one small function in `FlowChart.tsx`:

    function kindOf(d, now) {
      if (now - new Date(d.occurred_at).getTime() < TIME.HOUR) return "fresh";
      return d.confidence === "confirmed" ? "confirmed" : "grey";
    }

To change the one-hour window, edit `TIME.HOUR` there.

**Right alignment.** The blocks sit in a box with `width: max-content; margin-left: auto`. The auto margin pushes the box to the right when there is spare room. When there is none, the margin becomes 0 and the row scrolls. A `useEffect` then scrolls it all the way right whenever blocks are added.

**Sounds without sound files.** `lib/sounds.ts` uses the browser's **Web Audio API**. We create *oscillators* (tone generators), shape their loudness over time with a *gain* node so each note fades in and out smoothly, and play several at once to make the chime and the alert. Since we generate the audio, there is nothing to download or license.

**Knowing what is new.** Supabase tells the page whenever a row is inserted (the same realtime feature as before). The page remembers which story ids it has already seen (`knownStories`). A development whose story id is not in that set is the first one of a new story, so it gets the dramatic sound and banner. Everything else gets the chime. The page ignores live events until its first load has finished, so opening the page never makes noise.

**Refs vs state.** `useState` values redraw the page when they change. `useRef` values do not. The realtime listener is created once, so it reads the mute setting and the seen-story list from refs, which always hold the current value.

**Theme variables.** `admin.module.css` defines named colors such as `--panel` and `--text` twice, one set for light and one for dark. Every color in the panel is written as `var(--panel)` and so on. Switching theme only changes `data-theme="dark"` on one wrapper element, which swaps all the values at once.

**Editing.** The form has one extra piece of state, `editingId`. When it is set, the form's submit button runs an `update(...)` instead of an `insert(...)`. Same form, two modes.

## Things you can tune

| What | Where |
| --- | --- |
| Genre colors | `GENRE_COLORS` at the top of `components/FlowChart.tsx` |
| How long the banner stays | `BANNER_MS` at the top of the same file |
| Which events show the banner | `onNewDevelopment` in the same file |
| The sounds | `playChime` and `playAlert` in `lib/sounds.ts` |
| Block size | `.block` in `components/FlowChart.module.css` |
| Cleanup age | `FEED_MAX_AGE_MS` in `lib/rss.ts`, plus the SQL in migration 003 |

## Words you learned

CSS module, keyframe animation, backdrop filter, ref, Web Audio API, oscillator, gain, autoplay policy, CSS variable, cron job.
