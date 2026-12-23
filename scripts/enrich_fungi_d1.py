#!/usr/bin/env python3
"""Deterministically enrich & clean E-Flora BC fungi data in Cloudflare D1 (bc_taxa).

- Fixes bogus/contradictory tags (no Cup on Agaricus, no Coral on Xylaria, no duplicate Ring/Bruising).
- Strips E-Flora prose artifacts (Section X, [See ... Table], Not available, literal `n` breaks,
  `Sporocarp morphology:` wrapper, and `#ERROR!` tags).
- Extracts structured sub-tags from prose: Fungal Form (species_group), Diagnostic Features list,
  Cap, Gills/Pores/Spines, Stem & Veil, Flesh/Latex/Bruising, Odor, Taste, Spore Print,
  Chemical Reactions, Fruiting Size, Trophic Role, Substrate, Host Trees, Growth Habit,
  Fruiting Season, Distribution Regions, and Taxonomic Section (quietly tucked in details_json).
- Preserves existing D1 enriched fields (Associated Plant Links, Host Plant Links, Photo URL,
  common_name, is_hidden) by merging against a read-only D1 snapshot.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import subprocess
import sys
import tempfile
from collections import Counter

DEFAULT_TSV = "/home/willismdr/taxa flora/eflora_bc_fungi - eflora_bc_fungi (1).tsv"
DEFAULT_CHUNK = 250


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").strip().lower()).strip("-")
    return s or "unknown"


def clean(val: str | None) -> str:
    if not val:
        return ""
    return val.replace("\x00", "").strip()


def sql_str(val: str) -> str:
    return "'" + (val or "").replace("'", "''") + "'"


def dedupe_sorted(items: list[str]) -> list[str]:
    seen: dict[str, str] = {}
    for raw in items:
        s = re.sub(r"\s+", " ", (raw or "").strip())
        if not s or s.startswith("#"):
            continue
        k = s.lower()
        if k not in seen:
            seen[k] = s
    return sorted(seen.values(), key=lambda x: x.lower())


def match_rules(text: str, rules: list[tuple[str, re.Pattern[str]]]) -> list[str]:
    if not text:
        return []
    out: list[str] = []
    for label, pat in rules:
        if pat.search(text):
            out.append(label)
    return out


# ── Regexes for prose cleanup ────────────────────────────────────────────────
_SEE_TABLE_RE = re.compile(r"\[\s*See\s+[^\]]+?Table[^\]]*\]\s*", re.IGNORECASE)
_NOT_AVAIL_RE = re.compile(r"^\s*Not\s+available\b[\s:.\-–—]*", re.IGNORECASE)
_SECTION_RE = re.compile(r"(?:^|\.\s+|\n+)\s*Section\s+([A-Z][A-Za-z-]+(?:\s+[A-Z][A-Za-z-]+)?)[.:;–—-]?\s*", re.MULTILINE)
_SUBGENUS_RE = re.compile(r"^\s*Subgenus\s+[A-Z][A-Za-z-]+[.:;–—-]?\s*", re.IGNORECASE)
_ALSO_LISTED_RE = re.compile(r"^\s*Also\s+listed\s+in\s+[^.\n]+?\s+category[.:;–—-]?\s*", re.IGNORECASE)
_SPOROCARP_RE = re.compile(r"\bSporocarp\s+morphology\s*:\s*", re.IGNORECASE)
_LIT_NEWLINE_RE = re.compile(r'(["\'”’\.!\?\]\)])n([A-Z])')
_PAREN_CITE_RE = re.compile(
    r"\s*\((?:[A-Z][a-z]+(?:\s+(?:et\s+al\.?|and|&)\s+[A-Z][a-z]+)?(?:,?\s+\d{4}[a-z]?|(?:\s+pers\.\s*comm\.?))?|pers\.\s*comm\.?)\)"
)
_INLINE_CITE_LIST_RE = re.compile(
    r"\s*\((?:[A-Z][a-z]+(?:\s+\d{4}[a-z]?)?)(?:;\s*[A-Z][a-z]+(?:\s+\d{4}[a-z]?)?)*\)"
)
_DIAG_INTRO_RE = re.compile(
    r"(?:Diagnostic\s+features?|Features?|Distinguishing\s+features?|Key\s+characters?|Identifying\s+features?)(?:\s+of\s+[^:.\n]{1,60})?\s+(?:include|are)\s*:?\s*1\)",
    re.IGNORECASE,
)


def fix_text_glitches(text: str) -> str:
    s = clean(text)
    if not s:
        return ""
    s = s.replace("\\r\\n", "\n").replace("\\n", "\n").replace("\r\n", "\n").replace("\r", "\n")
    s = _LIT_NEWLINE_RE.sub(r"\1 \2", s)
    s = re.sub(r"[ \t]+", " ", s)
    return s.strip()


def clean_prose_and_extract(raw_summary: str) -> tuple[str, str, list[str]]:
    """Return (cleaned_summary, taxonomic_section, diagnostic_features_list)."""
    s = fix_text_glitches(raw_summary)
    if not s:
        return "", "", []

    # Remove dead UBC table pointers and leading "Not available"
    s = _SEE_TABLE_RE.sub("", s)
    s = _NOT_AVAIL_RE.sub("", s)

    # Extract Section X into quiet metadata (also handle Subgenus / Also listed in X category)
    tax_section = ""
    s = _ALSO_LISTED_RE.sub("", s).strip()
    s = _SUBGENUS_RE.sub("", s).strip()
    sec_m = _SECTION_RE.search(s)
    if sec_m and sec_m.start() < 220:
        tax_section = f"Section {sec_m.group(1).strip()}"
        s = (s[: sec_m.start()] + " " + s[sec_m.end() :]).strip()
        s = re.sub(r"^[.,;:\-–—\s]+", "", s)
    # Catch any remaining leading "Section X" (including uppercase/single-word variants)
    s = re.sub(r"^\s*Section\s+[A-Za-z-]+(?:\s+[A-Za-z-]+)?[.:;–—-]?\s*", "", s).strip()
    s = _ALSO_LISTED_RE.sub("", s).strip()
    s = _SUBGENUS_RE.sub("", s).strip()

    # Remove "Sporocarp morphology:" raw dump wrapper
    s = _SPOROCARP_RE.sub("", s)
    s = re.sub(r'^[\s"“]+', "", s).strip()

    # Extract numbered diagnostic list: 1) ... 2) ... 3) ...
    diag_features: list[str] = []
    list_start_m = _DIAG_INTRO_RE.search(s)
    if not list_start_m:
        alt_m = re.search(r"(?:distinguished\s+by|characterized\s+by)\s*1\)", s, re.IGNORECASE)
        if alt_m:
            list_start_m = alt_m

    if list_start_m:
        lead = s[: list_start_m.start()].strip()
        tail_from_1 = s[list_start_m.end() - 2 :]  # starts at "1)"
        # End the numbered list at the first sentence terminator after the highest numbered item
        nums = list(re.finditer(r"(?:^|[\s,;])\b(\d{1,2})\)\s+", tail_from_1))
        valid_nums: list[tuple[int, re.Match[str]]] = []
        expected = 1
        for nm in nums:
            n = int(nm.group(1))
            if n == expected:
                valid_nums.append((n, nm))
                expected += 1
        if len(valid_nums) >= 2:
            remainder_after = ""
            items: list[str] = []
            for idx, (n, nm) in enumerate(valid_nums):
                start = nm.end()
                if idx + 1 < len(valid_nums):
                    chunk = tail_from_1[start : valid_nums[idx + 1][1].start()].strip()
                    chunk = re.sub(r"[,;]\s*(?:and\s+)?$", "", chunk).strip()
                    items.append(chunk)
                else:
                    last_chunk = tail_from_1[start:].strip()
                    # Cut at first period followed by uppercase word (end of diagnostic sentence)
                    end_m = re.search(r"\.\s+(?=[A-Z\"])", last_chunk)
                    if end_m:
                        items.append(last_chunk[: end_m.start()].strip())
                        remainder_after = last_chunk[end_m.end() :].strip()
                    else:
                        items.append(last_chunk.rstrip(". ").strip())
            cleaned_items = []
            for it in items:
                it = re.sub(r"^(?:and\s+)", "", it, flags=re.IGNORECASE).strip()
                it = it.rstrip(",;.").strip()
                if len(it) >= 3:
                    cleaned_items.append(it[0].upper() + it[1:])
            if len(cleaned_items) >= 2:
                diag_features = cleaned_items
                lead_clean = lead.rstrip(" .:,;")
                # Drop dangling incomplete lead sentence like "Agaricus hondensis is"
                lead_clean = re.sub(r"(?:^|[.!?]\s*)[^.!?]{0,90}\b(?:is|are|was|were)\s*$", "", lead_clean, flags=re.IGNORECASE).strip(" .:,;")
                if lead_clean and remainder_after:
                    s = f"{lead_clean}. {remainder_after}"
                else:
                    s = (lead_clean or remainder_after).strip()

    # Strip inline parenthetical author citations from overview prose
    # Keep real descriptive parentheticals like "(common broom)" or "(up to 15 cm)"
    s = _PAREN_CITE_RE.sub("", s)
    s = _INLINE_CITE_LIST_RE.sub("", s)
    # Clean dangling punctuation / double spaces left after stripping
    s = re.sub(r"\s+([.,;:])", r"\1", s)
    s = re.sub(r"\(\s*\)", "", s)
    s = re.sub(r"\s{2,}", " ", s).strip()
    s = re.sub(r"^\.\s*", "", s).strip()
    s = _NOT_AVAIL_RE.sub("", s).strip()

    # Strip stray unmatched quote marks left over by "Sporocarp morphology:" excerpts
    if s.count('"') == 1:
        s = s.replace('"', "")
    s = re.sub(r"^\s*[^.!?]{0,60}\b(?:is|are)\s*\.\s*", "", s).strip()
    # Ensure summary isn't accidentally empty if original had useful text
    if not s and diag_features:
        s = ""  # Modal renders Diagnostic Features prominently when summary is empty

    return s, tax_section, diag_features


# ── Fungal Form Classification (`species_group`) ─────────────────────────────
_BOLETE_FAMILIES = {
    "boletaceae", "suillaceae", "gyroporaceae", "strobilomycetaceae", "boletellaceae",
}
_CHANTERELLE_FAMILIES = {"cantharellaceae"}
_TRUFFLE_FAMILIES = {
    "tuberaceae", "rhizopogonaceae", "melanogastraceae", "elaphomycetaceae",
    "gautieriaceae", "hysterangiaceae", "mesophelliaceae",
}
_STINKHORN_FAMILIES = {"phallaceae", "nidulariaceae", "geastraceae"}
_PUFFBALL_FAMILIES = {"lycoperdaceae", "sclerodermataceae", "calostomataceae", "diplocystidiaceae", "tulostomataceae", "battarreaceae"}
_MOREL_FAMILIES = {"morchellaceae", "discinaeceae", "discinaceae", "helvellaceae", "rhizinaceae"}
_FLASK_FAMILIES = {
    "xylariaceae", "hypoxylaceae", "hypocreaceae", "cordycipitaceae", "ophiocordycipitaceae",
    "clavicipitaceae", "nectriaceae", "diatrypaceae", "lasiosphaeriaceae", "chaetosphaeriaceae",
    "bionectriaceae", "dothideaceae", "sordariaceae", "coniosphaeriaceae", "annulohypoxylaceae",
    "graphostromataceae", "boliniaceae", "clypeosphaeriaceae", "geoglossaceae", "microglossaceae",
    "coryneliaceae", "melanosporaceae",
}
_CUP_FAMILIES = {
    "pezizaceae", "pyronemataceae", "sarcoscyphaceae", "sarcosomataceae", "helotiaceae",
    "sclerotiniaceae", "mollisiaceae", "dermateaceae", "hyaloscyphaceae", "otideaceae",
    "orbiliaceae", "vibrisseaceae", "rhytismataceae", "bulgariaceae", "chlorociboriaceae",
    "cudoniaceae", "leotiaceae", "caloscyphaceae", "choriactidaceae", "hemiphacidiaceae",
    "cenangiaceae", "arachnopezizaceae", "lachnaceae", "rutstroemiaceae", "geopyxidaceae",
}
_JELLY_FAMILIES = {
    "tremellaceae", "auriculariaceae", "dacrymycetaceae", "exidiaceae", "naemateliaceae",
    "phaeotremellaceae", "sirobasidiaceae", "hyaloriaceae", "sebacinaceae",
}
_CORAL_FAMILIES = {
    "clavariaceae", "clavulinaceae", "gomphaceae", "ramariaceae", "clavariadelphaceae",
    "pterulaceae", "typhulaceae", "sparassidaceae",
}
_TOOTH_FAMILIES = {"bankeraceae", "auriscalpiaceae", "hericiaceae", "steccherinaceae"}
_POLYPORE_FAMILIES = {
    "polyporaceae", "fomitopsidaceae", "hymenochaetaceae", "ganodermataceae",
    "bondarzewiaceae", "meripilaceae", "grifolaceae", "laetiporaceae", "phellinaceae",
    "albatrellaceae", "irpicaceae", "gloeophyllaceae", "incrustoporiaceae",
    "ischnodermataceae", "hapalopilaceae", "schizoporiaceae", "dacryobolaceae",
    "fomitaceae", "coriolaceae", "panaceae", "fibroporiaceae", "antrodieae",
}
_CRUST_FAMILIES = {
    "corticiaceae", "peniophoraceae", "stereaceae", "coniophoraceae", "atheliaceae",
    "phlebiaceae", "meruliaceae", "botryobasidiaceae", "phanerochaetaceae",
    "cystostereaceae", "hygrophoropsidaceae", "hydnodontaceae", "serpulaceae",
    "jaapiaceae", "amylocorticiaceae", "echinodontiaceae", "cyphellaceae",
    "lachnocladiaceae", "xenasmataceae", "tubulicrinaceae", "sistrotrema",
}
_GILLED_FAMILIES = {
    "agaricaceae", "amanitaceae", "cortinariaceae", "russulaceae", "tricholomataceae",
    "mycenaceae", "marasmiaceae", "omphalotaceae", "hygrophoraceae", "inocybaceae",
    "strophariaceae", "hymenogastraceae", "psathyrellaceae", "pluteaceae",
    "entolomataceae", "pleurotaceae", "bolbitiaceae", "crepidotaceae",
    "physalacriaceae", "lyophyllaceae", "clitocybaceae", "pseudoclitocybaceae",
    "hydnangiaceae", "tubariaceae", "biannulariaceae", "cystodermataceae",
    "porotheleaceae", "rickenellaceae", "paxillaceae", "gomphidiaceae",
    "tapinellaceae", "schizophyllaceae", "callistosporiaceae", "macrocystidiaceae",
    "catathelaesmataceae", "limacellaceae", "squamanitaceae", "nidulariaceae",
}

_BOLETE_GENERA = {
    "boletus", "leccinum", "suillus", "xerocomus", "xerocomellus", "aureoboletus",
    "imleria", "tylopilus", "chalciporus", "strobilomyces", "porphyrellus",
    "boletellus", "buchwaldoboletus", "butyriboletus", "rubroboletus", "caloboletus",
    "neoboletus", "hortiboletus", "rheubarbariboletus", "sutorius", "zangia",
    "gyrodon", "gyroporus", "baorangia", "albatrellus", "boletopsis",
}
_TRUFFLE_GENERA = {
    "tuber", "rhizopogon", "alpova", "melanogaster", "elaphomyces", "gautieria",
    "hysterangium", "leucophleps", "zelleromyces", "truncocolumella", "octaviania",
    "choiromyces", "genea", "geopora", "pachyphlodes", "hydnotrya", "barssia",
    "balsamia", "gymnomyces", "martellia", "macowanites", "hymenogaster",
    "endogone", "radiigera", "sclerogaster",
}
_CHANTERELLE_GENERA = {"cantharellus", "craterellus", "polyozellus", "gomphus", "turbinellus"}
_STINKHORN_GENERA = {"phallus", "mutinus", "clathrus", "pseudocolus", "cyathus", "crucibulum", "nidularia", "sphaerobolus"}
_PUFFBALL_GENERA = {"lycoperdon", "calvatia", "bovista", "scleroderma", "geastrum", "astraeus", "tulostoma", "pisolithus", "bovistella", "mycenastrum", "lycoperdopsis"}
_MOREL_GENERA = {"morchella", "verpa", "gyromitra", "helvella", "disciotis", "ptychoverpa"}
_FLASK_GENERA = {
    "xylaria", "hypoxylon", "annulohypoxylon", "daldinia", "cordyceps", "ophiocordyceps",
    "tolypocladium", "elaphocordyceps", "hypomyces", "nectria", "neonectria", "diatrype",
    "kretzschmaria", "biscogniauxia", "poronia", "podosordaria", "hypocrea", "trichoderma",
}
_TOOTH_GENERA = {"hydnum", "hydnellum", "sarcodon", "phellodon", "hericium", "auriscalpium", "bankera", "steccherinum", "climacodon", "dentinum"}
_CORAL_GENERA = {"ramaria", "clavaria", "clavulina", "clavariadelphus", "artomyces", "sparassis", "typhula", "pistillaria", "macrotyphula", "pterula"}
_JELLY_GENERA = {"tremella", "auricularia", "exidia", "dacrymyces", "calocera", "pseudohydnum", "guepiniopsis", "ditiola", "tremiscus", "phlogiotis", "ductifera"}
_CRUST_GENERA = {"stereum", "peniophora", "corticium", "phlebia", "merulius", "coniophera", "coniophore", "coniophora", "athelia", "botryobasidium", "chondrostereum", "cylindrobasidium", "punctularia", "byssomerulius", "serpula", "aleurodiscus", "cytidia", "laxitextum", "radulomyces"}


def classify_fungal_form(row: dict[str, str]) -> str:
    sci = clean(row.get("Scientific Name"))
    genus = sci.split()[0].lower().strip('"') if sci else ""
    fam = clean(row.get("Family")).lower()
    gills = clean(row.get("Gills"))
    pores = clean(row.get("Pores"))
    sum_l = clean(row.get("Summary")).lower()
    micro_l = clean(row.get("Microscopic")).lower()

    if genus in _TRUFFLE_GENERA or fam in _TRUFFLE_FAMILIES:
        return "Truffle & False Truffle"
    if genus in _STINKHORN_GENERA:
        return "Stinkhorn & Bird's Nest"
    if genus in _PUFFBALL_GENERA or fam in _PUFFBALL_FAMILIES:
        return "Puffball & Earthstar"
    if genus in _MOREL_GENERA or fam in _MOREL_FAMILIES:
        return "Morel & Saddle"
    if genus in _CHANTERELLE_GENERA or fam in _CHANTERELLE_FAMILIES:
        return "Chanterelle"
    if genus in _BOLETE_GENERA or (fam in _BOLETE_FAMILIES and not gills):
        return "Bolete"
    if genus in _FLASK_GENERA or fam in _FLASK_FAMILIES:
        return "Flask / Ascomycete"
    if genus in _JELLY_GENERA or fam in _JELLY_FAMILIES:
        return "Jelly Fungus"
    if genus in _TOOTH_GENERA or fam in _TOOTH_FAMILIES:
        return "Tooth / Spine"
    if genus in _CORAL_GENERA or fam in _CORAL_FAMILIES:
        return "Coral / Club"
    if fam in _CUP_FAMILIES:
        return "Cup / Disc"
    if fam == "schizophyllaceae":
        return "Gilled Mushroom"
    if genus in _CRUST_GENERA:
        return "Crust / Resupinate"
    if fam in _POLYPORE_FAMILIES and not gills:
        return "Polypore / Bracket"
    if fam in _CRUST_FAMILIES and not gills and not pores:
        return "Crust / Resupinate"
    if fam in _GILLED_FAMILIES or gills:
        # Double-check bolete/gilled hybrids like Gomphidius / Chroogomphus / Paxillus stay Gilled
        return "Gilled Mushroom"
    if pores and not gills:
        if re.search(r"\b(resupinate|crust|effused)\b", sum_l) and not re.search(r"\b(bracket|shelf|conk|stalked)\b", sum_l):
            return "Crust / Resupinate"
        return "Polypore / Bracket"
    if re.search(r"\b(peritheci|stroma|stromata|pyrenomycete)\b", sum_l + " " + micro_l):
        return "Flask / Ascomycete"
    if re.search(r"\b(apotheci|cup[- ]fungus|disc[- ]fungus|goblet[- ]shaped)\b", sum_l):
        return "Cup / Disc"
    if re.search(r"\b(earthstar|puffball|gleba)\b", sum_l):
        return "Puffball & Earthstar"
    if re.search(r"\b(jelly|gelatinous fruiting)\b", sum_l):
        return "Jelly Fungus"
    if re.search(r"\b(resupinate|crust[- ]like)\b", sum_l):
        return "Crust / Resupinate"
    if re.search(r"\b(hydnoid|spines|teeth on underside)\b", sum_l):
        return "Tooth / Spine"
    if re.search(r"\b(coral[- ]like|coral fungus|fairy club)\b", sum_l):
        return "Coral / Club"
    if re.search(r"\b(polypore|bracket|conk)\b", sum_l):
        return "Polypore / Bracket"
    if re.search(r"\b(morel|false morel|elfin saddle)\b", sum_l):
        return "Morel & Saddle"
    if re.search(r"\b(truffle|hypogeous)\b", sum_l):
        return "Truffle & False Truffle"
    if re.search(r"\b(lamellae|gills)\b", sum_l):
        return "Gilled Mushroom"
    if re.search(r"\b(asci|ascus|ascospore)\b", micro_l):
        return "Cup / Disc"
    return "Other Fungi"


# ── Field-Scoped, Negation-Safe Extraction Rules ─────────────────────────────
_CAP_SHAPE_RULES = [
    ("Convex", re.compile(r"\bconvex\b", re.I)),
    ("Flat", re.compile(r"\b(?:flat|plane|flattened)\b", re.I)),
    ("Bell-Shaped", re.compile(r"\b(?:bell[- ]?shaped|campanulate)\b", re.I)),
    ("Conic", re.compile(r"\b(?:conic|conical)\b", re.I)),
    ("Umbonate", re.compile(r"\b(?:umbonate|umbo)\b", re.I)),
    ("Depressed / Funnel", re.compile(r"\b(?:depressed|funnel[- ]?shaped|infundibuliform|vase[- ]?shaped|umbilicate)\b", re.I)),
    ("Egg / Hemispheric", re.compile(r"\b(?:hemispheric|ovate|ovoid|egg[- ]?shaped|globose|subglobose)\b", re.I)),
    ("Fan / Kidney-Shaped", re.compile(r"\b(?:fan[- ]?shaped|flabelliform|kidney[- ]?shaped|reniform|conchate)\b", re.I)),
]
_CAP_SURFACE_RULES = [
    ("Dry", re.compile(r"\bdry\b", re.I)),
    ("Sticky / Viscid", re.compile(r"\b(?:sticky|viscid|glutinous|slimy)\b", re.I)),
    ("Scaly", re.compile(r"\b(?:scaly|scales|squamulose|squamose|warty|warts)\b", re.I)),
    ("Fibrillose", re.compile(r"\b(?:fibrillose|fibrils|silky|streaked)\b", re.I)),
    ("Smooth / Bald", re.compile(r"\b(?:smooth|glabrous|bald)\b", re.I)),
    ("Velvety / Tomentose", re.compile(r"\b(?:velvety|tomentose|woolly|hairy|pubescent|felty|pruinose)\b", re.I)),
    ("Hygrophanous", re.compile(r"\bhygrophanous\b", re.I)),
    ("Wrinkled / Pitted", re.compile(r"\b(?:wrinkled|rugose|pitted|veined|corrugated|honeycomb)\b", re.I)),
]
_CAP_MARGIN_RULES = [
    ("Inrolled Margin", re.compile(r"\b(?:inrolled|incurved)\b", re.I)),
    ("Striate Margin", re.compile(r"\b(?:striate|translucent[- ]?striate|grooved|sulcate|plicate)\b", re.I)),
    ("Wavy Margin", re.compile(r"\b(?:wavy|undulate|lobed)\b", re.I)),
    ("Shaggy / Appendiculate", re.compile(r"\bappendiculate\b", re.I)),
]

_GILL_ATTACH_RULES = [
    ("Free", re.compile(r"\bfree\b(?!\s+of\b)", re.I)),
    ("Adnate", re.compile(r"\badnate\b", re.I)),
    ("Adnexed", re.compile(r"\badnexed\b", re.I)),
    ("Decurrent", re.compile(r"\bdecurrent\b", re.I)),
    ("Sinuate / Notched", re.compile(r"\b(?:sinuate|emarginate|notched)\b", re.I)),
]
_GILL_SPACE_RULES = [
    ("Crowded", re.compile(r"\bcrowded\b", re.I)),
    ("Close", re.compile(r"(?<!not\s)(?<!sub)\bclose\b", re.I)),
    ("Subdistant", re.compile(r"\bsubdistant\b", re.I)),
    ("Distant", re.compile(r"(?<!not\s)(?<!sub)\bdistant\b", re.I)),
]
_GILL_OTHER_RULES = [
    ("Forked", re.compile(r"\b(?:forked|bifurcat)\b", re.I)),
    ("Interveined", re.compile(r"\b(?:interveined|anastomos|cross[- ]?veined)\b", re.I)),
    ("Serrated / Eroded Edge", re.compile(r"\b(?:serrate|serrulate|eroded|fringed|fimbriate|crenulate)\b", re.I)),
    ("Deliquescent (Inky)", re.compile(r"\b(?:deliquesc|inky|liquef)\b", re.I)),
]

_STEM_POS_RULES = [
    ("Lateral Stem", re.compile(r"\blateral\b", re.I)),
    ("Eccentric Stem", re.compile(r"\beccentric\b", re.I)),
    ("Stemless / Sessile", re.compile(r"\b(?:absent|lacking|sessile|no\s+stem|rudimentary|pseudostem)\b", re.I)),
]
_STEM_SHAPE_RULES = [
    ("Bulbous", re.compile(r"\bbulbous\b", re.I)),
    ("Club-Shaped", re.compile(r"\b(?:club[- ]?shaped|clavate)\b", re.I)),
    ("Equal Stem", re.compile(r"\bequal\b", re.I)),
    ("Tapered", re.compile(r"\btaper(?:ed|ing)\b", re.I)),
    ("Rooting", re.compile(r"\b(?:rooting|pseudorhiza|radicating)\b", re.I)),
    ("Branched / Antler-Like", re.compile(r"\b(?:antler|branched|forked|strap[- ]?shaped|ribbon[- ]?like)\b", re.I)),
]
_STEM_INT_RULES = [
    ("Hollow", re.compile(r"\bhollow\b", re.I)),
    ("Stuffed", re.compile(r"\bstuffed\b", re.I)),
    ("Solid", re.compile(r"\bsolid\b", re.I)),
]
_STEM_SURF_RULES = [
    ("Smooth Stem", re.compile(r"\b(?:smooth|bald|glabrous)\b", re.I)),
    ("Scaly Stem", re.compile(r"\b(?:scaly|shaggy|floccose|squamulose|scabers|scabrous)\b", re.I)),
    ("Fibrous Stem", re.compile(r"\b(?:fibrous|fibrillose|stringy)\b", re.I)),
    ("Hairy / Strigose Stem", re.compile(r"\b(?:hairy|strigose|tomentose|velvety|woolly|hispid)\b", re.I)),
    ("Sticky / Viscid Stem", re.compile(r"\b(?:sticky|viscid|glutinous|slimy)\b", re.I)),
    ("Reticulate (Netted)", re.compile(r"\b(?:reticulate|netted|reticulum)\b", re.I)),
]
_VEIL_RULES = [
    ("Skirt-Like Ring", re.compile(r"\b(?:skirt|pendulous|membranous)\b", re.I)),
    ("Ring (Annulus)", re.compile(r"\b(?:ring|annulus)\b", re.I)),
    ("Volva", re.compile(r"\bvolva\b", re.I)),
    ("Cortina", re.compile(r"\bcortina\b", re.I)),
    ("Universal Veil", re.compile(r"\buniversal\s+veil\b", re.I)),
]

_FLESH_TEXTURE_RULES = [
    ("Thick Flesh", re.compile(r"\b(?:thick|fleshy|robust|firm)\b", re.I)),
    ("Thin Flesh", re.compile(r"\bthin\b", re.I)),
    ("Fragile / Brittle", re.compile(r"\b(?:fragile|brittle|chalky)\b", re.I)),
    ("Tough / Leathery", re.compile(r"\b(?:tough|leathery|fibrous|corky|woody|cartilaginous)\b", re.I)),
    ("Gelatinous", re.compile(r"\b(?:gelatinous|rubbery|tremelloid)\b", re.I)),
    ("Watery", re.compile(r"\bwatery\b", re.I)),
]
_BRUISING_RE = re.compile(
    r"\b(?:bruis|stain|turn)(?:es|ing|ed|s)?\s+(?:slowly\s+|quickly\s+|readily\s+|slightly\s+|weakly\s+|faintly\s+|pale\s+|bright\s+|deep\s+|dark\s+)?(yellow|red|reddish|crimson|pink|pinkish|blue|bluish|green|greenish|brown|brownish|black|blackish|gray|grey|orange|purple|violet|lilac|vinaceous)\b",
    re.IGNORECASE,
)
_BRUISE_CANON = {
    "yellow": "Bruises Yellow", "red": "Bruises Red", "reddish": "Bruises Red", "crimson": "Bruises Red",
    "pink": "Bruises Pink", "pinkish": "Bruises Pink", "blue": "Bruises Blue", "bluish": "Bruises Blue",
    "green": "Bruises Green", "greenish": "Bruises Green", "brown": "Bruises Brown", "brownish": "Bruises Brown",
    "black": "Bruises Black", "blackish": "Bruises Black", "gray": "Bruises Gray", "grey": "Bruises Gray",
    "orange": "Bruises Orange", "purple": "Bruises Purple", "violet": "Bruises Purple", "lilac": "Bruises Purple",
    "vinaceous": "Bruises Red",
}

_ODOR_SPECIFIC_RULES = [
    ("Phenol Odor", re.compile(r"\b(?:phenol|phenolic|inky|creosote|tar|carbolic)\b", re.I)),
    ("Almond Odor", re.compile(r"\balmond\b", re.I)),
    ("Anise / Licorice Odor", re.compile(r"\b(?:anise|licorice)\b", re.I)),
    ("Farinaceous / Mealy Odor", re.compile(r"\b(?:farinaceous|mealy|cucumber|watermelon)\b", re.I)),
    ("Fruity Odor", re.compile(r"\b(?:fruity|apricot|pear|plum|peach|citrus|orange|sweet\s+fruit)\b", re.I)),
    ("Garlic / Onion Odor", re.compile(r"\b(?:garlic|onion|alliaceous)\b", re.I)),
    ("Bleach / Chlorine Odor", re.compile(r"\b(?:bleach|chlorine|nitrous|swimming\s+pool)\b", re.I)),
    ("Radish Odor", re.compile(r"\b(?:radish|raphanoid)\b", re.I)),
    ("Fishy Odor", re.compile(r"\b(?:fish|fishy|crab|shellfish|seafood)\b", re.I)),
    ("Coconut Odor", re.compile(r"\bcoconut\b", re.I)),
    ("Maple / Fenugreek Odor", re.compile(r"\b(?:maple\s+syrup|fenugreek|burnt\s+sugar|curry)\b", re.I)),
    ("Spicy / Cinnamon Odor", re.compile(r"\b(?:spicy|cinnamon|clove|peppery)\b", re.I)),
    ("Earthy / Musty Odor", re.compile(r"\b(?:earthy|musty|moldy|cellar|raw\s+potato|turnip)\b", re.I)),
    ("Floral / Perfumed Odor", re.compile(r"\b(?:floral|perfumed|fragrant|geranium|soap|soapy)\b", re.I)),
    ("Unpleasant / Foetid Odor", re.compile(r"\b(?:foetid|fetid|foul|rotten|putrid|carrion|unpleasant|skunk|garbage|coal\s+gas|illuminating\s+gas|gas[- ]?like)\b", re.I)),
    ("Chemical / Medicinal Odor", re.compile(r"\b(?:chemical|medicinal|iodine|camphor|mothball|rubber)\b", re.I)),
    ("Mushroomy / Fungoid Odor", re.compile(r"\b(?:mushroomy|fungoid|pleasant\s+mushroom)\b", re.I)),
    ("Sweet Odor", re.compile(r"\bsweet\b", re.I)),
]

_TASTE_SPECIFIC_RULES = [
    ("Bitter Taste", re.compile(r"(?<!not\s)(?<!never\s)\bbitter\b", re.I)),
    ("Acrid / Peppery Taste", re.compile(r"(?<!not\s)\b(?:acrid|peppery|hot|burning|pungent)\b", re.I)),
    ("Farinaceous / Mealy Taste", re.compile(r"\b(?:farinaceous|mealy|cucumber)\b", re.I)),
    ("Radish Taste", re.compile(r"\b(?:radish|raphanoid)\b", re.I)),
    ("Nutty Taste", re.compile(r"\b(?:nutty|almond|hazelnut)\b", re.I)),
    ("Sweet Taste", re.compile(r"\bsweet\b", re.I)),
    ("Sour / Acidic Taste", re.compile(r"\b(?:sour|acidic|tart|astringent)\b", re.I)),
    ("Unpleasant Taste", re.compile(r"\b(?:unpleasant|disagreeable|foul|nauseous|soapy|metallic)\b", re.I)),
]

_CHEM_RULES = [
    ("KOH Yellow", re.compile(r"\bKOH\b[^.;\n]{0,30}\byellow|\byellow(?:\s+staining)?\b[^.;\n]{0,35}\bin\s+KOH\b", re.I)),
    ("KOH Red / Pink / Vinaceous", re.compile(r"\bKOH\b[^.;\n]{0,30}\b(?:red|pink|vinaceous|rose|magenta)|\b(?:red|pink|vinaceous|rose|magenta)(?:\s+staining)?\b[^.;\n]{0,35}\bin\s+KOH\b", re.I)),
    ("KOH Green / Blue", re.compile(r"\bKOH\b[^.;\n]{0,30}\b(?:green|olive|blue|black)|\b(?:green|olive|blue|black)(?:\s+staining)?\b[^.;\n]{0,35}\bin\s+KOH\b", re.I)),
    ("KOH Brown / Orange", re.compile(r"\bKOH\b[^.;\n]{0,30}\b(?:brown|orange|amber|ochre)|\b(?:brown|orange|amber|ochre)(?:\s+staining)?\b[^.;\n]{0,35}\bin\s+KOH\b", re.I)),
    ("KOH Negative", re.compile(r"\bKOH\b[^.;\n]{0,25}\b(?:negative|no\s+reaction|unchanged|none)\b", re.I)),
    ("Amyloid Spores", re.compile(r"(?<!in)\bamyloid\b", re.I)),
    ("Inamyloid Spores", re.compile(r"\binamyloid\b", re.I)),
    ("Dextrinoid Spores", re.compile(r"\bdextrinoid\b", re.I)),
    ("FeSO4 Reaction", re.compile(r"\b(?:FeSO4|iron\s+sulfate|ferrous\s+sulfate)\b", re.I)),
    ("Ammonia Reaction", re.compile(r"\b(?:ammonia|NH4OH)\b", re.I)),
    ("Guaiac Reaction", re.compile(r"\bguaiac\b", re.I)),
    ("Cyanophilous", re.compile(r"\bcyanophil(?:ous|ic)\b", re.I)),
]

_TROPHIC_RULES = [
    ("Saprobic", re.compile(r"\b(?:saprob\w*|saprophyt\w*|saprotroph\w*|decompos\w*)\b", re.I)),
    ("Mycorrhizal", re.compile(r"\b(?:ectomycorrhiz\w*|mycorrhiz\w*)\b", re.I)),
    ("Parasitic", re.compile(r"\b(?:parasit\w*|pathogen\w*)\b", re.I)),
    ("Fungicolous", re.compile(r"\b(?:fungicol\w*|on\s+old\s+mushrooms|on\s+other\s+fungi|on\s+russula|on\s+lactarius|host\s+fung)\b", re.I)),
    ("Coprophilous", re.compile(r"\b(?:coprophil\w*|on\s+dung|on\s+manure)\b", re.I)),
    ("White-Rot", re.compile(r"\bwhite[- ]?rot\b", re.I)),
    ("Brown-Rot", re.compile(r"\bbrown[- ]?rot\b", re.I)),
]

_SUBSTRATE_RULES = [
    ("Logs", re.compile(r"\blogs?\b", re.I)),
    ("Stumps", re.compile(r"\bstumps?\b", re.I)),
    ("Branches & Twigs", re.compile(r"\b(?:branch|branches|twigs?|sticks?)\b", re.I)),
    ("Bark", re.compile(r"\bbark\b", re.I)),
    ("Buried Wood", re.compile(r"\bburied\s+(?:wood|sticks?|twigs?|roots?|cones?)\b", re.I)),
    ("Wood Chips & Mulch", re.compile(r"\b(?:wood\s*chips?|mulch|sawdust)\b", re.I)),
    ("Litter & Needles", re.compile(r"\b(?:litter|needles?|duff|fallen\s+leaves|leaf\s+litter)\b", re.I)),
    ("Moss & Sphagnum", re.compile(r"\b(?:moss|mosses|mossy|sphagnum)\b", re.I)),
    ("Cones", re.compile(r"\bcones?\b", re.I)),
    ("Soil & Humus", re.compile(r"\b(?:soil|ground|humus)\b", re.I)),
    ("Lawn & Turf", re.compile(r"\b(?:lawns?|turf|yards?|parks?)\b", re.I)),
    ("Pasture & Meadow", re.compile(r"\b(?:pastures?|meadows?|grasslands?|fields?)\b", re.I)),
    ("Dung & Manure", re.compile(r"\b(?:dung|manure|droppings|horse|cow)\b", re.I)),
    ("Compost", re.compile(r"\bcompost\b", re.I)),
    ("Burned Ground", re.compile(r"\b(?:burn|burned|burnt|charred|fireplace|campfire)\b", re.I)),
    ("Sand & Dunes", re.compile(r"\b(?:sand|sandy|dunes?|beaches?)\b", re.I)),
    ("Roadside & Disturbed", re.compile(r"\b(?:roadside|disturbed|trailside|paths?|gardens?)\b", re.I)),
    ("Bogs & Wetlands", re.compile(r"\b(?:bogs?|peat|wetlands?|swamps?|marshes?)\b", re.I)),
    ("Riparian / Streamside", re.compile(r"\b(?:riparian|streamside|along\s+streams?|creeks?)\b", re.I)),
]

_HOST_TREE_RULES = [
    ("Douglas-Fir", re.compile(r"\b(?:douglas[- ]?fir|pseudotsuga)\b", re.I)),
    ("Western Hemlock", re.compile(r"\b(?:western\s+hemlock|tsuga)\b", re.I)),
    ("Hemlock", re.compile(r"\bhemlocks?\b", re.I)),
    ("Western Redcedar", re.compile(r"\b(?:western\s+red\s*cedar|thuja)\b", re.I)),
    ("Cedar", re.compile(r"\bcedars?\b", re.I)),
    ("Pine", re.compile(r"\b(?:pines?|pinus)\b", re.I)),
    ("Spruce", re.compile(r"\b(?:spruces?|picea|sitka)\b", re.I)),
    ("True Fir", re.compile(r"\b(?:true\s+firs?|balsam\s+fir|abies|subalpine\s+fir|grand\s+fir|amabilis\s+fir)\b", re.I)),
    ("Larch", re.compile(r"\b(?:larch|larix)\b", re.I)),
    ("Yew", re.compile(r"\b(?:yew|taxus)\b", re.I)),
    ("Alder", re.compile(r"\b(?:alders?|alnus)\b", re.I)),
    ("Garry Oak", re.compile(r"\b(?:garry\s+oak|quercus\s+garryana)\b", re.I)),
    ("Oak", re.compile(r"\b(?:oaks?|quercus)\b", re.I)),
    ("Maple", re.compile(r"\b(?:maples?|acer)\b", re.I)),
    ("Birch", re.compile(r"\b(?:birch|betula)\b", re.I)),
    ("Cottonwood / Poplar", re.compile(r"\b(?:cottonwood|poplar|aspen|populus)\b", re.I)),
    ("Willow", re.compile(r"\b(?:willows?|salix)\b", re.I)),
    ("Arbutus", re.compile(r"\b(?:arbutus|madrone)\b", re.I)),
    ("Beech", re.compile(r"\b(?:beech|fagus)\b", re.I)),
    ("Cherry", re.compile(r"\b(?:cherry|prunus)\b", re.I)),
]

_HABIT_RULES = [
    ("Solitary", re.compile(r"\b(?:solitary|singly|single)\b", re.I)),
    ("Scattered", re.compile(r"\bscattered\b", re.I)),
    ("Gregarious", re.compile(r"\bgregarious\b", re.I)),
    ("Clustered / Cespitose", re.compile(r"\b(?:cespitose|caespitose|clustered|in\s+clusters|tufted|in\s+tufts)\b", re.I)),
    ("Fairy Rings", re.compile(r"\b(?:fairy\s+rings?|arcs?|troops?)\b", re.I)),
    ("Imbricate / Overlapping", re.compile(r"\b(?:imbricate|overlapping|shelves|shelf[- ]?like|tiered)\b", re.I)),
    ("Rosettes", re.compile(r"\brosettes?\b", re.I)),
]

_SEASON_RULES = [
    ("Spring", re.compile(r"\bspring\b", re.I)),
    ("Summer", re.compile(r"\bsummer\b", re.I)),
    ("Fall", re.compile(r"\b(?:fall|autumn)\b", re.I)),
    ("Winter", re.compile(r"\bwinter\b", re.I)),
    ("Year-Round", re.compile(r"\b(?:all\s+year|year[- ]?round|throughout\s+the\s+year)\b", re.I)),
]

_RANGE_RULES = [
    ("BC", re.compile(r"\b(?:BC|British\s+Columbia)\b")),
    ("WA", re.compile(r"\b(?:WA|Washington)\b")),
    ("OR", re.compile(r"\b(?:OR|Oregon)\b")),
    ("CA", re.compile(r"\b(?:CA|California)\b")),
    ("ID", re.compile(r"\b(?:ID|Idaho)\b")),
    ("AB", re.compile(r"\b(?:AB|Alberta)\b")),
    ("AK", re.compile(r"\b(?:AK|Alaska)\b")),
    ("MT", re.compile(r"\b(?:MT|Montana)\b")),
    ("Pacific Northwest", re.compile(r"\b(?:PNW|Pacific\s+Northwest)\b", re.I)),
    ("Circumboreal", re.compile(r"\bcircumboreal\b", re.I)),
    ("Cosmopolitan", re.compile(r"\b(?:cosmopolitan|worldwide|world-wide)\b", re.I)),
    ("DNA-Verified (PNW)", re.compile(r"\bDNA\s+support\b", re.I)),
]


def extract_spore_print(raw: str) -> list[str]:
    s = clean(raw).lower()
    if not s or re.search(r"^(unknown|not\s+available|no\s+data)", s):
        return []
    out: list[str] = []
    if re.search(r"\bpurple[- ]?brown|purplish[- ]?brown|chocolate[- ]?brown|sepia\b", s):
        out.append("Purple-Brown Spore Print")
    elif re.search(r"\bblack|blackish\b", s):
        out.append("Black Spore Print")
    elif re.search(r"\bolive|greenish|green\b", s):
        out.append("Olive / Green Spore Print")
    elif re.search(r"\bpink|pinkish|salmon|rose\b", s):
        out.append("Pink / Salmon Spore Print")
    elif re.search(r"\brust|rusty|cinnamon|ochre|ochraceous|amber|orange[- ]?brown|ferruginous\b", s):
        out.append("Ochre / Rust Spore Print")
    elif re.search(r"\bcream|buff|yellowish|pale\s+yellow\b", s):
        out.append("Cream / Buff Spore Print")
    elif re.search(r"\bwhite|whitish|hyaline\b", s):
        out.append("White Spore Print")
    elif re.search(r"\bbrown|brownish|umber|tan\b", s):
        out.append("Brown Spore Print")
    return out


def extract_odor(raw: str) -> list[str]:
    s = clean(raw)
    if not s:
        return []
    specific = match_rules(s, _ODOR_SPECIFIC_RULES)
    if specific:
        return dedupe_sorted(specific)
    if re.search(r"\b(?:indistinct|not\s+distinctive|none|odorless|odourless|mild|weak|slight|faint|neutral|inodorous)\b", s, re.I):
        return ["Mild / Indistinct Odor"]
    return []


def extract_taste(raw: str) -> list[str]:
    s = clean(raw)
    if not s:
        return []
    specific = match_rules(s, _TASTE_SPECIFIC_RULES)
    mild_present = bool(re.search(r"\b(?:mild|pleasant|bland|indistinct|not\s+distinctive|neutral)\b", s, re.I))
    if specific:
        # Keep Mild only if source says e.g. "mild to slightly bitter"
        if mild_present and re.search(r"\b(?:mild\s+to|usually\s+mild|sometimes\s+mild|mild\s+or)\b", s, re.I):
            specific.append("Mild Taste")
        return dedupe_sorted(specific)
    if mild_present:
        return ["Mild Taste"]
    return []


def extract_dimension(raw: str, max_len: int = 32) -> str:
    s = clean(raw)
    if not s:
        return ""
    m = re.match(r"^\s*((?:up\s+to\s+)?\d+(?:\.\d+)?(?:\s*[-–to]+\s*\d+(?:\.\d+)?)?(?:\s*\(\d+(?:\.\d+)?\))?\s*(?:cm|mm)(?:\s*(?:broad|wide|across|high|tall|long|thick|in\s+diameter))?)", s, re.I)
    if m:
        val = re.sub(r"\s+", " ", m.group(1)).strip()
        if len(val) <= max_len:
            return val
    return ""


def enrich_row(row: dict[str, str], snap: dict | None) -> dict:
    sci = clean(row.get("Scientific Name"))
    fam = clean(row.get("Family"))
    raw_summary = clean(row.get("Summary"))
    cap = fix_text_glitches(row.get("Cap"))
    gills = fix_text_glitches(row.get("Gills"))
    pores = fix_text_glitches(row.get("Pores"))
    stem = fix_text_glitches(row.get("Stem"))
    veil = fix_text_glitches(row.get("Veil"))
    flesh = fix_text_glitches(row.get("Flesh"))
    odor = fix_text_glitches(row.get("Odor"))
    taste = fix_text_glitches(row.get("Taste"))
    micro = fix_text_glitches(row.get("Microscopic"))
    spore = fix_text_glitches(row.get("Spore Deposit"))
    hab = fix_text_glitches(row.get("Habitat / Range"))
    similar = fix_text_glitches(row.get("Similar Species"))
    edib = fix_text_glitches(row.get("Edibility"))
    edib_tag = clean(row.get("Edibility / Toxicity Tag"))
    if edib_tag.startswith("#"):
        edib_tag = ""

    fungal_form = classify_fungal_form(row)
    cleaned_summary, tax_section, diag_features = clean_prose_and_extract(raw_summary)

    # Taxonomic rank note for group / complex entries
    tax_rank = ""
    if re.search(r"\bgroup$", sci, re.I):
        tax_rank = "Species Group"
    elif re.search(r"\bcomplex$", sci, re.I):
        tax_rank = "Species Complex"

    # Field-scoped morphology extraction (zero cross-field contamination!)
    cap_traits = dedupe_sorted(
        match_rules(cap, _CAP_SHAPE_RULES)
        + match_rules(cap, _CAP_SURFACE_RULES)
        + match_rules(cap, _CAP_MARGIN_RULES)
    )
    # Remove Cup-like hallucinations on non-cup fungi
    gill_traits = dedupe_sorted(
        match_rules(gills, _GILL_ATTACH_RULES)
        + match_rules(gills, _GILL_SPACE_RULES)
        + match_rules(gills, _GILL_OTHER_RULES)
    )
    # Resolve Close vs Distant only if both appear in conflicting generic notes
    # (keep legitimate ranges like "close to subdistant")
    if "Close" in gill_traits and "Distant" in gill_traits and not re.search(r"close\s+to\s+distant|close\s+or\s+distant", gills, re.I):
        gill_traits = [t for t in gill_traits if t != "Distant"]

    hymenophore: list[str] = list(gill_traits)
    if gills:
        hymenophore.append("Gills")
    if pores:
        hymenophore.append("Pores / Tubes")
    if fungal_form == "Tooth / Spine":
        hymenophore.append("Spines / Teeth")
    hymenophore = dedupe_sorted(hymenophore)

    stem_veil_traits = dedupe_sorted(
        match_rules(stem, _STEM_POS_RULES)
        + match_rules(stem, _STEM_SHAPE_RULES)
        + match_rules(stem, _STEM_INT_RULES)
        + match_rules(stem, _STEM_SURF_RULES)
        + match_rules(veil + " " + stem, _VEIL_RULES)
    )
    # Don't tag both "Ring (Annulus)" and "Skirt-Like Ring" redundantly; keep Skirt-Like if present? Keep both or canonicalize:
    if "Skirt-Like Ring" in stem_veil_traits and "Ring (Annulus)" in stem_veil_traits:
        stem_veil_traits = [t for t in stem_veil_traits if t != "Ring (Annulus)"]

    flesh_traits = dedupe_sorted(match_rules(flesh, _FLESH_TEXTURE_RULES))
    if "Thick Flesh" in flesh_traits and "Thin Flesh" in flesh_traits:
        # Resolve contradiction by checking dominant wording
        if re.search(r"\bthin\s+flesh|\bvery\s+thin\b", flesh, re.I) and not re.search(r"\bthick\s+flesh|\bthick\s+at\s+disc", flesh, re.I):
            flesh_traits = [t for t in flesh_traits if t != "Thick Flesh"]
        else:
            flesh_traits = [t for t in flesh_traits if t != "Thin Flesh"]
    if re.search(r"\b(?:latex|milky|milk\s+is|exudes\s+milk)\b", flesh + " " + gills + " " + raw_summary, re.I):
        flesh_traits.append("Exudes Latex / Milk")

    bruise_src = " ".join([flesh, gills, pores, stem, cap, " ".join(diag_features)])
    bruising_tags = dedupe_sorted([
        _BRUISE_CANON[m.group(1).lower()]
        for m in _BRUISING_RE.finditer(bruise_src)
        if m.group(1).lower() in _BRUISE_CANON
    ])
    flesh_and_bruising = dedupe_sorted(flesh_traits + bruising_tags)

    # Odor: check Odor column first; if empty/indistinct, also check diagnostic features for strong odors (e.g. phenol!)
    odor_tags = extract_odor(odor)
    if (not odor_tags or odor_tags == ["Mild / Indistinct Odor"]) and diag_features:
        diag_odor = match_rules(" ".join(diag_features), _ODOR_SPECIFIC_RULES)
        if diag_odor:
            odor_tags = dedupe_sorted(diag_odor)
    if (not odor_tags or odor_tags == ["Mild / Indistinct Odor"]) and raw_summary:
        # Narrow check for explicit "X odor" phrase in summary
        sum_odor_m = re.findall(r"\b(phenol|phenolic|almond|anise|licorice|farinaceous|mealy|garlic|bleach|chlorine|radish|fishy|coconut)\s+(?:odor|odour)\b", raw_summary, re.I)
        if sum_odor_m:
            odor_tags = dedupe_sorted(match_rules(" ".join(sum_odor_m), _ODOR_SPECIFIC_RULES))

    taste_tags = extract_taste(taste)
    spore_tags = extract_spore_print(spore)
    chem_tags = dedupe_sorted(match_rules(" ".join([cap, flesh, gills, pores, stem, micro, raw_summary]), _CHEM_RULES))

    # Ecology / substrate / hosts / habit / season / range
    eco_src = " ".join([hab, raw_summary])
    raw_hab_col = clean(row.get("Habitat / Host Tags"))
    trophic_tags = match_rules(eco_src, _TROPHIC_RULES)
    if re.search(r"\bsaprobic\b", raw_hab_col, re.I) and "Saprobic" not in trophic_tags:
        trophic_tags.append("Saprobic")
    if re.search(r"\bmycorrhizal\b", raw_hab_col, re.I) and "Mycorrhizal" not in trophic_tags:
        trophic_tags.append("Mycorrhizal")
    trophic_tags = dedupe_sorted(trophic_tags)

    substrate_tags = match_rules(hab, _SUBSTRATE_RULES)
    if re.search(r"\bwood\b", hab, re.I) or re.search(r"\bwood\b", raw_hab_col, re.I):
        if not any(t in substrate_tags for t in ("Logs", "Stumps", "Branches & Twigs", "Bark", "Buried Wood", "Wood Chips & Mulch")):
            substrate_tags.append("Wood")
    if re.search(r"\bconifer", hab + " " + raw_hab_col, re.I):
        substrate_tags.append("Conifer")
    if re.search(r"\b(?:hardwood|deciduous)", hab + " " + raw_hab_col, re.I):
        substrate_tags.append("Hardwood")
    # Dedupe Lawn vs Grassland carefully
    substrate_tags = dedupe_sorted(substrate_tags)

    host_trees = match_rules(hab + " " + " ".join(diag_features), _HOST_TREE_RULES)
    # Remove broad Hemlock/Cedar/Oak if specific Western Hemlock/Western Redcedar/Garry Oak is already present
    if "Western Hemlock" in host_trees and "Hemlock" in host_trees:
        host_trees.remove("Hemlock")
    if "Western Redcedar" in host_trees and "Cedar" in host_trees:
        host_trees.remove("Cedar")
    if "Garry Oak" in host_trees and "Oak" in host_trees:
        host_trees.remove("Oak")
    host_trees = dedupe_sorted(host_trees)

    habit_tags = dedupe_sorted(match_rules(hab, _HABIT_RULES))
    season_tags = dedupe_sorted(match_rules(hab, _SEASON_RULES))
    range_tags = dedupe_sorted(match_rules(raw_summary + " " + hab, _RANGE_RULES))

    # Extract concise dimensions
    cap_size = extract_dimension(cap)
    stem_size = extract_dimension(stem)
    fruiting_size = []
    if cap_size:
        fruiting_size.append(f"Cap: {cap_size}")
    if stem_size:
        fruiting_size.append(f"Stem: {stem_size}")

    # Canonical flat morphology_tags & habitat_tags for existing D1 filter dropdowns
    # Keep high-signal, non-redundant tags (no Coral on Xylaria, no Cup on Agaricus, no #ERROR!)
    morph_flat = dedupe_sorted(
        [t for t in cap_traits if t in ("Convex", "Flat", "Bell-Shaped", "Conic", "Umbonate", "Depressed / Funnel", "Fan / Kidney-Shaped", "Sticky / Viscid", "Scaly", "Dry", "Hygrophanous", "Wrinkled / Pitted", "Inrolled Margin", "Striate Margin")]
        + hymenophore
        + [t for t in stem_veil_traits if t in ("Lateral Stem", "Eccentric Stem", "Stemless / Sessile", "Bulbous", "Club-Shaped", "Equal Stem", "Tapered", "Rooting", "Branched / Antler-Like", "Hollow", "Solid", "Reticulate (Netted)", "Ring (Annulus)", "Skirt-Like Ring", "Volva", "Cortina", "Universal Veil")]
        + [t for t in flesh_and_bruising if t in ("Exudes Latex / Milk", "Gelatinous", "Tough / Leathery", "Fragile / Brittle", "Thick Flesh", "Thin Flesh") or t.startswith("Bruises ")]
        + [t for t in odor_tags if t != "Mild / Indistinct Odor"]
        + [t for t in taste_tags if t != "Mild Taste"]
        + spore_tags
        + ([chem_tags[0]] if False else [t for t in chem_tags if t in ("Amyloid Spores", "Inamyloid Spores", "Dextrinoid Spores", "KOH Yellow", "KOH Red / Pink / Vinaceous", "KOH Green / Blue", "FeSO4 Reaction")])
    )

    hab_flat = dedupe_sorted(
        trophic_tags
        + substrate_tags
        + season_tags
    )

    # Assemble details_json preserving enriched D1 keys
    details: dict = {}
    if cleaned_summary:
        details["Summary"] = cleaned_summary
    if diag_features:
        details["Diagnostic Features"] = diag_features
    if tax_section:
        details["Taxonomic Section"] = tax_section
    if tax_rank:
        details["Taxonomic Rank"] = tax_rank
    if edib:
        details["Edibility"] = edib
    if cap:
        details["Cap"] = cap
    if gills:
        details["Gills"] = gills
    if pores:
        details["Pores"] = pores
    if stem:
        details["Stem"] = stem
    if veil:
        details["Veil"] = veil
    if flesh:
        details["Flesh"] = flesh
    if odor:
        details["Odor"] = odor
    if taste:
        details["Taste"] = taste
    if spore:
        details["Spore Deposit"] = spore
    if hab:
        details["Habitat / Range"] = hab
    if similar:
        details["Similar Species"] = similar
    if micro:
        details["Microscopic"] = micro

    # Structured Trait Groups (aligned with js/taxa-explorer.js fungi modal — compact, zero duplication!)
    trait_groups: dict[str, list[str]] = {}
    if fungal_form:
        trait_groups["Fruiting Form"] = [fungal_form]
    if cap_traits:
        trait_groups["Cap"] = cap_traits
    if hymenophore:
        trait_groups["Gills & Underside"] = hymenophore
    if stem_veil_traits:
        trait_groups["Stem & Veil"] = stem_veil_traits
    if flesh_and_bruising:
        trait_groups["Flesh & Bruising"] = flesh_and_bruising
    if chem_tags:
        trait_groups["Chemical Reactions"] = chem_tags
    odor_taste = dedupe_sorted(odor_tags + taste_tags)
    if odor_taste:
        trait_groups["Odor & Taste"] = odor_taste
    if spore_tags:
        trait_groups["Spore Print"] = spore_tags
    if fruiting_size:
        trait_groups["Fruiting Size"] = fruiting_size
    if trophic_tags:
        trait_groups["Trophic Role"] = trophic_tags
    if substrate_tags:
        trait_groups["Substrate"] = substrate_tags
    if host_trees:
        trait_groups["Host Trees"] = host_trees
    if habit_tags:
        trait_groups["Growth Habit"] = habit_tags
    if season_tags:
        trait_groups["Fruiting Season"] = season_tags
    if range_tags:
        trait_groups["Distribution Regions"] = range_tags
    if trait_groups:
        details["Trait Groups"] = trait_groups

    # Preserve existing D1 enriched fields verbatim!
    if snap:
        for d1_col, json_key in [
            ("assoc_links", "Associated Plant Links"),
            ("assoc_plants", "Associated Plants"),
            ("host_links", "Host Plant Links"),
            ("host_plants", "Host Plants"),
            ("photo_url", "Photo URL"),
            ("photo_attr", "Photo Attribution"),
            ("inat_id", "iNaturalist Taxon ID"),
            ("wiki_url", "Wikipedia URL"),
        ]:
            val = snap.get(d1_col)
            if val is not None and val != "" and val != "null":
                if isinstance(val, str) and (val.startswith("[") or val.startswith("{")):
                    try:
                        details[json_key] = json.loads(val)
                        continue
                    except json.JSONDecodeError:
                        pass
                details[json_key] = val

    return {
        "scientific_name": sci,
        "family": fam,
        "species_group": fungal_form,
        "edibility_tag": edib_tag,
        "morphology_tags": ", ".join(morph_flat),
        "habitat_tags": ", ".join(hab_flat),
        "summary": cleaned_summary,
        "details": details,
        "tax_section": tax_section,
        "diag_count": len(diag_features),
        "assoc_preserved": "Associated Plant Links" in details,
    }


def run_wrangler_sql(sql_file: str, remote: bool, cwd: str) -> None:
    target = "--remote" if remote else "--local"
    nvm_prefix = 'export NVM_DIR="$HOME/.config/nvm" && [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" && '
    cmd = f'{nvm_prefix}npx wrangler d1 execute plantproject-db {target} --yes --file="{sql_file}"'
    res = subprocess.run(["bash", "-lc", cmd], cwd=cwd, capture_output=True, text=True)
    if res.returncode != 0:
        print(res.stdout, file=sys.stderr)
        print(res.stderr, file=sys.stderr)
        raise RuntimeError(f"wrangler d1 execute failed for {sql_file}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tsv", default=DEFAULT_TSV)
    ap.add_argument("--snapshot", default="")
    ap.add_argument("--remote", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--verify-samples", action="store_true")
    ap.add_argument("--chunk-size", type=int, default=DEFAULT_CHUNK)
    args = ap.parse_args()

    snap_by_slug: dict[str, dict] = {}
    if args.snapshot and os.path.exists(args.snapshot):
        with open(args.snapshot, encoding="utf-8") as sf:
            parsed = json.load(sf)
        rows_json = parsed[0]["results"] if isinstance(parsed, list) else parsed.get("results", [])
        for r in rows_json:
            snap_by_slug[r["slug"]] = r
        print(f"Loaded D1 snapshot: {len(snap_by_slug):,} rows ({sum(1 for r in snap_by_slug.values() if r.get('assoc_links'))} with Associated Plant Links)")

    with open(args.tsv, encoding="utf-8", errors="replace", newline="") as f:
        rows = list(csv.DictReader(f, delimiter="\t"))

    seen_slugs: dict[str, int] = {}
    enriched_by_slug: dict[str, dict] = {}
    form_counts: Counter[str] = Counter()
    stats: Counter[str] = Counter()

    for row in rows:
        sci = clean(row.get("Scientific Name"))
        if not sci:
            continue
        base_slug = f"fungi:{slugify(sci)}"
        seen_slugs[base_slug] = seen_slugs.get(base_slug, 0) + 1
        slug = base_slug if seen_slugs[base_slug] == 1 else f"{base_slug}-{seen_slugs[base_slug]}"
        e = enrich_row(row, snap_by_slug.get(slug))
        enriched_by_slug[slug] = e
        form_counts[e["species_group"]] += 1

        s = e["summary"]
        d = e["details"]
        if re.search(r"^\s*Section\s+[A-Z]", s):
            stats["rem_section_lead"] += 1
        if _SEE_TABLE_RE.search(s):
            stats["rem_see_table"] += 1
        if _NOT_AVAIL_RE.search(s):
            stats["rem_not_avail"] += 1
        if "#ERROR!" in e["morphology_tags"] or "#ERROR!" in e["habitat_tags"]:
            stats["rem_error_tag"] += 1
        if e["diag_count"]:
            stats["diag_features_rows"] += 1
        if e["tax_section"]:
            stats["tax_section_extracted"] += 1
        tg = d.get("Trait Groups", {})
        if tg.get("Fruiting Season"):
            stats["has_season"] += 1
        if tg.get("Growth Habit"):
            stats["has_habit"] += 1
        if tg.get("Trophic Role"):
            stats["has_trophic"] += 1
        if tg.get("Host Trees"):
            stats["has_host_trees"] += 1
        if tg.get("Chemical Reactions"):
            stats["has_chem"] += 1
        if tg.get("Substrate"):
            stats["has_substrate"] += 1
        if tg.get("Distribution Regions"):
            stats["has_range"] += 1
        if tg.get("Fruiting Size"):
            stats["has_size"] += 1
        if e["assoc_preserved"]:
            stats["assoc_preserved"] += 1
        if d.get("Taxonomic Rank"):
            stats["species_group_complex"] += 1

    print(f"\nENRICHED {len(enriched_by_slug):,} FUNGI ROWS")
    print("Fungal Form (species_group) distribution:")
    for k, v in form_counts.most_common():
        print(f"  {k}: {v}")

    print("\nCleanup & extraction checks:")
    for k in [
        "rem_section_lead", "rem_see_table", "rem_not_avail", "rem_error_tag",
        "tax_section_extracted", "diag_features_rows", "species_group_complex",
        "has_season", "has_habit", "has_trophic", "has_substrate",
        "has_host_trees", "has_chem", "has_range", "has_size", "assoc_preserved",
    ]:
        print(f"  {k}: {stats[k]}")

    if args.verify_samples:
        sample_slugs = [
            "fungi:agaricus-hondensis",
            "fungi:agaricus-diminutivus-group",
            "fungi:agaricus-deardorffensis-group",
            "fungi:resupinatus-applicatus-group",
            "fungi:dendrocollybia-racemosa",
            "fungi:xylaria-hypoxylon",
            "fungi:amanita-muscaria-group",
            "fungi:cantharellus-formosus",
        ]
        print("\n── SPOT CHECK SAMPLES ──")
        for sl in sample_slugs:
            e = enriched_by_slug.get(sl)
            if not e:
                continue
            d = e["details"]
            print(f"\n[{sl}] form={e['species_group']!r} rank={d.get('Taxonomic Rank', '')!r} sec={d.get('Taxonomic Section', '')!r} diag={len(d.get('Diagnostic Features', []))} assoc={e['assoc_preserved']}")
            print(f"  odor={d.get('Odor Tags')} taste={d.get('Taste Tags')} spore={d.get('Spore Print Tags')}")
            print(f"  flesh={d.get('Flesh & Bruising Tags')} chem={d.get('Chemical Reactions', [])[:4]}")
            print(f"  trophic={d.get('Trophic Role')} season={d.get('Fruiting Season')} habit={d.get('Growth Habit')}")
            print(f"  hosts={d.get('Host Trees')} sub={d.get('Substrate Tags', [])[:6]}")
            print(f"  morph_flat={e['morphology_tags'][:180]}")
            print(f"  summary={e['summary'][:200]!r}")

    if args.dry_run:
        return

    # Fail-safe: refuse to execute remote update without snapshot when snapshot expected
    if args.remote and not snap_by_slug:
        raise RuntimeError("Refusing --remote write without --snapshot (required to preserve Associated Plant Links).")

    stmts: list[str] = []
    for slug, e in enriched_by_slug.items():
        details_json = json.dumps(e["details"], ensure_ascii=False, separators=(",", ":"))
        stmts.append(
            "UPDATE bc_taxa SET "
            f"species_group = {sql_str(e['species_group'])}, "
            f"edibility_tag = {sql_str(e['edibility_tag'])}, "
            f"morphology_tags = {sql_str(e['morphology_tags'])}, "
            f"habitat_tags = {sql_str(e['habitat_tags'])}, "
            f"summary = {sql_str(e['summary'])}, "
            f"details_json = {sql_str(details_json)} "
            f"WHERE slug = {sql_str(slug)};"
        )

    cwd = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    chunks = [stmts[i : i + args.chunk_size] for i in range(0, len(stmts), args.chunk_size)]
    with tempfile.TemporaryDirectory(prefix="bc_fungi_enrich_") as tmpdir:
        for idx, chunk in enumerate(chunks, start=1):
            path = os.path.join(tmpdir, f"fungi_{idx:03d}.sql")
            with open(path, "w", encoding="utf-8") as f:
                f.write("\n".join(chunk) + "\n")
            print(f"[{idx}/{len(chunks)}] Applying {len(chunk)} updates...", flush=True)
            run_wrangler_sql(path, args.remote, cwd)

        fts_path = os.path.join(tmpdir, "rebuild_fts.sql")
        with open(fts_path, "w", encoding="utf-8") as f:
            f.write("INSERT INTO bc_taxa_fts(bc_taxa_fts) VALUES('rebuild');\n")
        print("Rebuilding bc_taxa_fts...", flush=True)
        run_wrangler_sql(fts_path, args.remote, cwd)

    print("Fungi enrichment complete!")


if __name__ == "__main__":
    main()
