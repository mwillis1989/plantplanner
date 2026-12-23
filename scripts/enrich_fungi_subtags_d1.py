#!/usr/bin/env python3
"""
enrich_fungi_subtags_d1.py

Builds Plant-Profile-style nested `Sub Traits`, `Key Features`, `Spore Size`,
and `Lookalike Species` across all 2,348 BC fungi in Cloudflare D1 (`bc_taxa`).

Reads the live D1 snapshot so all existing `Trait Groups` (including custom
admin sections like "Fruit Bodies"), `Associated Plant Links`, `Diagnostic Features`,
`Photo URL`, and `is_hidden` flags are 100% preserved.

Usage:
  python3 scripts/enrich_fungi_subtags_d1.py <d1_fungi_v2_live.json> --dry-run --verify-samples
  python3 scripts/enrich_fungi_subtags_d1.py <d1_fungi_v2_live.json> --out-dir <sql_dir>
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any


def dedupe_sorted(items: list[str]) -> list[str]:
    seen: dict[str, str] = {}
    for raw in items:
        s = re.sub(r"\s+", " ", str(raw or "")).strip()
        if not s or s.startswith("#"):
            continue
        k = s.lower()
        if k not in seen:
            seen[k] = s
    return sorted(seen.values(), key=lambda x: x.lower())


def rx(p: str) -> re.Pattern[str]:
    return re.compile(p, re.I)


def match_rules(text: str, rules: list[tuple[str, re.Pattern[str]]]) -> list[str]:
    if not text:
        return []
    return [lbl for lbl, pat in rules if pat.search(text)]


# ---- Fine-Grained Sub-Tag Rule Tables (matching Plant Profile Leaf/Flower/Fruit sub-rows!) ----

CAP_SHAPE_RULES = [
    ("Convex", rx(r"\bconvex\b")),
    ("Flat / Plane", rx(r"\b(?:flat|plane|flattened|expanded)\b")),
    ("Bell-Shaped", rx(r"\b(?:bell[- ]shaped|campanulate)\b")),
    ("Conic", rx(r"\bconic(?:al)?\b")),
    ("Umbonate", rx(r"\b(?:umbonate|umbo|central\s+knob)\b")),
    ("Depressed / Funnel", rx(r"\b(?:depressed|funnel[- ]shaped|infundibuliform|umbilicate|vase[- ]shaped)\b")),
    ("Fan / Kidney-Shaped", rx(r"\b(?:fan[- ]shaped|kidney[- ]shaped|shell[- ]shaped|flabelliform|conchate|petaloid|spatulate)\b")),
    ("Hemispheric / Egg-Shaped", rx(r"\b(?:hemispheric|egg[- ]shaped|ovoid|parabolic|globose)\b")),
    ("Resupinate / Effused", rx(r"\b(?:resupinate|effused|crust[- ]like|corticioid)\b")),
    ("Bracket / Shelf", rx(r"\b(?:bracket|shelf[- ]like|conk|hoof[- ]shaped|ungulate|semicircular|dimidiate)\b")),
    ("Cup / Saucer", rx(r"\b(?:cup[- ]shaped|saucer[- ]shaped|disc[- ]shaped|goblet[- ]shaped|apotheci)\b")),
    ("Antler / Forked", rx(r"\b(?:antler[- ]?like|forked\s+at\s+tip|sparsely\s+branched)\b")),
    ("Club-Shaped", rx(r"\b(?:club[- ]?shaped|clavate)\b")),
]

CAP_SURFACE_RULES = [
    ("Dry", rx(r"\bdry\b")),
    ("Sticky / Viscid", rx(r"\b(?:viscid|slimy|sticky|glutinous|lubricous)\b")),
    ("Scaly", rx(r"\b(?:scaly|scales|squamulose|shaggy|scurfy)\b")),
    ("Fibrillose", rx(r"\b(?:fibrillose|fibrils|silky[- ]fibrillose|streaked)\b")),
    ("Smooth / Bald", rx(r"\b(?:smooth|bald|glabrous)\b")),
    ("Velvety / Tomentose", rx(r"\b(?:velvety|tomentose|felty|woolly|villose|pubescent)\b")),
    ("Hairy / Hirsute", rx(r"\b(?:hirsute|hairy|strigose|hispid|setose)\b")),
    ("Hygrophanous", rx(r"\bhygrophanous\b")),
    ("Wrinkled / Pitted", rx(r"\b(?:wrinkled|rugose|pitted|honeycomb|corrugated|veined)\b")),
    ("Cracking / Areolate", rx(r"\b(?:areolate|rimose|cracking|cracked)\b")),
    ("Pruinose / Powdery", rx(r"\b(?:pruinose|powdery|farinose|bloom)\b")),
    ("Waxy / Ceraceous", rx(r"\b(?:waxy|ceraceous|subceraceous)\b")),
    ("Zonate / Banded", rx(r"\b(?:zonate|concentric\s+zones?|banded)\b")),
    ("Gelatinous", rx(r"\b(?:gelatinous|tremelloid|jelly[- ]like)\b")),
]

CAP_MARGIN_RULES = [
    ("Inrolled", rx(r"\b(?:inrolled|incurved|enrolled)\b")),
    ("Striate", rx(r"\b(?<!translucent-)striate\b|\bgrooved\s+margin\b|\bplicate\b|\bsulcate\b")),
    ("Translucent-Striate", rx(r"\btranslucent[- ]striate\b")),
    ("Wavy / Lobed", rx(r"\b(?:wavy|undulate|lobed|scalloped)\b")),
    ("Reflexed", rx(r"\b(?:reflexed|effused[- ]reflexed|upturned)\b")),
    ("Split / Rimose", rx(r"\b(?:split\s+margin|splitting|lacerate|fringed|appendiculate)\b")),
    ("Determinate / Adnate", rx(r"\b(?:determinate\s+margins?|adnate[^.;]{0,20}margins?)\b")),
]

GENERIC_COLOR_RULES = [
    ("White / Pale", rx(r"\b(?:white|whitish|ivory|pallid)\b")),
    ("Cream / Buff", rx(r"\b(?:cream|creamy|buff|chamois)\b")),
    ("Yellow", rx(r"\b(?:yellow|yellowish|golden|lemon|sulphur|sulfur|citrine)\b")),
    ("Orange", rx(r"\b(?:orange|apricot|tangerine|peach)\b")),
    ("Red / Crimson", rx(r"\b(?:crimson|scarlet|brick[- ]red|blood[- ]red|bright\s+red|red\b(?!-?brown|dish-?brown))\b")),
    ("Pink / Rose", rx(r"\b(?:pink|pinkish|rosy|salmon|flesh[- ]colored|vinaceous)\b")),
    ("Brown / Tan", rx(r"\b(?:brown|brownish|tan|fawn|hazel|chestnut|umber|sepia|tawny)\b")),
    ("Dark Brown / Chocolate", rx(r"\b(?:dark\s+brown|chocolate|deep\s+brown|blackish[- ]brown|fuscous)\b")),
    ("Reddish-Brown / Cinnamon", rx(r"\b(?:reddish[- ]brown|red[- ]brown|cinnamon|rust|rusty|ferruginous|mahogany|rufous)\b")),
    ("Yellow-Brown / Ochre", rx(r"\b(?:yellow[- ]brown|yellowish[- ]brown|ochre|ochraceous|honey[- ]colored|amber)\b")),
    ("Gray / Ash", rx(r"\b(?:gray|grey|grayish|greyish|ashy|slate|smoky|cinereous|plumbeous|livid)\b")),
    ("Blue / Bluish", rx(r"\b(?:blue|bluish|sky[- ]blue|steel[- ]blue|grayish[- ]blue|blue[- ]gray|blue[- ]green)\b")),
    ("Dark Blue / Indigo", rx(r"\b(?:dark\s+blue|indigo|deep\s+blue|bluish[- ]black)\b")),
    ("Purple / Violet", rx(r"\b(?:purple|purplish|violet|lilac|lavender|amethyst|violaceous)\b")),
    ("Green / Olive", rx(r"\b(?:green|greenish|olive|olivaceous|verdigris)\b")),
    ("Black / Dark", rx(r"\b(?:black|blackish|sooty|charcoal|carbonaceous)\b")),
]

GILL_ATTACH_RULES = [
    ("Free", rx(r"\bfree\b")),
    ("Adnate", rx(r"\b(?:adnate|broadly\s+attached)\b")),
    ("Adnexed", rx(r"\badnexed\b")),
    ("Notched / Sinuate", rx(r"\b(?:notched|sinuate|emarginate)\b")),
    ("Decurrent", rx(r"\b(?<!sub)decurrent\b")),
    ("Subdecurrent", rx(r"\bsubdecurrent\b")),
    ("Seceding", rx(r"\bseceding\b")),
]

GILL_SPACE_RULES = [
    ("Crowded", rx(r"\bcrowded\b")),
    ("Close", rx(r"\bclose\b")),
    ("Subdistant", rx(r"\bsubdistant\b")),
    ("Distant", rx(r"\b(?:distant|well[- ]spaced|widely\s+spaced)\b")),
    ("Tiny Pores (> 4/mm)", rx(r"\b(?:tiny|minute|very\s+small)\s+pores?\b|\b[5-9]\s*[-–]\s*\d+\s*(?:pores?)?\s*per\s*mm\b")),
    ("Medium Pores (2–4/mm)", rx(r"\b[2-4]\s*[-–]\s*[3-5]\s*(?:pores?)?\s*per\s*mm\b")),
    ("Large Pores (< 2/mm)", rx(r"\b(?:large|wide|coarse)\s+pores?\b|\b1\s*[-–]\s*2\s*(?:pores?)?\s*per\s*mm\b")),
]

HYM_EDGE_RULES = [
    ("Forked / Branched", rx(r"\b(?:forked|branched|dichotomous)\b")),
    ("Cross-Veined", rx(r"\b(?:anastomosing|interveined|cross[- ]veined)\b")),
    ("Short Gills (Lamellulae)", rx(r"\b(?:short\s+gills|lamellulae|subgills)\b")),
    ("Serrated / Toothed Edge", rx(r"\b(?:serrate|serrulate|saw[- ]toothed|denticulate|eroded\s+edge)\b")),
    ("Marginate / Colored Edge", rx(r"\b(?:marginate|darker\s+edge|colored\s+edge|edges?\s+(?:dark|white|whitish|brown|black|pink))\b")),
    ("Round Pores", rx(r"\b(?:round|circular)\s+pores?\b|\bpores?\s+(?:round|circular)\b")),
    ("Angular Pores", rx(r"\bangular\b")),
    ("Maze-Like / Daedaloid", rx(r"\b(?:daedaloid|maze[- ]like|labyrinthine)\b")),
    ("Elongated / Slot Pores", rx(r"\b(?:elongated|slot[- ]like|radially\s+elongated)\b")),
    ("Separable Tube Layer", rx(r"\b(?:separable|easily\s+separated|peels\s+away)\b")),
    ("Deliquescing (Inky)", rx(r"\b(?:deliquesc|dissolving\s+into\s+ink|inky\s+fluid)\b")),
]

STEM_POS_RULES = [
    ("Central", rx(r"\bcentral\b")),
    ("Eccentric", rx(r"\b(?:eccentric|off[- ]center|pseudostem)\b")),
    ("Lateral", rx(r"\blateral\b")),
    ("Stemless / Sessile", rx(r"\b(?:stemless|sessile|lacking\s+a?\s*stem|stem\s+absent|absent\s+or\s+inconspicuous\s+stem)\b")),
]

STEM_SHAPE_RULES = [
    ("Equal", rx(r"\bequal\b")),
    ("Bulbous Base", rx(r"\b(?:bulbous|swollen\s+base|abrupt\s+bulb|marginate\s+bulb)\b")),
    ("Club-Shaped", rx(r"\b(?:club[- ]shaped|clavate)\b")),
    ("Tapered", rx(r"\btaper(?:ed|ing)\b")),
    ("Rooting / Pseudorhiza", rx(r"\b(?:rooting|pseudorhiza|taproot)\b")),
    ("Branched / Antler-Like", rx(r"\b(?:side\s+branches|branched|antler[- ]?like|forked)\b")),
    ("Curved", rx(r"\b(?:curved|flexuous|sinuous)\b")),
    ("Compressed / Flattened", rx(r"\b(?:compressed|flattened|flat\s+and\s+ribbon)\b")),
    ("Rhizomorphs / Basal Mycelium", rx(r"\b(?:rhizomorphs?|mycelial\s+cords?|basal\s+mycelium|white\s+mycelium\s+at\s+base)\b")),
]

STEM_INT_RULES = [
    ("Solid", rx(r"\bsolid\b")),
    ("Stuffed", rx(r"\bstuffed\b")),
    ("Hollow", rx(r"\bhollow\b")),
    ("Chambered", rx(r"\bchambered\b")),
]

STEM_SURF_RULES = [
    ("Smooth / Bald", rx(r"\b(?:smooth|bald|glabrous)\b")),
    ("Scaly / Shaggy", rx(r"\b(?:scaly|shaggy|scabers|scabrous|squamulose|floccose)\b")),
    ("Fibrillose", rx(r"\b(?:fibrillose|silky[- ]fibrillose|fibrous)\b")),
    ("Striate / Grooved", rx(r"\b(?:striate|grooved|fluted|ribbed|longitudinal\s+lines)\b")),
    ("Hairy / Strigose", rx(r"\b(?:hairy|strigose|velvety|tomentose|woolly)\b")),
    ("Sticky / Viscid", rx(r"\b(?:viscid|slimy|sticky|glutinous)\b")),
    ("Pruinose / Powdery", rx(r"\b(?:pruinose|powdery|mealy)\b")),
    ("Reticulate (Netted)", rx(r"\b(?:reticulate|netted|net[- ]like)\b")),
    ("Glandular Dots", rx(r"\bglandular\s+dots?\b")),
]

FLESH_TEXT_RULES = [
    ("Thick", rx(r"\bthick\b")),
    ("Thin", rx(r"\bthin\b")),
    ("Firm / Solid", rx(r"\b(?:firm|compact|hard|solid)\b")),
    ("Tough / Leathery", rx(r"\b(?:tough|leathery|pliable|elastic|rubbery|cartilaginous)\b")),
    ("Woody / Corky", rx(r"\b(?:woody|corky|punky|suberose)\b")),
    ("Fragile / Brittle", rx(r"\b(?:fragile|brittle|chalky|crumbly|delicate)\b")),
    ("Gelatinous", rx(r"\bgelatinous\b")),
    ("Watery", rx(r"\bwatery\b")),
    ("Waxy", rx(r"\bwaxy\b")),
]

ELEV_ZONE_RULES = [
    ("Coastal", rx(r"\b(?:coastal|maritime|rainforest|pacific\s+coast|vancouver\s+island|haida\s+gwaii)\b")),
    ("Lowland", rx(r"\b(?:lowland|low\s+elevation|valley)\b")),
    ("Montane", rx(r"\b(?:montane|mid[- ]elevation|mountain)\b")),
    ("Subalpine", rx(r"\bsubalpine\b")),
    ("Alpine", rx(r"\b(?:alpine|timberline|treeline|tundra)\b")),
    ("Old-Growth", rx(r"\bold[- ]growth\b")),
    ("Wetland / Bog", rx(r"\b(?:wetland|bog|fen|swamp|marsh|muskeg)\b")),
    ("Riparian / Streamside", rx(r"\b(?:riparian|streamside|creek|riverbank|floodplain)\b")),
]

SPORE_SIZE_RE = re.compile(
    r"(\(?\d+(?:\.\d+)?\)?(?:\s*[-–]\s*\(?\d+(?:\.\d+)?\)?)+(?:\s*\(\d+(?:\.\d+)?\))?\s*[x×]\s*"
    r"\(?\d+(?:\.\d+)?\)?(?:\s*[-–]\s*\(?\d+(?:\.\d+)?\)?)+(?:\s*\(\d+(?:\.\d+)?\))?\s*(?:microns?|µm|um))",
    re.I,
)

# Match binomials like "Resupinatus striatulus" or "A. subrufescentoides" in Similar Species
BINOMIAL_RE = re.compile(r"\b([A-Z][a-z]{2,22}\s+[a-z][a-z-]{2,24})\b")
ABBREV_BINOMIAL_RE = re.compile(r"\b([A-Z])\.\s+([a-z][a-z-]{2,24})\b")
STOP_BINOMIALS = {
    "Pacific Northwest", "North America", "British Columbia", "United States",
    "University of", "Western North", "Eastern North", "New York", "See also",
    "Spore deposit", "Spore print", "Fruiting body", "Similar species",
    "Diagnostic features", "Key traits", "Field guide", "Color photo",
}


def extract_spore_size(micro: str) -> str:
    if not micro:
        return ""
    # Prefer measurement right after "spores" / "basidiospores" / "ascospores" (avoids grabbing basidia/cystidia sizes!)
    m_ctx = re.search(r"\b(?:basidio|asco)?spores?\b[^;\n]{0,140}", micro, re.I)
    m = SPORE_SIZE_RE.search(m_ctx.group(0)) if m_ctx else None
    if not m:
        # Fallback: measurement at the very start of Microscopic before any mention of basidia/cystidia
        lead = re.split(r"\b(?:basidi|cystidi|hyphae|pseudocystidi|paraphys)", micro[:220], flags=re.I)[0]
        m = SPORE_SIZE_RE.search(lead)
    if not m:
        return ""
    val = re.sub(r"\b(?:microns?|um)\b", "µm", m.group(1), flags=re.I)
    val = re.sub(r"\s*[x×]\s*", " × ", val)
    val = re.sub(r"\s+", " ", val).strip()
    return val if len(val) <= 44 else ""


def extract_lookalikes(similar: str, self_sci: str) -> list[str]:
    if not similar:
        return []
    self_parts = self_sci.split()
    self_genus = self_parts[0] if self_parts else ""
    self_norm = " ".join(self_parts[:2]).lower()
    found: dict[str, str] = {}
    for m in BINOMIAL_RE.finditer(similar):
        cand = m.group(1).strip()
        if cand in STOP_BINOMIALS:
            continue
        # Filter obvious English capitalized phrase false positives
        first_w, second_w = cand.split(" ", 1)
        if first_w in {
            "The", "This", "That", "These", "Those", "Some", "Many", "Most", "Other",
            "Note", "Also", "Both", "Each", "Such", "When", "Where", "While", "Although",
            "However", "Because", "Unlike", "Similar", "Very", "More", "Less", "Small",
            "Large", "Young", "Fresh", "Dried", "Old", "White", "Brown", "Black", "Yellow",
            "Dark", "Pale", "Gray", "Grey", "Blue", "Green", "Pink", "Red", "Orange",
            "Cap", "Gills", "Stem", "Flesh", "Spores", "Basidia", "Cystidia", "Hyphae",
            "Ring", "Veil", "Pores", "Teeth", "Odor", "Taste", "Fruiting", "Habitat",
            "Specimens", "Collections", "Material", "Records", "According", "Compare",
            "Distinguished", "Separated", "Differs", "Closely", "Related", "Species",
            "Genus", "Family", "Section", "Group", "Subspecies", "Variety", "Form",
            "Spring", "Summer", "Fall", "Autumn", "Winter", "Coastal", "Alpine",
            "Conifer", "Hardwood", "Deciduous", "Wood", "Bark", "Soil", "Moss", "Litter",
            "Edible", "Poisonous", "Inedible", "Deadly", "Choice", "Caution",
            "Thorn", "Smith", "Kerrigan", "Arora", "Kuo", "Phillips", "Bessette", "Moser",
            "Singer", "Peck", "Fries", "Persoon", "Kauffman", "Hesler", "Bigelow",
            "Ammirati", "Trudell", "Lincoff", "Miller", "Stuntz", "Redhead", "Norvell",
            "Gibson", "Schalkwijk", "Barendsen", "Isaacs", "Zeller", "Murrill", "Romagnesi",
            "Noordeloos", "Bon", "Courtecuisse", "Breitenbach", "Kranzlin", "Largent",
            "Baroni", "Halling", "Desjardin", "Methven", "Castellano", "Farr", "Watling",
            "Dennis", "Eriksson", "Ryvarden", "Gilbertson", "Ginns", "Bernicchia",
            "In", "On", "At", "By", "To", "Of", "Or", "As", "It", "Is", "If", "No", "Not",
        }:
            continue
        if second_w in {"is", "are", "was", "were", "has", "have", "had", "can", "may", "will", "not", "and", "or", "but", "for", "with", "from", "that", "this", "also", "more", "most", "very", "much", "less", "than", "into", "onto", "over", "under", "near", "only", "just", "often", "usually", "sometimes", "always", "never", "rarely", "typically", "generally", "commonly", "frequently", "mostly", "mainly", "especially", "including", "lacks", "lacking", "differs", "grows", "fruits", "occurs", "found", "known", "called", "named", "described", "reported", "recorded", "illustrated", "discussed", "treated", "considered", "placed", "included", "confused", "resembles", "looks", "seems", "appears", "becomes", "turns", "stains", "bruises", "smells", "tastes", "var", "subsp", "group", "species", "complex", "sensu", "sp", "spp"}:
            continue
        if cand.lower() == self_norm:
            continue
        found.setdefault(cand.lower(), cand)

    if self_genus:
        for m in ABBREV_BINOMIAL_RE.finditer(similar):
            if m.group(1) == self_genus[0]:
                ep = m.group(2).strip()
                if len(ep) >= 4 and ep not in {"var", "subsp", "sensu", "species", "group", "sp", "spp", "comm"}:
                    cand = f"{self_genus} {ep}"
                    if cand.lower() != self_norm:
                        found.setdefault(cand.lower(), cand)

    return sorted(found.values(), key=lambda x: x.lower())[:10]


def enrich_fungi_subtags(row: dict[str, Any]) -> dict[str, Any]:
    det: dict[str, Any] = json.loads(row.get("details_json") or "{}")
    sci = str(row.get("scientific_name") or "").strip()
    sp_group = str(row.get("species_group") or "").strip()
    edib_tag = str(row.get("edibility_tag") or "").strip()
    tg: dict[str, list[str]] = det.get("Trait Groups") if isinstance(det.get("Trait Groups"), dict) else {}

    summary = str(det.get("Summary") or row.get("summary") or "")
    cap = str(det.get("Cap") or "")
    gills = str(det.get("Gills") or "")
    pores = str(det.get("Pores") or "")
    stem = str(det.get("Stem") or "")
    veil = str(det.get("Veil") or "")
    flesh = str(det.get("Flesh") or "")
    odor = str(det.get("Odor") or "")
    taste = str(det.get("Taste") or "")
    micro = str(det.get("Microscopic") or "")
    hab = str(det.get("Habitat / Range") or "")
    similar = str(det.get("Similar Species") or "")

    sub_traits: dict[str, dict[str, list[str]]] = {}

    # 1. CAP / FRUITBODY SUB-TAGS
    cap_src = cap if cap else summary[:450]
    cap_shape = dedupe_sorted(match_rules(cap_src, CAP_SHAPE_RULES))
    if sp_group == "Gilled Mushroom" and "Cup / Saucer" in cap_shape:
        cap_shape = [x for x in cap_shape if x != "Cup / Saucer"]
    cap_surf = dedupe_sorted(match_rules(cap_src, CAP_SURFACE_RULES))
    cap_margin = dedupe_sorted(match_rules(cap_src, CAP_MARGIN_RULES))
    cap_color = dedupe_sorted(tg.get("Colour & Pigmentation") or [])
    cap_size_vals = [x for x in (tg.get("Fruiting Size") or []) if x.startswith("Cap:") or x.startswith(("Minute", "Small", "Medium", "Large"))]
    cap_sub: dict[str, list[str]] = {}
    if cap_shape:
        cap_sub["Shape"] = cap_shape
    if cap_surf:
        cap_sub["Surface"] = cap_surf
    if cap_margin:
        cap_sub["Margin"] = cap_margin
    if cap_color:
        cap_sub["Colour"] = cap_color
    if cap_size_vals:
        cap_sub["Size"] = cap_size_vals
    if cap_sub:
        sub_traits["Cap"] = cap_sub

    # 2. HYMENIUM (GILLS, PORES & UNDERSIDE) SUB-TAGS
    hym_type: list[str] = []
    if gills:
        hym_type.append("Gills")
    if pores:
        hym_type.append("Pores / Tubes")
    if sp_group == "Tooth / Spine":
        hym_type.append("Spines / Teeth")
    if sp_group == "Chanterelle":
        hym_type.append("False Gills / Ridges")
    if "Smooth / Continuous Hymenium" in (tg.get("Pores, Tubes & Spines") or []):
        hym_type.append("Smooth / Continuous Hymenium")
    hym_attach = dedupe_sorted(match_rules(gills + " " + pores, GILL_ATTACH_RULES))
    hym_space = dedupe_sorted(match_rules(gills + " " + pores, GILL_SPACE_RULES))
    if "Close" in hym_space and "Distant" in hym_space and not re.search(r"close\s+(?:to|or)\s+distant", gills, re.I):
        hym_space = [x for x in hym_space if x != "Distant"]
    hym_edge = dedupe_sorted(match_rules(gills + " " + pores, HYM_EDGE_RULES))
    hym_color_src = re.sub(r"\b(?:bruis|stain|turn)\w*\s+(?:\w+\s+){0,3}(?:yellow|blue|red|pink|brown|black|green)\w*", "", gills + " " + pores, flags=re.I)
    hym_color = dedupe_sorted(match_rules(hym_color_src, GENERIC_COLOR_RULES))
    hym_sub: dict[str, list[str]] = {}
    if hym_type:
        hym_sub["Underside Type"] = dedupe_sorted(hym_type)
    if hym_attach:
        hym_sub["Attachment"] = hym_attach
    if hym_space:
        hym_sub["Spacing / Pore Size"] = hym_space
    if hym_edge:
        hym_sub["Edge & Structure"] = hym_edge
    if hym_color:
        hym_sub["Underside Colour"] = hym_color
    if hym_sub:
        sub_traits["Hymenium"] = hym_sub

    # 3. STEM & VEIL SUB-TAGS
    stem_pos = dedupe_sorted(match_rules(stem, STEM_POS_RULES))
    stem_shape = dedupe_sorted(match_rules(stem, STEM_SHAPE_RULES))
    stem_int = dedupe_sorted(match_rules(stem, STEM_INT_RULES))
    stem_surf = dedupe_sorted(match_rules(stem, STEM_SURF_RULES))
    stem_color_src = re.sub(r"\b(?:bruis|stain|turn)\w*\s+(?:\w+\s+){0,3}(?:yellow|blue|red|pink|brown|black|green)\w*", "", stem, flags=re.I)
    stem_color = dedupe_sorted(match_rules(stem_color_src, GENERIC_COLOR_RULES))
    veil_tags = dedupe_sorted([
        x for x in (tg.get("Stem & Veil") or [])
        if any(w in x.lower() for w in ("ring", "veil", "volva", "cortina", "exannulate"))
    ])
    stem_len = [x for x in (tg.get("Fruiting Size") or []) if x.startswith("Stem:")]
    stem_sub: dict[str, list[str]] = {}
    if stem_pos:
        stem_sub["Position"] = stem_pos
    if stem_shape:
        stem_sub["Shape & Base"] = stem_shape
    if stem_int:
        stem_sub["Interior"] = stem_int
    if stem_surf:
        stem_sub["Surface"] = stem_surf
    if stem_color:
        stem_sub["Stem Colour"] = stem_color
    if veil_tags:
        stem_sub["Veil & Ring"] = veil_tags
    if stem_len:
        stem_sub["Dimensions"] = stem_len
    if stem_sub:
        sub_traits["Stem & Veil"] = stem_sub

    # 4. FLESH, LATEX & BRUISING SUB-TAGS
    flesh_text = dedupe_sorted(match_rules(flesh, FLESH_TEXT_RULES))
    if "Thick" in flesh_text and "Thin" in flesh_text:
        if re.search(r"\b(?:very\s+)?thin\b", flesh, re.I) and not re.search(r"\bthick\s+flesh|\bthick\s+at\s+disc", flesh, re.I):
            flesh_text = [x for x in flesh_text if x != "Thick"]
        else:
            flesh_text = [x for x in flesh_text if x != "Thin"]
    flesh_color_src = re.sub(r"\b(?:bruis|stain|turn)\w*\s+(?:\w+\s+){0,3}(?:yellow|blue|red|pink|brown|black|green)\w*", "", flesh, flags=re.I)
    flesh_color = dedupe_sorted(match_rules(flesh_color_src, GENERIC_COLOR_RULES))
    bruise_latex = dedupe_sorted([
        x for x in (tg.get("Flesh & Bruising") or [])
        if x.startswith("Bruises ") or "Latex" in x
    ])
    if not bruise_latex and re.search(r"\b(?:unchanging|does\s+not\s+(?:bruise|stain|change)|not\s+(?:bruising|staining))\b", flesh, re.I):
        bruise_latex = ["Unchanging"]
    flesh_sub: dict[str, list[str]] = {}
    if flesh_text:
        flesh_sub["Texture"] = flesh_text
    if flesh_color:
        flesh_sub["Flesh Colour"] = flesh_color
    if bruise_latex:
        flesh_sub["Bruising & Latex"] = bruise_latex
    if flesh_sub:
        sub_traits["Flesh"] = flesh_sub

    # 5. ODOR, TASTE & CHEMICAL REACTIONS SUB-TAGS
    ot = tg.get("Odor & Taste") or []
    odor_vals = [x for x in ot if "Odor" in x]
    taste_vals = [x for x in ot if "Taste" in x]
    reagent_vals = [x for x in (tg.get("Chemical Reactions") or []) if "Spores" not in x]
    sens_sub: dict[str, list[str]] = {}
    if odor_vals:
        sens_sub["Odor"] = dedupe_sorted(odor_vals)
    if taste_vals:
        sens_sub["Taste"] = dedupe_sorted(taste_vals)
    if reagent_vals:
        sens_sub["Chemical Reagents"] = dedupe_sorted(reagent_vals)
    if sens_sub:
        sub_traits["Sensory & Chem"] = sens_sub

    # 6. SPORE PRINT & MICROSCOPIC ANATOMY SUB-TAGS
    spore_size = extract_spore_size(micro)
    if spore_size:
        det["Spore Size"] = spore_size
    mt = tg.get("Microscopic") or []
    sp_shape = [x for x in mt if x.endswith("Spores") and not any(w in x for w in ("Smooth", "Warty", "Spiny", "Reticulate", "Striate", "Thick-Walled"))]
    sp_surf = [x for x in mt if any(w in x for w in ("Smooth Spores", "Warty", "Spiny", "Reticulate Spores", "Striate Spores", "Thick-Walled", "Germ Pore"))]
    sp_amyl = [x for x in (tg.get("Chemical Reactions") or []) if "Spores" in x]
    bas_asci = [x for x in mt if any(w in x for w in ("Basidia", "Asci", "Conidia", "Paraphyses"))]
    cyst = [x for x in mt if any(w in x for w in ("cystidia", "Metuloids", "Acanthophyses"))]
    hyphae = [x for x in mt if any(w in x for w in ("Clamp", "Hyphae", "Cuticle"))]
    micro_sub: dict[str, list[str]] = {}
    if tg.get("Spore Print"):
        micro_sub["Spore Print"] = dedupe_sorted(tg["Spore Print"])
    if spore_size:
        micro_sub["Spore Size"] = [spore_size]
    if sp_shape:
        micro_sub["Spore Shape"] = dedupe_sorted(sp_shape)
    if sp_surf:
        micro_sub["Spore Surface & Wall"] = dedupe_sorted(sp_surf)
    if sp_amyl:
        micro_sub["Amyloidity (Melzer's)"] = dedupe_sorted(sp_amyl)
    if bas_asci:
        micro_sub["Basidia & Asci"] = dedupe_sorted(bas_asci)
    if cyst:
        micro_sub["Cystidia"] = dedupe_sorted(cyst)
    if hyphae:
        micro_sub["Hyphae & Cuticle"] = dedupe_sorted(hyphae)
    if micro_sub:
        sub_traits["Microscopic"] = micro_sub

    # 7. ECOLOGY ELEVATION/ZONE & LOOKALIKES
    elev_zones = dedupe_sorted(match_rules(hab + " " + summary[:300], ELEV_ZONE_RULES))
    if elev_zones:
        sub_traits["Ecology Zone"] = {"Elevation & Habitat Zone": elev_zones}

    lookalikes = extract_lookalikes(similar, sci)
    if lookalikes:
        det["Lookalike Species"] = lookalikes

    # 8. KEY FEATURES (Plant-Profile top summary card — top 4-6 crisp ID callouts!)
    kf: list[str] = []
    if edib_tag and edib_tag.lower() != "unknown":
        kf.append(edib_tag)
    for note in (tg.get("Edibility Notes") or [])[:2]:
        if note.lower() != edib_tag.lower():
            kf.append(note)
    for b in bruise_latex:
        if b != "Unchanging":
            kf.append(b)
    for o in odor_vals:
        if "Mild" not in o:
            kf.append(o)
    for r in reagent_vals[:1]:
        kf.append(r)
    for sp in (tg.get("Spore Print") or [])[:1]:
        kf.append(sp)
    for tr in (tg.get("Trophic Role") or [])[:1]:
        kf.append(tr)
    kf = dedupe_sorted(kf)[:6]
    if kf:
        det["Key Features"] = kf

    det["Sub Traits"] = sub_traits

    # Merge new Elevation/Zone tags into habitat_tags cleanly
    existing_hab = [x.strip() for x in str(row.get("habitat_tags") or "").split(",") if x.strip()]
    new_hab = dedupe_sorted(existing_hab + elev_zones)

    return {
        "id": row["id"],
        "scientific_name": sci,
        "habitat_tags": ", ".join(new_hab),
        "details_json": json.dumps(det, ensure_ascii=False, separators=(",", ":")),
        "_sub": sub_traits,
        "_kf": kf,
        "_spore_size": spore_size,
        "_lookalikes": lookalikes,
        "_has_assoc": bool(det.get("Associated Plant Links")),
        "_has_custom_fb": "Fruit Bodies" in tg,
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

    enriched = [enrich_fungi_subtags(r) for r in rows]

    card_counts = Counter()
    subrow_total = 0
    for e in enriched:
        for card_k, sub_d in e["_sub"].items():
            card_counts[card_k] += 1
            subrow_total += len(sub_d)

    summary_stats = {
        "total": len(enriched),
        "avg_subrows_per_fungus": round(subrow_total / max(1, len(enriched)), 1),
        "has_key_features": sum(1 for e in enriched if e["_kf"]),
        "has_spore_size": sum(1 for e in enriched if e["_spore_size"]),
        "has_lookalikes": sum(1 for e in enriched if e["_lookalikes"]),
        "assoc_links_preserved": sum(1 for e in enriched if e["_has_assoc"]),
        "custom_fruit_bodies_preserved": sum(1 for e in enriched if e["_has_custom_fb"]),
        "card_coverage": dict(card_counts.most_common()),
    }
    print(json.dumps(summary_stats, indent=2))

    assert summary_stats["assoc_links_preserved"] == 760, "Associated Plant Links lost!"
    assert summary_stats["custom_fruit_bodies_preserved"] == 1, "Custom Fruit Bodies section lost!"

    if args.verify_samples:
        by_sci = {e["scientific_name"]: e for e in enriched}
        for name in ("Acanthophysellum lividocoeruleum", "Agaricus hondensis", "Xylaria hypoxylon", "Resupinatus applicatus group"):
            e = by_sci.get(name)
            if not e:
                continue
            print(f"\n=== {name} ===")
            print("Key Features:", e["_kf"])
            print("Spore Size:", e["_spore_size"])
            print("Lookalikes:", e["_lookalikes"])
            print("Sub Traits:", json.dumps(e["_sub"], ensure_ascii=False))

    if args.dry_run or not args.out_dir:
        return

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    batch_size = 250
    bnum = 0
    for i in range(0, len(enriched), batch_size):
        bnum += 1
        chunk = enriched[i : i + batch_size]
        lines = [
            f"UPDATE bc_taxa SET habitat_tags = {sql_str(e['habitat_tags'])}, details_json = {sql_str(e['details_json'])} WHERE id = {int(e['id'])};"
            for e in chunk
        ]
        (out_dir / f"fungi_sub_batch_{bnum:02d}.sql").write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {bnum} SQL batch files to {out_dir}")


if __name__ == "__main__":
    main()
