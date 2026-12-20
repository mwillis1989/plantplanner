#!/usr/bin/env python3
"""
West Coast Plant Project (plantproject.ca) — Standalone Plant Database Cleaner & Catalog Builder

Cleans scraped plant imports end-to-end and rebuilds the lazy-loaded site catalog in data/extra/.

What it does:
  1. Strips third-party website chrome & boilerplate from all imported records:
       - Membership pitches ("$25 annual membership fee", "contributing member", "Join now...")
       - reCAPTCHA / Privacy Policy / Terms of Service / Design Tool / plant-count calculator blurbs
       - "Add to Collection", "Add to Any Collection", "My Collection", "Buy Plants", "Compare All"
       - "IN THIS ARTICLE" tables of contents, "Complete Guide", "We have the answers!"
       - "Read more Read less", "What's My Zone?", and scraped FAQ toxicity links ("Are Pothos ? ...")
       - Mentions of third-party source sites (Gardenia / Calscape) while PROTECTING valid botanical
         names such as genus Gardenia (Gardenia jasminoides) and cultivar 'Gardenia'.
  2. Repairs column shifts & validates every short field:
       - Parses structured key-value pairs from Requirements to recover Hardiness, Plant Type,
         Exposure, Water Needs, Height, Spread, Spacing, Soil Type/pH/Drainage, Season of Interest,
         Tolerances, Attracts, Characteristics, Garden Uses/Styles, and Native Region.
       - Rejects prose/articles sitting in short columns (Spread, Height, Spacing, Exposure, pH,
         Maintenance, Attracts, Genus, Size).
       - Preserves numeric commas (e.g. "2,000 ft") when splitting list-style fields.
  3. Separates run-together words in the clean local archive CSV/JSON:
       - Zero-dependency frequency-guided Viterbi word splitter + punctuation/camelCase spacer
         (e.g. "supportingmonarch butterfliesand" -> "supporting monarch butterflies and",
         "todeerdue" -> "to deer due", "Flower Color:Dusty" -> "Flower Color: Dusty"), while
         preserving Latin botanical names, cultivars, and abbreviations.
  4. Fixes BC Native / Introduced accuracy:
       - Sets `_nativeBase = 1` ONLY when the parent species has `Origin_BC == 'Native'` in
         native_master4590.csv (never on the 1,498 Introduced BC-flora species).
  5. Rebuilds <repo>/data/extra/ for plantproject.ca:
       - Uses concise original factual summaries (`Summary_Public`) built strictly from structured
         traits (zero scraped-prose copyright risk, tiny gzipped shards).
  6. Runs strict zero-leak self-audit assertions before exiting.

Usage:
  /home/willismdr/env/bin/python scripts/clean_plant_database.py
  /home/willismdr/env/bin/python scripts/clean_plant_database.py --build-extra-only
  /home/willismdr/env/bin/python scripts/clean_plant_database.py --clean-local-only
  /home/willismdr/env/bin/python scripts/clean_plant_database.py --audit-only
"""

import argparse
import collections
import glob
import gzip
import json
import math
import os
import re
import sys

import numpy as np
import pandas as pd

DATA_VERSION = "20261129b"

# =============================================================================
# 1. CONSTANTS, VALIDATORS & BOILERPLATE PATTERNS
# =============================================================================

REQ_LABELS = [
    "Hardiness", "Heat Zones", "Climate Zones", "Plant Type", "Plant Family",
    "Genus", "Common names", "Exposure", "Season of Interest", "Height",
    "Spread", "Spacing", "Maintenance", "Water Needs", "Soil Type", "Soil pH",
    "Soil Drainage", "Characteristics", "Tolerances", "Attracts",
    "Garden Uses", "Garden Styles", "Native Plants",
    "Toxic to Humans", "Toxic to Cats", "Toxic to Dogs", "Toxic to Horses",
]
REQ_RE = re.compile(
    r"\b(" + "|".join(re.escape(k) for k in sorted(REQ_LABELS, key=len, reverse=True)) + r")\b"
)

PLANT_TYPE_MAP = {
    "perennial herb": "Perennial", "perennials": "Perennial", "perennial": "Perennial",
    "annual herb": "Annual", "annuals": "Annual", "annual": "Annual",
    "biennial herb": "Biennial", "biennials": "Biennial", "biennial": "Biennial",
    "shrubs": "Shrub", "shrub": "Shrub", "subshrub": "Shrub",
    "trees": "Tree", "tree": "Tree",
    "grasses": "Grass / Sedge", "grass": "Grass / Sedge", "ornamental grasses": "Grass / Sedge",
    "sedge": "Grass / Sedge", "rush": "Grass / Sedge",
    "bulbs": "Bulb / Geophyte", "bulb": "Bulb / Geophyte", "geophyte": "Bulb / Geophyte",
    "climbers": "Vine / Climber", "vines": "Vine / Climber", "vine": "Vine / Climber",
    "climbers and vines": "Vine / Climber",
    "ferns": "Fern", "fern": "Fern",
    "succulents": "Succulent / Cactus", "succulent": "Succulent / Cactus",
    "cacti": "Succulent / Cactus", "cacti and succulents": "Succulent / Cactus",
    "aquatic": "Aquatic", "aquatics": "Aquatic", "water plants": "Aquatic",
    "groundcovers": "Groundcover", "groundcover": "Groundcover",
    "herbs": "Herb", "herb": "Herb",
    "roses": "Shrub", "bamboos": "Grass / Sedge", "palms": "Tree", "orchids": "Perennial",
    "vegetables": "Vegetable", "fruits": "Fruit / Berry", "berries": "Fruit / Berry",
    "houseplants": "Houseplant", "conifers": "Conifer", "carnivorous": "Carnivorous",
}

MAINT_VALID = {"low", "average", "high", "moderate", "easy", "challenging", "moderately easy"}
MOISTURE_VALID = {
    "low", "average", "high", "moderate", "medium",
    "very low", "extremely low", "very high", "dry", "moist", "wet",
}
PH_VALID = {"acid", "alkaline", "neutral", "basic", "acidic", "slightly acidic", "slightly alkaline"}
TOX_VALID_TOKENS = {
    "toxic", "non-toxic", "nontoxic", "no known toxicity",
    "low severity", "medium severity", "high severity",
    "mild", "moderate", "severe", "poisonous", "irritant",
    "mildly toxic", "moderately toxic", "highly toxic", "severely toxic",
    "safe", "unknown",
}

BOILER_RE = re.compile(
    r"gardenia\.net|member of gardenia|calscape|\$25\b|annual membership|contributing member|"
    r"re-?captcha|privacy policy|terms of service|add to (?:any )?collection|my collection|"
    r"buy plants|compare all|design tool|recalculate the plants|save up to 25|"
    r"in this article|we have the answers|join now and start creating|join now\b|"
    r"copyright|©|\bsign (?:in|up)\b|\blog ?in\b|click here|read more|read less|"
    r"what'?s my zone\?|got questions about",
    re.I,
)

SITE_NAME_RE = re.compile(r"\bgardenia(?:\.net)?\b|\bcalscape\b", re.I)

# Botanical taxon fields where the word "Gardenia" is a legitimate plant/genus/cultivar name
PROTECT_TAXON_FIELDS = {
    "Latin_Name", "Botanical_Name", "Common_Name_Primary", "Common_Name",
    "Common_Names_Alt", "Alternative_names", "Supplemental_Genus", "Genus",
    "Family", "Cultivar", "Subspecies_Variety", "Subspecies/Variety",
    "Summary_Public",
}

US_WORDS = set(
    "Alabama Alaska Arizona Arkansas California Colorado Connecticut Delaware Florida Georgia Hawaii "
    "Idaho Illinois Indiana Iowa Kansas Kentucky Louisiana Maine Maryland Massachusetts Michigan "
    "Minnesota Mississippi Missouri Montana Nebraska Nevada Ohio Oklahoma Oregon Pennsylvania "
    "Tennessee Texas Utah Vermont Virginia Washington Wisconsin Wyoming Midwest Northeast Southeast "
    "Southwest Northwest Rockies Plains".split()
) | {
    "New Hampshire", "New Jersey", "New Mexico", "New York",
    "North Carolina", "North Dakota", "Rhode Island", "South Carolina",
    "South Dakota", "West Virginia", "Pacific Northwest", "Rocky Mountains",
}

COUNTRIES = [
    "Canada", "United States", "United Kingdom", "Mexico", "Europe", "Asia",
    "Africa", "Australia", "South America", "Central America", "China", "Japan",
    "India", "Russia", "New Zealand", "Brazil", "Chile", "Argentina", "Turkey",
    "Iran", "Korea", "South Africa", "Mediterranean",
]

# Fast tail-cut markers (everything from the earliest occurrence of any marker to end-of-string is site chrome)
PROSE_TAIL_MARKERS = [
    "Use our Design Tool",
    "This site is protected by reCAPTCHA",
    "This site is protected by re-CAPTCHA",
    "Create a membership account to save your garden designs",
    "Becoming a contributing member of Gardenia",
    "If you provide us with your name, email address",
    "$25 annual membership fee",
]

