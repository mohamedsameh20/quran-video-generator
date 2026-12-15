# Quran Video Generator

Make Quran recitation reels (9:16, 15–30 s) from a real Madinah mushaf. Pick the ayahs on the
printed page, press **Start**, and an AI agent (yours, in any harness) finishes the first cut:
photos, look, checks. You review it in a local editor and export an MP4. Everything runs on your
machine; **no paid APIs**.

- Real recitation only (EveryAyah, Al-Hussary by default), word timings from quran-align.
- Arabic always comes from the mushaf data (QPC Hafs); it is never typed or generated.
- 32 Quran-ready fonts, 7 highlight styles, 20+ looks, particles and light effects, real nature
  ambience (CC0) and reverbs. Never music, never people in the photos.

```text
your agent ──MCP or CLI──► local app (127.0.0.1:5177) ◄── browser: mushaf + editor
                                   │ projects/<id>/reel.json
              same renderer as the preview ─► headless Chromium ─► FFmpeg ─► reel.mp4
```

## Quick start

Needs **Node 20+**, **FFmpeg** (with ffprobe) and **Chrome or Chromium**.

```sh
git clone https://github.com/mohamedsameh20/quran-video-generator.git
cd quran-video-generator
npm install
npm run setup      # checks the tools, downloads the 604 mushaf page fonts, builds the editor
npm run up         # starts the app in the background and opens the browser
```

No Chromium? `npx playwright install chromium`, or set `QR_CHROMIUM=/path/to/chrome`.
`npm run doctor` checks everything without changing anything.

## Use it with an agent

