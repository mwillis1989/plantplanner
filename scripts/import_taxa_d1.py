#!/usr/bin/env python3
"""Import BC Taxa TSV datasets from /home/willismdr/taxa flora into Cloudflare D1 (bc_taxa)."""

import argparse
import csv
import glob
import json
import os
import re
import subprocess
import sys
import tempfile


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").strip().lower()).strip("-")
    return s or "unknown"


def clean(val: str | None) -> str:
    if not val:
        return ""
    return val.replace("\x00", "").strip()


_STATUS_NOISE_RE = re.compile(
    r"(google scholar|fishbase|ncbi taxonomy|references|#error!|#n/a|#ref!)", re.IGNORECASE
)


def clean_status(val: str | None) -> str:
    s = clean(val)
    if not s or _STATUS_NOISE_RE.search(s):
        return ""
    # Drop values that look like scraped species/sentence prose rather than status codes
    if len(s) > 48:
        return ""
    return s


def sql_str(val: str) -> str:
    return "'" + (val or "").replace("'", "''") + "'"


_MINOR_WORDS = {"of", "in", "and", "or", "the", "a", "an", "to", "for", "with", "on", "at", "by", "vs."}
_UPPER_TOKENS = {"BC", "US", "UK", "PNW", "ID", "NA"}

MORPHOLOGY_MAP = {
    "ring/annulus": ["Ring"],
    "gills": ["Gills"],
    "cup/disc": ["Cup"],
    "staining/bruising": ["Bruising"],
    "resupinate/crust": ["Crust"],
    "club/coral": ["Coral"],
    "spines/teeth": ["Spines"],
    "cortina": ["Cortina"],
    "pores": ["Pores"],
    "jelly": ["Jelly"],
    "puffball/truffle": ["Puffball"],
    "volva": ["Volva"],
}

HABITAT_MAP = {
    "conifer": ["Conifer"],
    "wood/deadwood": ["Wood"],
    "hardwood": ["Hardwood"],
    "soil/litter": ["Soil", "Litter"],
    "saprobic/rot": ["Saprobic"],
    "grassland/lawn": ["Grassland", "Lawn"],
    "burned ground": ["Burned Ground"],
    "dung/manure": ["Dung"],
    "mycorrhizal": ["Mycorrhizal"],
}


def title_case_common(val: str | None) -> str:
    s = clean(val)
    if not s:
        return ""
    # Preserve binomials inside parentheses like "(P. dorsata)" or "(C. protracta)"
    def cap_word(w: str, is_start: bool) -> str:
        if not w:
            return w
        # Keep leading/trailing punctuation intact
        m = re.match(r"^([^A-Za-z0-9]*)([A-Za-z0-9.'’-]+)([^A-Za-z0-9]*)$", w)
        if not m:
            return w
        lead, core, trail = m.groups()
        if core.upper() in _UPPER_TOKENS:
            return lead + core.upper() + trail
        # Handle abbreviated genus like "P."
        if re.match(r"^[A-Za-z]\.$", core):
            return lead + core[0].upper() + "." + trail
        # Handle hyphenated words
        if "-" in core:
            parts = core.split("-")
            capped = []
            for i, p in enumerate(parts):
                pl = p.lower()
                if i > 0 and pl in _MINOR_WORDS:
                    capped.append(pl)
                else:
                    capped.append(p[:1].upper() + p[1:])
            return lead + "-".join(capped) + trail
        # Inside parentheses after a word: if it looks like a genus/species epithet keep species lower
        cl = core.lower()
        if not is_start and not lead.endswith("(") and cl in _MINOR_WORDS:
            return lead + cl + trail
        return lead + core[:1].upper() + core[1:] + trail

    # Split on semicolons / whitespace carefully
    segments = s.split(";")
    out_segs = []
    for seg in segments:
        words = seg.strip().split()
        out_words = []
        after_open_paren = False
        paren_word_idx = 0
        for idx, w in enumerate(words):
            if "(" in w:
                after_open_paren = True
                paren_word_idx = 0
            # Keep second word of scientific binomial inside parentheses lowercase (e.g. "(A. apposita)")
            if after_open_paren and paren_word_idx > 0:
                prev = words[idx - 1].lstrip("(")
                if re.match(r"^[A-Za-z]\.$", prev):
                    out_words.append(w.lower())
                    if ")" in w:
                        after_open_paren = False
                    paren_word_idx += 1
                    continue
            out_words.append(cap_word(w, idx == 0))
            if ")" in w:
                after_open_paren = False
            elif after_open_paren:
                paren_word_idx += 1
        out_segs.append(" ".join(out_words))
    return "; ".join(out_segs)


