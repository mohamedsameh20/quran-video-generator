"""Build static, Quran-ready copies of OFL Arabic display fonts for Quran Reels.

Usage (fontTools needed, e.g. from nixpkgs python3Packages.fonttools):
    python3 scripts/build-quran-fonts.py <dir with the google/fonts .ttf files> assets/fonts assets/quran

Missing Quranic marks are aliased to the nearest existing mark (so GPOS mark anchors still apply);
missing small waqf signs and small letters map to an empty zero-width mark, so shaping never
falls back to another font in the middle of a word. A font is refused if a letter or a basic
haraka is missing. Prints, per font, which marks it shows (for FONTS[].marks in shared/reel.js).
Adapted from QuranCaption scripts/build-quran-fonts.py.

A fourth argument builds only the fonts whose name contains it, e.g. "Harmattan".
"""
import sys, json, glob, collections
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import Glyph
from fontTools.ttLib.tables.C_P_A_L_ import Color
from fontTools.varLib import instancer

SRC, OUT, QURAN = sys.argv[1:4]
ONLY = sys.argv[4] if len(sys.argv) > 4 else ''
ALIAS = {0x06E1: 0x0652, 0x0657: 0x064F, 0x065E: 0x064E, 0x0656: 0x0650,
         0x06DF: 0x0652, 0x06E0: 0x0652, 0x06EA: 0x0650, 0x06EB: 0x064E,
         0x06E4: 0x0653, 0x08F0: 0x064B, 0x08F1: 0x064C, 0x08F2: 0x064D}
WAQF = set(range(0x06D6, 0x06DD))
SMALL = {0x06E5, 0x06E6, 0x06E7, 0x06E8, 0x06ED, 0x06E2}
# Marks the font has but draws in a way that can be misread: replaced even though they exist.
# Harmattan's Quranic sukun is a small peak that looks like the three dots of sheen at reel size
# (al-ʿusr read as al-ʿushr); its round sukun is clear.
FORCE = {'QC Harmattan Bold': {0x06E1: 0x0652}}
# Colour fonts whose own colours are too dark on photos: new palette, same order as the font's CPAL
# (letter shade, letter, mark, mark shade, mark). Ruqaa Ink ships dark red and blue.
RECOLOR = {'QC Ruqaa Ink': ['f2b84b', 'fff6e0', 'ffe3a3', 'f2b84b', 'ffe3a3']}
BLANK = WAQF | SMALL | {0x065C, 0x06DE, 0x06E9, 0x06EC, 0x2060, 0x200A, 0x2009}

# source file, family name, weight for variable fonts (None = static source).
# Tried and left out (2026-12-15, checked on 2:255, 91:7, 97:1, 18:1 next to QPC Hafs): Badeen
# Display, Changa, Lemonada, Markazi Text, El Messiri, Jomhuria, Qahiri and Vibes misplace the
# shadda or lose marks; Reem Kufi Ink is too dark to read on photos; Playpen Sans Arabic does not
# take the blank mark; Alkalami, Ruwudu, Tajawal (no alef wasla), Blaka and Gulzar (no tatweel or
# dagger alef) miss letters. IBM Plex Sans Arabic is renamed "QC Grotesk": "Plex" is a Reserved
# Font Name. Reem Kufi Fun was removed on 2026-12-27: it draws the letter dots as hearts.
FONTS = [
    ('Harmattan-Bold.ttf', 'QC Harmattan Bold', None),
    ('Mirza-Bold.ttf', 'QC Mirza', None),
    ('NotoNastaliqUrdu[wght].ttf', 'QC Nastaliq', 600),
    ('ArefRuqaaInk-Bold.ttf', 'QC Ruqaa Ink', None),
    ('Kufam[wght].ttf', 'QC Kufam', 700),
    ('Rakkas-Regular.ttf', 'QC Rakkas', None),
    ('Lalezar-Regular.ttf', 'QC Lalezar', None),
    ('Katibeh-Regular.ttf', 'QC Katibeh', None),
    ('Marhey[wght].ttf', 'QC Marhey', 600),
    ('BalooBhaijaan2[wght].ttf', 'QC Baloo', 700),
    ('Handjet[ELGR,ELSH,wght].ttf', 'QC Handjet', 500),
    ('Cairo[slnt,wght].ttf', 'QC Cairo', 700),
    ('Beiruti[wght].ttf', 'QC Beiruti', 700),
    ('Fustat[wght].ttf', 'QC Fustat', 700),
    ('Zain-ExtraBold.ttf', 'QC Zain', None),
    ('Almarai-ExtraBold.ttf', 'QC Almarai', None),
    ('Vazirmatn[wght].ttf', 'QC Vazirmatn', 600),
    ('IBMPlexSansArabic-SemiBold.ttf', 'QC Grotesk', None),
    ('Mada[wght].ttf', 'QC Mada', 700),
]

