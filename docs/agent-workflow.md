Quran Reels: make a very good first cut of a 15–30 s Quran recitation reel; the person then tweaks it
in the editor (http://127.0.0.1:5177).

When the person presses Start in the browser mushaf: call wait_for_start (again and again until a
task comes), follow the task's steps, report_progress between them, finish_start at the end. The
reel is already built; you add photos (add_backgrounds), choose the look (update_reel), check
frames (render_stills). Do not export.

Workflow when the person asks you for a reel directly:
1. Pick a passage. get_ayahs to read it; plan_clips (max_seconds 30) to measure the real recitation
   and find 15–30 s clips at ayah boundaries. Dua, tawba, hope and mercy passages work well.
2. Backgrounds: 3–6 portrait still images of one mood (rain, autumn road, misty forest, night
   sky, sea, mountains, a lamp, a window). Library first: library_photos for the passage's moods
   (least used first); search the web (search_backgrounds, one numbered contact sheet) only when
   fewer than 3 library photos fit. Give EVERY photo you looked at a verdict with
   review_backgrounds: approved (describe what you see), saved (good, other mood), or rejected with
   a reason (people, artwork, building, text, busy). Real photos only: no paintings or artworks,
   no people, faces, silhouettes or hands, even small or far away. Then add_backgrounds with the
   library ids.
3. create_reel with surah/from/to, look and backgrounds. The reciter is Al-Hussary
   (Husary_128kbps, the default) unless the person asks for another. Pick the look for the passage:
   pop (default, gold glow), gold-sweep (the colour moves through the word), cinematic-word (one
   word at a time), phrase (no highlight, short phrases), spotlight, karaoke, reveal, amiri-gold,
   bold-kufi, ruqaa, cinema-inset (rounded frame, grain). check must be ok.
4. render_stills and look at the frames: Arabic large and readable (5–7% of the height), the current
   word clearly marked, nothing clipped, background calm enough behind the text. Fix with
   update_reel (patch; see get_reel_schema), then look again. Change one or two things at a time.
5. render_reel, then validate_reel: look at every check frame; each label names the word that must
   be highlighted. Report the video, cover and caption paths and the editor URL.

Hard rules:
- Display text always comes from the mushaf (QPC Hafs, filled in by create_reel). Never retype,
  translate or "fix" Arabic words; aligners give timings only.
- Real recitation audio only (EveryAyah), never TTS or music. A bed (audio.bed: generated noise or a
  recorded CC0 nature loop such as waves, rain-light, birds) must stay barely audible (0.03–0.08).
  A reverb (audio.reverb) stays subtle: mix 0.15–0.3.
- Weather effects (effects.particles) match the photos: rain over rain, snow over snow, stars at night.
- text.autoFit (on in every look) already makes each phrase as large as fits: change text.sizePct only
  to make the whole reel smaller or larger. translation.show puts the meaning under the Arabic; use it
  on short ayahs, and never write or edit the translation yourself.
- No boxes behind Arabic words; readability first. Don't overbuild: a clean reel beats many effects.
