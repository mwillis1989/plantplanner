#!/usr/bin/env python3
"""
enrich_other_taxa_d1.py

Deterministic, non-destructive deep prose cleanup, species_group classification,
and structured `Trait Groups` + `morphology_tags` + `habitat_tags` extraction for:
  - algae (573)
  - bryophytes (210)
  - slime_molds (28)
  - fauna (17,193)

Reads live D1 JSON snapshots so ALL existing links (`Associated Plant Links`,
`Host Plant Links`, `Visited Plant Links`, `Photo URL`, `BugGuide ID`, custom
admin `Trait Groups`, etc.) are 100% preserved.

Usage:
  python3 scripts/enrich_other_taxa_d1.py --scratch-dir <dir> --dry-run
  python3 scripts/enrich_other_taxa_d1.py --scratch-dir <dir> --out-dir <sql_dir>
"""

from __future__ import annotations

import argparse
import glob
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any


def dedupe_sorted(items: list[str]) -> list[str]:
    seen: dict[str, str] = {}
    for raw in items:
        s = re.sub(r"\s+", " ", str(raw or "")).strip()
        if not s or s.startswith("#") or s.lower() in ("unknown", "unlisted", "n/a", "none"):
            continue
        k = s.lower()
        if k not in seen:
            seen[k] = s
    return sorted(seen.values(), key=lambda x: x.lower())


def split_chips(raw: str | None) -> list[str]:
    if not raw:
        return []
    out = []
    for part in re.split(r"[,;|]", str(raw)):
        s = re.sub(r"^[()]+|[()]+$", "", part.strip()).strip()
        if s:
            out.append(s)
    return out


def title_case_tag(s: str) -> str:
    s = re.sub(r"\s+", " ", str(s or "")).strip()
    if not s:
        return ""
    keep_upper = {"BC", "WA", "OR", "CA", "ID", "AB", "AK", "YT", "PNW", "IUCN", "DNA", "USA"}
    small = {"of", "and", "or", "in", "on", "to", "for", "with", "at", "by", "from", "the", "a", "an"}
    words = s.split(" ")
    res = []
    for idx, w in enumerate(words):
        if w.upper() in keep_upper:
            res.append(w.upper())
        elif idx > 0 and w.lower() in small:
            res.append(w.lower())
        elif "-" in w:
            res.append("-".join(p.capitalize() if p.upper() not in keep_upper else p.upper() for p in w.split("-")))
        elif "/" in w:
            res.append("/".join(p.capitalize() if p.upper() not in keep_upper else p.upper() for p in w.split("/")))
        else:
            res.append(w[0].upper() + w[1:] if w else "")
    out = " ".join(res)
    out = re.sub(r"'S\b", "'s", out)
    return out


def rx(p: str) -> re.Pattern[str]:
    return re.compile(p, re.I)


def match_rules(text: str, rules: list[tuple[str, re.Pattern[str]]]) -> list[str]:
    if not text:
        return []
    return [lbl for lbl, pat in rules if pat.search(text)]


def clean_prose(text: str | None) -> str:
    s = str(text or "").strip()
    if not s:
        return ""
    s = re.sub(r"\ba\s+exotic\b", "an exotic", s, flags=re.I)
    s = re.sub(r'([.!?:]["\'”’\)\]]?)\s*n([A-Z0-9])', r"\1 \2", s)
    s = re.sub(r"\s*,\s*,+\s*", ", ", s)
    s = re.sub(r"\s{2,}", " ", s).strip()
    return s


# ==================== ALGAE ====================

