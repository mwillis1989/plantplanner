#!/usr/bin/env python3
"""
enrich_fungi_algae_pass4_d1.py

Pass 4 Residual Prose Extraction (driven by corpus-wide term & bigram mining):
- Fungi (2,348 rows): extracts 38 high-frequency previously missed traits across ALL 12
  prose fields (`Edibility`, `Cap`, `Gills`, `Pores`, `Stem`, `Flesh`, `Veil`, `Odor`,
  `Taste`, `Spore Deposit`, `Microscopic`, `Habitat / Range`), including Latin host tree
  genera (Pinus, Picea, Abies, Pseudotsuga, Tsuga, Thuja, Alnus, Betula, Populus, Quercus,
  Salix, Acer, Fagus, Larix), strips trailing raw author citation parentheticals in Odor/Taste,
  and merges additively into `Sub Traits`, `Trait Groups`, `morphology_tags`, and `habitat_tags`.
- Algae (573 rows): extracts `Reproduction & Cellular Anatomy` (`Tetrasporangia`,
  `Tetrahedrally Divided`, `Cruciately Divided`, `Zonately Divided`, `Sori Present`,
  `Medulla & Cortex`, `Flattened Axes`, `Cylindrical Axes`, `Uniaxial`, `Multiaxial`,
  `Cystocarps`, `Conceptacles`) into `Sub Traits`, `Trait Groups`, and `morphology_tags`.

Strictly preserves all existing links (`Associated Plant Links`), custom curator sections
(e.g., `Fruit Bodies`), `Common Names`, `Fruiting Months`, `ID Confidence`, `Lookalike Species`, etc.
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


def split_csv(raw: str | None) -> list[str]:
    return [x.strip() for x in str(raw or "").split(",") if x.strip()]


def rx(p: str) -> re.Pattern[str]:
    return re.compile(p, re.I)


def match_rules(text: str, rules: list[tuple[str, re.Pattern[str]]]) -> list[str]:
    if not text:
        return []
    return [lbl for lbl, pat in rules if pat.search(text)]


# ---- Pass 4 Fungi Residual Prose Rule Tables ----

CAP_EXTRA_SHAPE = [
    ("Broadly Umbonate", rx(r"\bbroadly\s+umbonate\b")),
    ("Obtusely Conic", rx(r"\bobtusely\s+conic\b")),
]
CAP_EXTRA_SURF = [
    ("Moist", rx(r"\bmoist\b")),
]
CAP_EXTRA_MARGIN = [
    ("Decurved / Downcurved", rx(r"\b(?:decurved|downcurved)\b")),
]

GILL_EXTRA_ATTACH = [
    ("Decurrent Tooth", rx(r"\bdecurrent\s+tooth\b")),
]
GILL_EXTRA_STRUCT = [
    ("Narrow Gills", rx(r"\bnarrow(?:ly)?\b")),
    ("Broad Gills", rx(r"\bbroad(?:ly)?\s+(?:gills|lamellae)\b|\bgills[^.;]{0,25}\bbroad\b")),
    ("Short Gills (Lamellulae)", rx(r"\b(?:subgills|lamellulae|short\s+gills|tiers\s+of\s+subgills)\b")),
    ("Even / Smooth Edge", rx(r"\bedges?\s+(?:even|smooth)\b|\beven\s+edges?\b")),
    ("Waxy Gills", rx(r"\bwaxy\b")),
]
PORE_EXTRA_STRUCT = [
    ("Circular / Round Pores", rx(r"\b(?:circular|round)\b")),
    ("Torn / Toothed Pores", rx(r"\b(?:torn|lacerate|irpicoid|toothed\s+pores?)\b")),
    ("Bruising Pores", rx(r"(?<!not\s)(?<!never\s)\bbruis(?:ed|es|ing)\b")),
    ("Stratified / Perennial Tubes", rx(r"\b(?:tube\s+layers|stratified\s+tubes|layered\s+tubes)\b")),
    ("Single Tube Layer", rx(r"\bsingle\s+tube\s+layer\b")),
]

STEM_EXTRA_SHAPE = [
    ("Cylindric", rx(r"\bcylindric(?:al)?\b")),
    ("Widening Downward", rx(r"\bwidening\s+downward\b|\benlarg(?:ed|ing)\s+downward\b")),
    ("Narrowing Downward", rx(r"\bnarrowing\s+downward\b|\btaper(?:ed|ing)\s+downward\b")),
    ("Round in Cross-Section", rx(r"\bround\s+in\s+cross[- ]section\b|\bterete\b")),
    ("Flexuous / Wavy", rx(r"\b(?:flexuous|wavy\s+stem|sinuous)\b")),
    ("Basal Mycelium", rx(r"\b(?:basal\s+mycelium|mycelium\s+at\s+base|white\s+mycelium|rhizomorphs?)\b")),
]
STEM_EXTRA_SURF = [
    ("Longitudinally Striate", rx(r"\blongitudinally\s+striate\b")),
]
VEIL_EXTRA = [
    ("Evanescent / Fleeting Veil", rx(r"\b(?:evanescent|fleeting|disappearing|soon\s+disappearing|fugacious)\b")),
    ("Persistent Ring", rx(r"\bpersistent\s+(?:ring|annulus)\b")),
    ("Fibrillose Ring Zone", rx(r"\b(?:ring\s+zone|annular\s+zone|fibrillose\s+zone)\b")),
    ("Partial Veil", rx(r"\bpartial\s+veil\b")),
]
FLESH_EXTRA_TEXT = [
    ("Soft / Spongy", rx(r"\b(?:soft|spongy)\b")),
    ("Zoned / Duplex", rx(r"\b(?:zoned|duplex)\b")),
]
FLESH_EXTRA_BRUISE = [
    ("Slowly Staining", rx(r"\bslowly\s+(?:staining|bruising|turning)\b")),
]

ODOR_EXTRA = [
    ("Spermatic Odor", rx(r"\bspermatic\b")),
    ("Spicy / Aromatic Odor", rx(r"\b(?:spicy|aromatic)\b")),
    ("Green Corn Odor", rx(r"\bgreen\s+corn\b")),
    ("Musty / Rancid Odor", rx(r"\b(?:musty|rancid|moldy)\b")),
    ("Strong / Pungent Odor", rx(r"\b(?:pungent|strong\s+odor)\b")),
]
TASTE_EXTRA = [
    ("Radish-Like Taste", rx(r"\b(?:radish|raphanoid)\b")),
    ("Astringent Taste", rx(r"\bastringent\b")),
    ("Spermatic / Rancid Taste", rx(r"\b(?:spermatic|rancid)\b")),
    ("Fungoid / Mushroomy Taste", rx(r"\b(?:fungoid|mushroomy)\b")),
]
SPORE_PRINT_EXTRA = [
    ("Olive-Brown Spore Print", rx(r"\bolive[- ]brown\b")),
    ("Orange Spore Print", rx(r"\borange\b(?!-?brown)")),
    ("Gray Spore Print", rx(r"\b(?:gray|grey|grayish)\b")),
]

MICRO_EXTRA_SHAPE = [
    ("Broadly Elliptic Spores", rx(r"\bbroadly\s+elliptic\b")),
    ("Narrowly Elliptic Spores", rx(r"\bnarrowly\s+elliptic\b")),
]
MICRO_EXTRA_WALL = [
    ("Colorless / Hyaline Spores", rx(r"\b(?:colorless|colourless|hyaline)\b")),
    ("Pigmented / Brown Spores", rx(r"\b(?:brown|yellowish[- ]brown|dark\s+brown|cinnamon|rusty)\b")),
    ("Thin-Walled Spores", rx(r"\bthin[- ]walled\b")),
]
MICRO_EXTRA_BAS = [
    ("Clavate Basidia", rx(r"\bclavate\b")),
    ("Basal Clamp on Basidia", rx(r"\bbasal\s+clamp\b")),
]
MICRO_EXTRA_HYPH = [
    ("Branched Hyphae", rx(r"\bbranched\b")),
]

EDIB_EXTRA = [
    ("Inedible — Too Tough", rx(r"\b(?:too\s+tough|tough|woody|corky|leathery)\b")),
    ("Inedible — Bitter / Peppery", rx(r"\b(?:bitter|peppery|acrid)\b")),
    ("Not Recommended", rx(r"\bnot\s+recommended\b")),
    ("Alcohol-Reactive (Coprine)", rx(r"\b(?:alcohol|coprine)\b")),
]

HAB_EXTRA_HABIT = [
    ("Solitary", rx(r"\b(?:single|singly|solitary)\b")),
    ("In Groups", rx(r"\bin\s+groups\b")),
]

LATIN_HOST_TREES = [
    ("Pine", rx(r"\bPinus\b")),
    ("Spruce", rx(r"\bPicea\b")),
    ("True Fir", rx(r"\bAbies\b")),
    ("Douglas-Fir", rx(r"\bPseudotsuga\b")),
    ("Western Hemlock", rx(r"\bTsuga\s+heterophylla\b")),
    ("Hemlock", rx(r"\bTsuga\b")),
    ("Western Redcedar", rx(r"\bThuja\b")),
    ("Alder", rx(r"\bAlnus\b")),
    ("Birch", rx(r"\bBetula\b")),
    ("Cottonwood & Poplar", rx(r"\bPopulus\b")),
    ("Oak", rx(r"\bQuercus\b")),
    ("Willow", rx(r"\bSalix\b")),
    ("Maple", rx(r"\bAcer\b")),
    ("Beech", rx(r"\bFagus\b")),
    ("Larch", rx(r"\bLarix\b")),
    ("Arbutus", rx(r"\bArbutus\b")),
]

# Strip raw E-Flora trailing author citations from short Odor/Taste prose (e.g. "indistinct (Breitenbach), mild (Smith)")
AUTHOR_CITE_RE = re.compile(
    r"\s*\((?:Breitenbach|Smith|Phillips|Miller|Arora|Kuo|Lincoff|Trudell|Bessette|Moser|Peck|Kauffman|Hesler|Bigelow|Thorn|Kerrigan|Largent|Schalkwijk|Stuntz|Redhead|Norvell|Watling|Noordeloos|Bon|Singer|Courtecuisse|Romagnesi|Ginns|Ryvarden|Gilbertson|Eriksson|Bernicchia)[^)]{0,35}\)",
    re.I,
)


def clean_short_sensory_prose(val: str) -> str:
    s = AUTHOR_CITE_RE.sub("", val or "")
    s = re.sub(r"\s*,\s*,+", ", ", s)
    s = re.sub(r"\s{2,}", " ", s).strip(" ,;")
    return s


# ---- Pass 4 Algae Reproduction & Cellular Anatomy Rules ----

ALGAE_REPRO_RULES = [
    ("Tetrasporangia", rx(r"\btetrasporangi")),
    ("Tetrahedrally Divided", rx(r"\btetrahedrally\b")),
    ("Cruciately Divided", rx(r"\bcruciately\b")),
    ("Zonately Divided", rx(r"\bzonately\b")),
    ("Sori Present", rx(r"\bsori\b")),
    ("Cystocarps", rx(r"\bcystocarps?\b")),
    ("Conceptacles", rx(r"\bconceptacles?\b")),
    ("Spermatangia", rx(r"\bspermatangi")),
    ("Alternation of Generations", rx(r"\b(?:gametophyte|sporophyte|isomorphic|heteromorphic)\b")),
]
ALGAE_ANAT_RULES = [
    ("Flattened / Compressed Axes", rx(r"\b(?:flattened|compressed)\b")),
    ("Cylindrical / Terete Axes", rx(r"\b(?:cylindrical|terete)\b")),
    ("Medulla & Cortex", rx(r"\b(?:medulla|cortex|cortical)\b")),
    ("Uniaxial", rx(r"\buniaxial\b")),
    ("Multiaxial", rx(r"\bmultiaxial\b")),
    ("Parenchymatous", rx(r"\bparenchymat")),
    ("Coenocytic / Siphonous", rx(r"\b(?:coenocytic|siphonous)\b")),
]


def add_to_sub(sub: dict[str, dict[str, list[str]]], card: str, subkey: str, new_vals: list[str]) -> int:
    if not new_vals:
        return 0
    c = sub.setdefault(card, {})
    prev = c.get(subkey) or []
    merged = dedupe_sorted(prev + new_vals)
    added = len(merged) - len(prev)
    c[subkey] = merged
    return max(0, added)


def enrich_fungus_pass4(row: dict[str, Any]) -> dict[str, Any] | None:
    det: dict[str, Any] = json.loads(row.get("details_json") or "{}")
    tg: dict[str, list[str]] = det.get("Trait Groups") if isinstance(det.get("Trait Groups"), dict) else {}
    sub: dict[str, dict[str, list[str]]] = det.get("Sub Traits") if isinstance(det.get("Sub Traits"), dict) else {}

    cap = str(det.get("Cap") or "")
    gills = str(det.get("Gills") or "")
    pores = str(det.get("Pores") or "")
    stem = str(det.get("Stem") or "")
    veil = str(det.get("Veil") or "")
    flesh = str(det.get("Flesh") or "")
    odor = str(det.get("Odor") or "")
    taste = str(det.get("Taste") or "")
    spore = str(det.get("Spore Deposit") or "")
    micro = str(det.get("Microscopic") or "")
    hab = str(det.get("Habitat / Range") or "")
    edib = str(det.get("Edibility") or "")

    added_total = 0
    changed = False

    # Clean raw author citation noise from Odor & Taste prose
    if odor:
        cleaned_odor = clean_short_sensory_prose(odor)
        if cleaned_odor and cleaned_odor != odor:
            det["Odor"] = cleaned_odor
            changed = True
    if taste:
        cleaned_taste = clean_short_sensory_prose(taste)
        if cleaned_taste and cleaned_taste != taste:
            det["Taste"] = cleaned_taste
            changed = True

    new_morph: list[str] = []
    new_hab: list[str] = []

    # 1. Cap
    c_sh = match_rules(cap, CAP_EXTRA_SHAPE)
    c_sf = match_rules(cap, CAP_EXTRA_SURF)
    c_mg = match_rules(cap, CAP_EXTRA_MARGIN)
    added_total += add_to_sub(sub, "Cap", "Shape", c_sh)
    added_total += add_to_sub(sub, "Cap", "Surface", c_sf)
    added_total += add_to_sub(sub, "Cap", "Margin", c_mg)
    if c_sh or c_sf or c_mg:
        tg["Cap"] = dedupe_sorted((tg.get("Cap") or []) + c_sh + c_sf + c_mg)
        new_morph.extend(c_sh + c_sf + c_mg)

    # 2. Gills & Pores
    g_at = match_rules(gills, GILL_EXTRA_ATTACH)
    g_st = match_rules(gills, GILL_EXTRA_STRUCT)
    p_st = match_rules(pores, PORE_EXTRA_STRUCT)
    added_total += add_to_sub(sub, "Hymenium", "Attachment", g_at)
    added_total += add_to_sub(sub, "Hymenium", "Edge & Structure", g_st + p_st)
    if g_at or g_st:
        tg["Gills & Underside"] = dedupe_sorted((tg.get("Gills & Underside") or []) + g_at + g_st)
        new_morph.extend(g_at + g_st)
    if p_st:
        tg["Pores, Tubes & Spines"] = dedupe_sorted((tg.get("Pores, Tubes & Spines") or []) + p_st)
        new_morph.extend(p_st)

    # 3. Stem & Veil
    s_sh = match_rules(stem, STEM_EXTRA_SHAPE)
    s_sf = match_rules(stem, STEM_EXTRA_SURF)
    v_ex = match_rules(veil, VEIL_EXTRA)
    # Negation-safe Veil Absent
    if veil and re.search(r"\b(?:absent|none|lacking|no\s+veil)\b", veil, re.I) and not re.search(r"\b(?:ring|cortina|partial\s+veil|universal\s+veil|membranous)\b", veil, re.I):
        v_ex.append("Veil Absent")
    added_total += add_to_sub(sub, "Stem & Veil", "Shape & Base", s_sh)
    added_total += add_to_sub(sub, "Stem & Veil", "Surface", s_sf)
    added_total += add_to_sub(sub, "Stem & Veil", "Veil & Ring", v_ex)
    if s_sh or s_sf or v_ex:
        tg["Stem & Veil"] = dedupe_sorted((tg.get("Stem & Veil") or []) + s_sh + s_sf + v_ex)
        new_morph.extend(s_sh + s_sf + v_ex)

    # 4. Flesh
    f_tx = match_rules(flesh, FLESH_EXTRA_TEXT)
    f_br = match_rules(flesh, FLESH_EXTRA_BRUISE)
    added_total += add_to_sub(sub, "Flesh", "Texture", f_tx)
    added_total += add_to_sub(sub, "Flesh", "Bruising & Latex", f_br)
    if f_tx or f_br:
        tg["Flesh & Bruising"] = dedupe_sorted((tg.get("Flesh & Bruising") or []) + f_tx + f_br)
        new_morph.extend(f_tx + f_br)

    # 5. Odor & Taste
    o_ex = match_rules(odor, ODOR_EXTRA)
    t_ex = match_rules(taste, TASTE_EXTRA)
    added_total += add_to_sub(sub, "Sensory & Chem", "Odor", o_ex)
    added_total += add_to_sub(sub, "Sensory & Chem", "Taste", t_ex)
    if o_ex or t_ex:
        cur_ot = [x for x in (tg.get("Odor & Taste") or []) if not (o_ex and x == "Mild / Indistinct Odor")]
        tg["Odor & Taste"] = dedupe_sorted(cur_ot + o_ex + t_ex)
        new_morph.extend(o_ex + t_ex)

    # 6. Spore Print & Microscopic
    sp_ex = match_rules(spore, SPORE_PRINT_EXTRA)
    added_total += add_to_sub(sub, "Microscopic", "Spore Print", sp_ex)
    if sp_ex:
        tg["Spore Print"] = dedupe_sorted((tg.get("Spore Print") or []) + sp_ex)
        new_morph.extend(sp_ex)

    # Scope spore-wall & color rules to the spore clause of Microscopic (before basidia/cystidia/hyphae)
    spore_clause = re.split(r"\b(?:basidia|cystidi|hyphae|cheilocystidi|pleurocystidi|cuticle|pileipellis)\b", micro, flags=re.I)[0]
    m_sh = match_rules(spore_clause, MICRO_EXTRA_SHAPE)
    m_wl = match_rules(spore_clause, MICRO_EXTRA_WALL)
    m_bs = match_rules(micro, MICRO_EXTRA_BAS)
    m_hy = match_rules(micro, MICRO_EXTRA_HYPH)
    added_total += add_to_sub(sub, "Microscopic", "Spore Shape", m_sh)
    added_total += add_to_sub(sub, "Microscopic", "Spore Surface & Wall", m_wl)
    added_total += add_to_sub(sub, "Microscopic", "Basidia & Asci", m_bs)
    added_total += add_to_sub(sub, "Microscopic", "Hyphae & Cuticle", m_hy)
    if m_sh or m_wl or m_bs or m_hy:
        tg["Microscopic"] = dedupe_sorted((tg.get("Microscopic") or []) + m_sh + m_wl + m_bs + m_hy)
        new_morph.extend([x for x in (m_wl + m_bs) if x in ("Colorless / Hyaline Spores", "Thin-Walled Spores", "Clavate Basidia")])

    # 7. Edibility Notes
    ed_ex = match_rules(edib, EDIB_EXTRA)
    if ed_ex:
        prev_ed = tg.get("Edibility Notes") or []
        merged_ed = dedupe_sorted(prev_ed + ed_ex)
        if len(merged_ed) > len(prev_ed):
            tg["Edibility Notes"] = merged_ed
            added_total += len(merged_ed) - len(prev_ed)

    # 8. Habitat / Range: Solitary ("single"), In Groups, Dead Wood, Latin Host Tree Genera
    hb_ex = match_rules(hab, HAB_EXTRA_HABIT)
    if hb_ex:
        prev_hb = tg.get("Growth Habit") or []
        merged_hb = dedupe_sorted(prev_hb + hb_ex)
        if len(merged_hb) > len(prev_hb):
            tg["Growth Habit"] = merged_hb
            added_total += len(merged_hb) - len(prev_hb)
            new_hab.extend(hb_ex)

    if re.search(r"\bdead\s+(?:conifer\s+|hardwood\s+)?wood\b|\bdead\s+(?:logs?|stumps?|trees?|branches)\b", hab, re.I):
        prev_sub = tg.get("Substrate") or []
        if "Dead Wood" not in prev_sub:
            tg["Substrate"] = dedupe_sorted(prev_sub + ["Dead Wood"])
            added_total += 1
            new_hab.append("Dead Wood")

    ht_ex = match_rules(hab, LATIN_HOST_TREES)
    if ht_ex:
        prev_ht = tg.get("Host Trees") or []
        merged_ht = dedupe_sorted(prev_ht + ht_ex)
        if "Western Hemlock" in merged_ht and "Hemlock" in merged_ht:
            merged_ht = [x for x in merged_ht if x != "Hemlock"]
        if merged_ht != prev_ht:
            tg["Host Trees"] = merged_ht
            added_total += max(0, len(merged_ht) - len(prev_ht))

    if added_total == 0 and not changed:
        return None

    det["Trait Groups"] = tg
    det["Sub Traits"] = sub
    merged_m = dedupe_sorted(split_csv(row.get("morphology_tags")) + new_morph)
    merged_h = dedupe_sorted(split_csv(row.get("habitat_tags")) + new_hab)

    return {
        "id": row["id"],
        "morphology_tags": ", ".join(merged_m),
        "habitat_tags": ", ".join(merged_h),
        "details_json": json.dumps(det, ensure_ascii=False, separators=(",", ":")),
        "_added": added_total,
        "_has_assoc": bool(det.get("Associated Plant Links")),
        "_has_fb": "Fruit Bodies" in tg,
    }


def enrich_algae_pass4(row: dict[str, Any]) -> dict[str, Any] | None:
    det: dict[str, Any] = json.loads(row.get("details_json") or "{}")
    tg: dict[str, list[str]] = det.get("Trait Groups") if isinstance(det.get("Trait Groups"), dict) else {}
    sub: dict[str, dict[str, list[str]]] = det.get("Sub Traits") if isinstance(det.get("Sub Traits"), dict) else {}

    txt = " ".join([
        str(det.get("Species Description") or ""),
        str(det.get("Family Description") or ""),
    ])
    repro = dedupe_sorted(match_rules(txt, ALGAE_REPRO_RULES))
    anat = dedupe_sorted(match_rules(txt, ALGAE_ANAT_RULES))
    if not repro and not anat:
        return None

    added = 0
    added += add_to_sub(sub, "Reproduction & Anatomy", "Reproduction", repro)
    added += add_to_sub(sub, "Reproduction & Anatomy", "Cellular & Axis Structure", anat)
    if repro:
        tg["Reproduction"] = dedupe_sorted((tg.get("Reproduction") or []) + repro)
    if anat:
        tg["Thallus & Form"] = dedupe_sorted((tg.get("Thallus & Form") or []) + anat)

    det["Trait Groups"] = tg
    det["Sub Traits"] = sub
    merged_m = dedupe_sorted(split_csv(row.get("morphology_tags")) + repro + anat)

    return {
        "id": row["id"],
        "morphology_tags": ", ".join(merged_m),
        "habitat_tags": str(row.get("habitat_tags") or ""),
        "details_json": json.dumps(det, ensure_ascii=False, separators=(",", ":")),
        "_added": added,
        "_has_assoc": bool(det.get("Associated Plant Links")),
    }


def sql_str(val: str) -> str:
    return "'" + str(val or "").replace("'", "''") + "'"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--scratch-dir", required=True)
    ap.add_argument("--out-dir", default="")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    sdir = Path(args.scratch_dir)
    fungi_rows = json.load(open(sdir / "d1_fungi_v4_live.json", encoding="utf-8"))[0]["results"]
    algae_rows = json.load(open(sdir / "d1_algae_v4_live.json", encoding="utf-8"))[0]["results"]

    f_up = []
    f_added_tags = 0
    f_assoc = 0
    f_fb = 0
    for r in fungi_rows:
        u = enrich_fungus_pass4(r)
        if u:
            f_up.append(u)
            f_added_tags += u["_added"]
            if u["_has_assoc"]:
                f_assoc += 1
            if u["_has_fb"]:
                f_fb += 1
        else:
            if '"Associated Plant Links"' in (r.get("details_json") or ""):
                f_assoc += 1
            if '"Fruit Bodies"' in (r.get("details_json") or ""):
                f_fb += 1

    a_up = []
    a_added_tags = 0
    a_assoc = 0
    for r in algae_rows:
        u = enrich_algae_pass4(r)
        if u:
            a_up.append(u)
            a_added_tags += u["_added"]
            if u["_has_assoc"]:
                a_assoc += 1
        else:
            if '"Associated Plant Links"' in (r.get("details_json") or ""):
                a_assoc += 1

    print(json.dumps({
        "fungi_updated": len(f_up),
        "fungi_new_subtags_extracted": f_added_tags,
        "fungi_assoc_preserved": f_assoc,
        "fungi_custom_fruit_bodies_preserved": f_fb,
        "algae_updated": len(a_up),
        "algae_new_subtags_extracted": a_added_tags,
        "algae_assoc_preserved": a_assoc,
    }, indent=2))

    assert f_assoc == 760, f"Fungi assoc mismatch: {f_assoc}"
    assert f_fb == 1, f"Fruit Bodies lost: {f_fb}"
    assert a_assoc == 23, f"Algae assoc mismatch: {a_assoc}"

    if args.dry_run or not args.out_dir:
        return

    odir = Path(args.out_dir)
    odir.mkdir(parents=True, exist_ok=True)
    all_up = f_up + a_up
    bnum = 0
    for i in range(0, len(all_up), 250):
        bnum += 1
        chunk = all_up[i : i + 250]
        lines = [
            f"UPDATE bc_taxa SET morphology_tags = {sql_str(u['morphology_tags'])}, habitat_tags = {sql_str(u['habitat_tags'])}, details_json = {sql_str(u['details_json'])} WHERE id = {int(u['id'])};"
            for u in chunk
        ]
        (odir / f"pass4_batch_{bnum:02d}.sql").write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {bnum} Pass 4 SQL batches to {odir}")


if __name__ == "__main__":
    main()
