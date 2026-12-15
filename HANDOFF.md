# Handoff: Quran Reels

Start here in a new session. Rewritten 2026-12-15 at the end of session 2 (session 1 decided the
new app; session 2 built it). Also read the memory index (`MEMORY.md`), especially
`qurancaption-web-mode`, `qurancaption-video-style-feedback` and `reciter-husary`.

## The user's goal (next phase)

The user's words (Egyptian Arabic, kept as written), then a translation:

> عايز ازود حاجة تخلي سهل اني اختار انا عايز من انهي اية لانهي اية — يكون الUI/UX مسهل ده جدا
> وممكن يكون كمان من مصحف انا بختار منه بشكل visually easy. وبرضو نظبط الnoise بحيث يكون فعليا
> واضح مش بس صوت بنرميه وخلاص. وكمان الhighlight effects والصور وننزل صور كتير ممكن تفيد. ونظبط
> الfonts. الهدف اني في يوم ما اقوم فاتح اوبنكود في الفولدر الفلاني واقوله شغلي الapp يقوم
> الbrowser يفتح واقوم فاتح المصحف ومختار القارئ اللي هو الحصري في الغالب واقوم مختار الايات من
> السورة الفلانية من المصحف كإني فاتح مصحف عادي وأقوله start مثلا — ف يقوم هو بقى يعمل كل ده
> ويجيب الصور وهكذا والاقي الفيديو جاهز قدامي اعدل فيه.

In English:

1. **Choosing the ayah range must be very easy**, ideally from a **mushaf** they browse visually,
   picking verses as if reading a normal mushaf.
2. **Ambient sound that is really there and meaningful**, not "just noise we throw in".
3. Better **highlight effects**, better **images**, and **download many useful images** (a library).
4. **Fix the fonts.**
5. The end-to-end dream: open OpenCode (an AI coding agent) in the folder, say "run the app"; the
   browser opens; they open the mushaf, pick the reciter (usually **Al-Hussary**), select ayahs of a
   surah as in a normal mushaf and press **Start**; the app does everything (recitation, timings,
   images…) and the **video is ready to edit**.
6. They also asked to think wider about improvements in **sound, text and effects** (ideas below).

## State now (all committed on `main`)

| Commit | What |
| --- | --- |
| `0cbc813` | v1: reel.json model, shared renderer, Node server, headless export, Svelte editor, MCP |
| `a829c42` | phrase look + live re-splitting (`resplitScreens`), default reciter Husary |
| `9f04b2b` | bundled label font Cormorant Garamond (replaced system Inter) |
| `b041704` | background search on Openverse without a key (CC0/PD), thumbnails to the agent, soft-image guard |

37 tests pass (`npm test`). `README.md` explains layout and design choices; `docs/agent-workflow.md`
is the agent's workflow (also sent as MCP instructions).

**Run:** `npm run build && npm start` (prod, serves `dist/`) or `npm run dev` (Vite HMR) →
http://127.0.0.1:5177. The MCP server (`.mcp.json` → `node mcp/server.mjs`) starts the app server
itself if it is down. Server code changes need a restart (kill by PID, see gotchas); `ui/` and
`shared/renderer.js` changes need `npm run build` in prod mode.

**Projects on disk** (`projects/` is gitignored):

| id | content |
| --- | --- |
| `sharh-5-8-husary` | **best example**: 94:5–8, Husary, phrase look, 4 Openverse photos (dark forest → dawn sea), exported + validated |
| `zumar-54-phrase` | 39:54, Husary, phrase look, local test images, exported |
| `golden-fatiha`, `sharh-5-8` | Alafasy (made before the user chose Husary), pop / cinema-inset looks |

## Architecture (as built)

```text
agent (MCP) ──► projects/<id>/reel.json ◄── editor (Svelte 5, http://127.0.0.1:5177)
                         │
             render page ui/render.html (same shared/renderer.js as the preview)
                         │
   headless Chromium (GPU, 2 pages) ──JPEG──► FFmpeg (x264 CRF 20, 12M cap, audio chain) ──► out/reel.mp4 + cover.jpg + caption.txt
```