ALGAE_FAMILY_GROUP: dict[str, str] = {
    # Coralline
    "Corallinaceae": "Coralline Algae",
    "Hapalidiaceae": "Coralline Algae",
    "Lithotrichaceae": "Coralline Algae",
    # Red Algae (Rhodophyta)
    "Acrochaetiaceae": "Red Algae (Rhodophyta)",
    "Ahnfeltiaceae": "Red Algae (Rhodophyta)",
    "Bangiaceae": "Red Algae (Rhodophyta)",
    "Bonnemaisoniaceae": "Red Algae (Rhodophyta)",
    "Caulacanthaceae": "Red Algae (Rhodophyta)",
    "Ceramiaceae": "Red Algae (Rhodophyta)",
    "Champiaceae": "Red Algae (Rhodophyta)",
    "Choreocolacaceae": "Red Algae (Rhodophyta)",
    "Colaconemataceae": "Red Algae (Rhodophyta)",
    "Crossocarpaceae": "Red Algae (Rhodophyta)",
    "Dasyaceae": "Red Algae (Rhodophyta)",
    "Delesseriaceae": "Red Algae (Rhodophyta)",
    "Dumontiaceae": "Red Algae (Rhodophyta)",
    "Endocladiaceae": "Red Algae (Rhodophyta)",
    "Erythrotrichiaceae": "Red Algae (Rhodophyta)",
    "Faucheaceae": "Red Algae (Rhodophyta)",
    "Furcellariaceae": "Red Algae (Rhodophyta)",
    "Galaxauraceae": "Red Algae (Rhodophyta)",
    "Gelidiaceae": "Red Algae (Rhodophyta)",
    "Gigartinaceae": "Red Algae (Rhodophyta)",
    "Gloiosiphoniaceae": "Red Algae (Rhodophyta)",
    "Gracilariaceae": "Red Algae (Rhodophyta)",
    "Halymeniaceae": "Red Algae (Rhodophyta)",
    "Hildenbrandiaceae": "Red Algae (Rhodophyta)",
    "Kallymeniaceae": "Red Algae (Rhodophyta)",
    "Lemaneaceae": "Red Algae (Rhodophyta)",
    "Liagoraceae": "Red Algae (Rhodophyta)",
    "Lomentariaceae": "Red Algae (Rhodophyta)",
    "Palmariaceae": "Red Algae (Rhodophyta)",
    "Peyssonneliaceae": "Red Algae (Rhodophyta)",
    "Phyllophoraceae": "Red Algae (Rhodophyta)",
    "Plocamiaceae": "Red Algae (Rhodophyta)",
    "Pterocladiaceae": "Red Algae (Rhodophyta)",
    "Rhodellaceae": "Red Algae (Rhodophyta)",
    "Rhodomelaceae": "Red Algae (Rhodophyta)",
    "Rhodophysemataceae": "Red Algae (Rhodophyta)",
    "Rhodymeniaceae": "Red Algae (Rhodophyta)",
    "Sarcomeniaceae": "Red Algae (Rhodophyta)",
    "Schizymeniaceae": "Red Algae (Rhodophyta)",
    "Scinaiaceae": "Red Algae (Rhodophyta)",
    "Solieriaceae": "Red Algae (Rhodophyta)",
    "Stylonemataceae": "Red Algae (Rhodophyta)",
    "Wrangeliaceae": "Red Algae (Rhodophyta)",
    # Brown Algae & Kelp
    "Acinetosporaceae": "Brown Algae & Kelp",
    "Alariaceae": "Brown Algae & Kelp",
    "Chordariaceae": "Brown Algae & Kelp",
    "Coilodesmaceae": "Brown Algae & Kelp",
    "Desmarestiaceae": "Brown Algae & Kelp",
    "Dictyosiphonaceae": "Brown Algae & Kelp",
    "Dictyotaceae": "Brown Algae & Kelp",
    "Ectocarpaceae": "Brown Algae & Kelp",
    "Fucaceae": "Brown Algae & Kelp",
    "Heterochordariaceae": "Brown Algae & Kelp",
    "Laminariaceae": "Brown Algae & Kelp",
    "Leathesiaceae": "Brown Algae & Kelp",
    "Lessoniaceae": "Brown Algae & Kelp",
    "Petrospongiaceae": "Brown Algae & Kelp",
    "Phaeosaccioniaceae": "Brown Algae & Kelp",
    "Punctariaceae": "Brown Algae & Kelp",
    "Ralfsiaceae": "Brown Algae & Kelp",
    "Sargassaceae": "Brown Algae & Kelp",
    "Scytosiphonaceae": "Brown Algae & Kelp",
    "Sphacelariaceae": "Brown Algae & Kelp",
    "Sporochnaceae": "Brown Algae & Kelp",
    "Stictyosiphonaceae": "Brown Algae & Kelp",
    "Syringodermataceae": "Brown Algae & Kelp",
    # Green Algae (Chlorophyta)
    "Acrosiphoniaceae": "Green Algae (Chlorophyta)",
    "Bryopsidaceae": "Green Algae (Chlorophyta)",
    "Chaetophoraceae": "Green Algae (Chlorophyta)",
    "Chlamydomonadaceae": "Green Algae (Chlorophyta)",
    "Chlorochytriaceae": "Green Algae (Chlorophyta)",
    "Cladophoraceae": "Green Algae (Chlorophyta)",
    "Codiaceae": "Green Algae (Chlorophyta)",
    "Derbesiaceae": "Green Algae (Chlorophyta)",
    "Endosphaeraceae": "Green Algae (Chlorophyta)",
    "Gayraliaceae": "Green Algae (Chlorophyta)",
    "Gomontiaceae": "Green Algae (Chlorophyta)",
    "Klebsormidiaceae": "Green Algae (Chlorophyta)",
    "Kornmanniaceae": "Green Algae (Chlorophyta)",
    "Microthamniaceae": "Green Algae (Chlorophyta)",
    "Monostromataceae": "Green Algae (Chlorophyta)",
    "Ostreobiaceae": "Green Algae (Chlorophyta)",
    "Phaeophilaceae": "Green Algae (Chlorophyta)",
    "Pithophoraceae": "Green Algae (Chlorophyta)",
    "Prasiolaceae": "Green Algae (Chlorophyta)",
    "Pyramimonadaceae": "Green Algae (Chlorophyta)",
    "Trentepohliaceae": "Green Algae (Chlorophyta)",
    "Ulotrichaceae": "Green Algae (Chlorophyta)",
    "Ulvaceae": "Green Algae (Chlorophyta)",
    "Ulvellaceae": "Green Algae (Chlorophyta)",
    # Other Algal Groups
    "Characeae": "Charophytes (Stoneworts)",
    "Berkeleyaceae": "Diatoms (Bacillariophyta)",
    "Naviculaceae": "Diatoms (Bacillariophyta)",
    "Aphanizomenonaceae": "Cyanobacteria",
    "Coriobacteriaceae": "Microalgae & Other",
}

ALGAE_THALLUS_RULES = [
    ("Filamentous", rx(r"\b(?:filament|filamentous|thread[- ]like|uniseriate|tufted\s+filaments?)\b")),
    ("Blade / Leaf-Like", rx(r"\b(?:blade|blades|foliose|leaf[- ]like|frond|sheet[- ]like|ribbon[- ]like|membranous\s+sheet)\b")),
    ("Tubular / Hollow", rx(r"\b(?:tubular|hollow|cylindrical\s+sac|saccate|bladders?)\b")),
    ("Crustose / Encrusting", rx(r"\b(?:crustose|encrusting|crust[- ]like|prostrate\s+crust)\b")),
    ("Branched / Bushy", rx(r"\b(?:branched|branching|bushy|dichotomous|pinnate|feather[- ]like|tufted)\b")),
    ("Coralline / Calcified", rx(r"\b(?:coralline|calcified|calcium\s+carbonate|articulated\s+segments?)\b")),
    ("Gelatinous / Mucilaginous", rx(r"\b(?:gelatinous|mucilaginous|slippery|rubbery|fleshy)\b")),
    ("Microscopic", rx(r"\bmicroscopic\b")),
    ("Holdfast", rx(r"\b(?:holdfast|haptera|discoid\s+base)\b")),
    ("Gas Bladders / Floats", rx(r"\b(?:pneumatocyst|air\s+bladder|gas\s+bladder|float)\b")),
    ("Midrib / Veins", rx(r"\b(?:midrib|veins|veined|costa)\b")),
    ("Polysiphonous", rx(r"\bpolysiphonous\b")),
]

ALGAE_COLOR_RULES = [
    ("Red / Crimson", rx(r"\b(?:red\s+alg|reddish|crimson|rose[- ]red|dark\s+red|wine[- ]red|burgundy)\b")),
    ("Purple / Violet", rx(r"\b(?:purple|purplish|violet|magenta)\b")),
    ("Pink / Rose", rx(r"\b(?:pink|pinkish|rosy)\b")),
    ("Brown / Olive", rx(r"\b(?:brown\s+alg|brownish|olive|golden[- ]brown|dark\s+brown|kelp)\b")),
    ("Green", rx(r"\b(?:green\s+alg|bright\s+green|grass[- ]green|yellow[- ]green|emerald|dark\s+green)\b")),
    ("Iridescent", rx(r"\biridescent\b")),
]

