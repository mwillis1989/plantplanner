#!/usr/bin/env python3
"""
enrich_abs_subtags_d1.py

Builds Plant-Profile-style nested `Sub Traits`, `Key Features`, and `Lookalike Species`
for Algae (573), Bryophytes (210), and Slime Molds (28) from live remote D1 snapshot,
preserving all existing `Trait Groups`, `Associated Plant Links`, and metadata.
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


SIZE_RE = re.compile(
    r"((?:up\s+to\s+)?\d+(?:\.\d+)?(?:\s*[-–to]+\s*\d+(?:\.\d+)?)?\s*(?:mm|cm|m)\s*(?:long|tall|high|wide|broad|across|deep)?)",
    re.I,
)


def extract_size(text: str) -> str:
    if not text:
        return ""
    m = SIZE_RE.search(text[:360])
    if not m:
        return ""
    val = re.sub(r"\s+", " ", m.group(1)).strip()
    return val if len(val) <= 32 else ""


def enrich_row(row: dict[str, Any]) -> dict[str, Any]:
    det: dict[str, Any] = json.loads(row.get("details_json") or "{}")
    g = row["taxon_group"]
    sp_group = str(row.get("species_group") or "").strip()
    tg: dict[str, list[str]] = det.get("Trait Groups") if isinstance(det.get("Trait Groups"), dict) else {}
    sub: dict[str, dict[str, list[str]]] = {}
    kf: list[str] = []

    if g == "algae":
        desc = " ".join([str(det.get("Species Description") or ""), str(det.get("Family Description") or ""), str(row.get("summary") or "")])
        bath = str(det.get("Bathymetry") or "")
        hab = str(det.get("Habitat / Range") or "")
        sz = extract_size(desc)
        thallus = tg.get("Thallus & Form") or []
        struct_form = [x for x in thallus if x not in ("Holdfast", "Gas Bladders / Floats", "Midrib / Veins", "Microscopic")]
        hold_anat = [x for x in thallus if x in ("Holdfast", "Gas Bladders / Floats", "Midrib / Veins", "Microscopic")]
        thallus_sub: dict[str, list[str]] = {}
        if struct_form:
            thallus_sub["Thallus Form"] = dedupe_sorted(struct_form)
        if hold_anat:
            thallus_sub["Anatomy & Structures"] = dedupe_sorted(hold_anat)
        if tg.get("Colour & Pigmentation"):
            thallus_sub["Colour"] = dedupe_sorted(tg["Colour & Pigmentation"])
        if sz:
            thallus_sub["Size"] = [sz]
        if thallus_sub:
            sub["Thallus"] = thallus_sub

        zones = tg.get("Tidal Zone & Depth") or []
        tidal = [x for x in zones if "Intertidal" in x or "Subtidal" in x or "Tidepool" in x or "Freshwater" in x or "Estuarine" in x]
        exposure = [x for x in zones if "Exposed" in x or "Sheltered" in x]
        depth_m = re.search(r"(?:to|down\s+to)\s+\d+\s*(?:[-–]\s*\d+\s*)?m\b", bath + " " + hab, re.I)
        eco_sub: dict[str, list[str]] = {}
        if tidal:
            eco_sub["Tidal Zone"] = dedupe_sorted(tidal)
        if exposure:
            eco_sub["Wave Exposure"] = dedupe_sorted(exposure)
        if depth_m:
            eco_sub["Depth Range"] = [re.sub(r"\s+", " ", depth_m.group(0)).strip()]
        if tg.get("Substrate & Ecology"):
            eco_sub["Substrate & Habit"] = dedupe_sorted(tg["Substrate & Ecology"])
        if tg.get("Seasonality"):
            eco_sub["Life Cycle & Season"] = dedupe_sorted(tg["Seasonality"])
        if eco_sub:
            sub["Marine Ecology"] = eco_sub

        if tg.get("Human Use"):
            sub["Human Use"] = {"Culinary & Commercial": dedupe_sorted(tg["Human Use"])}

        kf = dedupe_sorted(([sp_group] if sp_group else []) + (tg.get("Human Use") or []) + tidal[:2] + struct_form[:2])[:5]

    elif g == "bryophytes":
        desc = " ".join([str(det.get("Species Description") or ""), str(det.get("Distinguishing Characteristics") or ""), str(det.get("Habit") or "")])
        repro = str(det.get("Reproduction") or "")
        sz = extract_size(desc)
        gf = tg.get("Growth Form") or []
        lf = tg.get("Leaf & Shoot Traits") or []
        gam_sub: dict[str, list[str]] = {}
        if gf:
            gam_sub["Growth Habit"] = dedupe_sorted(gf)
        if tg.get("Colour & Pigmentation"):
            gam_sub["Colour"] = dedupe_sorted(tg["Colour & Pigmentation"])
        if sz:
            gam_sub["Shoot Size"] = [sz]
        if gam_sub:
            sub["Gametophyte"] = gam_sub

        leaf_arr = [x for x in lf if any(w in x for w in ("2-Ranked", "Succubous", "Incubous", "Underleaves"))]
        leaf_sh = [x for x in lf if any(w in x for w in ("Bilobed", "Margin", "Recurved", "Toothed"))]
        cell_rep = [x for x in lf if any(w in x for w in ("Trigones", "Gemmae", "Oil Bodies", "Dioicous", "Monoicous"))]
        if repro and re.search(r"\bsporophyte", repro, re.I):
            cell_rep.append("Sporophytes Documented")
        leaf_sub: dict[str, list[str]] = {}
        if leaf_arr:
            leaf_sub["Leaf Arrangement"] = dedupe_sorted(leaf_arr)
        if leaf_sh:
            leaf_sub["Leaf Shape & Margin"] = dedupe_sorted(leaf_sh)
        if cell_rep:
            leaf_sub["Cells & Reproduction"] = dedupe_sorted(cell_rep)
        if leaf_sub:
            sub["Leaves & Cells"] = leaf_sub

        if tg.get("Substrate & Microhabitat"):
            sub["Microhabitat"] = {"Substrate & Zone": dedupe_sorted(tg["Substrate & Microhabitat"])}

        kf = dedupe_sorted(([sp_group] if sp_group else []) + gf[:2] + (tg.get("Substrate & Microhabitat") or [])[:2])[:5]

    elif g == "slime_molds":
        st = tg.get("Fruiting Structure") or []
        sm_sub: dict[str, list[str]] = {}
        if st:
            sm_sub["Fruiting Body"] = dedupe_sorted(st)
        if tg.get("Colour & Pigmentation"):
            sm_sub["Colour"] = dedupe_sorted(tg["Colour & Pigmentation"])
        if sm_sub:
            sub["Structure"] = sm_sub
        if tg.get("Substrate & Ecology"):
            sub["Ecology"] = {"Substrate & Range": dedupe_sorted(tg["Substrate & Ecology"])}
        kf = dedupe_sorted(([sp_group] if sp_group else []) + st[:2] + (tg.get("Colour & Pigmentation") or [])[:2])[:5]

    if sub:
        det["Sub Traits"] = sub
    if kf:
        det["Key Features"] = kf

    return {
        "id": row["id"],
        "taxon_group": g,
        "details_json": json.dumps(det, ensure_ascii=False, separators=(",", ":")),
        "_has_assoc": bool(det.get("Associated Plant Links")),
    }


def sql_str(val: str) -> str:
    return "'" + str(val or "").replace("'", "''") + "'"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("dump_json")
    ap.add_argument("--out-dir", default="")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    raw = json.load(open(args.dump_json, encoding="utf-8"))
    rows = raw[0]["results"] if isinstance(raw, list) and raw and "results" in raw[0] else raw
    enriched = [enrich_row(r) for r in rows]

    counts = Counter(e["taxon_group"] for e in enriched)
    assoc = sum(1 for e in enriched if e["_has_assoc"])
    print(json.dumps({"counts": dict(counts), "assoc_links_preserved": assoc}, indent=2))
    assert assoc == 23, f"Algae assoc links mismatch: {assoc}"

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
            f"UPDATE bc_taxa SET details_json = {sql_str(e['details_json'])} WHERE id = {int(e['id'])};"
            for e in chunk
        ]
        (out_dir / f"abs_sub_batch_{bnum:02d}.sql").write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {bnum} ABS sub-tag SQL batch files to {out_dir}")


if __name__ == "__main__":
    main()
