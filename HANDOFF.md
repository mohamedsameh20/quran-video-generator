# Handoff: Quran Reels

Start here in a new session. Rewritten 2026-12-15 at the end of session 3. Also read the memory
index (`MEMORY.md`), especially `qurancaption-web-mode`, `qurancaption-video-style-feedback`,
`reciter-husary` and `no-paid-apis`.

## Fixes and text features (session 5, 2026-12-27)

- **Timings:** the "4× the median" rule stays, because most ayahs it refuses are ones where the
  reciter repeats a phrase (quran-align `stats.insertions` > 0). New: a pause counted inside a long
  word is cut out using the recording (`trimPausesInLongWords`), and a long word is accepted when
  nothing is repeated. 2:255 works for Al-Hussary. The As-Sudais file has the aligner's crash log
  before its JSON: skipped, so he works too.
- **Editor and agent together:** `reel.json` has a revision (hash of the file). The editor saves
  with `base_rev`, gets 409 when the reel moved on, and merges (`mergeReel`); it also polls
  `?rev=1` and shows the agent's changes live. All server changes go through `updateReel` (one at a
  time per project); `update_reel` uses `PATCH`. Undo is one step per gesture (`ui/src/history.js`).
- **Auto-fit** (`text.autoFit`, on in every look, off in older reels), **translation line**
  (`translation`, off by default, whole ayah, hidden over 220 characters), **sweep** highlight and
  the `gold-sweep` look (instead of `kufi-fun`).
- **Fonts:** Reem Kufi Fun removed (hearts for letter dots; `RETIRED_FONTS` maps old reels),
  Harmattan uses the round sukun (its Quranic one read as the dots of sheen), Ruqaa Ink has a light
  gold palette built into the file. All in `scripts/build-quran-fonts.py`.
- **Phrases** never break next to illa ("no deity except | Him").
- Careful: QPC page glyph codes only mean something with their own page's font; a wrong page shows
  another surah's words without any error.

## Design: applied (session 4, 2026-12-15)

The approved "Lapis" design is now the app theme: tokens live in `ui/src/app.css` (the separate
`ui/src/design/tokens.css` is gone), Readex Pro is the UI font, light is the default, and the
header has an accent switch (lapis, malachite, carnelian; `qr.accent`, `data-accent` on `<html>`)
next to the light/dark toggle (`controls/ThemeToggle.svelte`). Editor and mushaf picker restyled
(icons instead of arrows, no uppercase labels, tab underline, choice cards, messages that say how
to fix the problem; `checkReel` warnings were reworded the same way). The mushaf page keeps its
own paper and gold: it is the printed page, not UI chrome. `/design.html` still works as a
reference but is no longer linked from the editor. Next: the remaining plan below.

## More options (session 4, 2026-12-15)

The person asked for "so many options": fancy fonts, more sounds and effects, and Reset buttons.
- **Fonts:** 20 new Quran-ready OFL fonts (32 in all, 31 since session 5), grouped in the Text panel (Naskh, Mushaf,
  Kufi, Ruqaa, Nastaliq, Display, Modern). Built by `scripts/build-quran-fonts.py` (fontTools via
  `nix-build '<nixpkgs>' -A python3Packages.fonttools`, run with PYTHONPATH; `nix-shell` failed
  here). Each was checked by eye; rejected ones and why are listed in the script. Most new fonts
  show no waqf marks; two are colour fonts (their colours win over the text colour).
- **Sounds:** 19 recorded CC0 nature loops (`assets/ambience/*.ogg`, 60 s seamless, -20 LUFS,
  credits in `credits.json`) from `scripts/fetch-ambience.mjs` (Openverse: max 20 per page, rate
  limited), plus white noise. **The person must listen to each loop**: the script filters by
  title and tags only. Reverbs/echo (`audio.reverb`): impulse responses computed in
  `shared/reel.js`, played by a ConvolverNode in the preview and by FFmpeg `afir` (dry=1!) in the
  export, so both match.
- **Effects tab:** particles (dust, snow, rain, bokeh, fireflies, stars, leaves, embers,
  bubbles), light leak, sun rays, glow, mist, flicker, cinema bars; pure functions of t in
  `shared/renderer.js`. 11 new looks use them (golden-hour, night-sky, rainy-window, ...).
- **Reset:** every slider section has a Reset (`controls/SectionHead.svelte`, `ui/src/reset.js`)
  back to the current look's values. `scripts/sync-schema.mjs` keeps `reel.schema.json` in step.

## The person's goal

Open OpenCode (free models) in this folder and say "run the app": the browser opens the mushaf;
pick the reciter (Al-Hussary), select ayahs like in a printed mushaf, press Start. The app and the
agent make the whole first cut (recitation, timings, screens, photos, look); the person reviews,
edits and exports. **No paid APIs**: the agent is the person's own OpenCode session over MCP.

## State now (all uncommitted on `main`; last commit `1f6aae8`)

Nothing from session 3 is committed yet: ask before committing. 41 tests pass.