- `shared/reel.js`: defaults, `FONTS`, `LOOKS` (pop, cinematic-word, phrase, karaoke, spotlight,
  reveal, bold-kufi, amiri-gold, ruqaa, cinema-inset), `HIGHLIGHT_STYLES`, `GRADES`, `BED_FILTERS`,
  `DEFAULT_RECITER = 'Husary_128kbps'`, `LABEL_FONT`, timing helpers, `checkReel`, `planShots`,
  `applyLook`, `resplitScreens`. `shared/split.js`: ayah → screens at waqf marks and pauses.
- `shared/renderer.js`: everything is a pure function of `(reel, t)` (no CSS transitions/timers);
  `wordCss` is exported so the editor's highlight cards match the render.
- `server/`: `index.mjs` (API, media with Range, job queue, origin check, binds 127.0.0.1),
  `pipeline.mjs` (ported from QuranCaption: mushaf text, EveryAyah fetch + silence trim + −14 LUFS,
  quran-align timings, background search), `reels.mjs` (`createReel`, projects), `render.mjs`
  (export/stills), `audio.mjs` (FFmpeg audio graph), `validate.mjs`, `lib.mjs` (pure helpers).
- `ui/src/`: `App.svelte` (project picker, autosave, undo, export), `Preview`, `Timeline`,
  `NewReel` (plain number form for surah/from/to: **this is what the mushaf picker replaces**),
  panels `Look/Text/Highlight/Picture/Audio/Images`, `player.js` (audio + WebAudio noise preview).
- MCP tools: get_ayahs, plan_clips, check_timings, search_backgrounds, get_reel_schema, create_reel,
  list_reels, get_reel, update_reel, render_stills, render_reel, validate_reel.
- API (for a "Start" button): `POST /api/projects` with `{surah, from, to, reciter, look,
  backgrounds[]}` returns a job; `GET /api/jobs/<id>?wait=N`; `POST /api/projects/<id>/render`;
  `POST /api/projects/<id>/stills`; `POST /api/backgrounds` (search).

## Hard rules (unchanged)

- Display text always from the mushaf (QPC Hafs words in `assets/quran`); aligners give timings only.
- Real recitation only (EveryAyah), no TTS, no music.
- Backgrounds: nature/objects only, **no people, faces, silhouettes, hands; no paintings/artworks**.
  Tags miss them (a test search returned a painting with people): a visual check is required.
- No boxes behind Arabic words; readability first; don't overbuild; show frames quickly.
- Reciter: **Al-Hussary** unless the user says otherwise.
- Commit messages in English, with the Co-Authored-By line; commit when the user asks.

## Plan for the next phase (proposed; confirm order with the user)

### 1. Mushaf picker + Start (the core of the goal)

- **Data is ready in QuranCaption** (`/mnt/local_disk_3/content/QuranCaption/static/`):
  `QPC2/fonts/QPC2_p001…p604.woff2` (one font per mushaf page, 97 MB) + `QPC2BSML.ttf` (basmala),
  `QPC2/qpc-v2.json` (glyph per word `"s:a:w"`), `QPC2/verse-mapping.json` (ayah → page font),
  `quran-metadata/` (juz, hizb, rub). Words drawn with their page font look exactly like the printed
  Madinah mushaf. `assets/fonts/Surahs.ttf` draws surah names. `static/QPC1` is the older edition.
- **Missing: line layout** (which words sit on which of the 15 lines). Options: (a) fetch it once
  from the quran.com API v4 (`/verses/by_page/<n>?words=true&word_fields=line_number,code_v2`) and
  store `assets/mushaf/pages.json`; (b) flow words and justify (approximate). (a) gives the real page.
  Check licence/terms before bundling; QPC fonts are KFGQPC's (free to use).
- **UX sketch:** a mushaf view (one or two pages, RTL page turns, surah/juz/page jump, search by
  surah name). Click the first ayah, click (or shift-click) the last: the range highlights
  softly. A side card shows surah:from–to, the **reciter (Husary preselected)**, a **live
  duration estimate** (plan_clips logic; warn above 30 s, suggest a split), the translation, a
  look choice and **Start**.
