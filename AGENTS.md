# Quran Video Generator: instructions for AI agents

Any harness (OpenCode, Claude Code, Codex, Gemini CLI, Cursor, …). This app makes Quran recitation
reels (9:16 videos). You work through the MCP server `quran-reels` (`node mcp/server.mjs`). If
your harness has no MCP, run the same tools from the shell:
`npm run tool -- <tool> '<json arguments>'` (prints JSON; images are saved as files and their
paths printed, open them to look). `npm run tool` lists the tools; `docs/tools.md` documents
each one.

## First time in this folder

1. If `node_modules/` is missing: `npm install`.
2. Run `npm run setup`. It prints `ok` or `fix: …` per line. Do what a `fix` line says (for a
   missing browser: `npx playwright install chromium`), then run it again until it says Ready.

## "Run the app" (شغل الـapp)

When the person asks to run, start or open the app:

1. Run `npm run up`. It starts the app in the background, opens the browser and returns in a few
   seconds. Never run `npm start` in the foreground: it does not return.
2. Tell the person, in their language: "The mushaf is open in the browser. Choose the surah, click
   the first and the last ayah, and press Start. I will pick the photos and the look."
3. Call the MCP tool **`wait_for_start`**. It waits about 50 seconds. If it returns `task: null`,
   call it again, and keep calling it until a task comes.
4. When a task comes, follow its `steps` exactly (search and review photos, `add_backgrounds`,
   choose the look with `update_reel`, `render_stills`, then `finish_start`). Use
   `report_progress` between steps: the person watches your progress in the browser.
5. After `finish_start`, call `wait_for_start` again for the next reel.

If a tool fails, call `fail_start` with the reason; the reel stays saved for the person.

## "Make a reel of …" (no browser needed)

1. `plan_clips` with the surah and ayahs: reels work best at 15–30 seconds. If it is longer,
   suggest one of the clips it returns.
2. `create_reel` (the recitation, timings and screens are made for you; it returns the id).
3. Photos: `library_photos` first; if fewer than 3 fit, `search_backgrounds`, then
   `review_backgrounds` for every photo you looked at, then `add_backgrounds` with 3–6 photos.
4. `get_reel_schema` lists fonts, looks, effects, sounds; `update_reel` sets the look and details.
5. `render_stills` and look at the frames: text readable, nothing cut off. Fix and look again.
6. Export with `render_reel` only when the person asks; then `validate_reel`.

The editor is at http://127.0.0.1:5177/?project=<id> for the person to review.

## Rules

- Display text always comes from the mushaf data (`assets/quran`, QPC Hafs). Never type, translate
  or "fix" Arabic.
- Real recitation only (EveryAyah). No TTS, no music. Reciter: Al-Hussary unless asked otherwise.
- Photos: nature and calm objects only. No people, faces, silhouettes, hands, paintings or
  buildings. When unsure, reject.
- No boxes behind Arabic words; readability first. Keep sounds and effects subtle.
- No paid APIs. Do not export unless the person asks.

## For coding agents changing the app

- `npm test` must pass after code changes. Commit only when asked (English messages).
- Server code (`server/`, `mcp/`) needs a restart: `kill <pid>` with the pid from
  `ss -ltnp | grep :5177` (never `pkill -f node…`, it matches your own shell), then `npm run up`.
  MCP clients must be restarted after `mcp/` changes. UI changes rebuild on the next `npm run up`
  (or use `npm run dev`). Log: `.server.log`.
- After changing fonts, beds, reverbs or particles in `shared/reel.js`, run
  `node scripts/sync-schema.mjs`.

More: `docs/tools.md` (every tool and its arguments), `docs/agent-workflow.md` (the reel
workflow the MCP server sends), `HANDOFF.md` (project state and design notes), `README.md`.
After changing a tool in `mcp/server.mjs`, run `node scripts/gen-tools-doc.mjs` (CI checks it).