text = collections.Counter()
def walk(o):
    if isinstance(o, dict):
        for k, v in o.items():
            if k == 'c' and isinstance(v, str): text.update(v + ' ')
            elif isinstance(v, (dict, list)): walk(v)
    elif isinstance(o, list):
        for v in o: walk(v)
for f in glob.glob(QURAN + '/*.json'):
    walk(json.load(open(f)))
need = {ord(c) for c in text if ord(c) >= 0x600 or ord(c) in BLANK}

def rename(font, family):
    name = font['name']
    for rec in list(name.names):
        if rec.nameID in (16, 17, 21, 22, 25):
            name.removeNames(nameID=rec.nameID)
    ps = family.replace(' ', '')
    for nid, val in ((1, family), (2, 'Regular'), (3, ps), (4, family), (6, ps)):
        name.setName(val, nid, 3, 1, 0x409)
        name.setName(val, nid, 1, 0, 0)

def add_blank(font):
    blank = 'qcBlankMark'
    if 'glyf' not in font:  # CFF outlines: not supported, the font is skipped
        return None
    for tag in ('hmtx', 'maxp', 'GDEF', 'post'):  # decompile before the glyph order changes
        if tag in font:
            font[tag]
    g = Glyph(); g.numberOfContours = 0
    font['glyf'][blank] = g
    font['hmtx'][blank] = (0, 0)
    order = list(font.getGlyphOrder())  # glyf[...] = g may already have appended it
    if blank not in order:
        order.append(blank)
    font.setGlyphOrder(order)
    font['glyf'].glyphOrder = order
    font['maxp'].numGlyphs = len(order)
    if 'GDEF' in font and font['GDEF'].table.GlyphClassDef:
        font['GDEF'].table.GlyphClassDef.classDefs[blank] = 3
    return blank

report = []
for src, family, wght in FONTS:
    if ONLY not in family:
        continue
    font = TTFont(f'{SRC}/{src}')
    if 'fvar' in font:
        font = instancer.instantiateVariableFont(font, {a.axisTag: (wght if a.axisTag == 'wght' else a.defaultValue) for a in font['fvar'].axes}, updateFontNames=False)
    cmap = font.getBestCmap()
    missing = sorted(c for c in need if c not in cmap)
    hard = [c for c in missing if c not in ALIAS and c not in BLANK]
    if hard:
        report.append(f"SKIP {family}: missing {' '.join(f'U+{c:04X}' for c in hard)}")
        continue
    added, blank = {}, None
    for cp in missing:
        target = ALIAS.get(cp)
        if target is not None and target in cmap:
            added[cp] = cmap[target]
        else:
            if blank is None:
                blank = add_blank(font)
                if blank is None:
                    break
            added[cp] = blank
    if blank is None and any(cp not in ALIAS or ALIAS[cp] not in cmap for cp in missing):
        report.append(f"SKIP {family}: CFF font, cannot add a blank mark")
        continue
    forced = {cp: cmap[to] for cp, to in FORCE.get(family, {}).items()}
    added.update(forced)
    for table in font['cmap'].tables:
        if table.isUnicode():
            for cp, g in added.items():
                if table.format != 4 or cp <= 0xFFFF:
                    table.cmap[cp] = g
    if family in RECOLOR:
        cpal = font['CPAL']
        assert len(cpal.palettes) == 1 and len(cpal.palettes[0]) == len(RECOLOR[family])
        cpal.palettes = [[Color(red=int(c[0:2], 16), green=int(c[2:4], 16), blue=int(c[4:6], 16), alpha=255) for c in RECOLOR[family]]]
        if 'SVG ' in font:  # the same glyphs in the old colours, for browsers without COLR
            del font['SVG ']
    rename(font, family)
    out = f"{OUT}/QC{family[3:].replace(' ', '')}.ttf"
    try:
        font.save(out)
    except Exception as e:  # e.g. a variable instance whose tables do not take the new glyph
        report.append(f"SKIP {family}: could not save ({type(e).__name__} {e})")
        continue
    blanked = {cp for cp, g in added.items() if g == blank}
    marks = not (blanked & (WAQF | SMALL))
    still = [c for c in need if c not in TTFont(out).getBestCmap()]
    report.append(f"OK {family} -> {out.split('/')[-1]} marks={'true' if marks else 'false'} aliased={len(added) - len(blanked) - len(forced)} forced={len(forced)} blank={len(blanked)} still_missing={len(still)}")
print('\n'.join(report))
