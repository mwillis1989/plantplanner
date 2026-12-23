#!/usr/bin/env python3
"""
fix_all_taxa_hygiene_d1.py

Targeted site-wide hygiene pass across all 20,352 bc_taxa rows (fixes the 1,830 flagged rows):
  1. Fixes `'S` -> `'s` possessives in common_name, morphology_tags, habitat_tags, and details_json.
  2. Replaces `Stridulating / Singing` -> `Vocal / Singing` on Vertebrates (Birds/Mammals/Amphibians/Reptiles/Fish).
  3. Strips `Foliage / Canopy` from strictly marine taxa.
  4. Cleans broken leading-fragment Descriptions (`and Subspecies Information...`, `of this species...`, `Read ...`).

Strictly non-destructive UPDATE ... WHERE id = ... batches.
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

VERTEBRATES = {"Birds", "Mammals", "Bats", "Pinnipeds", "Amphibians", "Reptiles", "Fish"}
STRICT_MARINE = {
    "Fish", "Polychaete Worms", "Amphipods", "Bivalves", "Echinoderms",
    "Glass Sponges", "Corals", "Sea Anemones", "Chitons", "Barnacles",
    "Cephalopoda", "Tunicates", "Bryozoans",
}

POSS_RE = re.compile(r"([A-Za-z])'S\b")


def fix_poss(s: str) -> str:
    return POSS_RE.sub(r"\1's", s)


def fix_obj_strings(obj: Any, is_vert: bool, is_marine: bool) -> Any:
    if isinstance(obj, str):
        s = fix_poss(obj)
        if is_vert and s == "Stridulating / Singing":
            s = "Vocal / Singing"
        return s
    if isinstance(obj, list):
        out = []
        for item in obj:
            v = fix_obj_strings(item, is_vert, is_marine)
            if is_marine and v == "Foliage / Canopy":
                continue
            out.append(v)
        return out
    if isinstance(obj, dict):
        return {k: fix_obj_strings(v, is_vert, is_marine) for k, v in obj.items()}
    return obj


def clean_broken_desc(desc: str, sci: str, sg: str, fam: str) -> str:
    if not desc:
        return desc
    s = desc.strip()
    if re.match(r"^and\s+Subspecies\s+Information\b", s, re.I):
        s = re.sub(r"^and\s+Subspecies\s+Information\s*", "Subspecies Information: ", s, flags=re.I)
    elif re.match(r"^of\s+this\s+species\b", s, re.I):
        s = "Identification " + s
    elif re.match(r"^and\s+", s):
        s = re.sub(r"^and\s+", "", s)
        if s:
            s = s[0].upper() + s[1:]
    elif re.match(r"^of\s+", s):
        s = re.sub(r"^of\s+", "", s)
        if s:
            s = s[0].upper() + s[1:]
    elif re.match(r"^Read\s+[^.]{5,90}\.\s*", s):
        rest = re.sub(r"^Read\s+[^.]{5,90}\.\s*", "", s).strip()
        if rest:
            s = rest
        else:
            fam_tail = f" in the family {fam}" if fam else ""
            s = f"{sci} is a {sg.lower() if sg else 'species'}{fam_tail} recorded in British Columbia."
    return s


def sql_str(v: str) -> str:
    return "'" + str(v or "").replace("'", "''") + "'"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--batch-size", type=int, default=500)
    args = ap.parse_args()

    rows = json.load(open(args.input))[0]["results"]
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("hygiene_batch_*.sql"):
        old.unlink()

    updates = []
    stats = Counter()

    for r in rows:
        sg = str(r.get("species_group") or "").strip()
        is_vert = sg in VERTEBRATES
        is_marine = sg in STRICT_MARINE

        orig_com = str(r.get("common_name") or "")
        orig_m = str(r.get("morphology_tags") or "")
        orig_h = str(r.get("habitat_tags") or "")
        orig_det_s = str(r.get("details_json") or "{}")

        new_com = fix_poss(orig_com)
        new_m = fix_poss(orig_m)
        new_h = fix_poss(orig_h)
        if is_marine and "Foliage / Canopy" in new_h:
            new_h = ", ".join([x.strip() for x in new_h.split(",") if x.strip() and x.strip() != "Foliage / Canopy"])
            stats["marine_canopy_fixed"] += 1

        det = json.loads(orig_det_s)
        det = fix_obj_strings(det, is_vert=is_vert, is_marine=is_marine)

        if isinstance(det.get("Description"), str):
            d_old = det["Description"]
            d_new = clean_broken_desc(d_old, r.get("scientific_name") or "", sg, r.get("family") or "")
            if d_new != d_old:
                det["Description"] = d_new
                stats["broken_desc_fixed"] += 1

        new_det_s = json.dumps(det, ensure_ascii=False, separators=(",", ":"))
        if new_com != orig_com or new_m != orig_m or new_h != orig_h or new_det_s != orig_det_s:
            updates.append((int(r["id"]), new_com, new_m, new_h, new_det_s))
            stats["rows_updated"] += 1
            if is_vert and "Stridulating / Singing" in orig_det_s and "Stridulating / Singing" not in new_det_s:
                stats["vert_stridulating_fixed"] += 1
            if "'S" in (orig_com + orig_det_s) and "'S" not in (new_com + new_det_s):
                stats["possessive_fixed"] += 1

    batch_num = 0
    for i in range(0, len(updates), args.batch_size):
        batch = updates[i : i + args.batch_size]
        batch_num += 1
        lines = [
            f"UPDATE bc_taxa SET common_name = {sql_str(com)}, morphology_tags = {sql_str(m)}, "
            f"habitat_tags = {sql_str(h)}, details_json = {sql_str(det_s)} WHERE id = {rid};"
            for rid, com, m, h, det_s in batch
        ]
        (out_dir / f"hygiene_batch_{batch_num:02d}.sql").write_text("\n".join(lines) + "\n", encoding="utf-8")

    stats["batches"] = batch_num
    print(json.dumps(dict(stats), indent=2))


if __name__ == "__main__":
    main()
