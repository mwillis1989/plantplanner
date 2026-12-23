#!/usr/bin/env python3
"""
enrich_fungi_v2_d1.py

Deep, field-scoped, negation-safe prose cleaner and structured tag extractor for all
2,348 BC fungi rows in Cloudflare D1 (`bc_taxa`).

Reads a live D1 snapshot JSON so existing admin-created custom `Trait Groups`
(e.g., "Fruit Bodies"), `Associated Plant Links`, `Photo URL`, and other enriched
keys are 100% preserved.

Usage:
  python3 scripts/enrich_fungi_v2_d1.py <d1_fungi_live.json> --dry-run --verify-samples
  python3 scripts/enrich_fungi_v2_d1.py <d1_fungi_live.json> --out-dir <sql_dir>
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

# Auto-managed Trait Group keys (recomputed cleanly); any OTHER key in details["Trait Groups"]
# (such as custom admin-created sections like "Fruit Bodies") is preserved verbatim!
AUTO_TRAIT_GROUPS = {
    "Fruiting Form",
    "Fruiting Size",
    "Colour & Pigmentation",
    "Fruitbody & Surface",
    "Cap",
    "Gills & Underside",
    "Pores, Tubes & Spines",
    "Stem & Veil",
    "Flesh & Bruising",
    "Chemical Reactions",
    "Odor & Taste",
    "Spore Print",
    "Microscopic",
    "Trophic Role",
    "Substrate",
    "Host Trees",
    "Growth Habit",
    "Fruiting Season",
    "Distribution Regions",
    "Edibility Notes",
}

ECOLOGY_NON_MORPH_GROUPS = {
    "Trophic Role",
    "Substrate",
    "Host Trees",
    "Growth Habit",
    "Fruiting Season",
    "Distribution Regions",
    "Edibility Notes",
    "Fruiting Size",
    "Fruiting Form",
}


CANON_SYNONYMS: dict[str, str] = {
    "flat": "Flat / Plane",
    "bulbous": "Bulbous Base",
    "club-shaped base": "Club-Shaped",
    "hollow": "Hollow Stem",
    "stuffed": "Stuffed Stem",
    "solid": "Solid Stem",
    "tapered": "Tapered Stem",
    "rooting": "Rooting / Pseudorhiza",
    "skirt-like ring": "Skirt-Like / Pendant Ring",
    "universal veil patches / warts": "Universal Veil",
    "phenol odor": "Phenol / Chemical Odor",
    "anise odor": "Anise / Almond Odor",
    "almond odor": "Anise / Almond Odor",
    "farinaceous odor": "Farinaceous / Mealy Odor",
    "garlic odor": "Garlic / Onion Odor",
    "bleach odor": "Bleach / Chlorine Odor",
    "radish odor": "Radish / Earthy Odor",
    "fishy odor": "Fishy / Shellfish Odor",
    "fruity odor": "Fruity / Apricot Odor",
    "foul odor": "Foul / Unpleasant Odor",
    "sweet odor": "Sweet / Maple Odor",
    "smooth": "Smooth / Bald",
    "velvety": "Velvety / Tomentose",
    "cortina": "Cortina (Cobweb Veil)",
    "ring": "Ring (Annulus)",
    "lawn": "Lawn & Turf",
    "lawn / turf": "Lawn & Turf",
    "dung": "Dung & Manure",
    "dung / coprophilous": "Dung & Manure",
    "litter": "Litter & Needles",
    "soil": "Soil & Humus",
    "moss": "Moss & Sphagnum",
    "pasture / meadow": "Pasture & Meadow",
    "woodchips / mulch": "Wood Chips & Mulch",
    "wood chips / mulch": "Wood Chips & Mulch",
    "branches / twigs": "Branches & Twigs",
    "sand / dunes": "Sand & Dunes",
}


def dedupe_sorted(items: list[str]) -> list[str]:
    seen: dict[str, str] = {}
    for raw in items:
        s = re.sub(r"\s+", " ", str(raw or "")).strip()
        if not s or s.startswith("#"):
            continue
        k = s.lower()
        s = CANON_SYNONYMS.get(k, s)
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


def fix_text_glitches(text: str | None) -> str:
    s = str(text or "").strip()
    if not s:
        return ""
    # Fix literal ."nCapital, .n1), !nThe newline corruption
    s = re.sub(r'([.!?:]["\'”’\)\]]?)\s*n([A-Z0-9])', r"\1 \2", s)
    # Fix escaped \n sequences
    s = s.replace("\\n", " ")
    # Fix double commas ("WA and ID,, OR" -> "WA and ID, OR")
    s = re.sub(r"\s*,\s*,+\s*", ", ", s)
    # Strip [See ... Table] legacy MatchMaker cross-refs
    s = re.sub(r"\[See\s+[^\]]+\]\s*", "", s, flags=re.I)
    # Strip leading "Not available"
    s = re.sub(r"^\s*Not\s+available\.?\s*", "", s, flags=re.I)
    # Strip leading "Sporocarp morphology:"
    s = re.sub(r"^\s*Sporocarp\s+morphology\s*:\s*\**\s*", "", s, flags=re.I)
    s = re.sub(r"\s{2,}", " ", s).strip()
    return s


def clean_summary_and_extract_diag(raw_summary: str, existing_diag: list[str] | None) -> tuple[str, str, list[str]]:
    s = fix_text_glitches(raw_summary)
    tax_section = ""
    sec_m = re.match(r"^\s*Section\s+([A-Z][A-Za-z-]+(?:\s+[A-Za-z-]+)?)\s*[.:;–—-]?\s*", s)
    if sec_m:
        tax_section = sec_m.group(1).strip()
        s = s[sec_m.end():].strip()

    diag: list[str] = [fix_text_glitches(x) for x in (existing_diag or []) if fix_text_glitches(x)]

    # Parse numbered 1) ... 2) ... diagnostic lists if not already extracted
    if not diag:
        num_m = re.search(
            r"(?:(?:Diagnostic|Distinguishing|Key)\s+(?:features|traits|characters)|Features\s+of\s+[^.:]{2,50}|is\s+distinguished\s+by|is\s+characterized\s+by)\s*(?:include\s*)?:?\s*(1\)\s*.+)",
            s,
            re.I,
        )
        if num_m:
            block = num_m.group(1)
            # Cut at end of the sentence containing the last numbered item
            end_m = re.search(r"\.\s+[A-Z](?!\))", block)
            tail = block[: end_m.start() + 1] if end_m else block
            parts = re.split(r"(?:,\s*(?:and\s+)?|\s+and\s+|\s+)\d+\)\s*", re.sub(r"^1\)\s*", "", tail))
            items = [re.sub(r"^[,;:\s]+|[,;.\s]+$", "", p).strip() for p in parts]
            items = [p[0].upper() + p[1:] for p in items if 4 <= len(p) <= 180]
            if len(items) >= 2:
                diag = items

    # Parse unnumbered "Key traits include A, B, C, and D." / "Diagnostic features include A, B, and C."
    if not diag:
        inc_m = re.search(
            r"(?:Key\s+traits|Diagnostic\s+features|Distinguishing\s+features|Features\s+of\s+[^.:]{2,45})\s+include\s+([^.]{20,520})\.",
            s,
            re.I,
        )
        if inc_m:
            clause = inc_m.group(1).strip()
            # Split on semicolons first if present, else commas + ", and "
            if ";" in clause:
                raw_parts = re.split(r"\s*;\s*(?:and\s+)?", clause)
            else:
                raw_parts = re.split(r",\s*(?:and\s+|plus\s+)?|\s+plus\s+", clause)
            items = []
            for p in raw_parts:
                p = re.sub(r"^(?:and\s+|a\s+|an\s+)?", "", p.strip(), flags=re.I)
                p = re.sub(r"[,;.\s]+$", "", p).strip()
                # Skip tiny fragments or bibliographic citations
                if 5 <= len(p) <= 150 and not re.match(r"^(?:BC|WA|OR|ID|AB|CA|AK|MT)$", p):
                    items.append(p[0].upper() + p[1:])
            if len(items) >= 3:
                diag = items[:10]

    return s, tax_section, diag


def rx(pattern: str) -> re.Pattern[str]:
    return re.compile(pattern, re.I)


# --- Rule Tables (Field-Scoped & Negation-Safe) ---

COLOR_RULES = [
    ("White / Pale", rx(r"\b(?:white|whitish|ivory|chalky[- ]white|pure\s+white|snow[- ]white|pallid)\b")),
    ("Cream / Buff", rx(r"\b(?:cream|creamy|buff|ochre[- ]buff|pale\s+buff|chamois)\b")),
    ("Yellow", rx(r"\b(?:yellow|yellowish|golden|lemon|sulphur|sulfur|citrine|chrome[- ]yellow|ochre[- ]yellow)\b")),
    ("Orange", rx(r"\b(?:orange|apricot|tangerine|peach|saffron)\b")),
    ("Red / Crimson", rx(r"\b(?:crimson|scarlet|brick[- ]red|blood[- ]red|deep\s+red|bright\s+red|red\b(?!-?brown|dish-?brown))\b")),
    ("Pink / Rose", rx(r"\b(?:pink|pinkish|rosy|rose[- ]colored|salmon|flesh[- ]colored|vinaceous)\b")),
    ("Brown / Tan", rx(r"\b(?:brown|brownish|tan|fawn|hazel|chestnut|umber|sepia|tawny|snuff[- ]brown)\b")),
    ("Dark Brown / Chocolate", rx(r"\b(?:dark\s+brown|chocolate|deep\s+brown|blackish[- ]brown|date[- ]brown|bistre|fuscous)\b")),
    ("Reddish-Brown / Cinnamon", rx(r"\b(?:reddish[- ]brown|red[- ]brown|cinnamon|rust|rusty|ferruginous|mahogany|bay[- ]brown|rufous|coppery)\b")),
    ("Yellow-Brown / Ochre", rx(r"\b(?:yellow[- ]brown|yellowish[- ]brown|ochre|ochraceous|honey[- ]colored|amber|caramel)\b")),
    ("Gray / Ash", rx(r"\b(?:gray|grey|grayish|greyish|ash[- ]gray|ashy|slate|mouse[- ]gray|smoky|drab|cinereous|plumbeous|livid)\b")),
    ("Blue / Bluish", rx(r"\b(?:blue|bluish|sky[- ]blue|steel[- ]blue|grayish[- ]blue|blue[- ]gray|blue[- ]green|aeruginous)\b")),
    ("Dark Blue / Indigo", rx(r"\b(?:dark\s+blue|indigo|deep\s+blue|bluish[- ]black|navy[- ]blue)\b")),
    ("Purple / Violet", rx(r"\b(?:purple|purplish|violet|lilac|lavender|amethyst|violaceous|plum[- ]colored)\b")),
    ("Green / Olive", rx(r"\b(?:green|greenish|olive|olivaceous|verdigris|emerald)\b")),
    ("Black / Dark", rx(r"\b(?:black|blackish|jet[- ]black|sooty|charcoal|carbonaceous|ebony)\b")),
    ("Translucent / Watery", rx(r"\b(?:translucent|hyaline|watery[- ]white|glassy)\b")),
    ("Zonate / Banded", rx(r"\b(?:zonate|concentric\s+zones?|banded)\b")),
    ("Darkening with Age", rx(r"\b(?:darken(?:s|ing)\s+(?:with|in)\s+age|darkening\s+at\s+maturity|becoming\s+black|eventually\s+becoming\s+black)\b")),
]

FRUITBODY_SURFACE_RULES = [
    ("Resupinate / Effused", rx(r"\b(?:resupinate|effused|crust[- ]like|corticioid|flat\s+on\s+wood)\b")),
    ("Bracket / Shelf", rx(r"\b(?:bracket|shelf[- ]like|conk|hoof[- ]shaped|ungulate|semicircular|dimidiate)\b")),
    ("Cup / Saucer", rx(r"\b(?:cup[- ]shaped|saucer[- ]shaped|disc[- ]shaped|goblet[- ]shaped|apotheci|minute[^.]{0,30}cups?)\b")),
    ("Antler / Forked", rx(r"\b(?:antler[- ]?like|forked\s+at\s+tip|sparsely\s+branched|coral[- ]like)\b")),
    ("Club-Shaped", rx(r"\b(?:club[- ]?shaped|clavate|cylindric(?:al)?\s+to\s+club)\b")),
    ("Globose / Cushion", rx(r"\b(?:globose|ball[- ]shaped|pear[- ]shaped|cushion[- ]shaped|pulvinate|turbinate)\b")),
    ("Perennial", rx(r"\bperennial\b")),
    ("Annual", rx(r"\bannual\b")),
    ("Waxy / Ceraceous", rx(r"\b(?:waxy|ceraceous|subceraceous)\b")),
    ("Membranous", rx(r"\b(?:membranous|submembranous|pellicular|papery)\b")),
    ("Crustose / Hard", rx(r"\b(?:crustose|hard\s+crust|horny|bony|woody\s+crust)\b")),
    ("Carbonaceous", rx(r"\b(?:carbonaceous|charcoal[- ]like|black\s+stroma)\b")),
    ("Cracked / Rimose", rx(r"\b(?:cracked|rimose|areolate|tessellate|fissured)\b")),
    ("Pruinose / Powdery", rx(r"\b(?:pruinose|powdery|mealy\s+surface|farinose|bloom)\b")),
    ("Hairy / Hirsute", rx(r"\b(?:hirsute|hairy|strigose|hispid|setose|hairs\s+on\s+margin)\b")),
    ("Velvety / Tomentose", rx(r"\b(?:velvety|tomentose|felty|woolly|villose|pubescent)\b")),
    ("Reflexed Margin", rx(r"\b(?:reflexed|effused[- ]reflexed|upturned\s+margin)\b")),
    ("Warty / Tuberculate", rx(r"\b(?:warty|tuberculate|papillate|verrucose\s+surface|odontioid)\b")),
    ("Gelatinous / Wobbly", rx(r"\b(?:gelatinous|tremelloid|jelly[- ]like|wobbly|rubbery)\b")),
]

CAP_RULES = [
    ("Convex", rx(r"\bconvex\b")),
    ("Flat / Plane", rx(r"\b(?:flat|plane|flattened|expanded)\b")),
    ("Bell-Shaped", rx(r"\b(?:bell[- ]shaped|campanulate)\b")),
    ("Conic", rx(r"\bconic(?:al)?\b")),
    ("Umbonate", rx(r"\b(?:umbonate|umbo|central\s+knob)\b")),
    ("Depressed / Funnel", rx(r"\b(?:depressed|funnel[- ]shaped|infundibuliform|umbilicate|vase[- ]shaped)\b")),
    ("Fan / Kidney-Shaped", rx(r"\b(?:fan[- ]shaped|kidney[- ]shaped|shell[- ]shaped|flabelliform|conchate|petaloid|spatulate)\b")),
    ("Dry", rx(r"\bdry\b")),
    ("Sticky / Viscid", rx(r"\b(?:viscid|slimy|sticky|glutinous|lubricous)\b")),
    ("Scaly", rx(r"\b(?:scaly|scales|squamulose|shaggy|scurfy)\b")),
    ("Fibrillose", rx(r"\b(?:fibrillose|fibrils|silky[- ]fibrillose|streaked)\b")),
    ("Smooth / Bald", rx(r"\b(?:smooth|bald|glabrous)\b")),
    ("Velvety / Tomentose", rx(r"\b(?:velvety|tomentose|felty|woolly|hairy|villose|pubescent)\b")),
    ("Hygrophanous", rx(r"\bhygrophanous\b")),
    ("Wrinkled / Pitted", rx(r"\b(?:wrinkled|rugose|pitted|honeycomb|corrugated|veined)\b")),
    ("Striate Margin", rx(r"\b(?:striate|translucent[- ]striate|grooved\s+margin|plicate|sulcate)\b")),
    ("Inrolled Margin", rx(r"\b(?:inrolled|incurved\s+margin|enrolled)\b")),
    ("Wavy / Lobed Margin", rx(r"\b(?:wavy|undulate|lobed|scalloped|split\s+margin)\b")),
    ("Cracking / Areolate", rx(r"\b(?:areolate|rimose|cracking\s+in\s+age|cracked)\b")),
]

GILL_RULES = [
    ("Free", rx(r"\bfree\b")),
    ("Adnate", rx(r"\b(?:adnate|broadly\s+attached)\b")),
    ("Adnexed", rx(r"\badnexed\b")),
    ("Notched / Sinuate", rx(r"\b(?:notched|sinuate|emarginate)\b")),
    ("Decurrent", rx(r"\bdecurrent\b")),
    ("Crowded", rx(r"\bcrowded\b")),
    ("Close", rx(r"\bclose\b")),
    ("Subdistant", rx(r"\bsubdistant\b")),
    ("Distant", rx(r"\b(?:distant|well[- ]spaced|widely\s+spaced)\b")),
    ("Forked / Branched", rx(r"\b(?:forked|branched|dichotomous)\b")),
    ("Cross-Veined", rx(r"\b(?:anastomosing|interveined|cross[- ]veined)\b")),
    ("Serrated / Toothed Edge", rx(r"\b(?:serrate|serrulate|saw[- ]toothed|denticulate|eroded\s+edge)\b")),
    ("Marginate / Colored Edge", rx(r"\b(?:marginate|darker\s+edge|colored\s+edge|edges?\s+dark|edges?\s+white|edges?\s+whitish)\b")),
    ("Deliquescing (Inky)", rx(r"\b(?:deliquesc|dissolving\s+into\s+ink|inky\s+fluid|liquefy)\b")),
]

PORE_SPINE_RULES = [
    ("Round Pores", rx(r"\b(?:round|circular)\s+pores?\b|\bpores?\s+(?:round|circular)\b")),
    ("Angular Pores", rx(r"\bangular\b")),
    ("Maze-Like / Daedaloid Pores", rx(r"\b(?:daedaloid|maze[- ]like|labyrinthine|sinuous\s+pores?)\b")),
    ("Elongated / Slot Pores", rx(r"\b(?:elongated|slot[- ]like|radially\s+elongated|lamellate\s+pores?)\b")),
    ("Tiny Pores (> 4/mm)", rx(r"\b(?:tiny|minute|very\s+small)\s+pores?\b|\b[5-9]\s*[-–]\s*\d+\s*(?:pores?)?\s*per\s*mm\b")),
    ("Large Pores (< 2/mm)", rx(r"\b(?:large|wide|coarse)\s+pores?\b|\b1\s*[-–]\s*2\s*(?:pores?)?\s*per\s*mm\b")),
    ("White / Pale Pores", rx(r"\b(?:white|whitish|cream|ivory|pallid)\b")),
    ("Yellow Pores", rx(r"\b(?:yellow|yellowish|olive[- ]yellow|lemon)\b")),
    ("Brown Pores", rx(r"\b(?:brown|cinnamon|rusty|dark\s+brown|gray[- ]brown)\b")),
    ("Red / Orange Pores", rx(r"\b(?:red|orange|pink|crimson|reddish)\b")),
    ("Separable Tube Layer", rx(r"\b(?:separable|easily\s+separated|peels\s+away)\b")),
    ("Decurrent Pores", rx(r"\bdecurrent\b")),
]

STEM_VEIL_RULES = [
    ("Central Stem", rx(r"\bcentral\b")),
    ("Lateral Stem", rx(r"\blateral\b")),
    ("Eccentric Stem", rx(r"\b(?:eccentric|off[- ]center|pseudostem)\b")),
    ("Stemless / Sessile", rx(r"\b(?:stemless|sessile|lacking\s+a?\s*stem|stem\s+absent|absent\s+or\s+inconspicuous\s+stem)\b")),
    ("Equal Stem", rx(r"\bequal\b")),
    ("Bulbous Base", rx(r"\b(?:bulbous|swollen\s+base|abrupt\s+bulb|marginate\s+bulb)\b")),
    ("Club-Shaped Base", rx(r"\b(?:club[- ]shaped|clavate)\b")),
    ("Tapered Stem", rx(r"\btaper(?:ed|ing)\b")),
    ("Rooting / Pseudorhiza", rx(r"\b(?:rooting|pseudorhiza|taproot|deeply\s+rooting)\b")),
    ("Branched / Antler-Like", rx(r"\b(?:side\s+branches|branched|antler[- ]?like|forked)\b")),
    ("Solid Stem", rx(r"\bsolid\b")),
    ("Stuffed Stem", rx(r"\bstuffed\b")),
    ("Hollow Stem", rx(r"\bhollow\b")),
    ("Smooth Stem", rx(r"\b(?:smooth|bald|glabrous)\b")),
    ("Scaly / Shaggy Stem", rx(r"\b(?:scaly|shaggy|scabers|scabrous|squamulose|floccose)\b")),
    ("Fibrillose Stem", rx(r"\b(?:fibrillose|silky[- ]fibrillose|fibrous|striate)\b")),
    ("Hairy / Strigose Stem", rx(r"\b(?:hairy|strigose|velvety|tomentose|woolly)\b")),
    ("Sticky / Viscid Stem", rx(r"\b(?:viscid|slimy|sticky|glutinous)\b")),
    ("Reticulate (Netted)", rx(r"\b(?:reticulate|netted|net[- ]like)\b")),
    ("Glandular Dots", rx(r"\bglandular\s+dots?\b")),
]

VEIL_SPECIFIC_RULES = [
    ("Skirt-Like / Pendant Ring", rx(r"\b(?:pendant|pendulous|skirt[- ]like|hanging\s+ring|flaring\s+ring)\b")),
    ("Superior / Apical Ring", rx(r"\b(?:superior|supramedian|apical\s+ring|upper\s+stem\s+ring)\b")),
    ("Inferior Ring", rx(r"\b(?:inferior\s+ring|submedian|lower\s+ring)\b")),
    ("Double Ring", rx(r"\b(?:double\s+ring|cogwheel|sheathing\s+ring|two[- ]layered\s+ring)\b")),
    ("Floccose / Cottony Veil", rx(r"\b(?:floccose|cottony|woolly|cobwebby)\b")),
    ("Membranous Ring", rx(r"\b(?:membranous\s+ring|persistent\s+ring|felty\s+ring|thick\s+ring)\b")),
    ("Volva", rx(r"\b(?:volva|saccate\s+volva|cup[- ]like\s+volva|basal\s+cup)\b")),
    ("Cortina (Cobweb Veil)", rx(r"\b(?:cortina|cobweb(?:by)?\s+veil)\b")),
    ("Universal Veil Patches / Warts", rx(r"\b(?:universal\s+veil|warts\s+on\s+cap|veil\s+patches|veil\s+remnants)\b")),
]

FLESH_TEXTURE_RULES = [
    ("Thick Flesh", rx(r"\bthick\b")),
    ("Thin Flesh", rx(r"\bthin\b")),
    ("Firm / Solid", rx(r"\b(?:firm|compact|hard|solid)\b")),
    ("Tough / Leathery", rx(r"\b(?:tough|leathery|pliable|elastic|rubbery|cartilaginous)\b")),
    ("Woody / Corky", rx(r"\b(?:woody|corky|punky|suberose)\b")),
    ("Fragile / Brittle", rx(r"\b(?:fragile|brittle|chalky|crumbly|delicate)\b")),
    ("Gelatinous", rx(r"\bgelatinous\b")),
    ("Watery", rx(r"\bwatery\b")),
    ("White Flesh", rx(r"\b(?:white|whitish|pallid)\b")),
    ("Yellow Flesh", rx(r"\b(?:yellow|yellowish|pale\s+yellow)\b")),
    ("Brown Flesh", rx(r"\b(?:brown|brownish|cinnamon|rusty)\b")),
    ("Red / Orange Flesh", rx(r"\b(?:reddish|orange|pinkish|vinaceous)\b")),
]

BRUISE_PAT = re.compile(
    r"(?<!not\s)(?<!never\s)(?<!non-)\b(?:bruis\w*|stain\w*|turn\w*|chang\w*)\s+(?:\w+\s+){0,3}"
    r"(yellow|yellowish|chrome|blue|bluish|indigo|green|greenish|red|reddish|pink|pinkish|vinaceous|orange|brown|brownish|black|blackish|gray|grayish)\b",
    re.I,
)
BRUISE_MAP = {
    "yellow": "Bruises Yellow", "yellowish": "Bruises Yellow", "chrome": "Bruises Yellow",
    "blue": "Bruises Blue", "bluish": "Bruises Blue", "indigo": "Bruises Blue",
    "green": "Bruises Green", "greenish": "Bruises Green",
    "red": "Bruises Red / Pink", "reddish": "Bruises Red / Pink", "pink": "Bruises Red / Pink",
    "pinkish": "Bruises Red / Pink", "vinaceous": "Bruises Red / Pink", "orange": "Bruises Orange",
    "brown": "Bruises Brown / Black", "brownish": "Bruises Brown / Black",
    "black": "Bruises Brown / Black", "blackish": "Bruises Brown / Black",
    "gray": "Bruises Brown / Black", "grayish": "Bruises Brown / Black",
}

CHEM_RULES = [
    ("KOH Yellow", rx(r"\bKOH\b[^.;]{0,45}\b(?:yellow|yellowish|orange[- ]yellow|gold)\b")),
    ("KOH Red / Pink / Vinaceous", rx(r"\bKOH\b[^.;]{0,45}\b(?:red|reddish|pink|purple|violet|magenta|vinaceous|rose)\b")),
    ("KOH Brown / Dark", rx(r"\bKOH\b[^.;]{0,45}\b(?:brown|dark\s+brown|black|blackish|olive)\b")),
    ("KOH Green / Blue", rx(r"\bKOH\b[^.;]{0,45}\b(?:green|greenish|blue|bluish)\b")),
    ("KOH Negative", rx(r"\bKOH\b[^.;]{0,35}\b(?:negative|no\s+reaction|unchanged|none)\b")),
    ("FeSO4 Green", rx(r"\b(?:FeSO4|iron\s+salts?)\b[^.;]{0,40}\b(?:green|greenish|olive)\b")),
    ("FeSO4 Pink / Salmon", rx(r"\b(?:FeSO4|iron\s+salts?)\b[^.;]{0,40}\b(?:pink|salmon|orange|red)\b")),
    ("FeSO4 Gray / Blue", rx(r"\b(?:FeSO4|iron\s+salts?)\b[^.;]{0,40}\b(?:gray|grey|blue|black)\b")),
    ("Ammonia Reaction", rx(r"\b(?:NH4OH|ammonia)\b[^.;]{0,40}\b(?:yellow|red|pink|green|blue|violet|purple|brown)\b")),
    ("Sulphobenzaldehyde Positive", rx(r"\bsulph?obenzaldehyde\b")),
    ("Schaeffer's Reaction", rx(r"\bSchaeffer'?s\b")),
    ("Cotton Blue (Cyanophilic)", rx(r"\bcyanophil(?:ic|ous)\b|\bcotton\s+blue\b")),
    ("Dextrinoid Spores", rx(r"\bdextrinoid\b")),
]

MICRO_RULES = [
    ("Elliptic Spores", rx(r"\b(?:elliptic(?:al)?|ellipsoid(?:al)?|subelliptic)\b")),
    ("Globose Spores", rx(r"\b(?<!sub)globose\b|\bspherical\s+spores?\b|\bround\b[^.;]{0,25}\bspores?\b")),
    ("Subglobose Spores", rx(r"\bsubglobose\b")),
    ("Cylindric / Rod Spores", rx(r"\b(?:cylindric(?:al)?|subcylindric|rod[- ]like\s+spores?|bacilliform)\b")),
    ("Fusiform / Spindle Spores", rx(r"\b(?:fusiform|fusoid|spindle[- ]shaped|subfusiform)\b")),
    ("Almond / Lemon Spores", rx(r"\b(?:amygdaliform|almond[- ]shaped|limoniform|lemon[- ]shaped|citriniform)\b")),
    ("Angular / Nodulose Spores", rx(r"\b(?:angular|nodulose|gibbus|stellate|polygonal)\b")),
    ("Allantoid / Curved Spores", rx(r"\b(?:allantoid|sausage[- ]shaped|curved\s+spores?|reniform|bean[- ]shaped)\b")),
    ("Ovoid Spores", rx(r"\b(?:ovoid|ovate|egg[- ]shaped)\b")),
    ("Smooth Spores", rx(r"\bsmooth\b")),
    ("Warty / Verrucose Spores", rx(r"\b(?:warty|verrucose|verruculose|roughened|ornamented|tuberculate)\b")),
    ("Spiny / Echinulate Spores", rx(r"\b(?:spiny|echinulate|aculeate)\b")),
    ("Reticulate Spores", rx(r"\breticulate\b")),
    ("Striate Spores", rx(r"\bstriate\b")),
    ("Thick-Walled Spores", rx(r"\bthick[- ]walled\b")),
    ("4-Spored Basidia", rx(r"\b4[- ]spored\b")),
    ("2-Spored Basidia", rx(r"\b2[- ]spored\b")),
    ("Asci / Ascospores", rx(r"\b(?:asci\b|ascospores?\b|operculate|inoperculate|peritheci)\b")),
    ("Conidia / Anamorph", rx(r"\b(?:conidia|conidiophore|anamorph)\b")),
    ("Cheilocystidia", rx(r"\bcheilocystidi")),
    ("Pleurocystidia", rx(r"\bpleurocystidi")),
    ("Caulocystidia", rx(r"\bcaulocystidi")),
    ("Gloeocystidia", rx(r"\bgloeocystidi")),
    ("Metuloids / Incrusted Cystidia", rx(r"\b(?:metuloid|incrusted\s+cystidi|crystal[- ]incrusted)\b")),
    ("Pseudocystidia", rx(r"\bpseudocystidi")),
    ("Acanthophyses", rx(r"\bacanthophys")),
    ("Paraphyses", rx(r"\bparaphys")),
    ("Monomitic Hyphae", rx(r"\bmonomitic\b")),
    ("Dimitic Hyphae", rx(r"\bdimitic\b")),
    ("Trimitic Hyphae", rx(r"\btrimitic\b")),
    ("Gelatinized Cuticle", rx(r"\b(?:ixocutis|ixotrichoderm|gelatinized\s+(?:cuticle|pileipellis|hyphae))\b")),
    ("Cellular Cuticle", rx(r"\b(?:cellular\s+(?:cuticle|pileipellis)|hymeniderm|epithelium)\b")),
]

ODOR_SPECIFIC_RULES = [
    ("Phenol / Chemical Odor", rx(r"\b(?:phenol|phenolic|chemical|inky|creosote|iodine|coal\s+tar|tarry)\b")),
    ("Anise / Almond Odor", rx(r"\b(?:anise|almond|marzipan|licorice|bitter\s+almond)\b")),
    ("Farinaceous / Mealy Odor", rx(r"\b(?:farinaceous|mealy|cucumber|watermelon\s+rind|fresh\s+meal)\b")),
    ("Fruity / Apricot Odor", rx(r"\b(?:fruity|apricot|pear|plum|cinnamon|floral|fragrant|perfumed)\b")),
    ("Garlic / Onion Odor", rx(r"\b(?:garlic|onion|alliaceous)\b")),
    ("Bleach / Chlorine Odor", rx(r"\b(?:bleach|chlorine|nitrous|alkaline)\b")),
    ("Coconut Odor", rx(r"\bcoconut\b")),
    ("Fishy / Shellfish Odor", rx(r"\b(?:fishy|herring|shellfish|crab|shrimp)\b")),
    ("Radish / Earthy Odor", rx(r"\b(?:radish|raphanoid|earthy|musty|raw\s+potato|dirt)\b")),
    ("Sweet / Maple Odor", rx(r"\b(?:sweet|maple\s+syrup|fenugreek|burnt\s+sugar|honey)\b")),
    ("Foul / Unpleasant Odor", rx(r"\b(?:foul|fetid|rotting|carrion|disagreeable|unpleasant|spermatic|rancid|pungent|skunky|gas[- ]like)\b")),
    ("Mushroomy Odor", rx(r"\b(?:mushroomy|fungoid|pleasant\s+mushroom)\b")),
]

TASTE_SPECIFIC_RULES = [
    ("Acrid / Peppery Taste", rx(r"(?<!not\s)\b(?:acrid|peppery|hot|burning|pungent|sharp)\b")),
    ("Bitter Taste", rx(r"(?<!not\s)\b(?:bitter|bitterish)\b")),
    ("Farinaceous / Mealy Taste", rx(r"\b(?:farinaceous|mealy|cucumber)\b")),
    ("Sweet / Nutty Taste", rx(r"\b(?:sweet|nutty|almond|pleasant)\b")),
    ("Sour / Acidic Taste", rx(r"\b(?:sour|acidic|tart)\b")),
    ("Unpleasant Taste", rx(r"\b(?:unpleasant|disagreeable|nauseous|rancid|astringent)\b")),
]

EDIBILITY_NOTES_RULES = [
    ("Choice Edible", rx(r"\b(?:choice|excellent|delicious|prized\s+edible|highly\s+regarded)\b")),
    ("Edible Cooked", rx(r"\b(?:edible\s+(?:when\s+)?cooked|must\s+be\s+cooked|cook\s+thoroughly|parboil)\b")),
    ("Edible with Caution", rx(r"\b(?:caution|some\s+people\s+react|gastric\s+upset\s+in\s+some|not\s+recommended)\b")),
    ("Gastrointestinal Irritant", rx(r"\b(?:gastrointestinal|gi\s+irritant|stomach\s+upset|nausea|vomiting|diarrhea)\b")),
    ("Deadly / Amatoxin", rx(r"\b(?:deadly|fatal|lethal|amatoxin|amanitin|liver\s+failure)\b")),
    ("Muscarine", rx(r"\bmuscarine\b")),
    ("Psilocybin / Psychoactive", rx(r"\b(?:psilocybin|psilocin|psychoactive|hallucinogen)\b")),
    ("Ibotenic / Muscimol", rx(r"\b(?:ibotenic|muscimol)\b")),
    ("Coprine (Alcohol-Reactive)", rx(r"\b(?:coprine|alcohol|disulfiram)\b")),
    ("Gyromitrin", rx(r"\b(?:gyromitrin|monomethylhydrazine)\b")),
    ("Cultivated", rx(r"\b(?:cultivated|commercially\s+grown|supermarket|widely\s+grown)\b")),
    ("Medicinal / Functional", rx(r"\b(?:medicinal|tea|tincture|traditional\s+medicine)\b")),
    ("Dye Fungus", rx(r"\b(?:dye\s+fungus|used\s+for\s+dyeing|wool\s+dye)\b")),
]

EXTRA_SUBSTRATE_RULES = [
    ("Barkless Wood", rx(r"\bbarkless\s+(?:conifer\s+|hardwood\s+)?wood\b|\bdecorticated\s+wood\b")),
    ("Fern & Herb Stems", rx(r"\b(?:fern\s+stems?|bracken|herbaceous\s+stems?|dead\s+stems?|weed\s+stems?|grass\s+stems?)\b")),
    ("Logs", rx(r"\blogs?\b")),
    ("Stumps", rx(r"\bstumps?\b")),
    ("Branches & Twigs", rx(r"\b(?:branches|twigs|sticks)\b")),
    ("Bark", rx(r"\bbark\b(?!less)")),
    ("Wood Chips & Mulch", rx(r"\b(?:wood\s*chips?|mulch|sawdust|hog\s+fuel)\b")),
    ("Litter & Needles", rx(r"\b(?:litter|duff|needles|fallen\s+leaves|debris)\b")),
    ("Cones", rx(r"\b(?:cones?|pine\s+cones?|spruce\s+cones?|fir\s+cones?)\b")),
    ("Moss & Sphagnum", rx(r"\b(?:moss|mossy|sphagnum|bog|peat)\b")),
    ("Soil & Humus", rx(r"\b(?:soil|humus|ground|earth)\b")),
    ("Lawn & Turf", rx(r"\b(?:lawn|turf|parks|gardens?)\b")),
    ("Pasture & Meadow", rx(r"\b(?:pasture|meadow|grassland|fields?)\b")),
    ("Dung & Manure", rx(r"\b(?:dung|manure|coprophilous|excrement)\b")),
    ("Compost", rx(r"\bcompost\b")),
    ("Burned Ground", rx(r"\b(?:burn(?:ed|t)\s+ground|charred|fireplace|post[- ]fire|campfire)\b")),
    ("Sand & Dunes", rx(r"\b(?:sand\s+dunes?|sandy\s+soil|coastal\s+sand|beaches?)\b")),
]

EXTRA_TROPHIC_RULES = [
    ("White-Rot", rx(r"\bwhite[- ]rot\b")),
    ("Brown-Rot", rx(r"\bbrown[- ]rot\b")),
    ("Saprobic", rx(r"\b(?:saprob|saprophyt|decaying|rotting|dead\s+wood|decompos)\b")),
    ("Mycorrhizal", rx(r"\b(?:mycorrhizal|ectomycorrhizal)\b")),
    ("Parasitic", rx(r"\b(?:parasit|pathogen|living\s+trees?|heart[- ]rot|butt[- ]rot|root[- ]rot)\b")),
    ("Fungicolous", rx(r"\b(?:fungicolous|growing\s+on\s+(?:other\s+|decaying\s+)?(?:mushrooms?|fungi|russula|lactarius|polypores?)|Russula\s+\w+\s+is\s+a\s+host)\b")),
    ("Coprophilous", rx(r"\b(?:coprophilous|dung|manure)\b")),
]


def extract_size_class(cap: str, summary: str, fruiting_size: list[str]) -> str:
    src = cap or " ".join(fruiting_size) or summary[:240]
    if not src:
        return ""
    if re.search(r"\bminute\b", src, re.I):
        return "Minute (< 1 cm)"
    m_mm = re.search(r"(\d+(?:\.\d+)?)\s*(?:[-–to]+\s*(\d+(?:\.\d+)?))?\s*mm\b", src, re.I)
    m_cm = re.search(r"(\d+(?:\.\d+)?)\s*(?:[-–to]+\s*(\d+(?:\.\d+)?))?\s*cm\b", src, re.I)
    val_cm: float | None = None
    if m_cm:
        val_cm = float(m_cm.group(2) or m_cm.group(1))
    elif m_mm:
        val_cm = float(m_mm.group(2) or m_mm.group(1)) / 10.0
    if val_cm is None:
        return ""
    if val_cm < 1.0:
        return "Minute (< 1 cm)"
    if val_cm <= 3.5:
        return "Small (1–3 cm)"
    if val_cm <= 8.5:
        return "Medium (3–8 cm)"
    return "Large (> 8 cm)"


def extract_chem_safe(text: str) -> list[str]:
    tags = match_rules(text, CHEM_RULES)
    # Negation-safe Amyloid vs Inamyloid
    has_inam = bool(re.search(r"\b(?:inamyloid|non[- ]?amyloid|not\s+amyloid)\b", text, re.I))
    # Strip inamyloid/non-amyloid before testing positive amyloid
    stripped = re.sub(r"\b(?:inamyloid|non[- ]?amyloid|not\s+amyloid)\b", "", text, flags=re.I)
    has_am = bool(re.search(r"\b(?:amyloid|weakly\s+amyloid|strongly\s+amyloid)\b", stripped, re.I))
    if has_am:
        tags.append("Amyloid Spores")
    if has_inam:
        tags.append("Inamyloid Spores")
    return dedupe_sorted(tags)


def extract_micro_safe(micro: str, summary: str) -> list[str]:
    src = " ".join([micro, summary]).strip()
    if not src:
        return []
    tags = match_rules(micro if micro else src, MICRO_RULES)
    # Also scan summary for key diagnostic micro words (catahymenium, pseudocystidia, acanthophyses, paraphyses, clamps, rod-like spores)
    if micro:
        tags.extend(match_rules(summary, [
            ("Pseudocystidia", rx(r"\bpseudocystidi")),
            ("Acanthophyses", rx(r"\bacanthophys")),
            ("Paraphyses", rx(r"\bparaphys")),
            ("Monomitic Hyphae", rx(r"\bmonomitic\b")),
            ("Dimitic Hyphae", rx(r"\bdimitic\b")),
            ("Trimitic Hyphae", rx(r"\btrimitic\b")),
            ("Asci / Ascospores", rx(r"\b(?:peritheci|ascospores?|apotheci)\b")),
            ("Conidia / Anamorph", rx(r"\b(?:conidia|anamorph)\b")),
            ("Cylindric / Rod Spores", rx(r"\b(?:subcylindric|rod[- ]like)\s+spores?\b")),
        ]))

    # Negation-safe Clamp Connections
    no_clamp_re = re.compile(
        r"\b(?:no|without|lacking|absent)\s+(?:true\s+)?clamp(?:s|\s+connections?)\b"
        r"|\bclamp(?:s|\s+connections?)\s+(?:are\s+)?(?:absent|lacking|none|not\s+found)\b"
        r"|\bsimple[- ]septate\b|\binclamped\b|\bwithout\s+clamps\b",
        re.I,
    )
    has_no_clamp = bool(no_clamp_re.search(src))
    cleaned_clamp = no_clamp_re.sub("", src)
    has_clamp = bool(re.search(r"\b(?:clamp\s+connections?|clamped|clamps\s+present|with\s+clamps)\b", cleaned_clamp, re.I))
    if has_clamp:
        tags.append("Clamp Connections")
    elif has_no_clamp:
        tags.append("No Clamp Connections")

    # Negation-safe Germ Pore
    no_gp_re = re.compile(r"\b(?:no|without|lacking|absent|no\s+obvious|indistinct)\s+germ\s+pore\b|\bgerm\s+pore\s+(?:absent|lacking|none)\b", re.I)
    cleaned_gp = no_gp_re.sub("", src)
    if re.search(r"\bgerm\s+pore\b", cleaned_gp, re.I):
        tags.append("Germ Pore Present")

    return dedupe_sorted(tags)


def extract_veil_safe(veil: str, stem: str, summary: str) -> list[str]:
    src = " ".join([veil, stem]).strip()
    tags = match_rules(src, VEIL_SPECIFIC_RULES)
    no_ring_re = re.compile(
        r"\b(?:no|without|lacking|absent)\s+(?:a\s+)?(?:ring|annulus|veil)\b"
        r"|\b(?:ring|annulus)\s+(?:absent|lacking|none)\b"
        r"|\bexannulate\b",
        re.I,
    )
    has_no_ring = bool(no_ring_re.search(src))
    cleaned = no_ring_re.sub("", src)
    has_ring = bool(re.search(r"\b(?:ring|annulus|annular\s+zone)\b", cleaned, re.I))
    if has_ring and not any(t in tags for t in ("Skirt-Like / Pendant Ring", "Membranous Ring", "Double Ring")):
        tags.append("Ring (Annulus)")
    elif has_no_ring and not has_ring:
        tags.append("No Ring / Exannulate")
    # Check summary for prominent ring/volva if veil/stem empty
    if not src and summary:
        cleaned_s = no_ring_re.sub("", summary)
        if re.search(r"\b(?:felty|membranous|flaring|skirt[- ]like|ample|pendant)\s+ring\b", cleaned_s, re.I):
            tags.append("Ring (Annulus)")
        if re.search(r"\bvolva\b", cleaned_s, re.I):
            tags.append("Volva")
    return dedupe_sorted(tags)


def enrich_fungus_row(row: dict[str, Any]) -> dict[str, Any]:
    try:
        details: dict[str, Any] = json.loads(row.get("details_json") or "{}")
    except Exception:
        details = {}
    if not isinstance(details, dict):
        details = {}

    sci = str(row.get("scientific_name") or "").strip()
    sp_group = str(row.get("species_group") or "").strip()

    # Clean prose fields
    raw_sum = str(details.get("Summary") or row.get("summary") or "")
    cleaned_sum, tax_sec, diag_features = clean_summary_and_extract_diag(
        raw_sum, details.get("Diagnostic Features") if isinstance(details.get("Diagnostic Features"), list) else None
    )
    if cleaned_sum:
        details["Summary"] = cleaned_sum
    if diag_features:
        details["Diagnostic Features"] = diag_features
    if tax_sec and not details.get("Taxonomic Section"):
        details["Taxonomic Section"] = tax_sec

    for field in ("Cap", "Gills", "Pores", "Stem", "Veil", "Flesh", "Odor", "Taste", "Spore Deposit", "Habitat / Range", "Similar Species", "Microscopic", "Edibility"):
        if details.get(field):
            details[field] = fix_text_glitches(str(details[field]))

    cap = str(details.get("Cap") or "")
    gills = str(details.get("Gills") or "")
    pores = str(details.get("Pores") or "")
    stem = str(details.get("Stem") or "")
    veil = str(details.get("Veil") or "")
    flesh = str(details.get("Flesh") or "")
    odor = str(details.get("Odor") or "")
    taste = str(details.get("Taste") or "")
    spore = str(details.get("Spore Deposit") or "")
    hab = str(details.get("Habitat / Range") or "")
    micro = str(details.get("Microscopic") or "")
    edib = str(details.get("Edibility") or "")
    edib_tag = str(row.get("edibility_tag") or "")

    existing_tg = details.get("Trait Groups") if isinstance(details.get("Trait Groups"), dict) else {}
    # Preserve custom admin-created sections verbatim!
    custom_tg: dict[str, list[str]] = {}
    for k, v in existing_tg.items():
        if k not in AUTO_TRAIT_GROUPS and isinstance(v, list) and v:
            custom_tg[k] = dedupe_sorted([str(x) for x in v])

    # 1. Colour & Pigmentation (field-scoped: Cap first, else fruitbody sentences of Summary)
    color_src = cap if cap else re.sub(r"\bspore(?:s|\s+deposit|\s+print)[^.;]*", "", cleaned_sum[:450], flags=re.I)
    color_src = re.sub(r"\b(?:bruis|stain|turn)\w*\s+(?:\w+\s+){0,3}(?:yellow|blue|red|pink|brown|black|green)\w*", "", color_src, flags=re.I)
    color_tags = dedupe_sorted(match_rules(color_src, COLOR_RULES))

    # 2. Fruitbody & Surface (especially rich for non-gilled / crust / cup / polypore / flask / coral / jelly)
    fb_src = " ".join([cleaned_sum[:500], cap, pores]).strip()
    fb_tags = dedupe_sorted(match_rules(fb_src, FRUITBODY_SURFACE_RULES))
    # Never tag "Cup / Saucer" on Agaricus or standard gilled mushrooms unless species_group is Cup / Disc
    if sp_group == "Gilled Mushroom" and "Cup / Saucer" in fb_tags:
        fb_tags = [t for t in fb_tags if t != "Cup / Saucer"]

    # 3. Cap (merge existing + new rules)
    cap_tags = dedupe_sorted((existing_tg.get("Cap") or []) + match_rules(cap, CAP_RULES))

    # 4. Gills & Underside
    gill_tags = dedupe_sorted((existing_tg.get("Gills & Underside") or []) + match_rules(gills, GILL_RULES))
    if "Close" in gill_tags and "Distant" in gill_tags and not re.search(r"close\s+(?:to|or)\s+distant", gills, re.I):
        gill_tags = [t for t in gill_tags if t != "Distant"]

    # 5. Pores, Tubes & Spines
    pore_tags = dedupe_sorted(match_rules(pores, PORE_SPINE_RULES))
    if pores and "Pores / Tubes" not in pore_tags:
        pore_tags.append("Pores / Tubes")
    if sp_group == "Tooth / Spine":
        pore_tags.append("Spines / Teeth")
    if sp_group == "Chanterelle":
        pore_tags.append("False Gills / Ridges")
    if sp_group == "Crust / Resupinate" and re.search(r"\bsmooth\s+hymenium\b|\bcontinuous\s+without\s+cracks\b|\bcatahymenium\b", cleaned_sum, re.I):
        pore_tags.append("Smooth / Continuous Hymenium")
    pore_tags = dedupe_sorted(pore_tags)

    # 6. Stem & Veil
    stem_tags = dedupe_sorted(
        (existing_tg.get("Stem & Veil") or [])
        + match_rules(stem, STEM_VEIL_RULES)
        + extract_veil_safe(veil, stem, cleaned_sum)
    )
    if "No Ring / Exannulate" in stem_tags and any("Ring" in t and t != "No Ring / Exannulate" for t in stem_tags):
        stem_tags = [t for t in stem_tags if t != "No Ring / Exannulate"]

    # 7. Flesh & Bruising
    flesh_tags = dedupe_sorted((existing_tg.get("Flesh & Bruising") or []) + match_rules(flesh, FLESH_TEXTURE_RULES))
    if "Thick Flesh" in flesh_tags and "Thin Flesh" in flesh_tags:
        if re.search(r"\b(?:very\s+)?thin\b", flesh, re.I) and not re.search(r"\bthick\s+flesh|\bthick\s+at\s+disc", flesh, re.I):
            flesh_tags = [t for t in flesh_tags if t != "Thick Flesh"]
        else:
            flesh_tags = [t for t in flesh_tags if t != "Thin Flesh"]
    bruise_src = " ".join([flesh, gills, pores, stem, cap, " ".join(diag_features)])
    for m in BRUISE_PAT.finditer(bruise_src):
        lbl = BRUISE_MAP.get(m.group(1).lower())
        if lbl:
            flesh_tags.append(lbl)
    if re.search(r"\b(?:latex|milky\s+juice|exudes?\s+milk)\b", flesh + " " + gills + " " + cleaned_sum, re.I):
        flesh_tags.append("Exudes Latex / Milk")
    flesh_tags = dedupe_sorted(flesh_tags)

    # 8. Chemical Reactions
    chem_src = " ".join([cap, flesh, gills, pores, stem, micro, cleaned_sum])
    chem_tags = dedupe_sorted((existing_tg.get("Chemical Reactions") or []) + extract_chem_safe(chem_src))
    # Prevent false Amyloid Spores when text only says inamyloid/non-amyloid
    if "Amyloid Spores" in chem_tags and "Inamyloid Spores" in chem_tags:
        stripped = re.sub(r"\b(?:inamyloid|non[- ]?amyloid|not\s+amyloid)\b", "", chem_src, flags=re.I)
        if not re.search(r"\bamyloid\b", stripped, re.I):
            chem_tags = [t for t in chem_tags if t != "Amyloid Spores"]

    # 9. Odor & Taste
    odor_tags = match_rules(odor, ODOR_SPECIFIC_RULES)
    if not odor_tags and diag_features:
        odor_tags = match_rules(" ".join(diag_features), ODOR_SPECIFIC_RULES)
    if not odor_tags and cleaned_sum:
        sum_od = re.findall(r"\b(phenol|phenolic|almond|anise|licorice|farinaceous|mealy|garlic|bleach|chlorine|radish|fishy|coconut)\s+(?:odor|odour)\b", cleaned_sum, re.I)
        if sum_od:
            odor_tags = match_rules(" ".join(sum_od), ODOR_SPECIFIC_RULES)
    if not odor_tags and re.search(r"\b(?:indistinct|not\s+distinctive|mild|none|odorless|odourless|faint)\b", odor, re.I):
        odor_tags = ["Mild / Indistinct Odor"]

    taste_tags = match_rules(taste, TASTE_SPECIFIC_RULES)
    if not taste_tags and re.search(r"\b(?:mild|indistinct|not\s+distinctive|bland|pleasant)\b", taste, re.I):
        taste_tags = ["Mild Taste"]

    odor_taste_tags = dedupe_sorted((existing_tg.get("Odor & Taste") or []) + odor_tags + taste_tags)
    if len(odor_tags) >= 1 and "Mild / Indistinct Odor" in odor_taste_tags and any("Odor" in t and t != "Mild / Indistinct Odor" for t in odor_tags):
        odor_taste_tags = [t for t in odor_taste_tags if t != "Mild / Indistinct Odor"]

    # 10. Spore Print (keep existing verified spore print)
    spore_tags = dedupe_sorted(existing_tg.get("Spore Print") or [])

    # 11. Microscopic (NEW!)
    micro_tags = extract_micro_safe(micro, cleaned_sum)

    # 12. Fruiting Size (keep dimensions + add size class)
    fruiting_size = dedupe_sorted(existing_tg.get("Fruiting Size") or [])
    size_class = extract_size_class(cap, cleaned_sum, fruiting_size)
    if size_class and not any(t.startswith(("Minute", "Small", "Medium", "Large")) for t in fruiting_size):
        fruiting_size.append(size_class)

    # 13. Ecology, Substrate, Host Trees, Habit, Season, Distribution, Edibility Notes
    eco_src = " ".join([hab, cleaned_sum])
    trophic_tags = dedupe_sorted((existing_tg.get("Trophic Role") or []) + match_rules(eco_src, EXTRA_TROPHIC_RULES))
    substrate_tags = dedupe_sorted((existing_tg.get("Substrate") or []) + match_rules(hab + " " + " ".join(diag_features), EXTRA_SUBSTRATE_RULES))
    if "Barkless Wood" in substrate_tags and "Wood" not in substrate_tags:
        substrate_tags.append("Wood")
    substrate_tags = dedupe_sorted(substrate_tags)
    host_trees = dedupe_sorted(existing_tg.get("Host Trees") or [])
    habit_tags = dedupe_sorted(existing_tg.get("Growth Habit") or [])
    season_tags = dedupe_sorted(existing_tg.get("Fruiting Season") or [])
    range_tags = dedupe_sorted(existing_tg.get("Distribution Regions") or [])
    edib_notes = dedupe_sorted((existing_tg.get("Edibility Notes") or []) + match_rules(" ".join([edib, edib_tag, cleaned_sum[:400]]), EDIBILITY_NOTES_RULES))

    # Build clean ordered Trait Groups + preserve custom admin sections
    next_tg: dict[str, list[str]] = {}
    if sp_group:
        next_tg["Fruiting Form"] = [sp_group]
    if fruiting_size:
        next_tg["Fruiting Size"] = fruiting_size
    if color_tags:
        next_tg["Colour & Pigmentation"] = color_tags
    if fb_tags:
        next_tg["Fruitbody & Surface"] = fb_tags
    if cap_tags:
        next_tg["Cap"] = cap_tags
    if gill_tags:
        next_tg["Gills & Underside"] = gill_tags
    if pore_tags:
        next_tg["Pores, Tubes & Spines"] = pore_tags
    if stem_tags:
        next_tg["Stem & Veil"] = stem_tags
    if flesh_tags:
        next_tg["Flesh & Bruising"] = flesh_tags
    if chem_tags:
        next_tg["Chemical Reactions"] = chem_tags
    if odor_taste_tags:
        next_tg["Odor & Taste"] = odor_taste_tags
    if spore_tags:
        next_tg["Spore Print"] = spore_tags
    if micro_tags:
        next_tg["Microscopic"] = micro_tags
    if trophic_tags:
        next_tg["Trophic Role"] = trophic_tags
    if substrate_tags:
        next_tg["Substrate"] = substrate_tags
    if host_trees:
        next_tg["Host Trees"] = host_trees
    if habit_tags:
        next_tg["Growth Habit"] = habit_tags
    if season_tags:
        next_tg["Fruiting Season"] = season_tags
    if range_tags:
        next_tg["Distribution Regions"] = range_tags
    if edib_notes:
        next_tg["Edibility Notes"] = edib_notes
    for ck, cv in custom_tg.items():
        next_tg[ck] = cv

    details["Trait Groups"] = next_tg

    # High-signal flat morphology_tags (for /api/taxa?morphology=... dropdown — NO ecology/distribution leakage!)
    morph_flat: list[str] = []
    for key in (
        "Colour & Pigmentation",
        "Fruitbody & Surface",
        "Cap",
        "Gills & Underside",
        "Pores, Tubes & Spines",
        "Stem & Veil",
        "Flesh & Bruising",
        "Chemical Reactions",
        "Spore Print",
    ):
        morph_flat.extend(next_tg.get(key, []))
    # Add specific odor/taste & top microscopic traits to searchable morphology_tags
    morph_flat.extend([t for t in odor_taste_tags if t not in ("Mild / Indistinct Odor", "Mild Taste")])
    morph_flat.extend([t for t in micro_tags if t in (
        "Clamp Connections", "No Clamp Connections", "Smooth Spores", "Warty / Verrucose Spores",
        "Spiny / Echinulate Spores", "Elliptic Spores", "Globose Spores", "Cylindric / Rod Spores",
        "Germ Pore Present", "Asci / Ascospores", "Conidia / Anamorph", "Monomitic Hyphae", "Dimitic Hyphae",
    )])
    # Include custom admin tags (unless clearly ecology)
    for ck, cv in custom_tg.items():
        morph_flat.extend(cv)

    morph_flat = dedupe_sorted(morph_flat)

    # High-signal flat habitat_tags
    hab_flat = dedupe_sorted(trophic_tags + substrate_tags + season_tags + habit_tags)

    new_summary = cleaned_sum or fix_text_glitches(str(row.get("summary") or ""))

    return {
        "id": row["id"],
        "scientific_name": sci,
        "summary": new_summary,
        "morphology_tags": ", ".join(morph_flat),
        "habitat_tags": ", ".join(hab_flat),
        "details_json": json.dumps(details, ensure_ascii=False, separators=(",", ":")),
        "_tg": next_tg,
        "_diag_len": len(diag_features),
        "_has_assoc": bool(details.get("Associated Plant Links")),
    }


def sql_str(val: str) -> str:
    return "'" + str(val or "").replace("'", "''") + "'"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("dump_json")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--verify-samples", action="store_true")
    ap.add_argument("--out-dir", default="")
    args = ap.parse_args()

    raw = json.load(open(args.dump_json, encoding="utf-8"))
    rows = raw[0]["results"] if isinstance(raw, list) and raw and "results" in raw[0] else raw

    enriched = [enrich_fungus_row(r) for r in rows]

    # Audit metrics
    n = len(enriched)
    has_morph_before = sum(1 for r in rows if (r.get("morphology_tags") or "").strip())
    has_morph_after = sum(1 for e in enriched if e["morphology_tags"])
    has_hab_after = sum(1 for e in enriched if e["habitat_tags"])
    has_diag = sum(1 for e in enriched if e["_diag_len"] > 0)
    has_assoc_before = sum(1 for r in rows if '"Associated Plant Links"' in (r.get("details_json") or ""))
    has_assoc_after = sum(1 for e in enriched if e["_has_assoc"])
    avg_morph = sum(len(e["morphology_tags"].split(", ")) for e in enriched if e["morphology_tags"]) / max(1, n)
    avg_hab = sum(len(e["habitat_tags"].split(", ")) for e in enriched if e["habitat_tags"]) / max(1, n)
    tg_counts = Counter()
    glitches_after = Counter()
    for e in enriched:
        for k in e["_tg"]:
            tg_counts[k] += 1
        s = e["summary"]
        if re.search(r"[.!?\"'”’]n[A-Z0-9]", s):
            glitches_after["literal_n"] += 1
        if ",," in s:
            glitches_after["double_comma"] += 1
        if re.search(r"\[See\s+", s, re.I):
            glitches_after["see_table"] += 1
        if re.match(r"^\s*Section\s+[A-Z]", s):
            glitches_after["section_prefix"] += 1
        if "#ERROR" in e["morphology_tags"] or "#ERROR" in e["habitat_tags"]:
            glitches_after["hash_error"] += 1

    print(json.dumps({
        "total": n,
        "has_morph_before": has_morph_before,
        "has_morph_after": has_morph_after,
        "has_hab_after": has_hab_after,
        "has_diag_features": has_diag,
        "avg_morph_tags": round(avg_morph, 1),
        "avg_hab_tags": round(avg_hab, 1),
        "assoc_links_before": has_assoc_before,
        "assoc_links_after": has_assoc_after,
        "glitches_after": dict(glitches_after),
        "trait_group_coverage": dict(tg_counts.most_common(25)),
    }, indent=2))

    # Strict invariants
    assert has_assoc_before == has_assoc_after, f"Associated Plant Links mismatch: {has_assoc_before} vs {has_assoc_after}"
    assert glitches_after["see_table"] == 0, "Residual [See ... Table]"
    assert glitches_after["hash_error"] == 0, "Residual #ERROR"
    assert glitches_after["double_comma"] == 0, f"Residual double commas: {glitches_after['double_comma']}"

    if args.verify_samples:
        by_sci = {e["scientific_name"]: e for e in enriched}
        for name in (
            "Acanthophysellum lividocoeruleum",
            "Agaricus hondensis",
            "Albotricha washingtonensis",
            "Dendrocollybia racemosa",
            "Resupinatus applicatus group",
            "Xylaria hypoxylon",
        ):
            e = by_sci.get(name)
            if not e:
                continue
            print(f"\n--- SPOT CHECK: {name} (id={e['id']}) ---")
            print("Trait Groups:", json.dumps(e["_tg"], ensure_ascii=False))
            print("Diag len:", e["_diag_len"], "| Morph count:", len(e["morphology_tags"].split(", ")) if e["morphology_tags"] else 0)
        # Verify custom admin section survived on Acanthophysellum lividocoeruleum
        ac = by_sci["Acanthophysellum lividocoeruleum"]
        assert "Fruit Bodies" in ac["_tg"], "Custom admin section 'Fruit Bodies' was lost!"
        assert "Clamp Connections" in ac["_tg"].get("Microscopic", []), "Missing Clamp Connections on Acanthophysellum!"
        assert "Sulphobenzaldehyde Positive" in ac["_tg"].get("Chemical Reactions", []), "Missing Sulphobenzaldehyde!"
        # Verify Albotricha washingtonensis rescued from 0 morph tags
        al = by_sci["Albotricha washingtonensis"]
        assert al["morphology_tags"], "Albotricha washingtonensis still has empty morphology_tags!"
        print("\nALL FUNGI SPOT-CHECK INVARIANTS PASSED!")

    if args.dry_run or not args.out_dir:
        return

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    batch_size = 250
    batch_num = 0
    for i in range(0, len(enriched), batch_size):
        batch_num += 1
        chunk = enriched[i : i + batch_size]
        lines = [
            f"UPDATE bc_taxa SET summary = {sql_str(e['summary'])}, morphology_tags = {sql_str(e['morphology_tags'])}, habitat_tags = {sql_str(e['habitat_tags'])}, details_json = {sql_str(e['details_json'])} WHERE id = {int(e['id'])};"
            for e in chunk
        ]
        (out_dir / f"fungi_v2_batch_{batch_num:02d}.sql").write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {batch_num} SQL batch files to {out_dir}")


if __name__ == "__main__":
    main()