# Fast inline regex patterns (anchored on literal prefixes so Python's regex engine skips non-matching text in O(N))
PROSE_STRIP_BLOCKS = [
    re.compile(r"How many [^?.]{2,120} do I need for my garden\?.*", re.I | re.S),
    re.compile(r"IN THIS ARTICLE\s*(?:show\s*)?(?:[^.]{0,220}?(?:Complete Guide|How to Propagate[^.]{0,90}))?", re.I),
    re.compile(r"Got questions about[^?!.]{0,120}[?!.]\s*We have the answers!?", re.I),
    re.compile(r"Buy\s*[A-Z][a-z]+(?:\s+[a-z×'-]+){0,4}\s*\([^)]{1,80}\)"),
    re.compile(r"\bAdd to (?:Any )?Collection\b", re.I),
    re.compile(r"\bMy Collection\b", re.I),
    re.compile(r"\bBuy Plants\b", re.I),
    re.compile(r"\bCompare All\s+[A-Z][a-z]+(?:\s+[a-z]+)?\b"),
    re.compile(r"\bRead more\b\s*(?:\bRead less\b)?", re.I),
    re.compile(r"\bRead less\b", re.I),
    re.compile(r"What'?s My Zone\?", re.I),
    re.compile(r"Discover more plants that attract [^.]+\.", re.I),
    re.compile(r"Grow [A-Z][^,]{1,60},\s*Save Monarch Butterflies:\s*A Step-by-Step Guide"),
    re.compile(r"Milkweed:\s*Is it Right for Your Garden\?\s*Pros and Cons Explained"),
    re.compile(r"https?://[^\s)]*(?:gardenia\.net|calscape\.org)[^\s)]*", re.I),
]

RE_CULT_FULL = re.compile(r"['‘’](.+)['‘’]")
RE_SSP = re.compile(r"\b(subsp\.|ssp\.|var\.|f\.|forma)\s+([a-z][a-z-]*)", re.I)
CM_RANGE_RE = re.compile(r"\(([\d.]+)\s*(cm|m)\s*(?:-\s*([\d.]+)\s*(cm|m))?\)", re.I)

# =============================================================================
# 2. ZERO-DEPENDENCY RUN-TOGETHER WORD SEPARATOR (FOR CLEAN LOCAL ARCHIVE)
# =============================================================================

CORE_ENGLISH_WORDS = (
    "a an the and or but nor for yet so as at by from in into of on onto off out over per to under "
    "up upon with without within about above across after against along among around before behind "
    "below beneath beside between beyond during except near through throughout toward towards "
    "is am are was were be been being have has had having do does did doing can could may might must "
    "shall should will would this that these those it its they them their theirs we us our ours you "
    "your yours he him his she her hers who whom whose which what where when why how all any both "
    "each few many more most much neither no none one other others several some such own same than "
    "too very just also only even still well often usually typically generally naturally easily "
    "readily quickly slowly widely highly deeply richly lightly densely heavily fully partially "
    "unlike like due because since while although though if unless until whether "
    "plant plants planting planted flower flowers flowering bloom blooms blooming blossom blossoms "
    "leaf leaves foliage stem stems root roots rhizome rhizomes tuber tubers bulb bulbs corm corms "
    "seed seeds seeding seedling seedlings pod pods fruit fruits berry berries nut nuts cone cones "
    "bark trunk branch branches twig twigs crown canopy habit mound clump colony colonies rosette "
    "soil soils clay loam sand sandy rocky gravel chalk peat humus compost mulch organic fertile "
    "drainage drained moist dry wet damp boggy marshy alkaline acid acidic neutral "
    "sun sunny shade shady partial dappled bright direct indirect light exposure shelter sheltered "
    "water watering drought flood salt wind frost freeze snow cold heat hot warm cool mild humid "
    "spring summer fall autumn winter season seasonal early mid late year years annual biennial "
    "perennial evergreen deciduous herbaceous woody shrub shrubs tree trees vine vines climber "
    "climbers grass grasses sedge fern ferns groundcover border borders bed beds container containers "
    "pot pots patio rock meadow meadows prairie prairies woodland woodlands forest forests wetland "
    "wetlands coastal alpine desert garden gardens gardening landscape landscapes native naturalized "
    "wildlife pollinator pollinators bee bees butterfly butterflies monarch monarchs moth moths "
    "caterpillar caterpillars larva larvae larval host nectar pollen hummingbird hummingbirds bird "
    "birds insect insects beneficial predator predators ladybug ladybugs lacewing lacewings aphid "
    "aphids pest pests disease diseases resistant tolerant attract attracts attracting support "
    "supports supporting feed feeds feeding feast feasts visit visits visitor visitors habitat "
    "deer rabbit rabbits squirrel squirrels toxic toxicity poison poisonous sap milky irritant skin "
    "eye eyes human humans cat cats dog dogs horse horses pet pets livestock safe edible culinary "
    "herb herbs aromatic fragrant fragrance scent scented sweet spicy bitter pungent medicinal "
    "color colour pink purple lavender blue violet white cream yellow gold golden orange red scarlet "
    "crimson burgundy magenta green silver grey gray bronze copper brown black dark pale deep bright "
    "star shaped domed cluster clusters umbel spike panicle raceme trumpet bell tubular double single "
    "petal petals sepal sepals stamen stamens anther anthers vein veins glossy matte fuzzy hairy "
    "smooth toothed lobed opposite alternate basal upright arching spreading trailing weeping dwarf "
    "compact tall short wide narrow broad thick thin slender sturdy vigorous aggressive invasive "
    "hardy hardiness zone zones north south east west central america american canada canadian "
    "europe european asia asian africa african australia australian mediterranean pacific atlantic "
    "grow grows growing grown care maintenance prune pruning deadhead deadheading cut back divide "
    "division cutting cuttings propagate propagation stratify stratification germinate germination "
    "sow sowing transplant establish established mature maturity life lifespan long lived "
    "belong belongs family genus species variety varieties cultivar cultivars hybrid hybrids "
    "oleander hoya plumeria milkweed yarrow sage aster iris rose lily tulip dahlia fern pine oak "
    "maple cedar fir spruce willow alder birch cherry apple plum pear peach tomato pepper basil "
    "known called common commonly include includes including known provide provides providing offer "
    "offers offering make makes making create creates creating add adds adding help helps helping "
    "keep keeps keeping control controls controlling prevent prevents preventing remove removes "
    "removing leave leaves leaving left alone check population populations ecosystem ecosystems "
    "value role critical essential primary source food fiber fibers cordage textile textiles pillow "
    "pillows blanket blankets jacket stuffing harvest harvested use uses used using good best ideal "
    "great excellent wonderful stunning striking attractive showy delicate charming vibrant healthy "
    "robust hardy resilient versatile adaptable easy low average moderate high"
).split()

# Known single-letter split glitches seen in scraped prose
SPLIT_GLITCH_RE = [
    (re.compile(r"\bl acewings\b"), "lacewings"),
    (re.compile(r"\bl adybugs\b"), "ladybugs"),
    (re.compile(r"\bc aterpillars\b"), "caterpillars"),
    (re.compile(r"\bb utterflies\b"), "butterflies"),
    (re.compile(r"\ba phids\b"), "aphids"),
]

# Abbreviations & casing patterns never to camelCase-split
CAMEL_SKIP = {"pH", "mL", "dL", "kPa", "eFlora", "iNaturalist", "Mc", "Mac", "De", "La", "Le", "Di"}
VALID_TWO_LETTER = {"to", "in", "on", "of", "as", "at", "by", "or", "is", "it", "an", "be", "do", "go", "if", "no", "so", "up", "we", "he", "me", "my", "us"}
COMPOUND_KEEP_SUFFIXES = (
    "weed", "wort", "wood", "leaf", "root", "seed", "berry", "bloom", "bush", "grass",
    "fern", "moss", "sage", "mint", "rose", "lily", "vine", "bark", "stem", "flower",
    "plant", "tree", "bird", "wing", "bell", "cup", "star", "head", "foot", "tail",
    "side", "land", "water", "light", "green", "grow", "growing", "proof", "free", "like",
)

_RE_COMMA_SP = re.compile(r",(?=[A-Za-z])")
_RE_SEMI_SP = re.compile(r";(?=[A-Za-z])")
_RE_COLON_SP = re.compile(r":(?=[A-Za-z])")
_RE_DOT_SP = re.compile(r"(?<=[a-z])\.(?=[A-Z])")
_RE_Q_SP = re.compile(r"(?<=[a-z])\?(?=[A-Z])")
_RE_QUOTED = re.compile(r"('[^']{1,40}')")
_RE_HAS_CAMEL = re.compile(r"[a-z][A-Z][a-z]")
_RE_CAMEL_WORD = re.compile(r"\b[A-Za-z]{3,42}\b")
_RE_CAMEL_BOUND = re.compile(r"(?<=[a-z])(?=[A-Z][a-z])")
_RE_LONG_WORD = re.compile(r"\b[A-Za-z]{7,42}\b")
_RE_MULTI_WS = re.compile(r"\s+")
_RE_BEFORE_PUNCT = re.compile(r"\s+([,.;:!?])")


