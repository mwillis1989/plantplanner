#!/usr/bin/env python3
"""Consolidate ~/trefle_bc_plants.json into plantplanner/data/plants_master.json.

- Matches existing rows by Latin_Name (exact) and Synonyms_Basionyms.
- Strictly fills blank cells only (never overwrites existing curated values).
- Appends Trefle:<id> to External_Database_IDs on matched rows.
- Appends all new BC species from Trefle with sequential Row_ID, unique URL_Slug,
  Origin_BC, and Audit_Notes='Trefle.io BRC import'.
"""

from __future__ import annotations

import json
import re
import shutil
from collections import Counter
from pathlib import Path
from typing import Any

TREFLE_PATH = Path("/home/willismdr/trefle_bc_plants.json")
MASTER_PATH = Path("/home/willismdr/plantplanner/data/plants_master.json")
BACKUP_PATH = Path("/tmp/plants_master.backup.json")

MONTH_MAP = {
    "jan": "Jan", "january": "Jan",
    "feb": "Feb", "february": "Feb",
    "mar": "Mar", "march": "Mar",
    "apr": "Apr", "april": "Apr",
    "may": "May",
    "jun": "Jun", "june": "Jun",
    "jul": "Jul", "july": "Jul",
    "aug": "Aug", "august": "Aug",
    "sep": "Sep", "sept": "Sep", "september": "Sep",
    "oct": "Oct", "october": "Oct",
    "nov": "Nov", "november": "Nov",
    "dec": "Dec", "december": "Dec",
}

ZONE_THRESHOLDS = [
    (-45.6, "Zone 1a"), (-42.8, "Zone 1b"),
    (-40.0, "Zone 2a"), (-37.2, "Zone 2b"),
    (-34.4, "Zone 3a"), (-31.7, "Zone 3b"),
    (-28.9, "Zone 4a"), (-26.1, "Zone 4b"),
    (-23.3, "Zone 5a"), (-20.6, "Zone 5b"),
    (-17.8, "Zone 6a"), (-15.0, "Zone 6b"),
    (-12.2, "Zone 7a"), (-9.4, "Zone 7b"),
    (-6.7, "Zone 8a"), (-3.9, "Zone 8b"),
    (-1.1, "Zone 9a"), (1.7, "Zone 9b"),
    (4.4, "Zone 10a"), (7.2, "Zone 10b"),
]


def is_blank(val: Any) -> bool:
    if val is None:
        return True
    s = str(val).strip()
    return s == "" or s.lower() in ("none", "null", "n/a")


def slugify(name: str) -> str:
    s = name.strip().lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def map_temp_to_zone(temp_c: Any) -> str:
    if is_blank(temp_c):
        return ""
    try:
        t = float(temp_c)
    except (TypeError, ValueError):
        return ""
    for threshold, label in ZONE_THRESHOLDS:
        if t <= threshold:
            return label
    return "Zone 10b+"


def map_light(val: Any) -> str:
    if is_blank(val):
        return ""
    try:
        n = float(val)
    except (TypeError, ValueError):
        return ""
    if n <= 3:
        return "Full Shade"
    if n <= 6:
        return "Part Shade"
    return "Full Sun"


def map_moisture(val: Any) -> str:
    if is_blank(val):
        return ""
    try:
        n = float(val)
    except (TypeError, ValueError):
        return ""
    if n <= 3:
        return "Dry"
    if n <= 6:
        return "Moist"
    return "Wet"


def map_soil_texture(val: Any) -> str:
    if is_blank(val):
        return ""
    try:
        n = float(val)
    except (TypeError, ValueError):
        return ""
    if n <= 3:
        return "Clay"
    if n <= 6:
        return "Loam"
    return "Sandy / Gravelly"


def map_months(val: Any) -> str:
    if is_blank(val):
        return ""
    parts = [p.strip().lower() for p in str(val).split(",") if p.strip()]
    out = []
    for p in parts:
        m = MONTH_MAP.get(p)
        if m and m not in out:
            out.append(m)
    return "; ".join(out)


def map_colors(val: Any) -> str:
    if is_blank(val):
        return ""
    parts = [p.strip().title() for p in str(val).split(",") if p.strip()]
    return "; ".join(dict.fromkeys(parts))