Open your agent in this folder and say **"run the app"** (or "make a reel of Surah 94, ayahs
5–8"). The instructions for agents are in [`AGENTS.md`](AGENTS.md); the MCP server explains the
reel workflow itself ([`docs/agent-workflow.md`](docs/agent-workflow.md)).

The MCP server is `node mcp/server.mjs` (stdio, no extra dependencies). It starts the app when
needed. Project configs are included, so most harnesses pick it up with no setup:

| Harness | Config in this repo | Notes |
| --- | --- | --- |
| OpenCode | `opencode.json` | restart OpenCode after changing MCP code |
| Claude Code | `.mcp.json` (+ `CLAUDE.md` → `AGENTS.md`) | approve the project server once |
| Codex CLI | `.codex/config.toml` | trust the project so Codex reads it |
| Gemini CLI | `.gemini/settings.json` (reads `AGENTS.md`) | |
| Cursor | `.cursor/mcp.json` | |
| VS Code / Copilot | `.vscode/mcp.json` | |
| anything else | `{"command": "node", "args": ["mcp/server.mjs"]}` with the repo as working directory | |

Give tool calls a long timeout (10 minutes): `wait_for_start` waits about 50 s for the person, and
an export takes one to two minutes.

**No MCP?** Every tool also runs from the shell and prints JSON; images (contact sheets, stills)
are saved as files and their paths printed:

```sh
npm run tool                                   # list the tools
npm run tool -- help create_reel               # arguments of one tool
npm run tool -- create_reel '{"surah":94,"from":5,"to":8}'
npm run tool -- render_stills '{"id":"94-5-8-husary-xxxx","times_ms":[1000,6000]}'
```

### Two ways to work

1. **The person picks, the agent finishes.** The agent runs `npm run up`, then calls
   `wait_for_start` in a loop. When the person presses Start in the mushaf, the app makes the
   recitation, timings and screens, and the agent gets a task with numbered steps: library photos
   first, web search only if needed, review every photo, choose the look, render stills, check
   readability, `finish_start`. The browser shows its progress live.
2. **The agent does it all.** From a request like "a reel of Ash-Sharh 5–8": `plan_clips` →
   `create_reel` → `search_backgrounds` / `review_backgrounds` → `add_backgrounds` →
   `update_reel` (look, effects, sound) → `render_stills` → `render_reel` (only when asked) →
   `validate_reel`.

The person's later edits are summarised per mood in `library/taste.json` and handed to the next
task, so the agent learns their taste.

## The editor

Look, Text (32 fonts in groups), Highlight, Picture (shots, grade, vignette, grain, frame),
Effects (dust, snow, rain, bokeh, fireflies, stars, leaves, embers, bubbles; light leak, sun rays,
glow, mist, flicker, cinema bars), Audio (volume, fades, room/hall/mosque reverbs and echoes, 4
generated noises and 19 recorded nature loops) and Images (logo overlays). Every section has a
Reset back to the look's values. Undo with Ctrl+Z, play with Space. Light and dark themes with
three accent colours.

## Settings

Put them in `.env` (gitignored) or the environment:

| Variable | Default | What |
| --- | --- | --- |
| `QR_PORT` | 5177 | app port |
| `QR_PROJECTS` | `projects/` | where reels are saved |
| `QR_CACHE` | `~/.local/share/quran-reels/cache` | recitations, timings and downloads |
| `QR_CHROMIUM` | found automatically | browser for previews and export |
| `QR_GPU` | 1 | `0` turns off GPU capture (slower, but works everywhere) |
| `QR_CAPTURE_PAGES` | 2 | pages capturing frames in parallel |
| `PEXELS_API_KEY`, `PIXABAY_API_KEY` | none | optional free keys; without them photos come from Openverse (CC0 and public domain) |

## Layout

| Path | What |
| --- | --- |
| `shared/reel.js` | reel model: defaults, fonts, looks, effects, reverbs, ambience, timing helpers, `checkReel` |
| `shared/renderer.js` | draws a reel at time t; the preview and the export both use it |
| `shared/reel.schema.json` | JSON Schema of `reel.json` (agents read it with `get_reel_schema`) |
| `server/` | local app: API, mushaf, pipeline (EveryAyah, quran-align, Openverse), library, taste, export |
| `mcp/server.mjs`, `mcp/cli.mjs` | the agent's tools over MCP, and the same tools from the shell |
| `ui/` | Svelte 5 editor, mushaf picker and render page |
| `assets/` | mushaf layout and text, fonts (`assets/fonts/LICENSES.md`), ambience (`assets/ambience/credits.json`) |
| `scripts/` | `setup`, `up`, font and ambience builders, schema sync |

Development: `npm run dev` (hot reload), `npm test`. Design notes and the project log are in
[`HANDOFF.md`](HANDOFF.md).

## Design choices

- **Preview = render.** Everything on screen is a pure function of `(reel, t)`: no CSS transitions
  or timers. The export steps the same page frame by frame, so the MP4 matches the preview.
- **The agent is yours.** The app never calls a model; your harness does, over MCP, with whatever
  model you choose (free ones work: the task steps are written for small models).
- **Svelte 5 + Vite**, one page, served by the same Node process. No framework renderer.

## Licence and credits

This project is licensed **CC BY-NC 4.0** (non-commercial; see [`LICENSE`](LICENSE)), because it
reuses code from [QuranCaption](https://github.com/zonetecde/QuranCaption) by zonetecde
(CC BY-NC 4.0): the content pipeline, ayah splitting and the Quran font builder started there.

- Mushaf text and layout: QPC Hafs and QPC v2 data (King Fahd Glorious Quran Printing Complex),
  as distributed by quran.com and QuranCaption. Page fonts are downloaded from quran.com by
  `npm run setup` and are not part of this repository.
- Recitations: [EveryAyah](https://everyayah.com); word timings:
  [quran-align](https://github.com/cpfair/quran-align).
- Fonts: SIL Open Font License, see `assets/fonts/LICENSES.md`.
- Ambience: CC0 field recordings found through Openverse (Freesound), see
  `assets/ambience/credits.json`.
- Photos found by the agent come from Openverse with their own licences; the app keeps them in the
  local library with their source.