class WordDeGluer:
    """Fast, zero-dependency frequency-guided Viterbi word splitter for scraped English prose."""

    def __init__(self, clean_texts, scraped_texts, protected_words):
        clean_counts = collections.Counter()
        scraped_counts = collections.Counter()
        # Seed core English + botanical vocabulary strongly
        for w in CORE_ENGLISH_WORDS:
            clean_counts[w.lower()] += 800

        word_re = re.compile(r"\b[a-z]{2,18}\b")
        for txt in clean_texts:
            if not txt:
                continue
            for w in word_re.findall(txt.lower()):
                clean_counts[w] += 1
        for txt in scraped_texts:
            if not txt:
                continue
            for w in word_re.findall(txt.lower()):
                scraped_counts[w] += 1

        # Accept words from clean sources (count >= 1) OR very common words from scraped guides
        # (count >= 30) so low-frequency glued HTML-link artifacts (e.g. "butterfliesand",
        # "todeerdue", "plantsbelong", "asoleander") never pollute the valid lexicon!
        self.vocab = {}
        self.total = 0
        all_words = set(clean_counts.keys()) | set(scraped_counts.keys())
        for w in all_words:
            if len(w) == 1 and w not in ("a", "i"):
                continue
            cc = clean_counts.get(w, 0)
            sc = scraped_counts.get(w, 0)
            if cc >= 1 or sc >= 30:
                weight = cc * 4 + sc
                self.vocab[w] = weight
                self.total += weight
        self.vocab["a"] = max(self.vocab.get("a", 0), 80000)
        self.vocab["i"] = max(self.vocab.get("i", 0), 15000)
        self.total += 95000

        self.log_total = math.log(self.total)
        self.max_len = 16
        # Protected botanical/taxon words (never split Latin epithets, genera, families, cultivars)
        self.protected = {w.lower() for w in protected_words if w}
        # Memoize segmentation results across 16k rows for speed
        self._cache = {}

    def _word_cost(self, w):
        c = self.vocab.get(w)
        if c:
            return self.log_total - math.log(c)
        return None

    def segment_word(self, word):
        lw = word.lower()
        if len(lw) < 7 or lw in self.protected or lw in self.vocab:
            return word
        if lw in self._cache:
            parts = self._cache[lw]
            return self._reapply_case(word, parts) if parts else word

        n = len(lw)
        inf = 1e18
        dp = [(inf, -1, 0)] * (n + 1)
        dp[0] = (0.0, -1, 0)

        for i in range(1, n + 1):
            start_j = max(0, i - self.max_len)
            for j in range(start_j, i):
                if dp[j][0] >= inf:
                    continue
                piece = lw[j:i]
                # Disallow 1-letter pieces except leading 'a' before a >=4-letter word (e.g. "alarval")
                if len(piece) == 1:
                    if not (piece == "a" and j == 0 and n >= 6):
                        continue
                # Disallow 2-letter splits unless explicit English 2-letter word (never "sw", "cm", "bc")
                if len(piece) == 2 and piece not in VALID_TWO_LETTER:
                    continue
                wc = self._word_cost(piece)
                if wc is None:
                    continue
                split_pen = 1.65 if dp[j][2] > 0 else 0.0
                cand = dp[j][0] + wc + split_pen
                if cand < dp[i][0]:
                    dp[i] = (cand, j, dp[j][2] + 1)

        if dp[n][0] >= inf or dp[n][2] < 2:
            self._cache[lw] = None
            return word

        pieces = []
        idx = n
        while idx > 0:
            prev = dp[idx][1]
            pieces.append(lw[prev:idx])
            idx = prev
        pieces.reverse()

        if len(pieces) > 6 or (sum(len(p) for p in pieces) / len(pieces)) < 2.6:
            self._cache[lw] = None
            return word
        if not any(len(p) >= 3 and self.vocab.get(p, 0) >= 80 for p in pieces):
            self._cache[lw] = None
            return word
        if len(pieces) == 2 and pieces[1] in ("s", "es", "ed", "er", "est", "ing", "ly", "al", "ic", "ion", "ment", "ness", "ous", "ive", "able", "ible", "ful", "less"):
            self._cache[lw] = None
            return word
        if len(pieces) == 2 and pieces[1] in COMPOUND_KEEP_SUFFIXES and pieces[0] not in VALID_TWO_LETTER and pieces[0] not in ("the", "and", "for", "are", "with", "from", "like", "due"):
            self._cache[lw] = None
            return word

        self._cache[lw] = pieces
        return self._reapply_case(word, pieces)

    @staticmethod
    def _reapply_case(orig, pieces):
        joined = " ".join(pieces)
        if orig.isupper():
            return joined.upper()
        if orig[0].isupper():
            return joined[0].upper() + joined[1:]
        return joined

    def clean_prose(self, text):
        if not text or not isinstance(text, str):
            return ""
        s = text
        # Fast O(N) tail truncation on boilerplate markers (no regex backtracking)
        cut = len(s)
        for marker in PROSE_TAIL_MARKERS:
            pos = s.find(marker)
            if pos != -1 and pos < cut:
                cut = pos
        if cut < len(s):
            s = s[:cut]
        for pat in PROSE_STRIP_BLOCKS:
            s = pat.sub(" ", s)
        # Drop any remaining sentences mentioning Gardenia (the site) or Calscape
        if re.search(r"gardenia|calscape|\$25|captcha|privacy policy|terms of service|design tool", s, re.I):
            sents = re.split(r"(?<=[.!?])\s+", s)
            s = " ".join(
                sent for sent in sents
                if not re.search(r"gardenia\.net|member of gardenia|calscape|\$25\b|re-?captcha|privacy policy|terms of service|design tool", sent, re.I)
            )

        # Pre-compiled fast patterns
        s = _RE_COMMA_SP.sub(", ", s)
        s = _RE_SEMI_SP.sub("; ", s)
        s = _RE_COLON_SP.sub(": ", s)
        s = _RE_DOT_SP.sub(". ", s)
        s = _RE_Q_SP.sub("? ", s)

        vocab = self.vocab
        protected = self.protected
        seg_word = self.segment_word

        def split_camel_word(m):
            tok = m.group(0)
            if tok in CAMEL_SKIP or tok.lower() in protected:
                return tok
            if tok.startswith(("Mc", "Mac")) and len(tok) > 4:
                return tok
            return _RE_CAMEL_BOUND.sub(" ", tok)

        def maybe_seg(m):
            w = m.group(0)
            lw = w.lower()
            if lw in vocab or lw in protected:
                return w
            return seg_word(w)

        # Preserve quoted cultivar names untouched while fixing surrounding prose
        parts = _RE_QUOTED.split(s)
        for idx in range(0, len(parts), 2):
            seg = parts[idx]
            if _RE_HAS_CAMEL.search(seg):
                seg = _RE_CAMEL_WORD.sub(split_camel_word, seg)
            for g_re, g_rep in SPLIT_GLITCH_RE:
                seg = g_re.sub(g_rep, seg)
            seg = _RE_LONG_WORD.sub(maybe_seg, seg)
            parts[idx] = seg
        s = "".join(parts)

        # Final whitespace & punctuation tidy
        s = _RE_MULTI_WS.sub(" ", s).strip()
        s = _RE_BEFORE_PUNCT.sub(r"\1", s)
        return s


# =============================================================================
# 3. STRUCTURED FIELD PARSING & VALIDATION HELPERS
# =============================================================================

def _set(rec, key, val):
    if val:
        rec[key] = val
    else:
        rec.pop(key, None)


def _canon(n):
    return re.sub(r"\s+", " ", re.sub(r"\s+x\s+", " × ", str(n).strip())).lower()


def tidy_str(x):
    if x is None or (isinstance(x, float) and math.isnan(x)):
        return ""
    s = re.sub(r"\s+", " ", str(x)).strip()
    s = re.sub(r",(?=[A-Za-z])", ", ", s)
    s = re.sub(r"\s+([,.;:])", r"\1", s)
    return s


def is_boiler(x):
    return bool(BOILER_RE.search(str(x)))


def parse_requirements(txt):
    if not txt or not isinstance(txt, str):
        return {}
    txt = txt.replace("What's My Zone?", "")
    matches = list(REQ_RE.finditer(txt))
    out = {}
    for i, m in enumerate(matches):
        k = m.group(1)
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(txt)
        v = re.sub(r"\s+", " ", txt[start:end]).strip(" ,;:-")
        v = re.sub(r"\s*,\s*", ", ", v)
        if v and k not in out:
            out[k] = v
    return out


def clean_plant_types(raw):
    if not raw or (isinstance(raw, float) and math.isnan(raw)):
        return None
    parts = [p.strip() for p in re.split(r"[;,]", str(raw)) if p.strip()]
    out = []
    for p in parts:
        pl = p.lower()
        if pl in PLANT_TYPE_MAP:
            mapped = PLANT_TYPE_MAP[pl]
            if mapped not in out:
                out.append(mapped)
        elif len(p) <= 24 and not re.search(r"[:–]|guide|care|uses|varieties|tips|challenges|article", pl):
            if p not in out:
                out.append(p)
    return "; ".join(out) if out else None


