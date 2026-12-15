# Quran Reels

An AI agent makes the first cut of a 15–30 s Quran recitation reel; you tweak it in a local editor
(font, size, colours, highlight, grade, grain, frame, images, audio bed) and export an MP4.

```text
agent (MCP) ──► projects/<id>/reel.json ◄── editor (browser, http://127.0.0.1:5177)
                         │
             render page (same renderer as the preview)
                         │
   headless Chromium ──JPEG frames──► FFmpeg (+ audio chain) ──► reel.mp4 + cover.jpg + caption.txt
```

## Run

```sh
npm install          # .npmrc sets legacy-peer-deps (npm 10 trips over vitest 4 peers)
npm run build        # editor + render page → dist/
npm start            # http://127.0.0.1:5177
npm run dev          # same, UI through Vite with hot reload
npm test
```

Needs Node 22, FFmpeg and a Chromium (`QR_CHROMIUM` to point at one; on this machine the system
Chromium is found automatically). The MCP server (`.mcp.json`, `node mcp/server.mjs`) starts the app
server itself when it is not running.

API keys and settings can go in `.env` (gitignored, loaded by `server/env.mjs`).
Environment: `QR_PORT` (5177), `QR_PROJECTS` (projects/), `QR_CACHE` (defaults to QuranCaption's
agent cache when it exists, so downloads and timings are shared), `QR_GPU=0` to turn off GPU
capture, `QR_CAPTURE_PAGES` (2), `PEXELS_API_KEY` / `PIXABAY_API_KEY` (optional: background search uses Openverse, CC0 and public
domain only, when no key is set).

## Layout

| Path | What |
| --- | --- |
| `shared/reel.js` | reel model: defaults, fonts, looks, highlight styles, timing helpers, `checkReel`, `planShots`, `resplitScreens` |
| `shared/split.js` | splits ayahs into screens at waqf marks and pauses (agent and editor) |
| `shared/reel.schema.json` | JSON Schema of `reel.json` (the agent reads it through `get_reel_schema`) |
| `shared/renderer.js` | draws a reel at time t into the DOM; editor preview and export both use it |
| `server/index.mjs` | local server: API, media (with Range), render queue, UI |
| `server/pipeline.mjs` | from QuranCaption's MCP: mushaf text, EveryAyah recitation (silence trim, −14 LUFS), validated word timings, background search |
| `server/reels.mjs` | projects on disk and the agent's first cut (`createReel`) |
| `server/render.mjs` | headless export and stills |
| `server/audio.mjs` | FFmpeg audio chain (fades, noise bed); the editor mirrors it with WebAudio |
| `server/validate.mjs` | export check: specs, loudness, labelled frames |
| `server/lib.mjs` | pure helpers from QuranCaption (`tests/lib.test.ts`) |
| `ui/` | Svelte 5 editor (`index.html`) and the render page (`render.html`) |
| `mcp/server.mjs` | MCP tools for the agent; workflow in `docs/agent-workflow.md` |
| `assets/` | QPC Hafs word data and the Quran-ready OFL fonts (`assets/fonts/LICENSES.md`) |

## Design choices

- **Preview = render.** Everything on screen is a pure function of `(reel, t)`: no CSS transitions
  or timers. The export steps the same page frame by frame, so the MP4 matches Chrome exactly.
- **Every frame is captured** (not only state changes): Ken Burns motion and grain change every
  frame anyway. With GPU compositing and two capture pages it runs at about 6–10 fps on an i7-1165G7
  (a 20 s reel exports in 1–1.5 min). Capturing only text changes and letting FFmpeg move the
  background is the next speed-up if needed.
- **No framework renderer** (hyperframes, Remotion): the reel is small and specific, and a custom
  renderer keeps `reel.json` the only source of truth.
- **Svelte 5 + Vite, no SvelteKit**: one page, served by the same Node process.

## Rules

Display text always comes from the mushaf (QPC Hafs in `assets/quran`); aligners give timings only.
Real recitation only (EveryAyah), no TTS or music. Backgrounds show nature and objects, never people
or faces. No boxes behind Arabic words.

Code reused from QuranCaption is CC BY-NC; this project is non-commercial.
