# Handoff: Quran Reels app (new project)

Start here in a fresh session. Written 2026-12-15 at the end of the session that decided the switch.
Also read the memory index (`MEMORY.md`): `qurancaption-web-mode`, `qurancaption-agent-video-goal`,
`qurancaption-env`, `qurancaption-video-style-feedback`, `qurancaption-full-control`.

## Goal (user's words, condensed)

Build the app "as if from scratch", reusing QuranCaption's ready parts, with a **new UI**. An AI
agent makes a **very good first video**; the user then mostly tweaks it: font and size, highlight
style, add images, light noise on the audio, grain/noise on the images, and so on. It opens on
**localhost like ComfyUI** (Electron later only if needed), so fonts render in Chromium. Tauri is
dropped because WebKitGTK renders the Arabic text and the export overlay badly.

Decided by the user: **new folder** (`/mnt/local_disk_3/content/quran-reels`, this folder) and the
**v1 scope below**. Commit messages in English. No monetization (CC BY-NC code from QuranCaption is
fine).

## Architecture (agreed)

```text
agent (MCP) ──► reel.json ◄── editor UI (browser, localhost)
                    │
        render page (same HTML as the preview)
                    │
   headless Chromium (Playwright) ──frames──► FFmpeg (+ audio chain) ──► MP4 + cover + caption
```

- **One project document, `reel.json`**: ayahs, word timings, screens, backgrounds, font, size,
  colors, highlight style, effects, overlays, audio settings. The agent writes it, the UI edits it.
- **Preview = render**: one page renders the reel at time `t`. The UI plays it in the browser with the
  audio; export steps the same page in headless Chromium, so the output looks exactly like Chrome.
- **Local server** (Node, single process): serves the UI, the project API, media files and the render
  queue; the MCP server becomes a thin client of it (create/update/render a reel). Bind 127.0.0.1.
- Electron later = a window around the same localhost app.

Implementation choices still open for the new session (pick and say why): frontend framework
(Svelte/SvelteKit fits the existing code), render strategy (every frame vs QuranCaption-style
"capture only state changes then FFmpeg overlay/crossfade"; state-change capture is far faster),
whether to use the `hyperframes` skill/framework as the renderer instead of a custom one.

## v1 scope (approved)

1. Agent makes a **15–30 s reel** end to end (`reel.json` + rendered MP4), validated.
2. User opens it on localhost: **preview with scrubber**, then changes **font** (live Arabic
   preview), **size**, **colors/shadow**, **highlight style** (with previews), **effects** (image:
   grain, vignette, color grade, blur; audio: light noise/rain bed, fades), **adds images/logo**,
   the **rounded-corner inset frame**, and exports.
3. Afterwards: the backlog in `QuranCaption/documentations/reels-research.md` (phrase mode,
   cut-on-the-beat backgrounds, English line, text fades, now-playing card, poster template…).

## Hard rules (unchanged)

