# Quran-ready Arabic fonts

Each font is under the SIL Open Font License 1.1. Its license text is next to it (`OFL-*.txt`).
Sources: <https://github.com/google/fonts/tree/main/ofl>.

| CSS family (`font-family`) | File                                 | Source                   | Changes                                                     |
| -------------------------- | ------------------------------------ | ------------------------ | ----------------------------------------------------------- |
| QC Amiri Quran             | QCAmiriQuran.ttf                     | Amiri Quran              | renamed; U+065E aliased to fatha                            |
| QC Amiri Bold              | QCAmiriBold.ttf                      | Amiri Bold               | renamed                                                     |
| QC Scheherazade            | ScheherazadeNew-Regular.ttf          | Scheherazade New         | none (unmodified, "Scheherazade" is a Reserved Font Name)   |
| QC Scheherazade Bold       | ScheherazadeNew-Bold.ttf             | Scheherazade New Bold    | none (unmodified)                                           |
| QC Noto Naskh / Bold       | QCNotoNaskh.ttf, QCNotoNaskhBold.ttf | Noto Naskh Arabic [wght] | static instances at wght 500 / 700, renamed                 |
| QC Noto Kufi / Black       | QCNotoKufi.ttf, QCNotoKufiBlack.ttf  | Noto Kufi Arabic [wght]  | static instances at wght 600 / 900, renamed                 |
| QC Reem Kufi               | QCReemKufi.ttf                       | Reem Kufi [wght]         | static instance at wght 600, renamed, Quranic marks aliased |
| QC Aref Ruqaa              | QCArefRuqaa.ttf                      | Aref Ruqaa Bold          | renamed, Quranic marks aliased                              |
| QC Lateef                  | Lateef-Regular.ttf                   | Lateef                   | none (unmodified, "Lateef" is a Reserved Font Name)         |

Display and modern fonts added 2026-12-15 (built by `scripts/build-quran-fonts.py` from the
google/fonts OFL files; each checked by eye on 2:255, 91:7, 97:1 and 18:1 next to QPC Hafs). All
of them cover every character of the QPC Hafs text; most show no waqf signs or small silah
letters (`marks: false` in `shared/reel.js`). The two colour fonts keep their own colours.

| CSS family | File | Source | Licence | Changes |
| --- | --- | --- | --- | --- |
| QC Harmattan Bold | QCHarmattanBold.ttf | Harmattan Bold | OFL-harmattan.txt | renamed |
| QC Mirza | QCMirza.ttf | Mirza Bold | OFL-mirza.txt | renamed, Quranic marks aliased |
| QC Nastaliq | QCNastaliq.ttf | Noto Nastaliq Urdu [wght] | OFL-notonastaliqurdu.txt | static instance at wght 600, renamed, marks aliased |
| QC Ruqaa Ink | QCRuqaaInk.ttf | Aref Ruqaa Ink Bold (colour font) | OFL-arefruqaaink.txt | renamed, marks aliased |
| QC Reem Kufi Fun | QCReemKufiFun.ttf | Reem Kufi Fun [wght] (colour font) | OFL-reemkufifun.txt | static instance at wght 600, renamed, marks aliased |
| QC Kufam | QCKufam.ttf | Kufam [wght] | OFL-kufam.txt | static instance at wght 700, renamed, marks aliased |
| QC Rakkas | QCRakkas.ttf | Rakkas | OFL-rakkas.txt | renamed, marks aliased |
| QC Lalezar | QCLalezar.ttf | Lalezar | OFL-lalezar.txt | renamed, marks aliased |
| QC Katibeh | QCKatibeh.ttf | Katibeh | OFL-katibeh.txt | renamed, marks aliased |
| QC Marhey | QCMarhey.ttf | Marhey [wght] | OFL-marhey.txt | static instance at wght 600, renamed, marks aliased |
| QC Baloo | QCBaloo.ttf | Baloo Bhaijaan 2 [wght] | OFL-baloobhaijaan2.txt | static instance at wght 700, renamed, marks aliased |
| QC Handjet | QCHandjet.ttf | Handjet [ELGR,ELSH,wght] | OFL-handjet.txt | static instance at wght 500, renamed, marks aliased |
| QC Cairo | QCCairo.ttf | Cairo [slnt,wght] | OFL-cairo.txt | static instance at wght 700, renamed, marks aliased |
| QC Beiruti | QCBeiruti.ttf | Beiruti [wght] | OFL-beiruti.txt | static instance at wght 700, renamed, marks aliased |
| QC Fustat | QCFustat.ttf | Fustat [wght] | OFL-fustat.txt | static instance at wght 700, renamed, marks aliased |
| QC Zain | QCZain.ttf | Zain ExtraBold | OFL-zain.txt | renamed, marks aliased |
| QC Almarai | QCAlmarai.ttf | Almarai ExtraBold | OFL-almarai.txt | renamed, marks aliased |
| QC Vazirmatn | QCVazirmatn.ttf | Vazirmatn [wght] | OFL-vazirmatn.txt | static instance at wght 600, renamed, marks aliased |
| QC Grotesk | QCGrotesk.ttf | IBM Plex Sans Arabic SemiBold | OFL-ibmplexsansarabic.txt | renamed ("Plex" is a Reserved Font Name), blank marks added |
| QC Mada | QCMada.ttf | Mada [wght] | OFL-mada.txt | static instance at wght 700, renamed, blank mark added |

Latin label font (reciter name and other Latin labels burned into the reel):

| CSS family | File | Source | Changes |
| --- | --- | --- | --- |
| Cormorant Garamond | CormorantGaramond-VF.ttf | Cormorant Garamond [wght] (google/fonts, OFL-cormorantgaramond.txt) | none (variable font, weights 300–700) |
| Readex Pro (UI, design proposal) | ReadexPro-VF.ttf | Readex Pro [HEXP,wght] (Google Fonts, OFL-readexpro.txt) | none (unmodified) |

All of the Arabic fonts above cover every character of the app's QPC Hafs text (`static/quran`). Display fonts that
lacked Quranic marks got cmap aliases to the closest existing mark (U+06E1 → sukun, U+0657 → damma,
small high madda → madda…), so the mark still attaches to its letter. Missing small waqf signs
(U+06D6–U+06DC) and small letters (small waw/ya/meem/noon, U+06E2/E5–E8/ED) map to an empty
zero-width mark: **Reem Kufi and Aref Ruqaa show neither waqf signs nor small silah letters.** Use a
naskh font when those marks matter. Rebuild with
`scripts/build-quran-fonts.py <ofl-sources> static/fonts/quran static/quran` (fontTools).
