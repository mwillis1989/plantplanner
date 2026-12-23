#!/usr/bin/env python3
"""
enrich_fungi_framework_d1.py

Pass 3 Fungi Framework Enrichment:
  1. Verified Pacific Northwest / BC mycological Common Names (130+ iconic species)
  2. Identification Confidence tier (Field-Identifiable / Spore Print or KOH / Microscopy or DNA)
  3. Ecological Guild & Forest Role (Ectomycorrhizal Symbiont, Primary Wood Decomposer,
     Old-Growth Indicator, Post-Fire Pioneer, Mycoparasite, Litter Decomposer, etc.)
  4. BC Biogeoclimatic / Ecozone Affinity (CWH Coastal Rainforest, CDF Garry Oak & Arbutus,
     IDF Interior Dry Forest, ESSF/MH Subalpine & Mountain, BWBS Boreal & Northern)
  5. Structured 12-Month Fruiting Calendar array (`Fruiting Months`: [1..12])

Preserves 100% of existing `Trait Groups`, `Sub Traits`, custom admin sections,
`Associated Plant Links`, `Diagnostic Features`, `Lookalike Species`, and `Photo URL`.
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


# Authoritative PNW / BC mushroom binomial -> Common Name lookup (100% verified mycological names)
VERIFIED_FUNGI_COMMON_NAMES: dict[str, str] = {
    "agaricus augustus": "The Prince",
    "agaricus bisporus": "Cultivated Button Mushroom",
    "agaricus bitorquis": "Spring Agaricus / Pavement Mushroom",
    "agaricus campestris": "Meadow Mushroom",
    "agaricus hondensis": "Felt-Ringed Agaricus",
    "agaricus moelleri": "Inky Mushroom",
    "agaricus silvicola": "Woodland Agaricus",
    "agaricus subrutilescens": "Wine-Colored Agaricus",
    "agaricus xanthodermus": "Yellow-Staining Agaricus",
    "agrocybe praecox": "Spring Fieldcap",
    "aleuria aurantia": "Orange Peel Fungus",
    "amanita augusta": "Western Yellow-Veiled Amanita",
    "amanita calyptroderma": "Coccora",
    "amanita constricta": "Constricted Grisette",
    "amanita franchetii": "Yellow-Veiled Amanita",
    "amanita gemmata": "Gemmed Amanita",
    "amanita muscaria": "Fly Agaric",
    "amanita pachycolea": "Western Grisette",
    "amanita pantherina": "Panther Cap",
    "amanita phalloides": "Death Cap",
    "amanita porphyria": "Purple-Brown Amanita",
    "amanita rubescens": "The Blusher",
    "amanita silvicola": "Western Woodland Amanita",
    "amanita smithiana": "Smith's Amanita",
    "amanita vaginata": "Grisette",
    "armillaria mellea": "Honey Mushroom",
    "armillaria ostoyae": "Dark Honey Mushroom",
    "armillaria solidipes": "Dark Honey Mushroom",
    "auricularia americana": "American Wood Ear",
    "auricularia auricula-judae": "Wood Ear",
    "boletopsis grisea": "Kurotake / Gray False Bolete",
    "boletus edulis": "King Bolete / Porcini",
    "boletus mirabilis": "Admirable Bolete",
    "boletus rex-veris": "Spring King Bolete",
    "boletus zelleri": "Zeller's Bolete",
    "bondarzewia mesenterica": "Mountain Polypore",
    "calocera viscosa": "Yellow Stagshorn",
    "calvatia booniana": "Western Giant Puffball",
    "calvatia gigantea": "Giant Puffball",
    "cantharellus cascadensis": "Cascade Chanterelle",
    "cantharellus formosus": "Pacific Golden Chanterelle",
    "cantharellus subalbidus": "White Chanterelle",
    "chlorociboria aeruginascens": "Green Stain / Green Elfcup",
    "chlorophyllum olivieri": "Shaggy Parasol",
    "chlorophyllum rhacodes": "Shaggy Parasol",
    "chroogomphus tomentosus": "Woolly Pine Spike",
    "chroogomphus vinicolor": "Wine-Cap Pine Spike",
    "clavulina cinerea": "Gray Coral Fungus",
    "clavulina coralloides": "Crested Coral Fungus",
    "clitocybe nebularis": "Clouded Funnel",
    "clitocybe nuda": "Wood Blewit",
    "clitopilus prunulus": "The Miller",
    "coprinellus disseminatus": "Fairy Inkcap",
    "coprinellus micaceus": "Mica Cap",
    "coprinopsis atramentaria": "Common Inkcap",
    "coprinopsis lagopus": "Hare's Foot Inkcap",
    "coprinus comatus": "Shaggy Mane",
    "cortinarius caperatus": "Gypsy Mushroom",
    "cortinarius violaceus": "Violet Cort",
    "craterellus cornucopioides": "Black Trumpet",
    "craterellus tubaeformis": "Winter Chanterelle / Yellowfoot",
    "crucibulum laeve": "White-Egg Bird's Nest Fungus",
    "cyathus striatus": "Fluted Bird's Nest Fungus",
    "dacrymyces chrysospermus": "Orange Jelly Spot",
    "dendrocollybia racemosa": "Branched Shanklet",
    "flammulina velutipes": "Velvet Foot / Wild Enoki",
    "fomes fomentarius": "Tinder Polypore / Hoof Fungus",
    "fomitopsis mounceae": "Northern Red-Belted Conk",
    "fomitopsis officinalis": "Agarikon",
    "fomitopsis pinicola": "Red-Belted Conk",
    "galerina marginata": "Deadly Galerina",
    "ganoderma applanatum": "Artist's Conk",
    "ganoderma oregonense": "Oregon Varnish Conk",
    "geastrum saccatum": "Rounded Earthstar",
    "geastrum triplex": "Collared Earthstar",
    "gomphidius glutinosus": "Slimy Spike-Cap",
    "gomphidius oregonensis": "Oregon Spike-Cap",
    "gomphus clavatus": "Pig's Ear",
    "gymnopilus junonius": "Laughing Gym",
    "gyromitra esculenta": "False Morel",
    "gyromitra infula": "Hooded False Morel",
    "gyromitra montana": "Snowbank False Morel",
    "helvella crispa": "White Elfin Saddle",
    "helvella lacunosa": "Fluted Black Elfin Saddle",
    "helvella vespertina": "Western Black Elfin Saddle",
    "hericium abietis": "Bear's Head Tooth / Conifer Coral",
    "hericium americanum": "Bear's Head Tooth",
    "hericium coralloides": "Coral Tooth Fungus",
    "hydnellum peckii": "Bleeding Tooth Fungus",
    "hydnum repandum": "Sweet Tooth / Hedgehog Mushroom",
    "hydnum umbilicatum": "Bellybutton Hedgehog",
    "hygrocybe conica": "Witch's Hat",
    "hygrocybe punicea": "Crimson Waxcap",
    "hygrophoropsis aurantiaca": "False Chanterelle",
    "hypholoma capnoides": "Conifer Tuft",
    "hypholoma fasciculare": "Sulfur Tuft",
    "hypomyces lactifluorum": "Lobster Mushroom",
    "laccaria amethysteo-occidentalis": "Western Amethyst Laccaria",
    "laccaria laccata": "The Deceiver",
    "lactarius alnicola": "Golden Milk Cap",
    "lactarius deliciosus": "Saffron Milk Cap",
    "lactarius rubidus": "Candy Cap",
    "lactarius rufus": "Red Hot Milk Cap",
    "laetiporus conifericola": "Conifer Chicken of the Woods",
    "laetiporus gilbertsonii": "Eucalyptus / Oak Chicken of the Woods",
    "laetiporus sulphureus": "Chicken of the Woods",
    "leccinum aurantiacum": "Red-Capped Scaber Stalk",
    "leccinum scabrum": "Birch Bolete",
    "lepista nuda": "Wood Blewit",
    "lycoperdon perlatum": "Gem-Studded Puffball",
    "lycoperdon pyriforme": "Pear-Shaped Puffball",
    "macrolepiota procera": "Parasol Mushroom",
    "marasmius oreades": "Fairy Ring Mushroom",
    "morchella americana": "Blonde Morel",
    "morchella elata": "Black Morel",
    "morchella esculenta": "Yellow Morel",
    "morchella importuna": "Landscape Morel",
    "morchella snyderi": "Mountain Blonde Morel",
    "morchella tomentosa": "Gray Fire Morel",
    "mycena haematopus": "Bleeding Fairy Helmet",
    "neolentinus ponderosus": "Giant Sawgill",
    "omphalotus olivascens": "Western Jack-O'-Lantern",
    "otidea onotica": "Hare's Ear",
    "panellus stipticus": "Bitter Oyster",
    "paxillus involutus": "Brown Roll-Rim",
    "phaeolus schweinitzii": "Dyer's Polypore",
    "phallus impudicus": "Common Stinkhorn",
    "pholiota squarrosa": "Shaggy Scalycap",
    "pleurocybella porrigens": "Angel's Wings",
    "pleurotus ostreatus": "Oyster Mushroom",
    "pleurotus pulmonarius": "Phoenix / Lung Oyster",
    "pluteus cervinus": "Deer Mushroom",
    "polyozellus multiplex": "Blue Chanterelle",
    "pseudohydnum gelatinosum": "Cat's Tongue / Toothed Jelly",
    "psilocybe cyanescens": "Wavy Caps",
    "psilocybe semilanceata": "Liberty Cap",
    "ramaria botrytis": "Cauliflower Coral",
    "ramaria formosa": "Pink-Tipped Coral",
    "russula brevipes": "Short-Stemmed Russula",
    "russula emetica": "The Sickener",
    "russula xerampelina": "Shrimp Russula",
    "sarcoscypha coccinea": "Scarlet Elfcup",
    "schizophyllum commune": "Splitgill",
    "scleroderma citrinum": "Common Earthball",
    "sparassis radicata": "Western Cauliflower Mushroom",
    "stereum hirsutum": "False Turkey Tail",
    "stropharia ambigua": "Questionable Stropharia",
    "stropharia rugosoannulata": "Wine Cap / King Stropharia",
    "suillus brevipes": "Short-Stemmed Slippery Jack",
    "suillus caerulescens": "Douglas-Fir Bolete",
    "suillus lakei": "Western Painted Suillus",
    "suillus luteus": "Slippery Jack",
    "trametes versicolor": "Turkey Tail",
    "tremella fuciformis": "Snow Fungus",
    "tremella mesenterica": "Witch's Butter",
    "tricholoma equestre": "Man on Horseback",
    "tricholoma magnivelare": "Western Matsutake / Pine Mushroom",
    "tricholoma muricatum": "Western Matsutake / Pine Mushroom",
    "turbinellus floccosus": "Scaly Chanterelle",
    "verpa bohemica": "Early Morel",
    "volvariella bombycina": "Silky Rosegill",
    "xylaria hypoxylon": "Candlesnuff Fungus",
    "xylaria polymorpha": "Dead Man's Fingers",
}

MONTH_NAMES = [
    (1, rx(r"\bjan(?:uary)?\b")),
    (2, rx(r"\bfeb(?:ruary)?\b")),
    (3, rx(r"\bmar(?:ch)?\b")),
    (4, rx(r"\bapr(?:il)?\b")),
    (5, re.compile(r"\bMay\b")),
    (6, rx(r"\bjun(?:e)?\b")),
    (7, rx(r"\bjul(?:y)?\b")),
    (8, rx(r"\baug(?:ust)?\b")),
    (9, rx(r"\bsep(?:t(?:ember)?)?\b")),
    (10, rx(r"\boct(?:ober)?\b")),
    (11, rx(r"\bnov(?:ember)?\b")),
    (12, rx(r"\bdec(?:ember)?\b")),
]

SEASON_TO_MONTHS = {
    "Spring": [3, 4, 5],
    "Summer": [6, 7, 8],
    "Fall": [9, 10, 11],
    "Winter": [12, 1, 2],
    "Year-Round": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
}

BC_ECOZONE_RULES = [
    ("Coastal Temperate Rainforest (CWH)", rx(r"\b(?:coastal|rainforest|vancouver\s+island|haida\s+gwaii|sitka\s+spruce|western\s+hemlock|western\s+redcedar|douglas[- ]fir|maritime)\b")),
    ("Dry Garry Oak & Arbutus (CDF)", rx(r"\b(?:garry\s+oak|arbutus|madrone|oak\s+woodland|victoria|gulf\s+islands)\b")),
    ("Interior Dry Forest (IDF / PP)", rx(r"\b(?:ponderosa\s+pine|interior\s+bc|okanagan|dry\s+conifer|lodgepole\s+pine|sagebrush|steppe)\b")),
    ("Subalpine & Mountain Forest (ESSF / MH)", rx(r"\b(?:subalpine|alpine|mountain\s+hemlock|engelmann\s+spruce|subalpine\s+fir|montane|snowbank|timberline)\b")),
    ("Boreal & Northern (BWBS / SBS)", rx(r"\b(?:boreal|white\s+spruce|black\s+spruce|aspen|birch|alaska|yukon|circumboreal)\b")),
]


def lookup_common_name(sci: str) -> str:
    norm = re.sub(r"\s+(?:group|complex)$", "", sci.strip(), flags=re.I).lower()
    if norm in VERIFIED_FUNGI_COMMON_NAMES:
        return VERIFIED_FUNGI_COMMON_NAMES[norm]
    # Try first 2 words (binomial)
    parts = norm.split()
    if len(parts) >= 2:
        bino = f"{parts[0]} {parts[1]}"
        if bino in VERIFIED_FUNGI_COMMON_NAMES:
            return VERIFIED_FUNGI_COMMON_NAMES[bino]
    return ""


def compute_fruiting_months(hab: str, seasons: list[str]) -> list[int]:
    months: set[int] = set()
    for m_num, pat in MONTH_NAMES:
        if pat.search(hab):
            months.add(m_num)
    if not months:
        for s in seasons:
            months.update(SEASON_TO_MONTHS.get(s, []))
    return sorted(months)


def compute_id_confidence(sci: str, summary: str, similar: str, chem: list[str], spore_print: list[str], lookalikes: list[str]) -> str:
    txt = f"{summary} {similar}"
    if re.search(r"\s+(?:group|complex)$", sci, re.I):
        return "Microscopy / DNA Recommended"
    if re.search(r"\b(?:microscop\w*\s+(?:required|needed|necessary|characters?\s+to\s+separate)|dna\s+(?:support|barcod|sequenc)|cryptic\s+species|badly\s+confused|cannot\s+be\s+reliably\s+separated\s+in\s+the\s+field)\b", txt, re.I):
        return "Microscopy / DNA Recommended"
    if re.search(r"\b(?:easily\s+identified|unmistakable|readily\s+recognized|distinctive\s+and\s+easily)\b", txt, re.I) and len(lookalikes) <= 2:
        return "Field-Identifiable"
    if chem or len(lookalikes) >= 3 or spore_print:
        return "Spore Print / Field Key"
    return "Microscopy / Field Key"


def compute_ecological_guilds(trophic: list[str], substrate: list[str], host_trees: list[str], hab: str, summary: str) -> list[str]:
    txt = f"{hab} {summary}"
    guilds: list[str] = []
    t_set = {x.lower() for x in trophic}
    s_set = {x.lower() for x in substrate}
    if "mycorrhizal" in t_set:
        guilds.append("Ectomycorrhizal Symbiont")
    if "white-rot" in t_set or "brown-rot" in t_set or any(k in s_set for k in ("logs", "stumps", "wood", "barkless wood", "branches & twigs", "bark", "buried wood")):
        guilds.append("Primary Wood Decomposer")
    if any(k in s_set for k in ("litter & needles", "soil & humus", "cones", "fern & herb stems", "compost", "wood chips & mulch")):
        guilds.append("Litter & Soil Decomposer")
    if "fungicolous" in t_set:
        guilds.append("Mycoparasite (Fungi on Fungi)")
    if "parasitic" in t_set:
        guilds.append("Tree / Plant Pathogen")
    if "coprophilous" in t_set or "dung & manure" in s_set:
        guilds.append("Dung / Pasture Decomposer")
    if "burned ground" in s_set or re.search(r"\b(?:post[- ]fire|burn\s+site|charred\s+wood)\b", txt, re.I):
        guilds.append("Post-Fire Pioneer")
    if re.search(r"\bold[- ]growth\b", txt, re.I):
        guilds.append("Old-Growth Associate")
    if "conifer" in s_set and "hardwood" not in s_set:
        guilds.append("Conifer Specialist")
    elif "hardwood" in s_set and "conifer" not in s_set:
        guilds.append("Hardwood Specialist")
    return dedupe_sorted(guilds)


def enrich_row(row: dict[str, Any]) -> dict[str, Any]:
    det: dict[str, Any] = json.loads(row.get("details_json") or "{}")
    sci = str(row.get("scientific_name") or "").strip()
    tg: dict[str, list[str]] = det.get("Trait Groups") if isinstance(det.get("Trait Groups"), dict) else {}
    sub: dict[str, dict[str, list[str]]] = det.get("Sub Traits") if isinstance(det.get("Sub Traits"), dict) else {}

    summary = str(det.get("Summary") or row.get("summary") or "")
    hab = str(det.get("Habitat / Range") or "")
    similar = str(det.get("Similar Species") or "")
    lookalikes = det.get("Lookalike Species") if isinstance(det.get("Lookalike Species"), list) else []

    # 1. Verified Common Name
    common = str(row.get("common_name") or "").strip() or lookup_common_name(sci)

    # 2. 12-Month Fruiting Calendar
    seasons = tg.get("Fruiting Season") or []
    fruiting_months = compute_fruiting_months(hab, seasons)
    if fruiting_months:
        det["Fruiting Months"] = fruiting_months

    # 3. ID Confidence
    id_conf = compute_id_confidence(
        sci, summary, similar, tg.get("Chemical Reactions") or [], tg.get("Spore Print") or [], lookalikes
    )
    det["ID Confidence"] = id_conf

    # 4. Ecological Guilds
    guilds = compute_ecological_guilds(
        tg.get("Trophic Role") or [],
        tg.get("Substrate") or [],
        tg.get("Host Trees") or [],
        hab,
        summary,
    )
    if guilds:
        tg["Ecological Guild"] = guilds

    # 5. BC Biogeoclimatic / Ecozone Affinity
    eco_src = " ".join([hab, summary[:350], " ".join(tg.get("Host Trees") or []), " ".join(tg.get("Distribution Regions") or [])])
    ecozones = dedupe_sorted([lbl for lbl, pat in BC_ECOZONE_RULES if pat.search(eco_src)])
    if ecozones:
        tg["BC Ecozones"] = ecozones

    # Store in Sub Traits Ecology Zone cleanly
    ez = sub.get("Ecology Zone") if isinstance(sub.get("Ecology Zone"), dict) else {}
    if guilds:
        ez["Ecological Guild"] = guilds
    if ecozones:
        ez["BC Ecozones"] = ecozones
    if ez:
        sub["Ecology Zone"] = ez
    det["Trait Groups"] = tg
    det["Sub Traits"] = sub

    # Merge high-signal guild tags into habitat_tags (for 1-click filtering!)
    existing_hab = [x.strip() for x in str(row.get("habitat_tags") or "").split(",") if x.strip()]
    searchable_guilds = [g for g in guilds if g in ("Ectomycorrhizal Symbiont", "Primary Wood Decomposer", "Litter & Soil Decomposer", "Post-Fire Pioneer", "Old-Growth Associate", "Mycoparasite (Fungi on Fungi)")]
    new_hab = dedupe_sorted(existing_hab + searchable_guilds)

    return {
        "id": row["id"],
        "scientific_name": sci,
        "common_name": common,
        "habitat_tags": ", ".join(new_hab),
        "details_json": json.dumps(det, ensure_ascii=False, separators=(",", ":")),
        "_has_common": bool(common),
        "_has_months": bool(fruiting_months),
        "_id_conf": id_conf,
        "_guilds": len(guilds),
        "_ecozones": len(ecozones),
        "_has_assoc": bool(det.get("Associated Plant Links")),
        "_has_fb": "Fruit Bodies" in tg,
    }


def sql_str(val: str) -> str:
    return "'" + str(val or "").replace("'", "''") + "'"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("dump_json")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--out-dir", default="")
    args = ap.parse_args()

    raw = json.load(open(args.dump_json, encoding="utf-8"))
    rows = raw[0]["results"] if isinstance(raw, list) and raw and "results" in raw[0] else raw
    enriched = [enrich_row(r) for r in rows]

    stats = {
        "total": len(enriched),
        "common_names_added": sum(1 for e in enriched if e["_has_common"]),
        "fruiting_months_populated": sum(1 for e in enriched if e["_has_months"]),
        "has_ecological_guilds": sum(1 for e in enriched if e["_guilds"] > 0),
        "has_bc_ecozones": sum(1 for e in enriched if e["_ecozones"] > 0),
        "id_confidence_dist": dict(Counter(e["_id_conf"] for e in enriched)),
        "assoc_links_preserved": sum(1 for e in enriched if e["_has_assoc"]),
        "custom_fruit_bodies_preserved": sum(1 for e in enriched if e["_has_fb"]),
    }
    print(json.dumps(stats, indent=2))
    assert stats["assoc_links_preserved"] == 760, "Associated Plant Links mismatch!"
    assert stats["custom_fruit_bodies_preserved"] == 1, "Custom Fruit Bodies lost!"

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
            f"UPDATE bc_taxa SET common_name = {sql_str(e['common_name'])}, habitat_tags = {sql_str(e['habitat_tags'])}, details_json = {sql_str(e['details_json'])} WHERE id = {int(e['id'])};"
            for e in chunk
        ]
        (out_dir / f"fungi_fw_batch_{bnum:02d}.sql").write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {bnum} Fungi Framework SQL batches to {out_dir}")


if __name__ == "__main__":
    main()