- Display text always from the mushaf (QPC Hafs words in `static/quran`); aligners give timings only.
- Real recitation audio only (EveryAyah), no TTS.
- Backgrounds: nature/objects only, **no people or faces** (the reels show people; we don't).
- No boxes behind Arabic words; readable, catchy reels; don't overbuild (memory: video style feedback).

## What to reuse from QuranCaption (`/mnt/local_disk_3/content/QuranCaption`)

| Piece | Where | Notes |
| --- | --- | --- |
| MCP tools (Node, zero deps) | `mcp/server.mjs` (1787 lines), `mcp/lib.mjs` (674) | tools: get_ayahs, fetch_recitation (EveryAyah, silence trim, -14 LUFS), get_word_timings (quran-align + validation), search_backgrounds, plan_clips, validate_video, render_batch (post kit .jpg/.txt). Pure helpers in lib.mjs: splitMushafWords, quranAlignToWords, validateWordTimings, splitAyahChunks (waqf screens), planBackgroundMotion, zoompanExpressions, planSilenceTrim, shiftWordTimings, planClips, buildPostCaption, mentionsPeople. Tests: `tests/server/mcpLib.test.ts`. The parts that talk to the Tauri app (agent-jobs inbox, create_project/start_render) are replaced by the new server. |
| Cache | `~/.local/share/com.qurancaption/agent-cache` | downloads, recitations, timings, backgrounds keyed by content hash |
| Quran word data | `static/quran/<surah>.json` | `{"<ayah>": {"w": [{"c": "<QPC Hafs word>", "b": start, "h": ..., "e": english, "i": imlaei}], "a": {...}}}` |
| Fonts | `static/fonts/quran/` (+ `LICENSES.md`), `static/Hafs.ttf`, `static/QPC1`, `static/QPC2` (page glyph fonts), `static/Surahs*.ttf`, `static/reciters/reciters.ttf` | 11 OFL Quran-ready fonts (QC Amiri Quran, Amiri Bold, Scheherazade(+Bold), Noto Naskh(+Bold), Noto Kufi(+Black), Reem Kufi, Aref Ruqaa, Lateef), all cover 100% of the QPC Hafs text; rebuild with `scripts/build-quran-fonts.py`. In plain-Unicode fonts the ayah number is a bare digit: render it with Hafs (its digits carry the ornament) or hide it. Reem Kufi/Aref Ruqaa drop waqf signs and small silah letters. `Surahs.ttf`/`Surahs2.ttf` were patched (DFLT liga) for WebKit; Chromium is fine either way. |
| Looks | `mcp/presets/*.json` | portrait-base + pop, gold-glow, karaoke, reveal, spotlight, tajweed, and new cinematic-word, bold-kufi, amiri-gold, ruqaa, naskh-clean. They are QuranCaption style JSON; translate the intent (font, size, colors, highlight behaviour) into the new `reel.json` schema. |
| Reels research | `documentations/reels-research.md` | patterns from 16 TikTok reels (sizes 5–7% height, phrase cadence, rounded inset, grade, English line…) + ordered backlog. Raw frames/reports: `/mnt/local_disk_3/content/reels-research/` |
| Translations, reciters | `static/translations/`, `static/reciters/reciters.json` | |
| Golden test assets | `/mnt/local_disk_3/content/quran_tawba_90_94/` | 9:90–94 Husary + Al-Fatiha Alafasy batches, nature images (`mountain.jpg`, `night.jpg` still need a check for people) |
| Export knowledge | `documentations/video-export.md`, `src-tauri/src/exporter/` | QuranCaption captures only the overlay state changes as PNGs, then FFmpeg composes; compact profile libx264 medium CRF 24, GOP fps*10 |

## State of the QuranCaption repo (not committed!)

Branch `feat/web-mode` (created from `feat/agent-mcp-video`, whose last commit is `9ad21e4`). The
working tree holds **uncommitted** work from this session; ask the user before committing:

1. Agent/MCP work after 9ad21e4 (verified earlier: 835 tests, svelte-check 0): silence trim,
   loudness, plan_clips, post kit, `style_overrides` + `text_scale`, `.mcp.json`, base preset sizes.
2. Fonts + presets + `documentations/reels-research.md` (verified: svelte-check 0, 835 tests,
   specimen renders; two test clips rendered in `quran_tawba_90_94/batch-fonts-2026-12-15/out`).
   `src/lib/classes/Clip.svelte.ts` change (ayah number drawn with Hafs for `QC …` fonts) is
   **unverified** (its re-render was cancelled).
3. Old-UI-in-browser shim, **parked, not the plan**: `static/qc-web-shim.js`, `src/app.html` script
   tag, `src-tauri/src/web/*`, `scripts/gen-web-dispatch.py`, `scripts/web.mjs`, `npm run web*`,
   vite `/__qc` proxy, `tauri.conf.json` `"create": false` + window built in `app/mod.rs`,
   `commands/media.rs` live-labels, `AgentJobInbox` lease, `documentations/web-mode.md`. `cargo check`
   passes, never run end to end. Suggested: move it to its own commit/branch or drop it.

## Environment (NixOS)

- Node 22, FFmpeg 9 on PATH; Chromium at `/etc/profiles/per-user/mohamed/bin/chromium`; Playwright is
  in `QuranCaption/node_modules` (use `executablePath` = system Chromium). No NVENC (MX350): libx264.
- Rust/Tauri only via `nix-shell /mnt/local_disk_3/content/qurancaption-shell.nix` (call
  `/run/current-system/sw/bin/nix-shell`; the zsh wrapper fails non-interactively). Not needed if the
  new app is pure Node.
- `pkill -f <pattern>` kills the calling shell when the pattern is in its command line: kill by PID.
- Avoid hidden folders in output paths if any Tauri code is involved.
- TikTok downloads: the system yt-dlp (2026.07) is broken; `python3 -m venv <dir> && <dir>/bin/pip
  install yt-dlp` (2026.12.12 worked).

## Suggested first steps

1. Scaffold `quran-reels/` (git init, package.json, server, UI, `reel.json` schema with a JSON Schema
   file the agent can read), copy/port the MCP lib + tests.
2. Render page + headless export for one golden reel (Al-Fatiha 1:1–4, 15–30 s); compare fonts.
3. Editor panels (font/size/highlight/effects/images/frame) bound to `reel.json`, live preview.
4. MCP server for the new app (create_reel, update_reel, render_reel, validate) + agent workflow doc.

## Progress (2026-12-15, session 2) — not committed yet (git init done, no commit)

v1 core is built and verified end to end; see `README.md` for layout and design choices.

- Choices: Svelte 5 + Vite SPA (no SvelteKit); custom renderer `shared/renderer.js` (no
  hyperframes); every frame captured in headless Chromium with GPU flags (`--use-angle=vulkan`) and 2
  capture pages: 230 ms → ~95 ms per frame, a 20 s reel exports in ~65 s.
- Verified: 34 tests (`npm test`); golden `projects/golden-fatiha` (1:1–4 Alafasy, pop look) and
  `projects/sharh-5-8` (94:5–8, cinema-inset look) made through the MCP tools (create_reel →
  render_stills → update_reel → render_reel → validate_reel): 1080×1920, −14.3 LUFS, labels match the
  highlighted words. Editor driven by Playwright: font/size/look/frame/re-cut/undo + autosave OK.
- Not verified by a person yet: audio playback and the WebAudio noise-bed preview in a real browser
  (headless has no audio), the editor's feel. `journey.jpg` has a person: never use it.
- Next: user review of the editor; then backlog (phrase look tuning, English line, video
  backgrounds, drag overlays on the preview, state-change capture for speed).