def clean_maint(raw):
    if not raw or (isinstance(raw, float) and math.isnan(raw)):
        return None
    parts = [p.strip() for p in re.split(r"[;,]", str(raw)) if p.strip()]
    if parts and all(x.lower() in MAINT_VALID for x in parts):
        return ", ".join(dict.fromkeys(parts))
    return None


def valid_size(x):
    if not x or (isinstance(x, float) and math.isnan(x)):
        return False
    s = str(x).strip()
    if not (0 < len(s) <= 45) or not re.search(r"\d", s) or is_boiler(s):
        return False
    stripped = re.sub(r"(?i)inches|inch|meters|meter|feet|foot|tall|wide|high|spread|approx|about|up to", "", s)
    return not bool(re.search(r"[A-Za-z]{7,}", stripped))


def split_preserving_numbers(raw):
    """Split on ';' or ',' while preserving thousands commas like '2,000 ft'."""
    if not raw or (isinstance(raw, float) and math.isnan(raw)):
        return []
    # Protect digit,digit (e.g. 2,000) with placeholder
    safe = re.sub(r"(?<=\d),(?=\d{3}\b)", "\x00", str(raw))
    toks = [tidy_str(t.replace("\x00", ",")) for t in re.split(r"[;,]", safe) if t.strip()]
    return [t for t in toks if t]


def clean_list(x, maxtok=14, maxlen=45, preserve_numbers=True):
    """Validate tag-style list values; drop whole field if it looks like shifted prose."""
    if not x or (isinstance(x, float) and math.isnan(x)):
        return None
    toks = split_preserving_numbers(x) if preserve_numbers else [tidy_str(t) for t in re.split(r"[;,]", str(x)) if t.strip()]
    if not toks or any(len(t) > maxlen * 2 for t in toks) or len(toks) > maxtok + 6:
        return None
    out = []
    seen = set()
    for t in toks:
        if len(t) <= maxlen and not is_boiler(t) and not SITE_NAME_RE.search(t):
            tl = t.lower()
            if tl not in seen:
                seen.add(tl)
                out.append(t)
    return "; ".join(out[:maxtok]) if out else None


def filter_tokens(x, ok):
    if not x or (isinstance(x, float) and math.isnan(x)):
        return None
    toks = split_preserving_numbers(x)
    keep = [t for t in toks if ok(t) and not is_boiler(t)]
    return "; ".join(dict.fromkeys(keep)) if keep else None


def clean_toxicity_segment(val):
    """Validate a single toxicity value (strip FAQ button chrome like 'Are Pothos ? Are Pothos Toxic to Dogs?')."""
    s = tidy_str(val)
    if not s or "?" in s or re.search(r"\bAre\s+[A-Z]", s) or is_boiler(s) or len(s) > 48:
        return ""
    sl = s.lower()
    if sl in TOX_VALID_TOKENS or re.search(r"toxic|severity|irritant|poison|safe|mild|moderate|severe|low|medium|high", sl):
        return s
    return ""


def clean_toxicity_combined(raw):
    if not raw or (isinstance(raw, float) and math.isnan(raw)):
        return None
    out = []
    for part in str(raw).split("|"):
        part = part.strip()
        if not part:
            continue
        if ":" in part:
            label, val = part.split(":", 1)
            cv = clean_toxicity_segment(val)
            if cv:
                out.append(f"{label.strip()}: {cv}")
        else:
            cv = clean_toxicity_segment(part)
            if cv:
                out.append(cv)
    return " | ".join(out) if out else None


def clean_propagation(raw):
    if not raw or (isinstance(raw, float) and math.isnan(raw)):
        return None
    s = str(raw)
    s = re.sub(r"\bRead more\b\s*(?:\bRead less\b)?", "", s, flags=re.I)
    s = re.sub(r"\bRead less\b", "", s, flags=re.I)
    parts = [p for p in re.split(r"(?<=[.!?])\s+|\n+", s) if p.strip() and not is_boiler(p) and not SITE_NAME_RE.search(p)]
    v = tidy_str(" ".join(parts))[:600]
    return v if v else None


def clean_hardiness(raw):
    if not raw or (isinstance(raw, float) and math.isnan(raw)):
        return None
    s = tidy_str(str(raw).replace("What's My Zone?", ""))
    if not s or len(s) > 28 or is_boiler(s):
        return None
    if re.match(r"^\d+[ab]?(?:\s*[-–]\s*\d+[ab]?)?$", s, re.I):
        return s
    return None


def season_to_bloom_months(season_str):
    if not season_str or (isinstance(season_str, float) and math.isnan(season_str)):
        return None
    s = str(season_str).lower()
    if s.startswith("season(s) when"):
        return None
    months = []

    def add(*ms):
        for m in ms:
            if m not in months:
                months.append(m)

    if "spring" in s:
        sp_part = s.split("summer")[0]
        if "early" in sp_part:
            add("Mar", "Apr")
        if "mid" in sp_part:
            add("Apr", "May")
        if "late" in sp_part:
            add("May")
        if not any(x in sp_part for x in ("early", "mid", "late")):
            add("Apr", "May")
    if "summer" in s:
        add("Jun", "Jul", "Aug")
    if "fall" in s or "autumn" in s:
        add("Sep", "Oct")
    if "winter" in s:
        add("Nov", "Dec", "Jan", "Feb")
    return "; ".join(months) if months else None


def parse_cm_range(raw):
    if not raw:
        return None, None
    m = CM_RANGE_RE.search(str(raw))
    if not m:
        return None, None
    v1 = float(m.group(1)) * (100.0 if m.group(2).lower() == "m" else 1.0)
    if m.group(3):
        v2 = float(m.group(3)) * (100.0 if m.group(4).lower() == "m" else 1.0)
    else:
        v2 = v1
    return round(min(v1, v2)), round(max(v1, v2))


def region_summary(x):
    if not x or (isinstance(x, float) and math.isnan(x)):
        return None
    toks = [tidy_str(t) for t in str(x).split(",") if t.strip()]
    found = [t for t in toks if t in COUNTRIES]
    if any(t in US_WORDS for t in toks) and "United States" not in found:
        found.append("United States")
    if not found:
        found = [t for t in toks[:4] if len(t) <= 32 and not is_boiler(t)]
    return ", ".join(dict.fromkeys(found)) if found else None


def classify_taxon(latin_name):
    name = str(latin_name).strip()
    mc = RE_CULT_FULL.search(name)
    ms = RE_SSP.search(name)
    base = re.sub(r"\s*['‘’].+['‘’].*$", "", name).strip()
    base = re.sub(r"\s+\b(subsp\.|ssp\.|var\.|f\.|forma)\s+.*$", "", base, flags=re.I).strip()
    base = re.sub(r"\s+x\s+", " × ", base)
    base = re.sub(r"\s+", " ", base).strip()
    if mc:
        return "cultivar", base, "'" + mc.group(1).strip() + "'"
    if ms:
        return "subspecies", base, f"{ms.group(1).lower()} {ms.group(2).lower()}"
    return "species", base, None


def join_words(items):
    items = [i for i in items if i]
    if not items:
        return ""
    if len(items) == 1:
        return items[0]
    return ", ".join(items[:-1]) + " and " + items[-1]


def make_summary(rec):
    """Short original factual summary built solely from the plant's verified structured traits."""
    com = (rec.get("Common_Name_Primary") or "").strip()
    lat = rec["Latin_Name"]
    kind = rec["_kind"]
    typ = (rec.get("Plant_Type_Tags") or "").split(";")[0].strip().lower()
    head = com or lat
    if kind == "cultivar":
        s1 = f"{head} {rec['_vname']} is a cultivar of {rec['_base']}"
    elif kind == "subspecies":
        s1 = f"{head} ({rec['_vname']}) is a botanical form of {rec['_base']}"
    else:
        s1 = f"{com} ({lat})" if com and com.lower() != lat.lower() else lat

    if kind == "species":
        s1 += f" is {'an' if typ[:1] in 'aeiou' else 'a'} {typ}" if typ else " is a plant"
    elif typ:
        s1 += f" ({typ})"

    region = rec.get("Supplemental_Native_Region")
    if region and kind == "species":
        s1 += f" recorded as native in {region}"
    sents = [s1 + "."]

    h, sp = rec.get("Height_Display"), rec.get("Supplemental_Spread")
    if h and sp and sp != h:
        sents.append(f"It typically grows {h} tall and {sp} wide.")
    elif h:
        sents.append(f"It typically grows {h} tall.")

    cond = []
    light = [t.strip().lower() for t in re.split(r"[;,]", rec.get("Light_Tags") or "") if t.strip()]
    if light:
        cond.append(join_words(light))
    mo = [t.strip().lower() for t in re.split(r"[;,]", rec.get("Moisture_Tags") or "") if t.strip()]
    if mo:
        cond.append(f"{join_words(mo)} water needs")
    soil = [t.strip().lower() for t in re.split(r"[;,]", rec.get("Soil_Texture_Tags") or "") if t.strip()]
    if soil:
        cond.append(f"{join_words(soil)} soils")
    if cond:
        sents.append("It prefers " + join_words(cond) + ".")

    z = rec.get("Canadian_Hardiness_Zone")
    if z:
        sents.append(f"It is hardy in zones {z}.")
    if rec.get("Season_of_Interest"):
        sents.append(f"Seasonal interest: {rec['Season_of_Interest'].lower()}.")
    att = [t.strip().lower() for t in re.split(r"[;,]", rec.get("Pollinators") or "") if t.strip()]
    if att:
        sents.append(f"It attracts {join_words(att)}.")
    tol = [t.strip().lower() for t in re.split(r"[;,]", rec.get("Supplemental_Tolerances") or "") if t.strip()]
    if tol:
        sents.append(f"It tolerates {join_words(tol[:6])}.")
    if rec.get("Maintenance_Level"):
        sents.append(f"Maintenance needs are {rec['Maintenance_Level'].lower()}.")
    if len(sents) == 1 and not typ and not region:
        return ""
    return " ".join(sents)


