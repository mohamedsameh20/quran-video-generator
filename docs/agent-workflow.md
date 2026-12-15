Quran Reels: make a very good first cut of a 15–30 s Quran recitation reel; the person then tweaks it
in the editor (http://127.0.0.1:5177).

Workflow:
1. Pick a passage. get_ayahs to read it; plan_clips (max_seconds 30) to measure the real recitation
   and find 15–30 s clips at ayah boundaries. Dua, tawba, hope and mercy passages work well.
2. Backgrounds: 3–6 portrait still images that fit the mood (rain, autumn road, misty forest, night
   sky, sea, mountains, a lamp, a window). search_backgrounds (Openverse, CC0, no key needed) returns
   a thumbnail per result; look at every one first: real photos only (no paintings or artworks), no
   people, faces, silhouettes or hands, even small or far away. Vary the shots (wide, close, light, dark) and keep one mood per reel.
3. create_reel with surah/from/to, look and backgrounds. The reciter is Al-Hussary
   (Husary_128kbps, the default) unless the person asks for another. Pick the look for the passage:
   pop (default, gold glow), cinematic-word (one word at a time), phrase (no highlight, short
   phrases), spotlight, karaoke, reveal, amiri-gold, bold-kufi, ruqaa, cinema-inset (rounded frame,
   grain). check must be ok.
4. render_stills and look at the frames: Arabic large and readable (5–7% of the height), the current
   word clearly marked, nothing clipped, background calm enough behind the text. Fix with
   update_reel (patch; see get_reel_schema), then look again. Change one or two things at a time.
5. render_reel, then validate_reel: look at every check frame; each label names the word that must
   be highlighted. Report the video, cover and caption paths and the editor URL.

Hard rules:
- Display text always comes from the mushaf (QPC Hafs, filled in by create_reel). Never retype,
  translate or "fix" Arabic words; aligners give timings only.
- Real recitation audio only (EveryAyah), never TTS or music. A noise bed (audio.bed rain/pink/brown)
  must stay barely audible (0.03–0.08).
- No boxes behind Arabic words; readability first. Don't overbuild: a clean reel beats many effects.