- **Start = the whole first cut from the browser:** mood from the passage (translation) →
  background search → **AI vision check of the thumbnails** (decision 3) → createReel → stills,
  with a progress view, then the reel opens in the editor. Prefer already-approved library images
  (see 3), so most reels need few or no new checks.
- **"Run the app" from OpenCode:** add an `AGENTS.md` (OpenCode reads it; Claude Code reads
  `CLAUDE.md`, which can point to it) saying: `npm install` if needed, `npm run build`, `npm start`,
  open the browser. Make `npm start` open the browser itself (`xdg-open`), and build `dist/` if it
  is missing.

### 2. Sound ("really there", not just noise)

Now: `audio.bed` = generated pink/brown noise, band-filtered (FFmpeg `anoisesrc`, WebAudio in the
preview). The user finds it meaningless. Ideas:

- **Real ambience recordings**: rain, light rain on a window, wind, sea waves, night crickets,
  stream, fireplace. Source: **Openverse audio** (`api.openverse.org/v1/audio/`, CC0 filter,
  includes Freesound), or Pixabay (its API has no audio endpoint). Curate about 10 loops into
  `assets/ambience/` with seamless loop points; pick by the passage's mood.
- Mix properly: bed at about −30 to −24 LUFS under a −14 LUFS voice, **sidechain ducking** (bed dips
  while Husary recites, rises in pauses and at the end), fade in before the first word, a longer
  tail after the last word.
- Voice polish (optional, subtle): light room reverb, gentle warmth EQ / de-ess, true-peak limit.
- Editor: per-bed preview, level in dB, "duck amount", and a waveform under the timeline.
- Verify by listening (headless Chromium has no audio, so the user must check). Nothing in the
  audio path has been heard by a person yet.

### 3. Images (many, good, pre-checked)

- **Local library** `library/backgrounds/<mood>/…` + `library/index.json` (source URL, licence,
  size, tags, mood, `approved: true/false`, reason). A bulk "harvest" script searches Openverse per
  mood (rain, mist, forest path, sea, dawn, night sky, desert, mountains, autumn, lamp, window,
  snow, clouds), downloads only full-size images (≥ 1080×1920 after cover crop), and makes contact
  sheets to approve. An editor "Library" panel to browse, approve/reject, and add to a reel.
- Mood mapping from the passage: tawba/forgiveness → rain, dusk; hope/ease → dawn, light through
  mist; akhira/warning → storm, night; creation/signs → sky, sea, mountains. Use the translation.
- **Video backgrounds** (Pixabay key needed; 4K clips, crop 9:16): rain on glass, waves, leaves,
  clouds timelapse. Renderer: a `<video>` seeked per frame in export (await `seeked`), played in
  the preview. Openverse has no video.
