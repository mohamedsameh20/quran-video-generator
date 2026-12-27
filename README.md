# Quran Video Generator

**Quran recitation reels (9:16 videos) from a real mushaf, finished by your own AI agent.**
Pick the ayahs on the printed Madinah page, press Start, and the agent in your harness (OpenCode,
Claude Code, Codex, Gemini CLI, Cursor…) chooses the photos and the look. You review it in a local
editor and export an MP4. Everything runs on your machine. No paid APIs.

<table>
<tr>
<td width="25%"><img src="docs/screenshots/demo.webp" alt="An exported reel: Ash-Sharh 94:5, golden hour look, sun rays over a misty forest"></td>
<td><img src="docs/screenshots/mushaf-light.webp" alt="The mushaf picker: Ash-Sharh 94:5–8 selected on page 597, length about 22 seconds, Start button"></td>
</tr>
<tr>
<td align="center">An exported reel (silent preview)</td>
<td align="center">Pick the ayahs in the mushaf, then press Start</td>
</tr>
</table>

**Contents**

1. [What it does](#what-it-does)
2. [Quick start](#quick-start)
3. [Use it with an agent](#use-it-with-an-agent)
4. [The editor](#the-editor)
5. [How it works](#how-it-works)
6. [Settings](#settings)
7. [Project layout](#project-layout)
8. [Licence and credits](#licence-and-credits)

> **AI agents:** read [`AGENTS.md`](AGENTS.md) (what to do) and [`docs/tools.md`](docs/tools.md)
> (every tool and its arguments). A short index for tools is in [`llms.txt`](llms.txt).

## What it does

- **Real recitation**, never TTS: EveryAyah audio (Al-Hussary by default), trimmed and set to
  -14 LUFS, with word timings from quran-align.
- **The real mushaf text**: the Arabic always comes from the QPC Hafs data. Nothing is typed or
  generated.
- **Your agent does the first cut**: it searches and reviews photos (nature and calm objects only,
  never people), picks a look, checks the frames are readable and hands the reel back to you.
- **A full editor**: 31 Quran fonts, 8 highlight styles, 21 looks, particles and light effects,
  recorded nature sounds and reverbs, undo, light and dark themes.
- **The export matches the preview**: the same renderer draws both, frame by frame, in Chromium.

## Quick start

You need **Node 20+**, **FFmpeg** (with ffprobe) and **Chrome or Chromium**.

```sh
git clone https://github.com/mohamedsameh20/quran-video-generator.git
cd quran-video-generator
npm install
npm run setup      # checks the tools, downloads the 604 mushaf page fonts, builds the editor
npm run up         # starts the app and opens http://127.0.0.1:5177
```

- No Chromium? Run `npx playwright install chromium`, or set `QR_CHROMIUM=/path/to/chrome`.
- `npm run doctor` checks everything without changing anything.

## Use it with an agent

Open your agent in this folder and say **"run the app"**, or **"make a reel of Surah 94, ayahs
5–8"**.

The agent talks to the app through an MCP server, `node mcp/server.mjs`, which starts the app when
needed. The configs are already in the repo:

| Harness | Config | First time |
| --- | --- | --- |
| OpenCode | `opencode.json` | nothing |
| Claude Code | `.mcp.json` | approve the project MCP server |
| Codex CLI | `.codex/config.toml` | trust the project |
| Gemini CLI | `.gemini/settings.json` | nothing (it also reads `AGENTS.md`) |
| Cursor | `.cursor/mcp.json` | enable the server in settings |
| VS Code / Copilot | `.vscode/mcp.json` | start the server from the MCP list |
| Any other MCP client | command `node`, args `["mcp/server.mjs"]`, working directory = this repo | |

Give tool calls a **long timeout (10 minutes)**: `wait_for_start` waits about 50 seconds for you,
and an export takes one or two minutes.

**No MCP in your harness?** The same tools run from the shell and print JSON:

```sh
npm run tool                                          # list the tools
npm run tool -- help create_reel                      # one tool's arguments
npm run tool -- create_reel '{"surah":94,"from":5,"to":8}'
```

Images (photo contact sheets, stills) are saved as files and their paths printed.

### Two ways to work

| | You pick, the agent finishes | The agent does it all |
| --- | --- | --- |
| Start | "run the app" | "make a reel of Ash-Sharh 5–8" |
| Ayahs | you select them in the mushaf | `plan_clips` keeps it 15–30 s |
| Recitation, timings, screens | made by the app when you press Start | `create_reel` |
| Photos and look | the agent, following numbered steps, with live progress in your browser | `search_backgrounds` → `review_backgrounds` → `add_backgrounds` → `update_reel` |
| Check | `render_stills` | `render_stills` |
| Export | you, in the editor | `render_reel`, only when you ask |

Your later edits are summarised per mood (`library/taste.json`) and given to the next task, so the
agent learns your taste.

## The editor

![The editor, light theme: the reel preview with the golden hour look, the right-to-left timeline, and the Looks panel](docs/screenshots/editor-light.webp)

![The editor, dark theme: the Effects tab with particles, light leak, sun rays, glow and mist](docs/screenshots/editor-dark.webp)

| Tab | What you change |
| --- | --- |
| Look | 21 looks that set font, highlight, colours, grade and effects in one click |
| Text | 31 fonts in groups (Naskh, Mushaf, Kufi, Ruqaa, Nastaliq, Display, Modern), size with auto-fit, position, colour, shadow, phrase length, the translation under the Arabic, labels |
| Highlight | none, colour, glow, karaoke, spotlight, reveal, one word |
| Picture | shots and camera moves, grade, darken, vignette, grain, blur, frame |
| Effects | dust, snow, rain, bokeh, fireflies, stars, leaves, embers, bubbles; light leak, sun rays, glow, mist; flicker, cinema bars |
| Audio | volume and fades; room, studio, hall, mosque, cave and echo reverbs; 4 generated noises and 19 recorded nature loops |
| Images | logo or watermark overlays |

Every section has a **Reset** back to the look's values. Ctrl+Z undoes, Space plays.

<table>
<tr>
<td><img src="docs/screenshots/fonts.webp" alt="The font list grouped by style, each font showing the reel's own words"></td>
<td><img src="docs/screenshots/audio.webp" alt="The Audio tab: reverbs and recorded nature sounds grouped as rain, wind, water, land and fire"></td>
</tr>
</table>

Eight of the looks on the same ayah (golden hour, night sky, rainy window, first snow, misty
morning, clean modern, bold pop, old film):

![Eight looks on Ash-Sharh 94:5](docs/screenshots/looks.webp)

The mushaf and the editor also come in dark mode:
[mushaf](docs/screenshots/mushaf-dark.webp), [editor](docs/screenshots/editor-dark.webp).

## How it works

```text
your agent ──MCP or CLI──► local app (127.0.0.1:5177) ◄── browser: mushaf + editor
                                   │ projects/<id>/reel.json
              same renderer as the preview ─► headless Chromium ─► FFmpeg ─► reel.mp4
```

- One file per reel, `projects/<id>/reel.json`, which the agent and the editor both change.
- Everything on screen is a pure function of `(reel, time)`, so the export matches the preview.
- The app never calls a model. Your harness does, with whatever model you choose; the task steps
  are written so small free models can follow them.

## Settings

Put them in `.env` (not committed) or in the environment.

| Variable | Default | What |
| --- | --- | --- |
| `QR_PORT` | 5177 | app port |
| `QR_PROJECTS` | `projects/` | where reels are saved |
| `QR_CACHE` | `~/.local/share/quran-reels/cache` | recitations, timings and downloads |
| `QR_CHROMIUM` | found automatically | browser for previews and export |
| `QR_GPU` | 1 | `0` turns off GPU capture (slower, works everywhere) |
| `QR_CAPTURE_BROWSERS` | 2 (1 on machines with under 4 cores) | browsers capturing frames in parallel during export; each uses about 0.3 GB of RAM; 3 is ~15% faster with more CPU |
| `QR_NICE` | 10 | export runs at low CPU priority so the computer stays responsive; `0` turns it off |
| `QR_X264_PRESET` | `veryfast` | x264 speed for export; `medium` makes slightly smaller files with ~2.6× more CPU |
| `PEXELS_API_KEY`, `PIXABAY_API_KEY` | none | optional free keys; without them photos come from Openverse (CC0 and public domain) |

## Project layout

| Path | What |
| --- | --- |
| `AGENTS.md`, `docs/tools.md`, `docs/agent-workflow.md` | instructions and tool reference for agents |
| `mcp/server.mjs`, `mcp/cli.mjs` | the agent tools over MCP, and the same tools from the shell |
| `shared/reel.js` | the reel model: defaults, fonts, looks, effects, sounds, checks |
| `shared/renderer.js` | draws a reel at a time t (preview and export) |
| `shared/reel.schema.json` | JSON Schema of `reel.json` |
| `server/` | the local app: API, mushaf, recitation pipeline, photo library, export |
| `ui/` | the Svelte 5 editor, mushaf picker and render page |
| `assets/` | mushaf data, fonts (`assets/fonts/LICENSES.md`), nature sounds (`assets/ambience/credits.json`) |
| `scripts/` | setup, start, font and sound builders, schema and docs generators |

Development: `npm run dev` (hot reload) and `npm test`. After changing a tool, run
`node scripts/gen-tools-doc.mjs`. Design notes and the project log: [`HANDOFF.md`](HANDOFF.md).

## Licence and credits

**CC BY-NC 4.0** (non-commercial), see [`LICENSE`](LICENSE). This project reuses code from
[QuranCaption](https://github.com/zonetecde/QuranCaption) by zonetecde (CC BY-NC 4.0): the
content pipeline, the ayah splitting and the Quran font builder started there.

- Mushaf text and layout: QPC Hafs and QPC v2 data (King Fahd Glorious Quran Printing Complex), as
  distributed by quran.com and QuranCaption. The page fonts are downloaded from quran.com by
  `npm run setup`; they are not in this repository.
- Recitations: [EveryAyah](https://everyayah.com). Word timings:
  [quran-align](https://github.com/cpfair/quran-align).
- Fonts: SIL Open Font License, see `assets/fonts/LICENSES.md`.
- Nature sounds: CC0 recordings found through Openverse (Freesound), see
  `assets/ambience/credits.json`.
- Photos the agent finds come from Openverse with their own licences; the local library keeps
  each photo's source.