# =============================================================================
# 4. STAGE 1 — CLEAN RAW IMPORT CSV INTO CLEAN LOCAL ARCHIVE
# =============================================================================

def clean_raw_csv(raw_csv_path, master_csv_path, out_clean_csv, out_merged_csv, out_merged_json):
    print(f"\n[Stage 1] Loading raw import CSV: {raw_csv_path}")
    df_raw = pd.read_csv(raw_csv_path, low_memory=False)
    df_master = pd.read_csv(master_csv_path, low_memory=False)
    print(f"  Raw rows: {len(df_raw):,} | Master rows: {len(df_master):,}")

    # Build zero-dependency WordDeGluer from clean corpus tokens + protected botanical names
    print("  Building botanical + English lexicon for word-boundary separation...")
    protected = set()
    for col in ("Botanical_Name", "Family", "Genus", "Cultivar", "Subspecies/Variety"):
        if col in df_raw.columns:
            for val in df_raw[col].dropna().astype(str):
                protected.update(re.findall(r"[A-Za-z]+", val))
    for col in ("Latin_Name", "Family", "Common_Name_Primary"):
        if col in df_master.columns:
            for val in df_master[col].dropna().astype(str):
                protected.update(re.findall(r"[A-Za-z]+", val))

    clean_texts = []
    for col in ("Summary_Public", "Description_Botanical", "Natural_Habitat_Narrative"):
        if col in df_master.columns:
            clean_texts.extend(df_master[col].dropna().astype(str).tolist())
    if "Plant_Description" in df_raw.columns:
        clean_texts.extend(df_raw["Plant_Description"].dropna().astype(str).tolist())
    scraped_texts = (
        df_raw["Full_Guide/Description"].dropna().astype(str).tolist()
        if "Full_Guide/Description" in df_raw.columns else []
    )

    degluer = WordDeGluer(clean_texts, scraped_texts, protected)
    print(f"  Lexicon ready: {len(degluer.vocab):,} clean words, {len(degluer.protected):,} protected taxon words")

    cleaned_rows = []
    sample_before_after = None

    for row in df_raw.to_dict("records"):
        r = {k: (None if (v is None or (isinstance(v, float) and math.isnan(v))) else v) for k, v in row.items()}
        req = parse_requirements(r.get("Requirements"))

        # Repair & validate short columns (preferring structured Requirements where clean)
        r["Plant_type"] = clean_plant_types(req.get("Plant Type") or r.get("Plant_type"))
        r["Hardiness"] = clean_hardiness(req.get("Hardiness") or r.get("Hardiness"))

        hz = tidy_str(req.get("Heat Zones") or str(r.get("Heat_Zones") or "").replace("What's My Zone?", ""))
        r["Heat_Zones"] = hz if re.match(r"^\d+(\s*-\s*\d+)?$", hz) else None

        cz = tidy_str(req.get("Climate Zones") or r.get("Climate_Zones") or "")
        r["Climate_Zones"] = cz if (cz and len(cz) <= 160 and not is_boiler(cz)) else None

        exp_raw = req.get("Exposure") or r.get("Exposure") or r.get("Sun")
        r["Exposure"] = filter_tokens(exp_raw, lambda t: len(t) <= 22 and bool(re.search(r"sun|shade", t, re.I)))
        r["Sun"] = r["Exposure"]

        wn_raw = req.get("Water Needs") or r.get("Water_needs")
        r["Water_needs"] = filter_tokens(wn_raw, lambda t: t.lower() in MOISTURE_VALID)

        r["Maintenance"] = clean_maint(req.get("Maintenance") or r.get("Maintenance") or r.get("Ease_of_care"))
        r["Ease_of_care"] = clean_maint(r.get("Ease_of_care"))

        soi = tidy_str(req.get("Season of Interest") or r.get("Season_of_Interest") or "")
        r["Season_of_Interest"] = soi if (soi and len(soi) <= 80 and not soi.lower().startswith("season(s)") and not is_boiler(soi) and soi.lower() != "by") else None
        r["Flowering_season"] = season_to_bloom_months(r["Season_of_Interest"] or r.get("Flowering_season"))

        h_raw = req.get("Height") or r.get("Height")
        r["Height"] = tidy_str(h_raw) if valid_size(h_raw) else None
        sp_raw = req.get("Spread") or r.get("Spread")
        r["Spread"] = tidy_str(sp_raw) if valid_size(sp_raw) else None
        spc_raw = req.get("Spacing") or r.get("Spacing")
        r["Spacing"] = tidy_str(spc_raw) if valid_size(spc_raw) else None
        sz_raw = r.get("Size")
        r["Size"] = tidy_str(sz_raw) if valid_size(sz_raw) else None

        r["Soil_Type"] = clean_list(req.get("Soil Type") or r.get("Soil_Type"), maxtok=10, maxlen=30)
        ph_raw = req.get("Soil pH") or r.get("Soil_pH")
        r["Soil_pH"] = filter_tokens(
            ph_raw,
            lambda t: t.lower() in PH_VALID or bool(re.match(r"^\d+(\.\d+)?(\s*-\s*\d+(\.\d+)?)?$", t)),
        )
        r["Soil_Drainage"] = clean_list(req.get("Soil Drainage") or r.get("Soil_Drainage"), maxtok=10, maxlen=40)
        r["Characteristics"] = clean_list(req.get("Characteristics") or r.get("Characteristics"), maxtok=14, maxlen=40)
        r["Tolerances"] = clean_list(req.get("Tolerances") or r.get("Tolerances"), maxtok=14, maxlen=40)
        r["Attracts"] = clean_list(req.get("Attracts") or r.get("Attracts"), maxtok=14, maxlen=40)
        r["Wildlife_Supported"] = clean_list(r.get("Wildlife_Supported"), maxtok=14, maxlen=45)
        r["Site_type"] = clean_list(r.get("Site_type"), maxtok=10, maxlen=50, preserve_numbers=True)
        r["Plant_communities"] = clean_list(r.get("Plant_communities"), maxtok=10, maxlen=50, preserve_numbers=True)
        r["Simplified_plant_communities"] = clean_list(r.get("Simplified_plant_communities"), maxtok=8, maxlen=45, preserve_numbers=True)
        r["Propagation_Info"] = clean_propagation(r.get("Propagation_Info"))

        # Clean Native_Plants region
        np_raw = req.get("Native Plants") or (r.get("Native_Plants") if str(r.get("Native_Plants") or "").strip().lower() != "by" else None)
        r["Native_Plants"] = region_summary(np_raw)

        # Clean toxicity columns individually (strip FAQ question chrome)
        for tc in ("Toxic_to_Humans", "Toxic_to_Cats", "Toxic_to_Dogs", "Toxic_to_Horses"):
            req_k = tc.replace("_", " ")
            raw_tv = req.get(req_k) or r.get(tc)
            r[tc] = clean_toxicity_segment(raw_tv) or None

        # Clean Genus strictly from Botanical_Name first word (fixes 28 shifted Genus rows!)
        bname = tidy_str(r.get("Botanical_Name") or "")
        r["Botanical_Name"] = bname or None
        r["Genus"] = re.split(r"[\s×]+", bname)[0] if bname else None
        if req.get("Plant Family") and not r.get("Family"):
            r["Family"] = tidy_str(req["Plant Family"])

        # Alternative names
        alt_raw = r.get("Alternative_names") or req.get("Common names")
        if alt_raw:
            alts = [tidy_str(t) for t in re.split(r"[;,]", str(alt_raw)) if t.strip() and len(t.strip()) <= 42 and not is_boiler(t)]
            r["Alternative_names"] = "; ".join(list(dict.fromkeys(alts))[:6]) or None
        else:
            r["Alternative_names"] = None

        # Clean prose fields (de-glued & boilerplate-free for clean local archive!)
        raw_desc = r.get("Full_Guide/Description")
        clean_desc = degluer.clean_prose(raw_desc) if raw_desc else None
        r["Full_Guide/Description"] = clean_desc or None
        raw_pdesc = r.get("Plant_Description")
        r["Plant_Description"] = degluer.clean_prose(raw_pdesc) if raw_pdesc else None

        if bname == "Asclepias syriaca" and raw_desc and clean_desc:
            sample_before_after = (raw_desc[:320], clean_desc[:360])

        # Preserve Requirements structured text ONLY after stripping What's My Zone / boiler
        if req:
            # Keep clean normalized Requirements string for downstream structured recovery
            clean_req = {k: v for k, v in req.items() if not is_boiler(v) and not SITE_NAME_RE.search(v)}
            r["Requirements"] = " | ".join(f"{k}: {v}" for k, v in clean_req.items()) if clean_req else None
        else:
            r["Requirements"] = None

        # Keep parsed Garden Uses / Garden Styles as explicit clean columns too
        r["Garden_Uses"] = clean_list(req.get("Garden Uses"), maxtok=14, maxlen=45)
        r["Garden_Styles"] = clean_list(req.get("Garden Styles"), maxtok=14, maxlen=45)

        # Final sweep across every non-protected string field for any stray boilerplate
        for fk in list(r.keys()):
            fv = r[fk]
            if isinstance(fv, str):
                fv = tidy_str(fv)
                if not fv:
                    r[fk] = None
                elif fk not in PROTECT_TAXON_FIELDS and (is_boiler(fv) or (fk not in ("Full_Guide/Description", "Plant_Description") and SITE_NAME_RE.search(fv))):
                    r[fk] = None
                else:
                    r[fk] = fv

        cleaned_rows.append(r)

    df_clean = pd.DataFrame(cleaned_rows)
    df_clean.to_csv(out_clean_csv, index=False, encoding="utf-8")
    print(f"  Wrote clean local CSV: {out_clean_csv} ({len(df_clean):,} rows)")
    if sample_before_after:
        print("\n  --- Word-separator preview (Asclepias syriaca) ---")
        print("  BEFORE:", sample_before_after[0])
        print("  AFTER :", sample_before_after[1])

    # Stage 1B: Build clean merged archive CSV + JSON (preserving master Origin_BC accurately!)
    print("\n[Stage 1B] Merging clean import into master schema (preserving Origin_BC)...")
    df_m = df_clean.copy()
    tox_cols = ["Toxic_to_Humans", "Toxic_to_Cats", "Toxic_to_Dogs", "Toxic_to_Horses"]

    def combine_tox(row):
        parts = [f"{c.replace('Toxic_to_', '')}: {row[c]}" for c in tox_cols if pd.notna(row[c]) and str(row[c]).strip()]
        return " | ".join(parts) if parts else np.nan

    df_m["Pet_Child_Livestock_Safety"] = df_m.apply(combine_tox, axis=1)

    col_map = {
        "Botanical_Name": "Latin_Name",
        "Common_Name": "Common_Name_Primary",
        "Alternative_names": "Common_Names_Alt",
        "Plant_Description": "Summary_Public",
        "Full_Guide/Description": "Description_Botanical",
        "Plant_type": "Plant_Type_Tags",
        "Sun": "Light_Tags",
        "Water_needs": "Moisture_Tags",
        "Soil_Type": "Soil_Texture_Tags",
        "Soil_pH": "pH_Range",
        "Flower_color": "Flower_Colour_Tags",
        "Flowering_season": "Bloom_Months",
        "Maintenance": "Maintenance_Level",
        "Propagation_Info": "Propagation_Methods_Cultivars",
        "Height": "Height_Display",
        "Hardiness": "Canadian_Hardiness_Zone",
        "Native_Plants": "Supplemental_Native_Region",
        "Garden_Uses": "Garden_Use_Tags",
        "Season_of_Interest": "Season_of_Interest",
    }
    df_m = df_m.rename(columns=col_map)

    orig_master_cols = list(df_master.columns)
    extra_raw_cols = [
        c for c in df_m.columns
        if c not in orig_master_cols and c != "Latin_Name" and not c.startswith("Supplemental_")
    ]
    df_m = df_m.rename(columns={c: f"Supplemental_{c}" for c in extra_raw_cols})
    supp_cols = [c for c in df_m.columns if c.startswith("Supplemental_")]

    df_master_clean = df_master.replace(["", " ", "N/A", "n/a", "Unknown"], np.nan)
    df_m_dedup = df_m.dropna(subset=["Latin_Name"]).drop_duplicates(subset="Latin_Name", keep="first").set_index("Latin_Name")

    aligned = df_m_dedup.reindex(df_master_clean["Latin_Name"])
    aligned.index = df_master_clean.index

    df_final = df_master_clean.copy()
    for col in [c for c in df_master_clean.columns if c != "Latin_Name" and c in aligned.columns]:
        df_final[col] = df_final[col].where(df_final[col].notna(), aligned[col])
    for col in supp_cols:
        df_final[col] = aligned[col]

    only_extra = df_m_dedup.loc[~df_m_dedup.index.isin(df_master_clean["Latin_Name"])].reset_index()
    # Explicitly tag non-master rows as Non-Native / Extended Catalog (never blank/ambiguous!)
    only_extra["Origin_BC"] = "Non-Native (Extended Catalog)"
    df_final = pd.concat([df_final, only_extra], ignore_index=True)

    final_order = [c for c in orig_master_cols + supp_cols if c in df_final.columns]
    df_final = df_final[final_order]

    df_final.to_csv(out_merged_csv, index=False, encoding="utf-8")
    df_final.to_json(out_merged_json, orient="records", force_ascii=False)
    print(f"  Wrote clean merged CSV : {out_merged_csv} ({len(df_final):,} rows)")
    print(f"  Wrote clean merged JSON: {out_merged_json}")
    return df_clean