ALGAE_ZONE_RULES = [
    ("High Intertidal", rx(r"\b(?:high\s+intertidal|upper\s+intertidal|supralittoral|splash\s+zone)\b")),
    ("Mid Intertidal", rx(r"\b(?:mid[- ]intertidal|middle\s+intertidal)\b")),
    ("Low Intertidal", rx(r"\b(?:low\s+intertidal|lower\s+intertidal)\b")),
    ("Intertidal", rx(r"\bintertidal\b")),
    ("Subtidal", rx(r"\b(?:subtidal|sublittoral|deep\s+water|to\s+\d+\s*m\s+depth)\b")),
    ("Tidepool", rx(r"\btide\s*pools?\b")),
    ("Exposed Coast", rx(r"\b(?:wave[- ]exposed|exposed\s+(?:coast|shores?|rock)|surf)\b")),
    ("Sheltered / Protected", rx(r"\b(?:sheltered|protected\s+(?:bays?|waters?|shores?)|calm)\b")),
    ("Estuarine / Brackish", rx(r"\b(?:estuar|brackish|salt\s+marsh)\b")),
    ("Freshwater", rx(r"\b(?:freshwater|streams?|rivers?|lakes?|ponds?)\b")),
]

ALGAE_SUBSTRATE_RULES = [
    ("Rocky Shore", rx(r"\b(?:rock|rocks|rocky|bedrock|boulders?)\b")),
    ("Epiphytic", rx(r"\b(?:epiphyt|growing\s+on\s+other\s+(?:algae|seaweeds?|kelp|seagrass))\b")),
    ("Endophytic", rx(r"\bendophyt")),
    ("Parasitic", rx(r"\bparasit")),
    ("Cobble / Gravel", rx(r"\b(?:cobble|gravel|pebbles?|stones?)\b")),
    ("Sand / Mud", rx(r"\b(?:sand|sandy|mud|mudflat|silt)\b")),
    ("Shells / Barnacles", rx(r"\b(?:shells?|barnacles?|mussels?|limpets?)\b")),
    ("Pilings / Floats", rx(r"\b(?:pilings?|floats?|docks?|wharves|wood)\b")),
    ("Marine", rx(r"\b(?:marine|seaweed|ocean|coastal|intertidal|subtidal)\b")),
]

ALGAE_SEASON_RULES = [
    ("Annual", rx(r"\bannual\b")),
    ("Perennial", rx(r"\bperennial\b")),
    ("Spring", rx(r"\bspring\b")),
    ("Summer", rx(r"\bsummer\b")),
    ("Fall", rx(r"\b(?:fall|autumn)\b")),
    ("Winter", rx(r"\bwinter\b")),
]

ALGAE_USE_RULES = [
    ("Edible Seaweed", rx(r"\b(?:edible|eaten|nori|dulse|wakame|kombu|sea\s+lettuce|culinary|food)\b")),
    ("Agar / Carrageenan", rx(r"\b(?:agar|carrageenan|alginate|phycocolloid)\b")),
    ("Commercially Harvested", rx(r"\b(?:commercial|harvested|aquaculture|cultivated)\b")),
]


def enrich_algae_row(row: dict[str, Any]) -> dict[str, Any]:
    det = json.loads(row.get("details_json") or "{}")
    fam = str(row.get("family") or "").strip()
    text = " ".join([
        str(row.get("summary") or ""),
        str(det.get("Family Description") or ""),
        str(det.get("Species Description") or ""),
        str(det.get("Habitat / Range") or ""),
        str(det.get("Bathymetry") or ""),
        str(det.get("World Distribution") or ""),
        str(det.get("Search Keywords") or ""),
    ])
    sp_group = ALGAE_FAMILY_GROUP.get(fam, "")
    if not sp_group:
        if re.search(r"\bcoralline\b", text, re.I):
            sp_group = "Coralline Algae"
        elif re.search(r"\bred\s+alg|\brhodophyt", text, re.I):
            sp_group = "Red Algae (Rhodophyta)"
        elif re.search(r"\bbrown\s+alg|\bkelp\b|\bphaeophyc", text, re.I):
            sp_group = "Brown Algae & Kelp"
        elif re.search(r"\bgreen\s+alg|\bchlorophyt", text, re.I):
            sp_group = "Green Algae (Chlorophyta)"
        elif re.search(r"\bdiatom\b", text, re.I):
            sp_group = "Diatoms (Bacillariophyta)"
        else:
            sp_group = "Marine Algae"

    thallus = dedupe_sorted(match_rules(text, ALGAE_THALLUS_RULES))
    if sp_group == "Coralline Algae" and "Coralline / Calcified" not in thallus:
        thallus = dedupe_sorted(thallus + ["Coralline / Calcified"])
    colors = dedupe_sorted(match_rules(text, ALGAE_COLOR_RULES))
    if not colors:
        if "Red" in sp_group:
            colors = ["Red / Crimson"]
        elif "Brown" in sp_group:
            colors = ["Brown / Olive"]
        elif "Green" in sp_group:
            colors = ["Green"]
        elif "Coralline" in sp_group:
            colors = ["Pink / Rose"]
    zones = dedupe_sorted(match_rules(str(det.get("Bathymetry") or "") + " " + text, ALGAE_ZONE_RULES))
    subs = dedupe_sorted(match_rules(text, ALGAE_SUBSTRATE_RULES))
    seasons = dedupe_sorted(match_rules(text, ALGAE_SEASON_RULES))
    uses = dedupe_sorted(match_rules(text, ALGAE_USE_RULES))
    dist = dedupe_sorted(match_rules(str(det.get("World Distribution") or "") + " " + str(det.get("Habitat / Range") or ""), [
        ("BC", rx(r"\b(?:BC|British\s+Columbia)\b")),
        ("Alaska", rx(r"\b(?:Alaska|AK|Aleutian)\b")),
        ("Washington", rx(r"\b(?:Washington|WA|Puget\s+Sound)\b")),
        ("Oregon", rx(r"\b(?:Oregon|OR)\b")),
        ("California", rx(r"\b(?:California|CA|Baja)\b")),
        ("North Pacific", rx(r"\b(?:North\s+Pacific|Japan|Russia|Kuril|Bering)\b")),
        ("North Atlantic", rx(r"\b(?:Atlantic|Europe|Britain|Norway|Greenland)\b")),
        ("Cosmopolitan", rx(r"\b(?:cosmopolitan|worldwide|widespread)\b")),
    ]))

    tg: dict[str, list[str]] = {"Algal Group": [sp_group]}
    if thallus:
        tg["Thallus & Form"] = thallus
    if colors:
        tg["Colour & Pigmentation"] = colors
    if zones:
        tg["Tidal Zone & Depth"] = zones
    if subs:
        tg["Substrate & Ecology"] = subs
    if seasons:
        tg["Seasonality"] = seasons
    if uses:
        tg["Human Use"] = uses
    if dist:
        tg["Distribution Regions"] = dist

    # Preserve custom sections if any
    old_tg = det.get("Trait Groups") if isinstance(det.get("Trait Groups"), dict) else {}
    for k, v in old_tg.items():
        if k not in tg and isinstance(v, list) and v:
            tg[k] = dedupe_sorted([str(x) for x in v])
    det["Trait Groups"] = tg

    existing_m = [title_case_tag(x) for x in split_chips(row.get("morphology_tags"))]
    existing_h = [title_case_tag(x) for x in split_chips(row.get("habitat_tags"))]
    morph = dedupe_sorted(existing_m + thallus + colors + uses)
    hab = dedupe_sorted(existing_h + zones + subs + seasons)

    return {
        "id": row["id"],
        "species_group": sp_group,
        "summary": clean_prose(row.get("summary")),
        "morphology_tags": ", ".join(morph),
        "habitat_tags": ", ".join(hab),
        "details_json": json.dumps(det, ensure_ascii=False, separators=(",", ":")),
    }


