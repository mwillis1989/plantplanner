#!/usr/bin/env python3
"""
Merge horticultural & botanical plant records from /home/willismdr/kpu-plants/plants.js
into data/plants_bc_native.json and data/plants_master.json.

Rules:
- Enrich matches in both plants_bc_native.json & plants_master.json (fill-blanks-only on
  existing 115 columns; always populate the 14 new curated columns).
- Append unmatched species and distinct named cultivars to plants_master.json only.
- Deduplicate by normalized Latin_Name (including ×/x hybrid normalization) + Synonyms_Basionyms.
- Strict citation-only attribution: zero mentions of KPU / Kwantlen outside Bibliography_Citations.
"""

import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SOURCE_JS = Path("/home/willismdr/kpu-plants/plants.js")
P212_PATH = DATA_DIR / "plants_bc_native.json"
MASTER_PATH = DATA_DIR / "plants_master.json"

NEW_COLUMNS = [
    "Pronunciation",
    "Key_ID_Features",
    "Growth_Rate",
    "Pest_Susceptibility",
    "Specific_Pests",
    "Foliage_Texture",
    "Summer_Foliage_Colour",
    "Fall_Foliage_Colour",
    "Leaf_Morphology_Details",
    "Flower_Anatomy_Details",
    "Bark_Twig_ID",
    "Organ_Modifications",
    "Indoor_Light_Level",
    "Optimal_Temp",
]

KPU_RE = re.compile(r"\b(?:kpu|kwantlen)\b", re.IGNORECASE)


def clean_val(v) -> str:
    if v is None:
        return ""
    s = str(v).strip()
    if s.lower() in {"", "none", "n/a", "na", "null", "unknown", "-"}:
        return ""
    # Scrub any accidental KPU/Kwantlen mention from prose fields
    s = KPU_RE.sub("", s)
    s = re.sub(r"\s{2,}", " ", s).strip()
    return s


def norm_latin(name: str) -> str:
    if not name:
        return ""
    s = unicodedata.normalize("NFKD", str(name))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().strip()
    # Normalize hybrid markers (× -> x)
    s = s.replace("×", " x ")
    # Preserve cultivar epithets in quotes by stripping only quote marks
    s = s.replace("'", " ").replace('"', " ").replace("’", " ").replace("‘", " ")
    # Normalize var. / subsp. / ssp. / f.
    s = re.sub(r"\bssp\.", "subsp", s)
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def make_slug(latin: str, existing_slugs: set) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", norm_latin(latin)).strip("-")
    if not base:
        base = "plant"
    slug = base
    i = 2
    while slug in existing_slugs:
        slug = f"{base}-{i}"
        i += 1
    existing_slugs.add(slug)
    return slug


def parse_dimension_cm(raw: str):
    """Parse height/spread strings like '30-50 m', '1.5-2 m', '60-90 cm' into (min_cm, max_cm)."""
    s = clean_val(raw)
    if not s:
        return "", ""
    # Find numbers and unit
    unit_mult = 100.0 if re.search(r"\b(m|meters?|metres?)\b", s, re.I) else (
        1.0 if re.search(r"\b(cm|centimeters?|centimetres?)\b", s, re.I) else (
            30.48 if re.search(r"\b(ft|feet|foot)\b", s, re.I) else None
        )
    )
    nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", s)]
    if not nums or unit_mult is None:
        return "", ""
    if len(nums) == 1:
        val = int(round(nums[0] * unit_mult))
        return str(val), str(val)
    lo = int(round(min(nums[0], nums[1]) * unit_mult))
    hi = int(round(max(nums[0], nums[1]) * unit_mult))
    return str(lo), str(hi)


def map_origin_bc(raw_origin: str) -> str:
    s = clean_val(raw_origin)
    if not s:
        return ""
    low = s.lower()
    if any(k in low for k in ["british columbia", "bc native", "pacific northwest", "west coast", "native to bc"]):
        return "Native"
    if "cultivar" in low or "hybrid" in low or "garden origin" in low:
        return "Cultivar/Hybrid"
    return "Introduced"