# =============================================================================
# 5. STAGE 2 — REBUILD <repo>/data/extra/ FOR PLANTPROJECT.CA
# =============================================================================

def build_extra_catalog(clean_csv_path, master_csv_path, repo_dir):
    print(f"\n[Stage 2] Building lazy-load web catalog in {repo_dir}/data/extra/")
    out_dir = os.path.join(repo_dir, "data", "extra")
    os.makedirs(out_dir, exist_ok=True)
    for old in glob.glob(os.path.join(out_dir, "*.json")):
        os.remove(old)

    master_df = pd.read_csv(master_csv_path, usecols=["Latin_Name", "Origin_BC", "Present_Subtaxa_BC"], low_memory=False)
    master_names = set(master_df["Latin_Name"].dropna().str.strip())
    # CRITICAL FIX: Only species with Origin_BC == 'Native' count as true BC Native parents!
    true_native_df = master_df[master_df["Origin_BC"].fillna("").str.strip().str.lower() == "native"]
    true_native_lower = {_canon(n) for n in true_native_df["Latin_Name"].dropna()}
    master_subtaxa = {
        _canon(t)
        for v in master_df["Present_Subtaxa_BC"].dropna()
        for t in re.split(r"[;|]", str(v))
        if t.strip()
    }
    print(f"  Master total={len(master_names):,} | True BC Native={len(true_native_lower):,} | Master subtaxa={len(master_subtaxa):,}")

    df_clean = pd.read_csv(clean_csv_path, low_memory=False)
    df_clean = df_clean.dropna(subset=["Botanical_Name"]).drop_duplicates(subset="Botanical_Name", keep="first")

    stats = collections.Counter()
    cleaned_extra = []

    for _, row in df_clean.iterrows():
        lat = tidy_str(row.get("Botanical_Name") or "")
        if not lat or lat in master_names or _canon(lat) in master_subtaxa:
            stats["skipped_in_master"] += 1
            continue

        def g(col):
            v = row.get(col)
            if v is None or (isinstance(v, float) and math.isnan(v)):
                return None
            s = tidy_str(v)
            return s if s else None

        rec = {"Latin_Name": lat}
        _set(rec, "Common_Name_Primary", g("Common_Name"))
        _set(rec, "Common_Names_Alt", g("Alternative_names"))
        _set(rec, "Family", g("Family"))
        _set(rec, "Plant_Type_Tags", g("Plant_type"))
        _set(rec, "Light_Tags", g("Exposure") or g("Sun"))
        _set(rec, "Moisture_Tags", g("Water_needs"))
        _set(rec, "Soil_Texture_Tags", g("Soil_Type"))
        _set(rec, "pH_Range", g("Soil_pH"))
        _set(rec, "Flower_Colour_Tags", g("Flower_color"))
        _set(rec, "Bloom_Months", g("Flowering_season"))
        _set(rec, "Maintenance_Level", g("Maintenance"))
        _set(rec, "Propagation_Methods_Cultivars", g("Propagation_Info"))
        _set(rec, "Height_Display", g("Height"))
        _set(rec, "Canadian_Hardiness_Zone", g("Hardiness"))
        _set(rec, "Season_of_Interest", g("Season_of_Interest"))
        _set(rec, "Garden_Use_Tags", g("Garden_Uses"))
        _set(rec, "Supplemental_Garden_Styles", g("Garden_Styles"))
        _set(rec, "Supplemental_Heat_Zones", g("Heat_Zones"))
        _set(rec, "Supplemental_Climate_Zones", g("Climate_Zones"))
        _set(rec, "Supplemental_Sunset_zones", g("Sunset_zones"))
        _set(rec, "Supplemental_Dormancy", g("Dormancy"))
        _set(rec, "Supplemental_Ease_of_care", g("Ease_of_care"))
        _set(rec, "Supplemental_Size", g("Size"))
        _set(rec, "Supplemental_Spread", g("Spread"))
        _set(rec, "Supplemental_Spacing", g("Spacing"))
        _set(rec, "Supplemental_Soil_Drainage", g("Soil_Drainage"))
        _set(rec, "Supplemental_Native_Region", g("Native_Plants"))
        _set(rec, "Supplemental_Site_type", g("Site_type"))
        _set(rec, "Supplemental_Plant_communities", g("Plant_communities"))
        _set(rec, "Supplemental_Simplified_plant_communities", g("Simplified_plant_communities"))
        _set(rec, "Supplemental_Genus", re.split(r"[\s×]+", lat)[0] or None)

        # Combine cleaned toxicity fields
        tox_parts = []
        for label, col in (
            ("Humans", "Toxic_to_Humans"),
            ("Cats", "Toxic_to_Cats"),
            ("Dogs", "Toxic_to_Dogs"),
            ("Horses", "Toxic_to_Horses"),
        ):
            cv = clean_toxicity_segment(g(col) or "")
            if cv:
                tox_parts.append(f"{label}: {cv}")
        if tox_parts:
            rec["Pet_Child_Livestock_Safety"] = " | ".join(tox_parts)

        # Derive clean filterable traits from Tolerances, Attracts, Characteristics
        tol = g("Tolerances") or ""
        att = g("Attracts") or ""
        cha = g("Characteristics") or ""
        _set(rec, "Supplemental_Tolerances", tol)
        _set(rec, "Supplemental_Attracts", att)
        _set(rec, "Supplemental_Characteristics", cha)

        key_feats = []
        tol_l, att_l, cha_l = tol.lower(), att.lower(), cha.lower()
        if "deer" in tol_l:
            rec["Deer_Resistant"] = "Yes"
            key_feats.append("Deer Resistant")
        if "drought" in tol_l:
            rec["Drought_Tolerance"] = "High"
            key_feats.append("Drought Tolerant")
        if "salt" in tol_l:
            rec["Salinity_Coastal_Tolerance"] = "Salt Tolerant"
            key_feats.append("Salt Tolerant")
        if "erosion" in tol_l:
            rec["Erosion_Slope_Control"] = "Erosion Control"
            key_feats.append("Erosion Control")
        if "semi-evergreen" in cha_l:
            rec["Foliage_Persistence"] = "Semi-Evergreen"
            key_feats.append("Semi-Evergreen")
        elif "evergreen" in cha_l:
            rec["Foliage_Persistence"] = "Evergreen"
            key_feats.append("Evergreen")
        if "fragrant" in cha_l:
            rec["Scent_Profile"] = "Fragrant"
            key_feats.append("Fragrant")
        if "showy" in cha_l:
            key_feats.append("Showy")
        if att:
            rec["Pollinators"] = att
            if any(w in att_l for w in ("bee", "pollinator")):
                key_feats.append("Pollinator Friendly")
            if "butterfl" in att_l:
                key_feats.append("Butterfly Friendly")
            if "hummingbird" in att_l:
                key_feats.append("Hummingbird Friendly")
            if "bird" in att_l and "hummingbird" not in att_l:
                rec["Birds_Interactions"] = "Attracts Birds"
        if key_feats:
            rec["Key_Features_Tags"] = "; ".join(key_feats)

        # Numeric height/spread cm for filters & Bed Designer
        hmin, hmax = parse_cm_range(rec.get("Height_Display"))
        if hmin is not None:
            rec["Height_Min_cm"] = hmin
            rec["Height_Max_cm"] = hmax
        smin, smax = parse_cm_range(rec.get("Supplemental_Spread") or rec.get("Supplemental_Spacing"))
        if smin is not None:
            rec["Spread_Min_cm"] = smin
            rec["Spread_Max_cm"] = smax

        # Taxon classification & TRUE BC Native base check
        kind, base, vname = classify_taxon(lat)
        rec["_kind"] = kind
        rec["_base"] = base
        if vname:
            rec["_vname"] = vname
            if kind == "cultivar":
                rec["Cultivar"] = vname
            else:
                rec["Subspecies_Variety"] = vname
        rec["_nativeBase"] = 1 if _canon(base) in true_native_lower else 0

        # Final hygiene check on every non-protected string field
        for k in list(rec.keys()):
            if k.startswith("_") or not isinstance(rec[k], str):
                continue
            if k not in PROTECT_TAXON_FIELDS and (is_boiler(rec[k]) or SITE_NAME_RE.search(rec[k])):
                rec.pop(k)

        summary = make_summary(rec)
        if summary:
            rec["Summary_Public"] = summary

        stats["kind_" + kind] += 1
        if rec["_nativeBase"]:
            stats["nativeBase_" + kind] += 1
        cleaned_extra.append(rec)

    # Collision-free URL_Slug assignment
    def slugify(x):
        return re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", str(x).lower()))

    taken = set()
    for fn in ("plants_master.json", "plants_bc_native.json"):
        d = json.load(open(os.path.join(repo_dir, "data", fn), encoding="utf-8"))
        if isinstance(d, dict):
            cols = d["columns"]
            si = cols.index("URL_Slug") if "URL_Slug" in cols else cols.index("Latin_Name")
            taken |= {slugify(row[si]) for row in d["rows"]}
        else:
            taken |= {slugify(row.get("URL_Slug") or row.get("Latin_Name")) for row in d}

    for rec in sorted(cleaned_extra, key=lambda x: (0 if x["_kind"] == "species" else 1, len(x["Latin_Name"]))):
        base_slug = slugify(rec["Latin_Name"]) or "plant"
        slug, n = base_slug, 2
        while slug in taken:
            slug, n = f"{base_slug}-{n}", n + 1
        taken.add(slug)
        rec["URL_Slug"] = slug

    def shard_of(latin):
        c = (latin or "_")[0].upper()
        return c if re.match(r"[A-Z]", c) else "_"

    variant_counts = collections.defaultdict(lambda: [0, 0])
    for rec in cleaned_extra:
        if rec["_kind"] == "cultivar":
            variant_counts[rec["_base"].lower()][0] += 1
        elif rec["_kind"] == "subspecies":
            variant_counts[rec["_base"].lower()][1] += 1

    vc_path = os.path.join(out_dir, "variant_counts.json")
    json.dump(dict(sorted(variant_counts.items())), open(vc_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

    species_recs = [r for r in cleaned_extra if r["_kind"] == "species"]
    variant_recs = [r for r in cleaned_extra if r["_kind"] != "species"]

    sp_cols = [
        "URL_Slug", "Latin_Name", "Common_Name_Primary", "Plant_Type_Tags",
        "Light_Tags", "Moisture_Tags", "Height_Display", "Flower_Colour_Tags",
        "Bloom_Months", "Canadian_Hardiness_Zone", "Key_Features_Tags",
        "Height_Max_cm", "Spread_Max_cm", "_shard", "_vc", "_vs",
    ]
    sp_rows = []
    for r in species_recs:
        vc, vs = variant_counts.get(r["_base"].lower(), (0, 0))
        sp_rows.append([r.get(c) for c in sp_cols[:-3]] + [shard_of(r["Latin_Name"]), vc or None, vs or None])
    sp_idx_path = os.path.join(out_dir, "species_index.json")
    json.dump({"columns": sp_cols, "rows": sp_rows}, open(sp_idx_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

    var_cols = [
        "URL_Slug", "Latin_Name", "Common_Name_Primary", "_kind", "_base", "_vname",
        "_nativeBase", "Plant_Type_Tags", "Light_Tags", "Moisture_Tags",
        "Height_Display", "Flower_Colour_Tags", "Bloom_Months", "Canadian_Hardiness_Zone",
        "Key_Features_Tags", "Height_Max_cm", "Spread_Max_cm", "_shard",
    ]
    var_rows = [[r.get(c) for c in var_cols[:-1]] + [shard_of(r["Latin_Name"])] for r in variant_recs]
    var_idx_path = os.path.join(out_dir, "variants_index.json")
    json.dump({"columns": var_cols, "rows": var_rows}, open(var_idx_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

    internal_skip = {"Latin_Name", "URL_Slug", "_kind", "_base", "_vname", "_nativeBase", "_shard"}

    sp_shards = collections.defaultdict(dict)
    for r in species_recs:
        sh = shard_of(r["Latin_Name"])
        sp_shards[sh][r["URL_Slug"]] = {k: v for k, v in r.items() if k not in internal_skip and v is not None}

    sp_manifest = {}
    for sh, d in sorted(sp_shards.items()):
        fn = f"sp_{sh}.json"
        json.dump(d, open(os.path.join(out_dir, fn), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        sp_manifest[sh] = {"file": fn, "count": len(d)}

    var_groups = collections.defaultdict(lambda: collections.defaultdict(list))
    for r in variant_recs:
        sh = shard_of(r["Latin_Name"])
        clean_det = {k: v for k, v in r.items() if k not in internal_skip and v is not None}
        var_groups[sh][r["_base"]].append((r["URL_Slug"], clean_det))

    var_manifest = {}
    for sh, groups in sorted(var_groups.items()):
        packed = {"_p": {}, "d": {}}
        for base, items in groups.items():
            if len(items) < 2:
                slug, rec = items[0]
                packed["d"][slug] = rec
                continue
            field_vals = collections.defaultdict(collections.Counter)
            for _, rec in items:
                for fk, fv in rec.items():
                    if isinstance(fv, (str, int, float, bool)):
                        field_vals[fk][fv] += 1
            parent = {}
            for fk, cnt in field_vals.items():
                val, n = cnt.most_common(1)[0]
                if n >= max(2, len(items) * 0.5):
                    parent[fk] = val
            if parent:
                packed["_p"][base] = parent
                for slug, rec in items:
                    diff = {"_b": base}
                    for fk, fv in rec.items():
                        if fk not in parent or parent[fk] != fv:
                            diff[fk] = fv
                    absent = [fk for fk in parent if fk not in rec]
                    if absent:
                        diff["_x"] = absent
                    packed["d"][slug] = diff
            else:
                for slug, rec in items:
                    packed["d"][slug] = rec
        fn = f"var_{sh}.json"
        json.dump(packed, open(os.path.join(out_dir, fn), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        var_manifest[sh] = {"file": fn, "count": sum(len(v) for v in groups.values()), "groups": len(packed["_p"])}

    manifest = {
        "version": 2,
        "dataVersion": DATA_VERSION,
        "total": len(cleaned_extra),
        "speciesCount": len(species_recs),
        "variantCount": len(variant_recs),
        "cultivarCount": stats["kind_cultivar"],
        "subspeciesCount": stats["kind_subspecies"],
        "speciesIndex": "species_index.json",
        "variantsIndex": "variants_index.json",
        "variantCounts": "variant_counts.json",
        "speciesShards": sp_manifest,
        "variantShards": var_manifest,
    }
    json.dump(manifest, open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8"), indent=1)

    def sz(paths):
        raw = sum(os.path.getsize(p) for p in paths)
        gz = sum(len(gzip.compress(open(p, "rb").read())) for p in paths)
        return raw / 1e6, gz / 1e6

    tot_raw, tot_gz = sz(glob.glob(os.path.join(out_dir, "*.json")))
    print(f"  Stats: {dict(stats)}")
    print(f"  TOTAL data/extra/: {tot_raw:.2f} MB raw | {tot_gz:.2f} MB gz ({len(cleaned_extra):,} extra plants)")


# =============================================================================
# 6. STAGE 3 — STRICT ZERO-LEAK SELF-AUDIT
# =============================================================================

def audit_outputs(repo_dir, master_csv_path, clean_csv_path=None):
    print("\n[Stage 3] Running strict zero-leak self-audit...")
    errors = []

    master_df = pd.read_csv(master_csv_path, usecols=["Latin_Name", "Origin_BC"], low_memory=False)
    true_native = {_canon(n) for n in master_df[master_df["Origin_BC"].fillna("").str.strip().str.lower() == "native"]["Latin_Name"].dropna()}
    introduced = {_canon(n) for n in master_df[master_df["Origin_BC"].fillna("").str.strip().str.lower() != "native"]["Latin_Name"].dropna()}

    # 1. Verify variants_index.json _nativeBase accuracy
    vidx = json.load(open(os.path.join(repo_dir, "data", "extra", "variants_index.json"), encoding="utf-8"))
    vc = vidx["columns"]
    bi, nbi, lni = vc.index("_base"), vc.index("_nativeBase"), vc.index("Latin_Name")
    bad_nb = [r[lni] for r in vidx["rows"] if r[nbi] and _canon(r[bi]) not in true_native]
    if bad_nb:
        errors.append(f"_nativeBase=1 on {len(bad_nb)} non-BC-native parent variants, e.g. {bad_nb[:5]}")

    # 2. Scan all data/extra/ shards for boilerplate, site mentions, Read more, FAQ toxicity, split numbers, long sizes
    audit_pats = {
        "boilerplate": BOILER_RE,
        "site_name": SITE_NAME_RE,
        "faq_toxicity": re.compile(r"\bAre\s+[A-Z][a-z]+.*\?|Toxic to (?:Cats|Dogs|Humans|Horses)\?", re.I),
        "split_number": re.compile(r"(?:^|;\s*)000\b|\d;\s*\d{3}"),
    }
    shard_issues = collections.Counter()
    samples = {}
    gardenia_genus_kept = 0

    for path in sorted(glob.glob(os.path.join(repo_dir, "data", "extra", "sp_*.json")) + glob.glob(os.path.join(repo_dir, "data", "extra", "var_*.json"))):
        d = json.load(open(path, encoding="utf-8"))
        items = ([(f"_p:{k}", v) for k, v in d.get("_p", {}).items()] + list(d.get("d", {}).items())) if os.path.basename(path).startswith("var_") else list(d.items())
        for slug, rec in items:
            if not isinstance(rec, dict):
                continue
            if "gardenia" in slug:
                gardenia_genus_kept += 1
            for fk, fv in rec.items():
                if not isinstance(fv, str) or not fv:
                    continue
                if fk in ("Height_Display", "Supplemental_Spread", "Supplemental_Spacing", "Supplemental_Size") and len(fv) > 50:
                    shard_issues[("size_too_long", fk)] += 1
                    samples.setdefault(("size_too_long", fk), (slug, fv[:120]))
                for pn, pat in audit_pats.items():
                    if pn == "site_name" and (fk in PROTECT_TAXON_FIELDS or fk.startswith("_")):
                        continue
                    if pat.search(fv):
                        shard_issues[(pn, fk)] += 1
                        samples.setdefault((pn, fk), (slug, fv[:140]))

    if shard_issues:
        for k, cnt in shard_issues.items():
            errors.append(f"data/extra/ {k}: {cnt} hits, e.g. {samples[k]}")
    if gardenia_genus_kept == 0:
        errors.append("Botanical genus Gardenia was accidentally dropped!")

    # 3. Audit clean local CSV if provided
    if clean_csv_path and os.path.exists(clean_csv_path):
        dfc = pd.read_csv(clean_csv_path, low_memory=False)
        for col in dfc.columns:
            if col in PROTECT_TAXON_FIELDS:
                continue
            s = dfc[col].dropna().astype(str)
            if len(s) == 0:
                continue
            hits = s.str.contains(BOILER_RE, regex=True).sum()
            if hits:
                errors.append(f"clean CSV column {col}: {hits} boilerplate hits")
            if col in ("Height", "Spread", "Spacing", "Size"):
                long_n = (s.str.len() > 50).sum()
                if long_n:
                    errors.append(f"clean CSV column {col}: {long_n} entries > 50 chars")

    if errors:
        print("  AUDIT FAILED:")
        for e in errors:
            print("   -", e)
        sys.exit(1)

    print(f"  AUDIT PASSED: 0 boilerplate hits, 0 column shifts, 0 false _nativeBase, 0 Read-more/FAQ/split-number leaks, Gardenia genus intact ({gardenia_genus_kept} records)!")


def main():
    parser = argparse.ArgumentParser(description="Clean scraped plant databases and rebuild data/extra/ for plantproject.ca.")
    parser.add_argument("--raw-csv", default=os.path.expanduser("~/plantproject_master_database_cleaned.csv"))
    parser.add_argument("--master-csv", default=os.path.expanduser("~/native_master4590.csv"))
    parser.add_argument("--repo", default=os.path.expanduser("~/plantplanner"))
    parser.add_argument("--out-clean-csv", default=os.path.expanduser("~/plantproject_master_database_cleaned_v2.csv"))
    parser.add_argument("--out-merged-csv", default=os.path.expanduser("~/native_master4590_updated_clean.csv"))
    parser.add_argument("--out-merged-json", default=os.path.expanduser("~/plantproject_database_enriched_clean.json"))
    parser.add_argument("--clean-local-only", action="store_true")
    parser.add_argument("--build-extra-only", action="store_true")
    parser.add_argument("--audit-only", action="store_true")
    args = parser.parse_args()

    if args.audit_only:
        audit_outputs(args.repo, args.master_csv, args.out_clean_csv)
        return

    if not args.build_extra_only:
        clean_raw_csv(args.raw_csv, args.master_csv, args.out_clean_csv, args.out_merged_csv, args.out_merged_json)

    if not args.clean_local_only:
        build_extra_catalog(args.out_clean_csv, args.master_csv, args.repo)

    audit_outputs(args.repo, args.master_csv, args.out_clean_csv)


if __name__ == "__main__":
    main()