def format_height(min_cm: Any, max_cm: Any) -> tuple[str, str, str]:
    vals = []
    for v in (min_cm, max_cm):
        if not is_blank(v):
            try:
                num = float(v)
                if num > 0:
                    vals.append(num)
            except (TypeError, ValueError):
                pass
    if not vals:
        return "", "", ""
    lo = min(vals)
    hi = max(vals)
    lo_s = str(int(round(lo)))
    hi_s = str(int(round(hi)))
    if hi >= 200:
        lo_m = f"{lo / 100:.1f}".rstrip("0").rstrip(".")
        hi_m = f"{hi / 100:.1f}".rstrip("0").rstrip(".")
        disp = f"{lo_m}–{hi_m} m" if lo_m != hi_m else f"{hi_m} m"
    else:
        disp = f"{lo_s}–{hi_s} cm" if lo_s != hi_s else f"{hi_s} cm"
    return lo_s, hi_s, disp


def map_trefle_to_fields(t: dict[str, Any]) -> dict[str, str]:
    fields: dict[str, str] = {}

    if not is_blank(t.get("common_name")):
        fields["Common_Name_Primary"] = str(t["common_name"]).strip().title()
    if not is_blank(t.get("family")):
        fields["Family"] = str(t["family"]).strip()
    if not is_blank(t.get("duration")):
        fields["Lifecycle"] = str(t["duration"]).strip().title()

    gf = t.get("growth_habit") or t.get("growth_form")
    if not is_blank(gf):
        fields["Growth_Form"] = str(gf).strip()
    if not is_blank(t.get("growth_rate")):
        fields["Growth_Rate"] = str(t["growth_rate"]).strip().title()

    lr = t.get("leaf_retention")
    if lr is True or str(lr).lower() == "true":
        fields["Foliage_Persistence"] = "Evergreen"
    elif lr is False or str(lr).lower() == "false":
        fields["Foliage_Persistence"] = "Deciduous"

    if not is_blank(t.get("foliage_texture")):
        fields["Foliage_Texture"] = str(t["foliage_texture"]).strip().title()
    if not is_blank(t.get("foliage_color")):
        parts = [p.strip().title() for p in str(t["foliage_color"]).split(",") if p.strip()]
        if parts:
            fields["Summer_Foliage_Colour"] = ", ".join(dict.fromkeys(parts))

    lo_s, hi_s, disp = format_height(t.get("average_height_cm"), t.get("maximum_height_cm"))
    if lo_s:
        fields["Height_Min_cm"] = lo_s
    if hi_s:
        fields["Height_Max_cm"] = hi_s
    if disp:
        fields["Height_Display"] = disp

    if not is_blank(t.get("spread_cm")):
        try:
            sp = float(t["spread_cm"])
            if sp > 0:
                fields["Spread_Max_cm"] = str(int(round(sp)))
        except (TypeError, ValueError):
            pass

    light = map_light(t.get("light"))
    if light:
        fields["Light_Tags"] = light
    moisture = map_moisture(t.get("soil_humidity"))
    if moisture:
        fields["Moisture_Tags"] = moisture
    soil = map_soil_texture(t.get("soil_texture"))
    if soil:
        fields["Soil_Texture_Tags"] = soil

    ph_min, ph_max = t.get("ph_minimum"), t.get("ph_maximum")
    if not is_blank(ph_min) and not is_blank(ph_max):
        fields["pH_Range"] = f"{ph_min}–{ph_max}"
    elif not is_blank(ph_min):
        fields["pH_Range"] = f"{ph_min}+"

    if not is_blank(t.get("soil_salinity")):
        try:
            if float(t["soil_salinity"]) >= 5:
                fields["Salinity_Coastal_Tolerance"] = "Salt-spray / Coastal tolerant"
        except (TypeError, ValueError):
            pass

    zone = map_temp_to_zone(t.get("minimum_temperature_c"))
    if zone:
        fields["Canadian_Hardiness_Zone"] = zone

    fc = map_colors(t.get("flower_color"))
    if fc:
        fields["Flower_Colour_Tags"] = fc
    bm = map_months(t.get("bloom_months"))
    if bm:
        fields["Bloom_Months"] = bm

    edible = t.get("edible")
    if edible is True or str(edible).lower() == "true":
        fields["Edibility_Status"] = "Yes"
    elif edible is False or str(edible).lower() == "false":
        fields["Edibility_Status"] = "No"

    if not is_blank(t.get("edible_part")):
        fields["Edible_Parts_Flavor"] = str(t["edible_part"]).strip().title()

    tox = t.get("toxicity")
    if not is_blank(tox) and str(tox).strip().lower() != "none":
        fields["Warnings_Toxicity_Pests"] = f"Toxicity: {str(tox).strip().title()}"

    return fields