- Learned sources: Openverse `excluded_source=rawpixel,stocksnap` (their URLs serve ~1000–1440 px
  files); WordPress photo directory serves 1536×2048 (good); Wikimedia serves originals but
  rate-limits (429) and only serves thumbnails at standard widths (250/330/500/960);
  `category=photograph` drops almost everything (don't use).

### 4. Fonts: expand the options (the user likes the current ones)

More fonts and more control, keeping the 12 current ones. Ideas: a **mushaf mode** that draws each
word with its QPC v2 page font (the exact printed Madinah glyphs, from the picker data); more
OFL Quran-capable fonts (every candidate must render 100% of the QPC Hafs text: reuse the coverage
check in QuranCaption `scripts/build-quran-fonts.py`); weight and letter-spacing control where the
font allows; per-font size normalization (fonts look different sizes at the same `sizePct`:
measure ink height, store a factor); stroke/outline and gradient fill (no boxes); a font picker
grouped by style (naskh, mushaf, kufi, ruqaa, display) with favourites. Show each font on the
reel's own text (already done in the Text panel).

### 5. Text ideas

English translation line (per phrase: split the ayah translation by word alignment or show the
whole ayah), surah title card / "now playing" card, ayah-number ornaments, entrance animations
(fade, rise, soft blur-in; all pure functions of t), kashida-justified block (the "static verse"
look), outline/glow options without boxes, social safe areas (keep text out of the TikTok/Reels UI
zones; add a toggleable overlay in the preview).

### 6. Effects / highlight ideas

Highlight: soft underline glow, colour sweep across the word as it is recited (gradient mask driven
by t), gentle pulse, per-letter reveal. Picture: light leaks, dust/bokeh particles, rain overlay,
film burn transitions, fade through black between phrases, slow parallax (two layers of one
image), LUT-style grades, letterbox bars. Keep everything deterministic in t.

### 7. Smaller items

Drag overlays/logo on the preview; faster export (capture text only when it changes, FFmpeg moves
the background: ~4× faster); batch: several reels from a surah in one go; export presets
(TikTok/Reels/Shorts); multiple reciters for comparison.

## Gotchas (learned the hard way)

- **npm**: `.npmrc` has `legacy-peer-deps=true` (npm 10 crashes on vitest 4 peers otherwise).
- **Stopping the server**: find the PID with `ss -ltnp | grep :5177` and `kill <pid>`;
  `pkill -f <pattern>` kills the calling shell when the pattern is in its command line.
- **Export speed**: capture is the bottleneck (~230 ms/frame CPU). GPU flags
  (`--enable-gpu --use-angle=vulkan --ignore-gpu-blocklist`, `QR_GPU=0` to disable) + 2 capture
  pages give ~9–10 fps; grain slows encoding. A 20 s reel exports in ~65–90 s.
- **Grain** needs a good PRNG (an LCG made a visible herringbone pattern; now mulberry32).
- **Husary** (`Husary_128kbps`): timings come from quran-align `Husary_64kbps` with a 26 ms offset;
  he recites slowly, so phrases last 5–6 s (reels use 2–4 s): a shorter phrase length gives 2–3 words.
- **Download cache** is shared with QuranCaption: `~/.local/share/com.qurancaption/agent-cache`
  (`QR_CACHE` to change). Downloads retry HTTP 429.
- Test images in `/mnt/local_disk_3/content/quran_tawba_90_94/assets/img`: **`journey.jpg` has a
  person: never use it**.
- The drive is fuseblk (NTFS-like): no symlink tricks; files show as 0777.
- Headless Chromium has **no audio**: audio sync, fades and the bed preview need the user's ears.

## Decisions (2026-12-15, end of session 2)

1. **Order: agreed.** Mushaf picker + Start → real ambience → image library → fonts → text/effects.
2. **Fonts are good; expand the options** (more fonts and more control), don't replace them. See
   part 4 of the plan.
3. **Start picks images with an AI that looks at them.** The server sends candidate thumbnails to a
   vision model and keeps only real photos with no people/faces/silhouettes/hands/paintings, then
   orders them by mood. Needs an Anthropic API key in `.env` (`ANTHROPIC_API_KEY`); load the
   `claude-api` skill before writing that code (model choice, image input, cost). Cache every
   verdict in the image library (`approved` + reason) so an image is judged once. When no key is
   set, fall back to showing the user the thumbnails to tick.
4. **Pixabay key: the user doesn't know how to get one.** Steps to give them: sign up for free at
   pixabay.com, log in, open https://pixabay.com/api/docs/; the key appears on that page (in the
   "Parameters" table, next to `key`). Then put `PIXABAY_API_KEY=<key>` in `quran-reels/.env`.
   `.env` is gitignored and loaded by `server/env.mjs` (server and MCP). With a key, Pixabay
   serves 4K video, so video backgrounds become possible; without it, Openverse photos only.
5. **QuranCaption web-mode shim: dropped** (the user prefers the new app). Deleted the shim files
   and reverted its edits on `feat/web-mode`; kept the session-1 agent/fonts/presets/research work
   (still uncommitted there; 835 tests pass). QuranCaption is no longer the focus: reuse its
   assets (QPC page fonts, metadata) but build in quran-reels.