# ==================== BRYOPHYTES ====================

BRYO_HORNWORT = {"Anthocerotaceae", "Notothyladaceae"}
BRYO_MOSS = {"Takakiaceae"}
BRYO_THALLOSE = {
    "Aneuraceae", "Aytoniaceae", "Blasiaceae", "Cleveaceae", "Codoniaceae",
    "Conocephalaceae", "Lunulariaceae", "Marchantiaceae", "Metzgeriaceae",
    "Pallaviciniaceae", "Pelliaceae", "Ricciaceae", "Sphaerocarpaceae",
    "Targioniaceae", "Treubiaceae",
}

BRYO_GROWTH_RULES = [
    ("Turf / Cushion", rx(r"\b(?:turf|cushion|tufts?)\b")),
    ("Mat / Weft", rx(r"\b(?:mats?|wefts?|patches|carpets?)\b")),
    ("Creeping / Prostrate", rx(r"\b(?:creeping|prostrate|reclining|procumbent|appressed)\b")),
    ("Erect / Suberect", rx(r"\b(?:erect|suberect|ascending)\b")),
    ("Branched Shoots", rx(r"\b(?:branched|forked|pinnate)\b")),
    ("Unbranched Shoots", rx(r"\bunbranched\b")),
]

BRYO_LEAF_RULES = [
    ("2-Ranked Leaves", rx(r"\b(?:2\s+rows|two\s+rows|2-ranked|distichous)\b")),
    ("Bilobed / Notched Leaves", rx(r"\b(?:bilobed|2-lobed|shallow\s+notch|notched|emarginate|lobed)\b")),
    ("Recurved Margin", rx(r"\brecurved\b")),
    ("Toothed / Ciliate Margin", rx(r"\b(?:toothed|dentate|ciliate|serrate|spinose)\b")),
    ("Underleaves Present", rx(r"\bunderleaves\s+(?:present|large|prominent|well[- ]developed)\b")),
    ("Trigones", rx(r"\btrigones\b")),
    ("Gemmae", rx(r"\bgemmae\b")),
    ("Dioicous", rx(r"\bdioic(?:e)?ous\b")),
    ("Monoicous", rx(r"\b(?:monoic(?:e)?ous|autoicous|paroicous)\b")),
    ("Succubous Leaves", rx(r"\bsuccubous\b")),
    ("Incubous Leaves", rx(r"\bincubous\b")),
    ("Oil Bodies", rx(r"\boil\s+bodies\b")),
]

BRYO_COLOR_RULES = [
    ("Green", rx(r"\b(?:green|bright\s+green|dark\s+green|yellow[- ]green)\b")),
    ("Olive-Green", rx(r"\bolive[- ]?green\b")),
    ("Brown / Rusty", rx(r"\b(?:rusty|brown|brownish|bronze|coppery)\b")),
    ("Red / Purplish", rx(r"\b(?:reddish|purple|purplish|vinaceous|crimson)\b")),
    ("Blackish", rx(r"\bblackish\b")),
]

BRYO_HAB_RULES = [
    ("Rock / Cliff", rx(r"\b(?:rock|cliff|ledge|boulder|talus|scree|stone)\b")),
    ("Soil / Earth Bank", rx(r"\b(?:soil|bank|earth|humus|clay|mineral\s+soil)\b")),
    ("Rotting Wood / Logs", rx(r"\b(?:rotting\s+wood|decaying\s+wood|logs?|stumps?|dead\s+wood)\b")),
    ("Bark / Epiphytic", rx(r"\b(?:bark|epiphyt|tree\s+trunks?|branches)\b")),
    ("Bog / Peatland", rx(r"\b(?:bog|peat|fen|mire|sphagnum)\b")),
    ("Wetland / Stream", rx(r"\b(?:stream|creek|seep|waterfall|wetland|marsh|spray\s+zone|aquatic)\b")),
    ("Alpine / Subalpine", rx(r"\b(?:alpine|subalpine|montane|snowbed|tundra)\b")),
    ("Coastal / Hypermaritime", rx(r"\b(?:coastal|hypermaritime|maritime|rainforest)\b")),
    ("Forest Floor", rx(r"\b(?:forest|woodland|shaded|understory)\b")),
    ("Calcareous", rx(r"\b(?:calcareous|limestone|basic\s+rock)\b")),
    ("Acidic", rx(r"\b(?:acidic|siliceous|granitic)\b")),
]