def main() -> None:
    trefle_list = json.loads(TREFLE_PATH.read_text(encoding="utf-8"))
    master = json.loads(MASTER_PATH.read_text(encoding="utf-8"))

    shutil.copy2(MASTER_PATH, BACKUP_PATH)
    print(f"[backup] Saved backup to {BACKUP_PATH}")

    cols: list[str] = master["columns"]
    rows: list[list[Any]] = master["rows"]
    col_idx = {c: i for i, c in enumerate(cols)}
    num_cols = len(cols)

    i_row_id = col_idx["Row_ID"]
    i_slug = col_idx["URL_Slug"]
    i_latin = col_idx["Latin_Name"]
    i_syn = col_idx["Synonyms_Basionyms"]
    i_origin = col_idx["Origin_BC"]
    i_ext = col_idx["External_Database_IDs"]
    i_audit = col_idx["Audit_Notes"]

    # Build lookup indexes
    latin_to_row: dict[str, int] = {}
    syn_to_row: dict[str, int] = {}
    used_slugs: set[str] = set()
    max_row_id = 0

    for r_idx, row in enumerate(rows):
        lat = str(row[i_latin] or "").strip().lower()
        if lat and lat not in latin_to_row:
            latin_to_row[lat] = r_idx
        slug = str(row[i_slug] or "").strip().lower()
        if slug:
            used_slugs.add(slug)
        try:
            rid = int(str(row[i_row_id]).strip())
            if rid > max_row_id:
                max_row_id = rid
        except (TypeError, ValueError):
            pass
        syn_raw = str(row[i_syn] or "")
        if syn_raw:
            for part in re.split(r"[;|,]", syn_raw):
                p = part.strip().lower()
                if p and p not in syn_to_row:
                    syn_to_row[p] = r_idx

    # Deduplicate Trefle by scientific_name
    seen_trefle: set[str] = set()
    matched_exact = 0
    matched_syn = 0
    added_new = 0
    filled_counts: Counter[str] = Counter()

    for t in trefle_list:
        sci = str(t.get("scientific_name") or "").strip()
        if not sci:
            continue
        sci_key = sci.lower()
        if sci_key in seen_trefle:
            continue
        seen_trefle.add(sci_key)

        mapped = map_trefle_to_fields(t)
        trefle_id_tag = f"Trefle:{t.get('id')}" if t.get("id") else ""

        target_idx = latin_to_row.get(sci_key)
        if target_idx is not None:
            matched_exact += 1
        elif sci_key in syn_to_row:
            target_idx = syn_to_row[sci_key]
            matched_syn += 1

        if target_idx is not None:
            row = rows[target_idx]
            for col_name, val in mapped.items():
                ci = col_idx.get(col_name)
                if ci is not None and is_blank(row[ci]) and not is_blank(val):
                    row[ci] = val
                    filled_counts[col_name] += 1
            # Append Trefle ID to External_Database_IDs
            if trefle_id_tag:
                existing_ext = str(row[i_ext] or "").strip()
                if trefle_id_tag not in existing_ext:
                    row[i_ext] = f"{existing_ext}; {trefle_id_tag}" if existing_ext else trefle_id_tag
                    filled_counts["External_Database_IDs"] += 1
        else:
            # Append new BC species row
            max_row_id += 1
            new_row = [""] * num_cols
            new_row[i_row_id] = str(max_row_id)

            base_slug = slugify(sci) or f"plant-{max_row_id}"
            slug = base_slug
            suffix = 2
            while slug in used_slugs:
                slug = f"{base_slug}-{suffix}"
                suffix += 1
            used_slugs.add(slug)

            new_row[i_slug] = slug
            new_row[i_latin] = sci

            native_dist = str(t.get("native_distributions") or "").lower()
            new_row[i_origin] = "Native" if "british columbia" in native_dist else "Introduced"
            new_row[i_audit] = "Trefle.io BRC import"
            if trefle_id_tag:
                new_row[i_ext] = trefle_id_tag

            for col_name, val in mapped.items():
                ci = col_idx.get(col_name)
                if ci is not None and not is_blank(val):
                    new_row[ci] = val

            rows.append(new_row)
            latin_to_row[sci_key] = len(rows) - 1
            added_new += 1

    # Sanity check row lengths
    assert all(len(r) == num_cols for r in rows), "Row length mismatch!"

    MASTER_PATH.write_text(json.dumps(master, ensure_ascii=False), encoding="utf-8")

    print(f"[done] Matched exact: {matched_exact} | Matched synonym: {matched_syn} | Added new: {added_new}")
    print(f"[done] Total rows in master: {len(rows)} (was {len(rows) - added_new})")
    print("[done] Blank cells filled on matched rows:")
    for col_name, count in filled_counts.most_common():
        print(f"  {col_name}: {count}")


if __name__ == "__main__":
    main()