def join_labeled(parts: list[tuple[str, str]]) -> str:
    out = []
    for label, val in parts:
        v = clean_val(val)
        if v:
            out.append(f"{label}: {v}")
    return "; ".join(out)


def extract_mapped_fields(rec: dict) -> tuple[dict, dict, str]:
    """
    Returns (existing_col_map, new_col_map, citation_str)
    """
    latin = clean_val(rec.get("Scientific Name"))
    common_raw = clean_val(rec.get("Common Name"))
    common_parts = [c.strip() for c in common_raw.split(",") if c.strip()]
    common_primary = common_parts[0] if common_parts else ""
    common_alt = "; ".join(common_parts[1:]) if len(common_parts) > 1 else ""

    h_display = clean_val(rec.get("Mature Height"))
    h_min, h_max = parse_dimension_cm(h_display)
    s_min, s_max = parse_dimension_cm(rec.get("Mature Spread"))

    fruit_str = join_labeled([
        ("Type", rec.get("Fruit Type")),
        ("Colour", rec.get("Fruit Colour")),
        ("Fruiting Time", rec.get("Fruiting Time")),
        ("Notes", rec.get("Fruit Additional Info")),
    ])

    desc_parts = [clean_val(rec.get("Additional Info")), clean_val(rec.get("Other"))]
    desc_bot = " ".join(p for p in desc_parts if p)

    existing_map = {
        "Latin_Name": latin,
        "Common_Name_Primary": common_primary,
        "Common_Names_Alt": common_alt,
        "Family": clean_val(rec.get("Family Name")),
        "Plant_Type_Tags": clean_val(rec.get("Plant Type")),
        "Growth_Form": clean_val(rec.get("Form")) or clean_val(rec.get("Habit")),
        "Origin_BC": map_origin_bc(rec.get("Origin")),
        "Height_Display": h_display,
        "Height_Min_cm": h_min,
        "Height_Max_cm": h_max,
        "Spread_Min_cm": s_min,
        "Spread_Max_cm": s_max,
        "Canadian_Hardiness_Zone": clean_val(rec.get("Hardiness Rating")),
        "Light_Tags": clean_val(rec.get("Exposure")),
        "Moisture_Tags": clean_val(rec.get("Water Use")),
        "Soil_Preferences_Narrative": clean_val(rec.get("Soil/Growing Medium")),
        "Garden_Use_Tags": clean_val(rec.get("Landscape Uses")),
        "Maintenance_Level": clean_val(rec.get("Maintenance")),
        "Flower_Colour_Tags": clean_val(rec.get("Colour (petals)")),
        "Bloom_Months": clean_val(rec.get("Flower Time at Peak")),
        "Flower_Inflorescence_Type": clean_val(rec.get("Inflorescence Type")),
        "Scent_Profile": clean_val(rec.get("Flower Scent")),
        "Fruit_Seed_Type_Dimensions": fruit_str,
        "Leaf_Type_Arrangement": clean_val(rec.get("Arrangement")),
        "Propagation_Methods_Cultivars": clean_val(rec.get("Propagation")),
        "Description_Botanical": desc_bot,
    }

    new_map = {
        "Pronunciation": clean_val(rec.get("Pronunciation")),
        "Key_ID_Features": clean_val(rec.get("Key ID Features")),
        "Growth_Rate": clean_val(rec.get("Growth Rate")),
        "Pest_Susceptibility": clean_val(rec.get("Pest Susceptibility")),
        "Specific_Pests": clean_val(rec.get("Specific Pests")),
        "Foliage_Texture": join_labeled([
            ("Texture", rec.get("Texture")),
            ("Habit", rec.get("Habit")),
            ("Form", rec.get("Form")),
        ]),
        "Summer_Foliage_Colour": clean_val(rec.get("Colour in Summer")),
        "Fall_Foliage_Colour": clean_val(rec.get("Colour in Fall")),
        "Leaf_Morphology_Details": join_labeled([
            ("Form", rec.get("Leaf Form")),
            ("Shape", rec.get("Shapes")),
            ("Margins", rec.get("Margins")),
            ("Apices", rec.get("Apices")),
            ("Bases", rec.get("Bases")),
            ("Venation", rec.get("Texture/Venation")),
            ("Surfaces", rec.get("Surfaces")),
            ("Compound", rec.get("Compound Leaf")),
        ]),
        "Flower_Anatomy_Details": join_labeled([
            ("Morphology", rec.get("Flower Morphology")),
            ("Corolla", rec.get("Corolla Shape")),
            ("Petals", rec.get("Number Of Petals")),
            ("Ovary", rec.get("Ovary Position")),
        ]),
        "Bark_Twig_ID": join_labeled([
            ("Bark/Stem Colour", rec.get("Bark or Stem Colour")),
            ("Bark Morphology", rec.get("Bark Morphology")),
            ("Bark Notes", rec.get("Bark Additional Info")),
            ("Leaf Bud", rec.get("Leaf Bud Type")),
            ("Leaf Scar", rec.get("Leaf Scar Shape")),
        ]),
        "Organ_Modifications": clean_val(rec.get("Organ Modifications")),
        "Indoor_Light_Level": clean_val(rec.get("Light Level")),
        "Optimal_Temp": clean_val(rec.get("Optimal Temp.")),
    }

    url = (rec.get("url") or "").strip()
    citation = f"KPU Plant Database: {url}" if url else ""
    return existing_map, new_map, citation