def enrich_bryo_row(row: dict[str, Any]) -> dict[str, Any]:
    det = json.loads(row.get("details_json") or "{}")
    fam = str(row.get("family") or "").strip()
    if fam in BRYO_HORNWORT:
        sp_group = "Hornwort"
        base_form = ["Thallose Rosette", "Horn-Shaped Sporophyte"]
    elif fam in BRYO_MOSS:
        sp_group = "Moss (Takakia)"
        base_form = ["Upright Shoots", "Cylindrical Leaves"]
    elif fam in BRYO_THALLOSE:
        sp_group = "Thallose Liverwort"
        base_form = ["Thallose / Ribbon-Like"]
    else:
        sp_group = "Leafy Liverwort"
        base_form = ["Leafy Shoots"]

    text = " ".join([
        str(row.get("summary") or ""),
        str(det.get("Species Description") or ""),
        str(det.get("Habit") or ""),
        str(det.get("Distinguishing Characteristics") or ""),
        str(det.get("Reproduction") or ""),
        str(det.get("Habitat") or ""),
        str(det.get("World Distribution") or ""),
    ])
    growth = dedupe_sorted(base_form + match_rules(text, BRYO_GROWTH_RULES))
    leaf = dedupe_sorted(match_rules(text, BRYO_LEAF_RULES))
    colors = dedupe_sorted(match_rules(text, BRYO_COLOR_RULES))
    hab = dedupe_sorted(match_rules(text, BRYO_HAB_RULES))
    dist = dedupe_sorted(match_rules(text, [
        ("BC", rx(r"\b(?:BC|British\s+Columbia|Haida\s+Gwaii|Vancouver\s+Island)\b")),
        ("Pacific Northwest", rx(r"\b(?:Pacific\s+Northwest|Alaska|Washington|Oregon)\b")),
        ("Circumboreal", rx(r"\b(?:circumboreal|circumpolar|boreal|Europe|Asia)\b")),
    ]))

    tg: dict[str, list[str]] = {"Bryophyte Form": [sp_group], "Growth Form": growth}
    if leaf:
        tg["Leaf & Shoot Traits"] = leaf
    if colors:
        tg["Colour & Pigmentation"] = colors
    if hab:
        tg["Substrate & Microhabitat"] = hab
    if dist:
        tg["Distribution Regions"] = dist
    det["Trait Groups"] = tg

    existing_m = [title_case_tag(x) for x in split_chips(row.get("morphology_tags"))]
    existing_h = [title_case_tag(x) for x in split_chips(row.get("habitat_tags"))]
    morph = dedupe_sorted(existing_m + growth + leaf + colors)
    hab_flat = dedupe_sorted(existing_h + hab)

    return {
        "id": row["id"],
        "species_group": sp_group,
        "summary": clean_prose(row.get("summary")),
        "morphology_tags": ", ".join(morph),
        "habitat_tags": ", ".join(hab_flat),
        "details_json": json.dumps(det, ensure_ascii=False, separators=(",", ":")),
    }


# ==================== SLIME MOLDS ====================

SLIME_FAMILY_MAP = {
    "Physaraceae": ("Calcareous Slime Mold (Physarid)", ["Plasmodial", "Calcareous / Lime-Crusted"]),
    "Didymiaceae": ("Calcareous Slime Mold (Physarid)", ["Plasmodial", "Calcareous / Lime-Crusted"]),
    "Physarales": ("Calcareous Slime Mold (Physarid)", ["Plasmodial", "Calcareous / Lime-Crusted"]),
    "Trichiaceae": ("Bright-Spored Slime Mold (Trichioid)", ["Plasmodial", "Clustered Sporangia"]),
    "Trichiidae": ("Bright-Spored Slime Mold (Trichioid)", ["Plasmodial", "Clustered Sporangia"]),
    "Arcyriaceae": ("Bright-Spored Slime Mold (Trichioid)", ["Plasmodial", "Stalked Sporangia", "Elastic Capillitium"]),
    "Stemonitidae": ("Stalked Dark-Spored (Stemonitid)", ["Plasmodial", "Stalked Sporangia", "Dark Spore Mass"]),
    "Stemonitidaceae": ("Stalked Dark-Spored (Stemonitid)", ["Plasmodial", "Stalked Sporangia", "Dark Spore Mass"]),
    "Amaurochaetaceae": ("Stalked Dark-Spored (Stemonitid)", ["Plasmodial", "Dark Spore Mass"]),
    "Cribrariaceae": ("Cushion & Net Slime Mold (Liceid)", ["Plasmodial", "Net-Like Peridium"]),
    "Tubiferaceae": ("Cushion & Net Slime Mold (Liceid)", ["Plasmodial", "Clustered / Cushion"]),
    "Lycogalaceae": ("Cushion & Net Slime Mold (Liceid)", ["Plasmodial", "Cushion / Aethalium"]),
    "Ceratiomyxaceae": ("Coral Slime Mold (Ceratiomyxid)", ["Plasmodial", "Coral-Like / Branched", "Exosporous"]),
    "Ceratiomyxidae": ("Coral Slime Mold (Ceratiomyxid)", ["Plasmodial", "Coral-Like / Branched", "Exosporous"]),
}


def enrich_slime_row(row: dict[str, Any]) -> dict[str, Any]:
    det = json.loads(row.get("details_json") or "{}")
    fam = str(row.get("family") or "").strip()
    sp_group, base_struct = SLIME_FAMILY_MAP.get(fam, ("Plasmodial Slime Mold", ["Plasmodial"]))
    text = " ".join([str(row.get("common_name") or ""), str(row.get("summary") or ""), str(det.get("Introduction") or "")])

    struct = dedupe_sorted(base_struct + match_rules(text, [
        ("Cushion / Aethalium", rx(r"\b(?:cushion|aethali|tapioca|blob|puffball|wolf'?s\s+milk)\b")),
        ("Stalked Sporangia", rx(r"\b(?:stalked|sporangi|chocolate\s+tube|carnival\s+candy|pin)\b")),
        ("Coral-Like / Branched", rx(r"\b(?:coral|branched|honeycomb)\b")),
        ("Non-Parasitic", rx(r"\bnon[- ]parasitic\b")),
    ]))
    colors = dedupe_sorted(match_rules(text, [
        ("White / Cream", rx(r"\b(?:white|tapioca|ivory|cream)\b")),
        ("Yellow / Gold", rx(r"\b(?:yellow|scrambled\s+egg|gold|amber|lemon)\b")),
        ("Pink / Red", rx(r"\b(?:pink|red|raspberry|salmon|crimson|coral|candy)\b")),
        ("Brown / Chocolate", rx(r"\b(?:brown|chocolate|cinnamon|rust)\b")),
        ("Black / Dark", rx(r"\b(?:black|dark|purple)\b")),
    ]))
    hab = dedupe_sorted(match_rules(text, [
        ("Bark", rx(r"\bbark\b")),
        ("Rotting Wood", rx(r"\b(?:wood|logs?|stumps?|decaying)\b")),
        ("Leaf Litter", rx(r"\b(?:litter|leaves|mulch|debris)\b")),
        ("Moss", rx(r"\bmoss\b")),
        ("Cosmopolitan", rx(r"\b(?:world[- ]wide|cosmopolitan)\b")),
    ]))

    tg: dict[str, list[str]] = {"Slime Mold Group": [sp_group], "Fruiting Structure": struct}
    if colors:
        tg["Colour & Pigmentation"] = colors
    if hab:
        tg["Substrate & Ecology"] = hab
    det["Trait Groups"] = tg

    existing_m = [title_case_tag(x) for x in split_chips(row.get("morphology_tags"))]
    existing_h = [title_case_tag(x) for x in split_chips(row.get("habitat_tags"))]
    morph = dedupe_sorted(existing_m + struct + colors)
    hab_flat = dedupe_sorted(existing_h + hab)

    return {
        "id": row["id"],
        "species_group": sp_group,
        "summary": clean_prose(row.get("summary")),
        "morphology_tags": ", ".join(morph),
        "habitat_tags": ", ".join(hab_flat),
        "details_json": json.dumps(det, ensure_ascii=False, separators=(",", ":")),
    }


