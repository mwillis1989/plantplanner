#!/usr/bin/env python3
"""Safely normalize common_name, morphology_tags, and habitat_tags in Cloudflare D1 (bc_taxa)."""

import argparse
import csv
import glob
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_taxa_d1 import (  # noqa: E402
    DATASET_SPECS,
    HABITAT_MAP,
    MORPHOLOGY_MAP,
    clean,
    normalize_mapped_tags,
    slugify,
    sql_str,
    title_case_common,
)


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
    ap.add_argument("--remote", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    cwd = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    stmts: list[str] = []
    seen_slugs: dict[str, int] = {}

    for group, pattern in DATASET_SPECS:
        matches = sorted(glob.glob(os.path.join(args.source_dir, pattern)))
        if not matches:
            continue
        with open(matches[0], encoding="utf-8", errors="replace", newline="") as f:
            for row in csv.DictReader(f, delimiter="\t"):
                sci = clean(row.get("Scientific Name"))
                if not sci:
                    continue
                base_slug = f"{group}:{slugify(sci)}"
                seen_slugs[base_slug] = seen_slugs.get(base_slug, 0) + 1
                slug = base_slug if seen_slugs[base_slug] == 1 else f"{base_slug}-{seen_slugs[base_slug]}"

                sets: list[str] = []
                raw_common = clean(row.get("Common Name"))
                norm_common = title_case_common(raw_common)
                if raw_common and norm_common != raw_common:
                    sets.append(f"common_name = {sql_str(norm_common)}")

                raw_morph = clean(row.get("Morphology Trait Tags"))
                norm_morph = normalize_mapped_tags(raw_morph, MORPHOLOGY_MAP)
                if raw_morph and norm_morph != raw_morph:
                    sets.append(f"morphology_tags = {sql_str(norm_morph)}")

                raw_hab = clean(row.get("Habitat / Host Tags"))
                norm_hab = normalize_mapped_tags(raw_hab, HABITAT_MAP)
                if raw_hab and norm_hab != raw_hab:
                    sets.append(f"habitat_tags = {sql_str(norm_hab)}")

                if sets:
                    stmts.append(f"UPDATE bc_taxa SET {', '.join(sets)} WHERE slug = {sql_str(slug)};")

    print(f"Prepared {len(stmts):,} UPDATE statements.")
    if args.dry_run:
        for s in stmts[:10]:
            print(" ", s)
        return

    chunk_size = 500
    with tempfile.TemporaryDirectory(prefix="bc_taxa_norm_") as tmpdir:
        chunks = [stmts[i : i + chunk_size] for i in range(0, len(stmts), chunk_size)]
        for idx, chunk in enumerate(chunks, start=1):
            path = os.path.join(tmpdir, f"norm_{idx:03d}.sql")
            with open(path, "w", encoding="utf-8") as f:
                f.write("\n".join(chunk) + "\n")
            print(f"[{idx}/{len(chunks)}] Applying {len(chunk)} updates...", flush=True)
            run_wrangler_sql(path, args.remote, cwd)

        fts_path = os.path.join(tmpdir, "rebuild_fts.sql")
        with open(fts_path, "w", encoding="utf-8") as f:
            f.write("INSERT INTO bc_taxa_fts(bc_taxa_fts) VALUES('rebuild');\n")
        print("Rebuilding bc_taxa_fts...", flush=True)
        run_wrangler_sql(fts_path, args.remote, cwd)

    print("Normalization complete!")


if __name__ == "__main__":
    main()