- **Mushaf picker** (`ui/src/mushaf/`): real Madinah pages drawn with the QPC v2 page fonts (read
  from `../QuranCaption/static/QPC2/fonts`), layout in `assets/mushaf/layout.json` (built by
  `scripts/build-mushaf-layout.mjs`; verified: all 83,665 glyphs placed once, in order, 15 lines
  per page). Surah list and search, juz, click the first and last ayah or drag, length estimate
  from quran-align (no download), suggested splits, Start.
- **Start hands off to the agent** (`server/start.mjs`, `server/agent.mjs`): the app makes the
  recitation, timings and screens. If an agent waits in MCP `wait_for_start`, it gets a task
  (moods, library photos, taste hints, steps), reports with `report_progress` and ends with
  `finish_start`; the browser shows the steps live. Without an agent the person ticks photos.
- **Run the app:** `npm run up` (starts in the background, opens the browser, returns).
  `AGENTS.md` tells OpenCode to run it and then loop on `wait_for_start`; `opencode.json`
  registers the MCP server. OpenCode must be restarted after MCP code changes.
- **Image library** (`server/library.mjs`): files in `library/backgrounds/<mood>/<slug>`, with
  description, moods, tags, licence, size, brightness, sha256 + dHash dedupe and `usedIn`.
  Verdicts: approved, saved, or rejected with a reason. One numbered 4×2 contact sheet per search;
  library first, web search only if fewer than 3 fit. MCP tools: `search_backgrounds`,
  `review_backgrounds`, `library_photos`, `add_backgrounds`. Currently 5 approved, 5 rejected.
- **Taste learning** (`server/taste.mjs`): `agent-cut.json` is saved at `finish_start`; the
  person's later edits are summarised per mood in `library/taste.json` and passed to the next task.
- **RTL timeline** (`Timeline.svelte`): first screen at the right, playhead runs right to left.
- **Design proposal** `/design.html` (`ui/src/Design.svelte`, `ui/src/design/tokens.css`).

Not verified yet: a real Start with the person's free model using the contact sheets and the
review step; any audio (headless Chromium has no sound).

## Architecture

```text
OpenCode (MCP: mcp/server.mjs) ──HTTP──► server/index.mjs (127.0.0.1:5177) ◄── browser (Svelte 5)
                                              │ projects/<id>/reel.json, library/
            render page (shared/renderer.js) ─► headless Chromium ─► FFmpeg ─► out/reel.mp4
```

Key files: `shared/reel.js` (model, looks, fonts), `shared/renderer.js` (pure function of
`(reel, t)`), `server/pipeline.mjs` (EveryAyah, quran-align, Openverse), `server/reels.mjs`,
`server/render.mjs`, `server/mushaf.mjs`, `server/library.mjs`, `server/taste.mjs`,
`server/agent.mjs`, `server/start.mjs`, `docs/agent-workflow.md` (the MCP instructions).

## Hard rules

- Display text always comes from the mushaf data (QPC Hafs, `assets/quran`); never retype Arabic.
- Real recitation only (EveryAyah); no TTS, no music. Reciter: Al-Hussary unless asked otherwise.
- Photos: nature and calm objects only; no people, faces, silhouettes, hands, paintings, buildings.
- No boxes behind Arabic words; readability first; small visible changes, show screenshots.
- No paid APIs. Commit only when asked (English messages, with the Co-Authored-By line).

## Remaining plan (after the design)

1. **Real ambience** instead of generated noise: CC0 recordings (Openverse audio), about 10 loops
   in `assets/ambience/`, matched to the mood, ducked under the voice, with fades. The person
   must listen to check it.
2. **Fonts:** more OFL Quran fonts (check 100% QPC Hafs coverage, see QuranCaption
   `scripts/build-quran-fonts.py`), a "mushaf" mode with the QPC v2 page glyphs, size
   normalisation across fonts.
3. **Text and effects:** translation line, title card, entrance animations, social safe-area
   overlay, new highlights (colour sweep, underline glow), light leaks and rain overlay; all
   deterministic in t.
4. **Video backgrounds** once the person has a Pixabay key (sign up free at pixabay.com, open
   https://pixabay.com/api/docs/, put the key in `.env` as `PIXABAY_API_KEY=`).

## Gotchas

- `.npmrc` has `legacy-peer-deps=true`. Stop the server with `ss -ltnp | grep :5177`, then
  `kill <pid>`; never `pkill -f` (it matches the calling shell). Server changes need a restart;
  `npm run up` rebuilds a stale UI.
- The quran.com API answers in the layout of the fields you request: always ask for
  `code_v2`/`v2_page`, or the page breaks differ from the fonts. `by_page` also returns some
  verses of the next page, so place words by their own `v2_page`.
- FFmpeg contact sheets: `drawtext` needs `text=` before `fontfile=`; every tile must share size,
  pixel format and colour range or the `tile` filter resets (fillers are painted over a real tile).
- Svelte: pass plain objects, not `$state` proxies, to the renderer (it uses `structuredClone`).
- Export speed: ~9–10 fps with GPU flags and 2 capture pages; a 20 s reel takes 65–90 s.
- Husary timings come from quran-align `Husary_64kbps` + 26 ms. The download cache is shared with
  QuranCaption (`~/.local/share/com.qurancaption/agent-cache`).
- `journey.jpg` in the old test images has a person: never use it. The drive is fuseblk (no
  symlinks).