# ==================== FAUNA ====================

FAUNA_BLANK_FAMILY_GROUP = {
    "Lumbricidae": "Earthworms",
    "Acanthodrilidae": "Earthworms",
    "Megascolecidae": "Earthworms",
    "Sabellidae": "Polychaete Worms",
    "Polynoidae": "Polychaete Worms",
    "Terebellidae": "Polychaete Worms",
    "Serpulidae": "Polychaete Worms",
    "Syllidae": "Polychaete Worms",
    "Nereididae": "Polychaete Worms",
    "Spionidae": "Polychaete Worms",
    "Glossiphoniidae": "Leeches",
    "Erpobdellidae": "Leeches",
    "Piscicolidae": "Leeches",
    "Styelidae": "Tunicates",
    "Pyuridae": "Tunicates",
    "Corellidae": "Tunicates",
    "Clavelinidae": "Tunicates",
    "Ascidiidae": "Tunicates",
    "Phalangiidae": "Harvestmen",
    "Sclerosomatidae": "Harvestmen",
    "Bugulidae": "Bryozoans",
    "Talitridae": "Amphipods",
    "Pauropodidae": "Myriapods",
    "Gadilidae": "Tusk Shells",
}

FAUNA_COLOR_RULES = [
    ("Black", rx(r"\bblack\b")),
    ("Blue", rx(r"\b(?:blue|bluish|azure|cobalt)\b")),
    ("Brown", rx(r"\b(?:brown|brownish|tan|tawny|chestnut)\b")),
    ("Green", rx(r"\b(?:green|emerald|olive)\b")),
    ("Grey", rx(r"\b(?:grey|gray|silvery|ashy)\b")),
    ("Orange", rx(r"\b(?:orange|amber|rusty)\b")),
    ("Red", rx(r"\b(?:red|crimson|scarlet|reddish)\b")),
    ("White", rx(r"\b(?:white|whitish|ivory)\b")),
    ("Yellow", rx(r"\b(?:yellow|golden|amber)\b")),
    ("Metallic / Iridescent", rx(r"\b(?:metallic|iridescent|brassy|bronzy)\b")),
    ("Banded", rx(r"\b(?:banded|bands)\b")),
    ("Spotted", rx(r"\b(?:spotted|spots|speckled|mottled)\b")),
    ("Striped", rx(r"\b(?:striped|stripes|lined)\b")),
    ("Eyespots", rx(r"\beyespot")),
    ("Transparent Wings", rx(r"\b(?:transparent\s+wings?|clear\s+wings?|hyaline\s+wings?)\b")),
    ("Slender Body", rx(r"\bslender\b")),
    ("Stout Body", rx(r"\b(?:stout|robust)\b")),
    ("Hairy / Pubescent", rx(r"\b(?:hairy|pubescent|fuzzy|bristl|setose)\b")),
    ("Wingless / Apterous", rx(r"\b(?:wingless|apterous)\b")),
]

FAUNA_SEASON_RULES = [
    ("Spring", rx(r"\b(?:spring|april|may)\b")),
    ("Summer", rx(r"\b(?:summer|june|july|august)\b")),
    ("Autumn", rx(r"\b(?:autumn|fall|september|october)\b")),
    ("Winter", rx(r"\b(?:winter|november|december|january|february)\b")),
    ("Diurnal", rx(r"\b(?:diurnal|day[- ]flying|daytime)\b")),
    ("Nocturnal", rx(r"\b(?:nocturnal|at\s+night|night[- ]flying)\b")),
    ("Crepuscular", rx(r"\b(?:crepuscular|dusk|dawn)\b")),
]

FAUNA_HAB_RULES = [
    ("Alpine / Subalpine", rx(r"\b(?:alpine|subalpine|montane|tundra)\b")),
    ("Coastal / Intertidal", rx(r"\b(?:coastal|shoreline|intertidal|tidepool|beach|estuar)\b")),
    ("Marine / Subtidal", rx(r"\b(?:marine|subtidal|ocean|pelagic|benthic|kelp\s+forest|saltwater)\b")),
    ("Conifer Forest", rx(r"\b(?:conifer|spruce|fir|pine|cedar|hemlock)\b")),
    ("Deciduous Woodland", rx(r"\b(?:deciduous|woodland|forest|hardwood|aspen|alder|oak|willow)\b")),
    ("Deadwood / Bark", rx(r"\b(?:deadwood|under\s+bark|rotting\s+wood|fallen\s+logs?|snags?)\b")),
    ("Garden / Urban", rx(r"\b(?:garden|urban|park|yard|ornamental)\b")),
    ("Meadow / Grassland", rx(r"\b(?:meadow|grassland|prairie|field|pasture|steppe|sagebrush)\b")),
    ("Peatland / Bog", rx(r"\b(?:peatland|bog|fen|mire)\b")),
    ("Pond / Lake", rx(r"\b(?:pond|lake|lentic)\b")),
    ("Riparian / Shoreline", rx(r"\b(?:riparian|waterline|streamside|riverbank)\b")),
    ("Soil / Leaf Litter", rx(r"\b(?:leaf\s+litter|soil|ground[- ]dwelling|humus|under\s+stones?)\b")),
    ("Stream / River", rx(r"\b(?:stream|river|creek|lotic|riffle)\b")),
    ("Wetland / Marsh", rx(r"\b(?:wetland|marsh|swamp|slough)\b")),
    ("Agricultural / Orchard", rx(r"\b(?:orchard|crop|agricultural|farmland)\b")),
]