def normalize_mapped_tags(val: str | None, mapping: dict[str, list[str]]) -> str:
    s = clean(val)
    if not s:
        return ""
    seen: list[str] = []
    seen_lower: set[str] = set()
    for part in s.split(","):
        raw = part.strip()
        if not raw or raw.startswith("#") or _STATUS_NOISE_RE.search(raw):
            continue
        key = raw.lower()
        targets = mapping.get(key)
        if not targets:
            # Fallback: split on "/" and Title Case
            targets = [title_case_common(p.strip()) for p in raw.split("/") if p.strip()]
        for t in targets:
            tl = t.lower()
            if tl and tl not in seen_lower:
                seen_lower.add(tl)
                seen.append(t)
    return ", ".join(seen)


def clean_tags(val: str | None) -> str:
    s = clean(val)
    if not s:
        return ""
    parts = [p.strip() for p in s.split(",") if p.strip() and not _STATUS_NOISE_RE.search(p.strip())]
    return ", ".join(parts)


def truncate(text: str, max_len: int = 280) -> str:
    t = re.sub(r"\s+", " ", (text or "").strip())
    t = re.sub(r"([.!?])n([A-Z])", r"\1 \2", t)
    if len(t) <= max_len:
        return t
    return t[: max_len - 1].rsplit(" ", 1)[0] + "…"


DATASET_SPECS = [
    ("fungi", "eflora_bc_fungi*.tsv"),
    ("algae", "eflora_bc_algae*.tsv"),
    ("bryophytes", "eflora_bc_liverworts_hornworts*.tsv"),
    ("slime_molds", "eflora_bc_slime_molds*.tsv"),
    ("fauna", "efauna_bc_all_species*.tsv"),
]


def parse_row(group: str, row: dict[str, str]) -> dict[str, str] | None:
    sci = clean(row.get("Scientific Name"))
    if not sci:
        return None
    common = title_case_common(row.get("Common Name"))
    family = clean(row.get("Family"))
    species_group = clean(row.get("Species Group"))
    origin = clean_status(row.get("Origin Status"))
    provincial = clean_status(row.get("Provincial Status"))
    bc_list = clean_status(row.get("BC List"))
    cosewic = clean_status(row.get("COSEWIC"))
    synonyms = clean(row.get("Synonyms and Alternate Names"))
    citation = clean(row.get("citation") or row.get("Citation"))
    edibility_tag = clean_status(row.get("Edibility / Toxicity Tag"))
    morphology_tags = normalize_mapped_tags(row.get("Morphology Trait Tags"), MORPHOLOGY_MAP)
    habitat_tags = normalize_mapped_tags(row.get("Habitat / Host Tags"), HABITAT_MAP)

    summary_raw = (
        clean(row.get("Summary"))
        or clean(row.get("Species Description"))
        or clean(row.get("Description"))
        or clean(row.get("Introduction"))
        or clean(row.get("Family Description"))
    )
    summary = truncate(summary_raw, 280)

    # Pack all non-empty group-specific fields into details_json
    skip_keys = {
        "Scientific Name",
        "Common Name",
        "Family",
        "Species Group",
        "Origin Status",
        "Provincial Status",
        "BC List",
        "COSEWIC",
        "Synonyms and Alternate Names",
        "citation",
        "Citation",
        "Edibility / Toxicity Tag",
        "Morphology Trait Tags",
        "Habitat / Host Tags",
        "Conservation Status Tag",
        "URL Slug",
    }
    details: dict[str, str] = {}
    for k, v in row.items():
        if not k or k in skip_keys:
            continue
        cv = clean(v)
        if cv:
            details[k] = cv

    return {
        "taxon_group": group,
        "scientific_name": sci,
        "common_name": common,
        "family": family,
        "species_group": species_group,
        "origin_status": origin,
        "provincial_status": provincial,
        "bc_list": bc_list,
        "cosewic": cosewic,
        "edibility_tag": edibility_tag,
        "morphology_tags": morphology_tags,
        "habitat_tags": habitat_tags,
        "summary": summary,
        "synonyms": synonyms,
        "citation": citation,
        "details_json": json.dumps(details, ensure_ascii=False, separators=(",", ":")),
    }


def abbreviate_sci(sci: str) -> str:
    parts = clean(sci).split()
    if len(parts) >= 2:
        return f"{parts[0][0].upper()}. {' '.join(parts[1:])}"
    return clean(sci)


