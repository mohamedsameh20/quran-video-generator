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

Latin label font (reciter name and other Latin labels burned into the reel):

| CSS family | File | Source | Changes |
| --- | --- | --- | --- |
| Cormorant Garamond | CormorantGaramond-VF.ttf | Cormorant Garamond [wght] (google/fonts, OFL-cormorantgaramond.txt) | none (variable font, weights 300–700) |

All of the Arabic fonts above cover every character of the app's QPC Hafs text (`static/quran`). Display fonts that
lacked Quranic marks got cmap aliases to the closest existing mark (U+06E1 → sukun, U+0657 → damma,
small high madda → madda…), so the mark still attaches to its letter. Missing small waqf signs
(U+06D6–U+06DC) and small letters (small waw/ya/meem/noon, U+06E2/E5–E8/ED) map to an empty
zero-width mark: **Reem Kufi and Aref Ruqaa show neither waqf signs nor small silah letters.** Use a
naskh font when those marks matter. Rebuild with
`scripts/build-quran-fonts.py <ofl-sources> static/fonts/quran static/quran` (fontTools).