FAUNA_DIET_RULES = [
    ("Pollinator", rx(r"\bpollinat")),
    ("Nectar Feeder", rx(r"\b(?:nectar|flower[- ]visiting|visits?\s+flowers?)\b")),
    ("Herbivore", rx(r"\b(?:herbivor|plant[- ]feed|phytophag)\b")),
    ("Foliage Feeder", rx(r"\b(?:foliage|leaf[- ]eater|defoliator|skeletonizing|leaf\s+beetle|flea\s+beetle|leafhopper|sawfly|caterpillar)\b")),
    ("Seed Feeder", rx(r"\b(?:seed[- ]feed|seed\s+weevil|bruchid|granivor|eats?\s+seeds?)\b")),
    ("Sap Feeder", rx(r"\b(?:sap[- ]suck|phloem|aphid|scale\s+insect|spittlebug|cicada|plant\s+bug)\b")),
    ("Wood Borer", rx(r"\b(?:wood[- ]bor|bark\s+beetle|longhorned\s+beetle|metallic\s+wood[- ]boring|cambium)\b")),
    ("Gall Maker", rx(r"\b(?:gall\s+midge|gall\s+wasp|gall[- ]mak|induces?\s+galls?)\b")),
    ("Insect Predator", rx(r"\b(?:predator|predaceous|preys?\s+on|hunts?\s+insects?|lady\s+beetle|robber\s+fly|dragonfly|damselfly|ground\s+beetle|tiger\s+beetle|mantis|lacewing)\b")),
    ("Aquatic Hunter", rx(r"\b(?:aquatic\s+predator|diving\s+beetle|backswimmer|water\s+strider|giant\s+water\s+bug)\b")),
    ("Parasitoid", rx(r"\b(?:parasitoid|ichneumon|braconid|tachinid|parasitic\s+wasp)\b")),
    ("Detritivore / Decomposer", rx(r"\b(?:detritivor|decompos|decaying\s+organic|earthworm|springtail|millipede)\b")),
    ("Fungivore", rx(r"\b(?:fungivor|feeds?\s+on\s+fungi|mushroom\s+beetle|fungus\s+gnat)\b")),
    ("Scavenger", rx(r"\b(?:scaveng|carrion\s+beetle|burying\s+beetle|dung\s+beetle)\b")),
    ("Filter Feeder", rx(r"\b(?:filter[- ]feed|suspension[- ]feed|barnacle|mussel|clam|tunicate)\b")),
]

FAUNA_BEHAVIOUR_RULES = [
    ("Attracted to Light", rx(r"\b(?:attracted\s+to\s+light|light\s+trap|comes?\s+to\s+lights?)\b")),
    ("Camouflage / Cryptic", rx(r"\b(?:camouflag|cryptic|bark[- ]like|leaf[- ]like)\b")),
    ("Mimicry", rx(r"\b(?:mimic|batesian|wasp\s+mimic|bee\s+mimic)\b")),
    ("Migratory", rx(r"\bmigrat")),
    ("Social / Colonial", rx(r"\b(?:eusocial|social|colonial|hive|colony)\b")),
    ("Solitary", rx(r"\bsolitary\b")),
    ("Territorial", rx(r"\bterritorial\b")),
    ("Swift Flyer", rx(r"\b(?:swift[- ]flying|fast\s+flyer|strong\s+flyer|agile\s+flyer)\b")),
    ("Burrowing", rx(r"\b(?:burrow|tunneling|fossorial|ground[- ]nesting)\b")),
    ("Web-Building", rx(r"\b(?:orbweaver|orb[- ]web|cobweb|sheet[- ]web|funnel[- ]web|builds?\s+webs?)\b")),
    ("Ambush Hunter", rx(r"\b(?:ambush|crab\s+spider|lynx\s+spider|assassin\s+bug)\b")),
    ("Beneficial / Biocontrol", rx(r"\b(?:biocontrol|biological\s+control|beneficial\s+insect|controls?\s+aphids?)\b")),
]


def enrich_fauna_row(row: dict[str, Any]) -> dict[str, Any] | None:
    det = json.loads(row.get("details_json") or "{}")
    changed = False

    # Fix grammar glitches in summary & Description
    old_sum = str(row.get("summary") or "")
    new_sum = clean_prose(old_sum)
    if new_sum != old_sum:
        changed = True
    if det.get("Description"):
        new_desc = clean_prose(det["Description"])
        if new_desc != det["Description"]:
            det["Description"] = new_desc
            changed = True

    sp_group = str(row.get("species_group") or "").strip()
    fam = str(row.get("family") or "").strip()
    if not sp_group and fam in FAUNA_BLANK_FAMILY_GROUP:
        sp_group = FAUNA_BLANK_FAMILY_GROUP[fam]
        changed = True

    common = str(row.get("common_name") or "")
    prose = " ".join([
        str(det.get("Field Summary") or ""),
        str(det.get("Description") or ""),
        str(det.get("Biology / Ecology") or ""),
        str(det.get("Habitat") or ""),
        str(det.get("Diet") or ""),
        str(det.get("Diet / Food") or ""),
        str(det.get("Behaviour") or ""),
        str(det.get("Distribution / Range") or ""),
    ])
    # Strip boilerplate sentence "X is a native coleoptera in the family Y." before colour matching
    prose_no_boiler = re.sub(r"^[^.]{5,120}\bis\s+an?\s+(?:native|exotic|introduced)\s+[^.]{3,80}\.", "", prose, flags=re.I)

    colors = dedupe_sorted(match_rules(prose_no_boiler, FAUNA_COLOR_RULES))
    seasons = dedupe_sorted(match_rules(prose + " " + str(det.get("Flight Period") or ""), FAUNA_SEASON_RULES))
    hab_extracted = dedupe_sorted(
        [title_case_tag(x) for x in split_chips(det.get("Habitat"))]
        + match_rules(prose_no_boiler + " " + common, FAUNA_HAB_RULES)
    )
    diet = dedupe_sorted(
        [title_case_tag(x) for x in split_chips(det.get("Diet") or det.get("Diet / Food"))]
        + match_rules(prose + " " + common, FAUNA_DIET_RULES)
    )
    behav = dedupe_sorted(
        [title_case_tag(x) for x in split_chips(det.get("Behaviour"))]
        + match_rules(prose + " " + common, FAUNA_BEHAVIOUR_RULES)
    )
    anat: list[str] = []
    for k in ("Metamorphosis", "Wings", "Mouthparts", "Antennae"):
        if det.get(k):
            anat.extend([title_case_tag(x) for x in split_chips(det[k])])
    anat = dedupe_sorted(anat)

    size_pills: list[str] = []
    if det.get("Wingspan"):
        size_pills.append(f"Wingspan: {det['Wingspan']}")
    if det.get("Body Length"):
        size_pills.append(f"Length: {det['Body Length']}")
    elif prose_no_boiler:
        lm = re.search(r"Length:\s*([^.\n]{2,36})", prose_no_boiler, re.I)
        if lm:
            size_pills.append(f"Length: {lm.group(1).strip()}")

    dist = dedupe_sorted(match_rules(str(det.get("Distribution / Range") or "") + " " + prose_no_boiler[:400], [
        ("BC", rx(r"\b(?:BC|B\.C\.|British\s+Columbia)\b")),
        ("Vancouver Island", rx(r"\bVancouver\s+Island\b")),
        ("Lower Mainland", rx(r"\b(?:Lower\s+Mainland|Fraser\s+Valley)\b")),
        ("Interior BC", rx(r"\b(?:Interior\s+BC|Okanagan|Kootenay|Kamloops|Cariboo)\b")),
        ("Pacific Northwest", rx(r"\b(?:Pacific\s+Northwest|Washington|Oregon|Idaho)\b")),
        ("Holarctic", rx(r"\bholarctic\b")),
        ("Nearctic", rx(r"\bnearctic\b")),
        ("Cosmopolitan", rx(r"\b(?:cosmopolitan|worldwide)\b")),
    ]))

    tg: dict[str, list[str]] = {}
    if colors:
        tg["Colour & Markings"] = colors
    if size_pills:
        tg["Size & Measurements"] = size_pills
    if anat:
        tg["Anatomy & Appendages"] = anat
    if seasons:
        tg["Active Season & Flight"] = seasons
    if hab_extracted:
        tg["Habitat & Microhabitat"] = hab_extracted
    if diet:
        tg["Diet & Trophic Role"] = diet
    if behav:
        tg["Behaviour & Ecology"] = behav
    if dist:
        tg["Distribution Regions"] = dist

    # Preserve any custom admin sections
    old_tg = det.get("Trait Groups") if isinstance(det.get("Trait Groups"), dict) else {}
    for k, v in old_tg.items():
        if k not in tg and isinstance(v, list) and v:
            tg[k] = dedupe_sorted([str(x) for x in v])

    if tg:
        det["Trait Groups"] = tg
        changed = True

    existing_m = [title_case_tag(x) for x in split_chips(row.get("morphology_tags"))]
    existing_h = [title_case_tag(x) for x in split_chips(row.get("habitat_tags"))]

    new_morph = dedupe_sorted(existing_m + colors + [x for x in anat if len(x) <= 32])
    new_hab = dedupe_sorted(existing_h + hab_extracted + diet + behav)

    new_morph_s = ", ".join(new_morph)
    new_hab_s = ", ".join(new_hab)
    if new_morph_s != (row.get("morphology_tags") or "") or new_hab_s != (row.get("habitat_tags") or ""):
        changed = True

    if not changed:
        return None

    return {
        "id": row["id"],
        "species_group": sp_group,
        "summary": new_sum,
        "morphology_tags": new_morph_s,
        "habitat_tags": new_hab_s,
        "details_json": json.dumps(det, ensure_ascii=False, separators=(",", ":")),
    }