def append_citation(existing: str, citation: str) -> str:
    if not citation:
        return existing or ""
    if not existing:
        return citation
    if citation in existing:
        return existing
    return f"{existing.rstrip('; ')}; {citation}"


def load_source_plants() -> list[dict]:
    text = SOURCE_JS.read_text(encoding="utf-8")
    idx = text.find("[")
    end = text.rfind("]")
    if idx == -1 or end == -1:
        raise ValueError("Could not locate JSON array in source plants.js")
    return json.loads(text[idx : end + 1])


def main():
    src_plants = load_source_plants()
    print(f"Loaded {len(src_plants)} source plant records.")

    p212 = json.loads(P212_PATH.read_text(encoding="utf-8"))
    master = json.loads(MASTER_PATH.read_text(encoding="utf-8"))
    master_cols = list(master["columns"])
    master_rows = [list(r) for r in master["rows"]]

    # 1. Extend schemas with NEW_COLUMNS if not already present
    for col in NEW_COLUMNS:
        if col not in master_cols:
            master_cols.append(col)
    col_idx = {c: i for i, c in enumerate(master_cols)}

    for r in master_rows:
        if len(r) < len(master_cols):
            r.extend([""] * (len(master_cols) - len(r)))

    for obj in p212:
        for col in NEW_COLUMNS:
            if col not in obj:
                obj[col] = ""

    # 2. Build lookup indexes (Latin_Name + Synonyms_Basionyms)
    def build_index_dict(records_iter):
        idx_map = {}
        for i, (latin, syns) in enumerate(records_iter):
            nl = norm_latin(latin)
            if nl and nl not in idx_map:
                idx_map[nl] = i
            if syns:
                for syn in re.split(r"[;,|]", str(syns)):
                    ns = norm_latin(syn)
                    if ns and ns not in idx_map:
                        idx_map[ns] = i
        return idx_map

    p212_index = build_index_dict(
        (obj.get("Latin_Name", ""), obj.get("Synonyms_Basionyms", "")) for obj in p212
    )
    latin_i = col_idx["Latin_Name"]
    syn_i = col_idx["Synonyms_Basionyms"]
    bib_i = col_idx["Bibliography_Citations"]
    slug_i = col_idx["URL_Slug"]
    row_id_i = col_idx["Row_ID"]
    kw_i = col_idx["Search_Keywords_Index"]

    master_index = build_index_dict(
        (r[latin_i], r[syn_i]) for r in master_rows
    )
    existing_slugs = {str(r[slug_i]).strip() for r in master_rows if r[slug_i]}

    # Track max numeric Row_ID
    max_row_num = len(master_rows)
    for r in master_rows:
        m = re.search(r"(\d+)$", str(r[row_id_i] or ""))
        if m:
            max_row_num = max(max_row_num, int(m.group(1)))

    matched_212 = 0
    matched_master = 0
    added_master = 0
    seen_src_latin = set()

    for rec in src_plants:
        latin = clean_val(rec.get("Scientific Name"))
        nl = norm_latin(latin)
        if not nl or nl in seen_src_latin:
            continue
        seen_src_latin.add(nl)

        existing_map, new_map, citation = extract_mapped_fields(rec)

        # Enrich plants_bc_native.json if matched
        if nl in p212_index:
            matched_212 += 1
            obj = p212[p212_index[nl]]
            for k, v in existing_map.items():
                if v and not str(obj.get(k, "") or "").strip():
                    obj[k] = v
            for k, v in new_map.items():
                if v:
                    obj[k] = v
            obj["Bibliography_Citations"] = append_citation(
                str(obj.get("Bibliography_Citations", "") or ""), citation
            )

        # Enrich plants_master.json if matched, else append
        if nl in master_index:
            matched_master += 1
            row = master_rows[master_index[nl]]
            for k, v in existing_map.items():
                ci = col_idx.get(k)
                if ci is not None and v and not str(row[ci] or "").strip():
                    row[ci] = v
            for k, v in new_map.items():
                ci = col_idx.get(k)
                if ci is not None and v:
                    row[ci] = v
            row[bib_i] = append_citation(str(row[bib_i] or ""), citation)
        else:
            added_master += 1
            max_row_num += 1
            new_row = [""] * len(master_cols)
            new_row[row_id_i] = f"WCPP-{max_row_num:05d}"
            new_row[slug_i] = make_slug(latin, existing_slugs)
            for k, v in existing_map.items():
                ci = col_idx.get(k)
                if ci is not None and v:
                    new_row[ci] = v
            for k, v in new_map.items():
                ci = col_idx.get(k)
                if ci is not None and v:
                    new_row[ci] = v
            new_row[bib_i] = citation
            # Build Search_Keywords_Index
            kw_parts = [
                existing_map.get("Latin_Name", ""),
                existing_map.get("Common_Name_Primary", ""),
                existing_map.get("Common_Names_Alt", ""),
                existing_map.get("Family", ""),
                new_map.get("Pronunciation", ""),
                new_map.get("Key_ID_Features", ""),
            ]
            new_row[kw_i] = " ".join(p for p in kw_parts if p)
            master_index[nl] = len(master_rows)
            master_rows.append(new_row)

    # 3. Audit: zero KPU/Kwantlen outside Bibliography_Citations
    leaks = []
    for i, obj in enumerate(p212):
        for k, v in obj.items():
            if k == "Bibliography_Citations":
                continue
            if KPU_RE.search(str(v or "")):
                leaks.append(("plants_212", i, k))
    for i, row in enumerate(master_rows):
        for ci, val in enumerate(row):
            if ci == bib_i:
                continue
            if KPU_RE.search(str(val or "")):
                leaks.append(("plants_master", i, master_cols[ci]))

    if leaks:
        print(f"WARNING: Found {len(leaks)} non-citation mentions! Sample: {leaks[:5]}")
        raise SystemExit(1)

    # 4. Write updated JSON files
    P212_PATH.write_text(json.dumps(p212, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    MASTER_PATH.write_text(
        json.dumps({"columns": master_cols, "rows": master_rows}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    print("Merge complete!")
    print(f"  plants_bc_native.json:         {len(p212)} records ({matched_212} enriched), {len(p212[0])} columns")
    print(f"  plants_master.json: {len(master_rows)} records ({matched_master} enriched, {added_master} added), {len(master_cols)} columns")
    print("  Citation-only audit:     PASSED (0 non-citation mentions)")


if __name__ == "__main__":
    main()