def disambiguate_common_names(records: list[dict[str, str]]) -> None:
    """Append '(G. species)' to any duplicate common_name within the same taxon_group."""
    by_group_common: dict[tuple[str, str], list[dict[str, str]]] = {}
    for rec in records:
        c = rec.get("common_name", "").strip()
        if not c:
            continue
        key = (rec["taxon_group"], c.lower())
        by_group_common.setdefault(key, []).append(rec)

    for (_group, _clow), group_recs in by_group_common.items():
        if len(group_recs) <= 1:
            continue
        for rec in group_recs:
            abbrev = abbreviate_sci(rec["scientific_name"])
            if abbrev and f"({abbrev})" not in rec["common_name"]:
                rec["common_name"] = f"{rec['common_name']} ({abbrev})"


def load_all_rows(source_dir: str) -> list[dict[str, str]]:
    records: list[dict[str, str]] = []
    seen_slugs: dict[str, int] = {}

    for group, pattern in DATASET_SPECS:
        matches = sorted(glob.glob(os.path.join(source_dir, pattern)))
        if not matches:
            print(f"[WARN] No file matching {pattern} in {source_dir}", file=sys.stderr)
            continue
        path = matches[0]
        count = 0
        with open(path, encoding="utf-8", errors="replace", newline="") as f:
            reader = csv.DictReader(f, delimiter="\t")
            for row in reader:
                rec = parse_row(group, row)
                if not rec:
                    continue
                base_slug = f"{group}:{slugify(rec['scientific_name'])}"
                if base_slug in seen_slugs:
                    seen_slugs[base_slug] += 1
                    rec["slug"] = f"{base_slug}-{seen_slugs[base_slug]}"
                else:
                    seen_slugs[base_slug] = 1
                    rec["slug"] = base_slug
                records.append(rec)
                count += 1
        print(f"Loaded {count:,} rows for {group} from {os.path.basename(path)}")

    disambiguate_common_names(records)
    print(f"Total records parsed: {len(records):,}")
    return records


def build_insert_sql(rec: dict[str, str]) -> str:
    cols = (
        "slug, taxon_group, scientific_name, common_name, family, species_group, "
        "origin_status, provincial_status, bc_list, cosewic, edibility_tag, "
        "morphology_tags, habitat_tags, summary, synonyms, citation, details_json"
    )
    vals = ", ".join(
        sql_str(rec[c])
        for c in (
            "slug",
            "taxon_group",
            "scientific_name",
            "common_name",
            "family",
            "species_group",
            "origin_status",
            "provincial_status",
            "bc_list",
            "cosewic",
            "edibility_tag",
            "morphology_tags",
            "habitat_tags",
            "summary",
            "synonyms",
            "citation",
            "details_json",
        )
    )
    return f"INSERT OR REPLACE INTO bc_taxa ({cols}) VALUES ({vals});"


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
    ap.add_argument("--source-dir", default="/home/willismdr/taxa flora")
    ap.add_argument("--remote", action="store_true", help="Execute against remote D1")
    ap.add_argument("--max-bytes", type=int, default=380_000, help="Max SQL bytes per chunk")
    ap.add_argument("--max-rows", type=int, default=400, help="Max rows per chunk")
    ap.add_argument("--start-chunk", type=int, default=1, help="1-based chunk index to resume from")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    cwd = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    records = load_all_rows(args.source_dir)

    chunks: list[list[str]] = []
    cur: list[str] = []
    cur_bytes = 0
    for rec in records:
        stmt = build_insert_sql(rec)
        b = len(stmt.encode("utf-8")) + 1
        if cur and (len(cur) >= args.max_rows or cur_bytes + b > args.max_bytes):
            chunks.append(cur)
            cur = []
            cur_bytes = 0
        cur.append(stmt)
        cur_bytes += b
    if cur:
        chunks.append(cur)

    print(f"Prepared {len(chunks)} SQL chunks.")
    if args.dry_run:
        return

    with tempfile.TemporaryDirectory(prefix="bc_taxa_sql_") as tmpdir:
        for idx, stmts in enumerate(chunks, start=1):
            if idx < args.start_chunk:
                continue
            chunk_path = os.path.join(tmpdir, f"chunk_{idx:04d}.sql")
            with open(chunk_path, "w", encoding="utf-8") as f:
                f.write("\n".join(stmts) + "\n")
            print(f"[{idx}/{len(chunks)}] Executing {len(stmts)} rows...", flush=True)
            run_wrangler_sql(chunk_path, args.remote, cwd)

        fts_path = os.path.join(tmpdir, "rebuild_fts.sql")
        with open(fts_path, "w", encoding="utf-8") as f:
            f.write("INSERT INTO bc_taxa_fts(bc_taxa_fts) VALUES('rebuild');\n")
        print("Rebuilding bc_taxa_fts full-text index...", flush=True)
        run_wrangler_sql(fts_path, args.remote, cwd)

    print("Import complete!")


if __name__ == "__main__":
    main()