def sql_str(val: str) -> str:
    return "'" + str(val or "").replace("'", "''") + "'"


def write_batches(updates: list[dict[str, Any]], out_dir: Path, prefix: str, batch_size: int = 300) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    n = 0
    for i in range(0, len(updates), batch_size):
        n += 1
        chunk = updates[i : i + batch_size]
        lines = [
            f"UPDATE bc_taxa SET species_group = {sql_str(u['species_group'])}, summary = {sql_str(u['summary'])}, morphology_tags = {sql_str(u['morphology_tags'])}, habitat_tags = {sql_str(u['habitat_tags'])}, details_json = {sql_str(u['details_json'])} WHERE id = {int(u['id'])};"
            for u in chunk
        ]
        (out_dir / f"{prefix}_batch_{n:03d}.sql").write_text("\n".join(lines), encoding="utf-8")
    return n


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--scratch-dir", required=True)
    ap.add_argument("--out-dir", default="")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    sdir = Path(args.scratch_dir)
    abs_rows = json.load(open(sdir / "d1_abs_live.json", encoding="utf-8"))[0]["results"]

    alg_up, bryo_up, slime_up = [], [], []
    for r in abs_rows:
        g = r["taxon_group"]
        if g == "algae":
            alg_up.append(enrich_algae_row(r))
        elif g == "bryophytes":
            bryo_up.append(enrich_bryo_row(r))
        elif g == "slime_molds":
            slime_up.append(enrich_slime_row(r))

    fauna_rows = []
    for p in sorted(glob.glob(str(sdir / "d1_fauna_*.json"))):
        fauna_rows.extend(json.load(open(p, encoding="utf-8"))[0]["results"])
    fauna_up = []
    fauna_morph_after = 0
    fauna_hab_after = 0
    fauna_tg_after = 0
    for r in fauna_rows:
        u = enrich_fauna_row(r)
        if u:
            fauna_up.append(u)
            if u["morphology_tags"]:
                fauna_morph_after += 1
            if u["habitat_tags"]:
                fauna_hab_after += 1
            if '"Trait Groups"' in u["details_json"]:
                fauna_tg_after += 1
        else:
            if (r.get("morphology_tags") or "").strip():
                fauna_morph_after += 1
            if (r.get("habitat_tags") or "").strip():
                fauna_hab_after += 1

    report = {
        "algae": {
            "total": len(alg_up),
            "species_groups": dict(Counter(u["species_group"] for u in alg_up).most_common()),
            "has_morph": sum(1 for u in alg_up if u["morphology_tags"]),
            "has_hab": sum(1 for u in alg_up if u["habitat_tags"]),
            "assoc_links": sum(1 for u in alg_up if '"Associated Plant Links"' in u["details_json"]),
        },
        "bryophytes": {
            "total": len(bryo_up),
            "species_groups": dict(Counter(u["species_group"] for u in bryo_up).most_common()),
            "has_morph": sum(1 for u in bryo_up if u["morphology_tags"]),
            "has_hab": sum(1 for u in bryo_up if u["habitat_tags"]),
        },
        "slime_molds": {
            "total": len(slime_up),
            "species_groups": dict(Counter(u["species_group"] for u in slime_up).most_common()),
            "has_morph": sum(1 for u in slime_up if u["morphology_tags"]),
            "has_hab": sum(1 for u in slime_up if u["habitat_tags"]),
        },
        "fauna": {
            "total": len(fauna_rows),
            "updated": len(fauna_up),
            "has_morph_after": fauna_morph_after,
            "has_hab_after": fauna_hab_after,
            "has_tg_after": fauna_tg_after,
            "a_exotic_remaining": sum(1 for u in fauna_up if re.search(r"\ba\s+exotic\b", u["summary"], re.I)),
            "host_links_preserved": sum(1 for u in fauna_up if '"Host Plant Links"' in u["details_json"]),
        },
    }
    print(json.dumps(report, indent=2))
    assert report["algae"]["assoc_links"] == 23, f"Algae assoc links mismatch: {report['algae']['assoc_links']}"
    assert report["fauna"]["a_exotic_remaining"] == 0, "Remaining 'a exotic' typo in fauna!"

    if args.dry_run or not args.out_dir:
        return

    odir = Path(args.out_dir)
    b1 = write_batches(alg_up + bryo_up + slime_up, odir, "abs", batch_size=250)
    b2 = write_batches(fauna_up, odir, "fauna", batch_size=400)
    print(f"Wrote {b1} ABS batches and {b2} Fauna batches to {odir}")


if __name__ == "__main__":
    main()
