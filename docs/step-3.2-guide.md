# Step 3.2 — Genres, story editing, search, music and a voice

## 0. Do this first: run migration 004
Open Supabase → **SQL Editor** → New query, paste the whole contents of
`supabase/migrations/004_genres_announce.sql`, press **Run**. It is safe to run twice.

It does four things:
1. Creates a `genres` table (name + colour) and fills it with your existing genres.
2. Adds an `announce` yes/no column to `developments` (does this one get a banner + voice?).
3. Turns every old "developing" item into "unverified" (that classification is gone).
4. Lets the public page *see* genres, and only you (signed in) change them.

(Fresh install? `supabase/schema.sql` already contains all of this.)

## 1. What changed in the control panel (`/admin`)
- **Stories have an Edit button.** Click it, change the title or genre, press Save. If the genre changed, every development in that story is moved too, so colours stay consistent.
- **Two search boxes** in the Published column: one for stories (title or genre), one for developments (title, source, or the story they belong to). The development search looks through *all* developments, not just the latest 40.
- **Genre dropdown with search.** Type to filter. The first row is **+ Add new genre**: type a name, pick a colour, press Add. It is created and selected straight away.
- **Breaking / Developing are gone.** Only *Confirmed (blue)* and *Unverified (grey)* remain.
- **"Banner + voice readout when published" switch** in the New development form. It is per development: off by default. Editing a development later never re-plays the banner.

## 2. What changed on the public page (`/`)
| Situation | What happens |
|---|---|
| Development published, switch **off**, existing story | soft chime |
| Development published, switch **off**, first development of a brand-new story | the dramatic sound, no banner |
| Switch **on** | red banner rolls in, dramatic jingle plays, music dips, then a British voice reads the headline, then the music comes back up |

- **Background music** is a continuous, generated suspense loop (low drone, heartbeat, ticking, slow risers). It is made live in the browser, so there is no audio file and no copyright / Content ID trouble. Use the **🎵 Music** chip to switch it off.
- **Browsers only allow sound after a click.** That is why the button reads *Enable sound* first. Click it once and everything works.
- **The voice** uses your device's built-in voices, preferring British English (Chrome: "Google UK English Male"; Mac: "Daniel"; Windows: "Microsoft George"). A **Voice** dropdown lets you pick another.

## 3. Where to tweak things
| What | File | Setting |
|---|---|---|
| Music loudness / speed | `lib/music.ts` | `LEVEL`, `DUCKED`, `BPM` |
| Jingle length before the voice starts | `components/FlowChart.tsx` | `JINGLE_MS` |
| Minimum time the banner stays | `components/FlowChart.tsx` | `BANNER_MIN_MS` |
| Chime and dramatic sound | `lib/sounds.ts` | `playChime`, `playAlert` |
| Preferred voices, speed, pitch | `lib/speech.ts` | `PREFERRED`, rate, pitch |
| Genre colours | the `genres` table (or the picker when adding) | `color` |

## 4. Testing without waiting for news
Open `/?test=1`. Extra buttons appear: **Test chime**, **Test new-story sound**, **Test banner + voice**.

## 5. Important limitation for the livestream (step 6)
Voices come from the viewer's device. The headless Chrome on a Linux server that will run the stream has **no voices**, so there the headline would be silent. When we get to the stream we will generate the voice server-side with a text-to-speech service and store the audio file with each development.

## 6. Honest list of what was and wasn't tested
Tested: type-check, 14 unit tests, production build, music/jingle loudness measured in a real browser (no clipping), banner timing, every admin flow (genre add, story edit, both searches, announce switch sends `announce: true`).
Not tested (can't be done in my environment): live realtime events from your actual Supabase, how the music and jingle *sound* to a human ear, and the spoken voice. Tell me what to adjust after you listen.
