#!/usr/bin/env python3
"""
Clean up semicolon-packed BC fauna common names, preserve alternate names in
bc_taxa.synonyms, clean garbled E-Fauna summaries, split documented BC
subspecies into separate bc_taxa rows, and rebuild bc_taxa_fts.
"""

import argparse
import csv
import glob
import json
import os
import re
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_taxa_d1 import clean, slugify, sql_str, title_case_common  # noqa: E402

# Curated primary common names for iconic BC fauna with semicolon-packed E-Fauna titles
PRIMARY_NAME_OVERRIDES: dict[str, str] = {
    "Alces alces": "Moose",
    "Rattus rattus": "Black Rat",
    "Taxidea taxus": "American Badger",
    "Bison bison": "American Bison",
    "Ursus americanus": "American Black Bear",
    "Canis latrans": "Coyote",
    "Puma concolor": "Cougar",
    "Gulo gulo": "Wolverine",
    "Castor canadensis": "American Beaver",
    "Cervus canadensis": "Elk",
    "Odocoileus hemionus": "Mule Deer",
    "Odocoileus virginianus": "White-tailed Deer",
    "Rangifer tarandus": "Caribou",
    "Ovis canadensis": "Bighorn Sheep",
    "Ovis dalli": "Thinhorn Sheep",
    "Ursus arctos": "Grizzly Bear",
    "Canis lupus": "Grey Wolf",
    "Vulpes vulpes": "Red Fox",
    "Lynx canadensis": "Canada Lynx",
    "Lynx rufus": "Bobcat",
    "Lontra canadensis": "North American River Otter",
    "Enhydra lutris": "Sea Otter",
    "Procyon lotor": "Raccoon",
    "Mephitis mephitis": "Striped Skunk",
    "Rattus norvegicus": "Brown Rat",
    "Mus musculus": "House Mouse",
    "Sciurus carolinensis": "Eastern Grey Squirrel",
    "Tamiasciurus hudsonicus": "American Red Squirrel",
    "Orcinus orca": "Orca",
    "Megaptera novaeangliae": "Humpback Whale",
    "Eschrichtius robustus": "Grey Whale",
    "Phoca vitulina": "Harbour Seal",
    "Eumetopias jubatus": "Steller Sea Lion",
    "Zalophus californianus": "California Sea Lion",
}

# Curated common names & synonyms for documented BC subspecies
SUBSPECIES_META: dict[str, tuple[str, str]] = {
    "Alces alces andersoni": ("Northwestern Moose", "Western Moose"),
    "Alces alces gigas": ("Alaskan Moose", "Alaska-Yukon Moose"),
    "Alces alces shirasi": ("Shiras' Moose", "Yellowstone Moose"),
    "Bison bison athabascae": ("Wood Bison", "Mountain Bison; Wood Buffalo"),
    "Bison bison bison": ("Plains Bison", "Plains Buffalo"),
    "Odocoileus hemionus columbianus": ("Columbian Black-tailed Deer", "Coast Deer; Black-tailed Deer"),
    "Odocoileus hemionus hemionus": ("Rocky Mountain Mule Deer", "Mule Deer"),
    "Ovis dalli dalli": ("Dall's Sheep", "Dall Sheep"),
    "Ovis dalli stonei": ("Stone's Sheep", "Stone Sheep"),
    "Rangifer tarandus caribou": ("Woodland Caribou", "Mountain Caribou; Boreal Caribou"),
    "Ursus americanus kermodei": ("Kermode Bear", "Spirit Bear"),
    "Ambystoma mavortium melanostictum": ("Blotched Tiger Salamander", "Western Tiger Salamander"),
    "Ensatina eschscholtzii oregonensis": ("Oregon Ensatina", ""),
    "Strix occidentalis caurina": ("Northern Spotted Owl", ""),
    "Strix occidentalis lucida": ("Mexican Spotted Owl", ""),
    "Thamnophis elegans vagrans": ("Wandering Garter Snake", "Western Terrestrial Garter Snake"),
    "Junco hyemalis caniceps": ("Gray-headed Junco", ""),
    "Larus argentatus vegae": ("Vega Gull", "East Siberian Herring Gull"),
    "Motacilla alba lugens": ("Black-backed Wagtail", ""),
    "Motacilla alba ocularis": ("Siberian White Wagtail", ""),
    "Motacilla alba leucopsis": ("Amur Wagtail", ""),
    "Motacilla tschutschensis simillima": ("Kamchatka Yellow Wagtail", ""),
    "Grus grus lilfordi": ("Eastern Common Crane", ""),
}

# Extra iconic BC subspecies mentioned in E-Fauna prose without a parenthesized trinomial
EXTRA_SUBSPECIES: list[tuple[str, str, str, str]] = [
    ("Ursus americanus", "Ursus americanus kermodei", "Kermode Bear", "Spirit Bear"),
    ("Alces alces", "Alces alces shirasi", "Shiras' Moose", "Yellowstone Moose"),
]


def pick_primary_and_alts(sci: str, raw_common: str) -> tuple[str, list[str]]:
    """Split a semicolon-packed common name into (primary_name, alt_names)."""
    raw = clean(raw_common)
    if not raw:
        return "", []

    parts = [clean(p) for p in raw.split(";") if clean(p)]
    cleaned_parts: list[str] = []
    notes_alts: list[str] = []

    for p in parts:
        # Handle notes like "includes the Spirit Bear and the Kermode Bear"
        if re.match(r"^includes\b", p, re.IGNORECASE):
            # Extract notable names mentioned after "includes"
            for m in re.findall(r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)\b", p):
                if m not in notes_alts:
                    notes_alts.append(m)
            continue
        cleaned_parts.append(title_case_common(p))

    if not cleaned_parts:
        return title_case_common(raw), notes_alts

    if sci in PRIMARY_NAME_OVERRIDES:
        primary = PRIMARY_NAME_OVERRIDES[sci]
        alts = [p for p in cleaned_parts if p.lower() != primary.lower()]
        for n in notes_alts:
            if n.lower() != primary.lower() and all(a.lower() != n.lower() for a in alts):
                alts.append(n)
        return primary, alts

    if len(cleaned_parts) == 1:
        return cleaned_parts[0], notes_alts

    # Heuristic: prefer the cleanest non-parenthetical name; if multiple, prefer first
    # unless a shorter well-known name exists without genus prefix
    non_paren = [p for p in cleaned_parts if "(" not in p]
    candidates = non_paren if non_paren else cleaned_parts
    primary = candidates[0]
    alts = [p for p in cleaned_parts if p.lower() != primary.lower()]
    for n in notes_alts:
        if n.lower() != primary.lower() and all(a.lower() != n.lower() for a in alts):
            alts.append(n)
    return primary, alts


def merge_synonyms(existing_syn: str, alt_names: list[str], primary: str) -> str:
    """Merge alternate common names into the synonyms string without duplicates."""
    seen: set[str] = {primary.lower()} if primary else set()
    out: list[str] = []

    for item in alt_names:
        k = item.strip().lower()
        if k and k not in seen:
            seen.add(k)
            out.append(item.strip())

    if existing_syn:
        for seg in re.split(r"[;]", existing_syn):
            s = clean(seg)
            if s and s.lower() not in seen:
                seen.add(s.lower())
                out.append(s)

    return "; ".join(out)


def clean_summary_text(summary: str, raw_common: str, primary_common: str) -> str:
    """Strip E-Fauna scraping artifacts and fix grammar in card summaries."""
    s = clean(summary)
    if not s:
        return ""

    # Strip leading "and Subspecies Information" or "Subspecies Information"
    s = re.sub(r"^(?:and\s+)?Subspecies\s+Information\s*[:\-–—]?\s*", "", s, flags=re.IGNORECASE)

    # Replace raw semicolon-packed common name with clean primary common name
    if raw_common and primary_common and ";" in raw_common:
        s = s.replace(raw_common, primary_common)
        tc_raw = title_case_common(raw_common)
        if tc_raw != raw_common:
            s = s.replace(tc_raw, primary_common)

    # Fix E-Fauna auto-generated grammar quirks
    s = re.sub(r"\bis a exotic\b", "is an exotic", s, flags=re.IGNORECASE)
    s = re.sub(r"\bis a introduced\b", "is an introduced", s, flags=re.IGNORECASE)
    s = re.sub(r"\bis a (native |exotic |introduced )?mammals\b", r"is a \1mammal", s, flags=re.IGNORECASE)
    s = re.sub(r"\bis a (native |exotic |introduced )?birds\b", r"is a \1bird", s, flags=re.IGNORECASE)
    s = re.sub(r"\bis a (native |exotic |introduced )?reptiles\b", r"is a \1reptile", s, flags=re.IGNORECASE)
    s = re.sub(r"\bis a (native |exotic |introduced )?amphibians\b", r"is a \1amphibian", s, flags=re.IGNORECASE)
    s = re.sub(r"\bis a (native |exotic |introduced )?spiders\b", r"is a \1spider", s, flags=re.IGNORECASE)
    s = re.sub(r"\bis a (native |exotic |introduced )?gastropods\b", r"is a \1gastropod", s, flags=re.IGNORECASE)
    s = re.sub(r"\bis a (native |exotic |introduced )?bivalves\b", r"is a \1bivalve", s, flags=re.IGNORECASE)
    s = re.sub(r"\bis a (native |exotic |introduced )?echinoderms\b", r"is an \1echinoderm", s, flags=re.IGNORECASE)
    s = re.sub(r"\bis a (native |exotic |introduced )?amphipods\b", r"is an \1amphipod", s, flags=re.IGNORECASE)
    s = re.sub(r"\bis a (native |exotic |introduced )?fishes\b", r"is a \1fish", s, flags=re.IGNORECASE)
    s = re.sub(r"\s{2,}", " ", s).strip()

    if len(s) > 420:
        s = s[:417].rstrip() + "..."
    return s


def extract_subspecies_from_row(
    row: dict[str, str],
    existing_sci: set[str],
    parent_primary: str,
    parent_slug: str,
) -> list[dict[str, str]]:
    """Extract documented trinomial subspecies from a binomial fauna row."""
    sci = clean(row.get("Scientific Name"))
    parts = sci.split()
    if len(parts) != 2:
        return []

    g, sp = re.escape(parts[0]), re.escape(parts[1])
    desc = clean(row.get("Description"))
    dist = clean(row.get("Distribution / Range"))
    cons = clean(row.get("Conservation / Threats"))
    blob = f"{desc} {dist} {cons}"

    found_tri: dict[str, tuple[str, str]] = {}

    # 1. Structured "Subspecies: Common Name ( Genus species subsp )"
    for m in re.finditer(rf"Subspecies:\s*([^(\n]{{2,80}}?)\s*\(\s*({g}\s+{sp}\s+[a-z][a-z-]+)\s*\)", desc):
        cname = clean(m.group(1))
        tri = re.sub(r"\s+", " ", m.group(2).strip())
        if tri.lower() not in existing_sci:
            found_tri[tri] = (cname, "")

    # 2. Any parenthesized trinomial "( Genus species subsp )"
    for m in re.finditer(rf"\(\s*({g}\s+{sp}\s+[a-z][a-z-]+)\s*\)", blob):
        tri = re.sub(r"\s+", " ", m.group(1).strip())
        if tri.lower() not in existing_sci and tri not in found_tri:
            found_tri[tri] = ("", "")

    # 3. Extra curated iconic BC subspecies
    for p_sci, tri, cname, syn in EXTRA_SUBSPECIES:
        if p_sci == sci and tri.lower() not in existing_sci:
            found_tri[tri] = (cname, syn)

    results: list[dict[str, str]] = []
    for tri, (parsed_cname, parsed_syn) in sorted(found_tri.items()):
        meta_cname, meta_syn = SUBSPECIES_META.get(tri, ("", ""))
        sub_ep = tri.split()[-1]
        cname = meta_cname or parsed_cname or f"{parent_primary} ({sub_ep})"
        syn = meta_syn or parsed_syn

        sp_group = clean(row.get("Species Group"))
        family = clean(row.get("Family"))
        origin = clean(row.get("Origin Status"))
        prov = clean(row.get("Provincial Status"))
        bc_list = clean(row.get("BC List"))
        cosewic = clean(row.get("COSEWIC"))
        citation = clean(row.get("citation"))

        # Build a clean summary for the subspecies
        sub_summary = f"{cname} ({tri}) is a recognized British Columbia subspecies of {parent_primary} ({sci})"
        if family:
            sub_summary += f" in the family {family}."
        else:
            sub_summary += "."

        details = {
            "is_subspecies": True,
            "parent_slug": parent_slug,
            "parent_scientific_name": sci,
            "parent_common_name": parent_primary,
        }
        if dist:
            details["Distribution / Range"] = dist[:1200]
        if cons:
            details["Conservation / Threats"] = cons[:1200]

        results.append({
            "slug": f"fauna:{slugify(tri)}",
            "taxon_group": "fauna",
            "scientific_name": tri,
            "common_name": cname,
            "family": family,
            "species_group": sp_group,
            "origin_status": origin,
            "provincial_status": prov,
            "bc_list": bc_list,
            "cosewic": cosewic,
            "summary": sub_summary,
            "synonyms": syn,
            "citation": citation,
            "details_json": json.dumps(details, ensure_ascii=False),
        })
    return results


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
    matches = sorted(glob.glob(os.path.join(args.source_dir, "efauna_bc_all_species*.tsv")))
    if not matches:
        raise FileNotFoundError(f"No efauna_bc_all_species*.tsv found in {args.source_dir}")

    with open(matches[0], encoding="utf-8", errors="replace", newline="") as f:
        rows = list(csv.DictReader(f, delimiter="\t"))

    existing_sci = {clean(r.get("Scientific Name")).lower() for r in rows if clean(r.get("Scientific Name"))}
    seen_slugs: dict[str, int] = {}
    update_stmts: list[str] = []
    insert_stmts: list[str] = []
    sample_updates: list[str] = []
    sample_inserts: list[str] = []
    cleaned_titles = 0
    cleaned_summaries = 0
    seen_new_slugs: set[str] = set()

    for row in rows:
        sci = clean(row.get("Scientific Name"))
        if not sci:
            continue
        base_slug = f"fauna:{slugify(sci)}"
        seen_slugs[base_slug] = seen_slugs.get(base_slug, 0) + 1
        slug = base_slug if seen_slugs[base_slug] == 1 else f"{base_slug}-{seen_slugs[base_slug]}"

        raw_common = clean(row.get("Common Name"))
        raw_syn = clean(row.get("Synonyms and Alternate Names"))
        raw_desc = clean(row.get("Description"))

        sets: list[str] = []
        primary_common = title_case_common(raw_common)

        if ";" in raw_common:
            primary_common, alts = pick_primary_and_alts(sci, raw_common)
            merged_syn = merge_synonyms(raw_syn, alts, primary_common)
            sets.append(f"common_name = {sql_str(primary_common)}")
            sets.append(f"synonyms = {sql_str(merged_syn)}")
            cleaned_titles += 1
            if sci in PRIMARY_NAME_OVERRIDES or len(sample_updates) < 12:
                sample_updates.append(f"  {sci}: '{raw_common}' -> '{primary_common}' | syn: '{merged_syn[:80]}'")

        # Clean summary if it has scraping artifacts, semicolon-packed names, or grammar quirks
        new_summary = clean_summary_text(raw_desc, raw_common, primary_common)
        orig_summary = raw_desc[:417].rstrip() + "..." if len(raw_desc) > 420 else raw_desc
        if new_summary and new_summary != orig_summary:
            sets.append(f"summary = {sql_str(new_summary)}")
            cleaned_summaries += 1

        if sets:
            update_stmts.append(f"UPDATE bc_taxa SET {', '.join(sets)} WHERE slug = {sql_str(slug)};")

        # Extract documented BC subspecies
        for sub in extract_subspecies_from_row(row, existing_sci, primary_common or sci, slug):
            if sub["slug"] in seen_new_slugs:
                continue
            seen_new_slugs.add(sub["slug"])
            insert_stmts.append(
                "INSERT OR IGNORE INTO bc_taxa ("
                "slug, taxon_group, scientific_name, common_name, family, species_group, "
                "origin_status, provincial_status, bc_list, cosewic, edibility_tag, "
                "morphology_tags, habitat_tags, summary, synonyms, citation, details_json"
                ") VALUES ("
                f"{sql_str(sub['slug'])}, {sql_str(sub['taxon_group'])}, {sql_str(sub['scientific_name'])}, "
                f"{sql_str(sub['common_name'])}, {sql_str(sub['family'])}, {sql_str(sub['species_group'])}, "
                f"{sql_str(sub['origin_status'])}, {sql_str(sub['provincial_status'])}, {sql_str(sub['bc_list'])}, "
                f"{sql_str(sub['cosewic'])}, '', '', '', {sql_str(sub['summary'])}, {sql_str(sub['synonyms'])}, "
                f"{sql_str(sub['citation'])}, {sql_str(sub['details_json'])}"
                ");"
            )
            sample_inserts.append(f"  + {sub['common_name']} ({sub['scientific_name']}) <- {sci}")

    print(f"Cleaned semicolon titles: {cleaned_titles}")
    print(f"Cleaned summaries:        {cleaned_summaries}")
    print(f"Total UPDATE statements:  {len(update_stmts)}")
    print(f"New subspecies INSERTs:   {len(insert_stmts)}")
    print("\nSample title cleanups:")
    for line in sample_updates[:15]:
        print(line)
    print("\nNew subspecies rows:")
    for line in sample_inserts:
        print(line)

    if args.dry_run:
        return

    all_stmts = update_stmts + insert_stmts + ["INSERT INTO bc_taxa_fts(bc_taxa_fts) VALUES('rebuild');"]
    batch_size = 400
    for i in range(0, len(all_stmts), batch_size):
        batch = all_stmts[i : i + batch_size]
        with tempfile.NamedTemporaryFile("w", suffix=".sql", delete=False, encoding="utf-8") as tf:
            tf.write("\n".join(batch) + "\n")
            tmp_path = tf.name
        try:
            print(f"Executing batch {i // batch_size + 1}/{(len(all_stmts) + batch_size - 1) // batch_size} ({len(batch)} statements)...")
            run_wrangler_sql(tmp_path, args.remote, cwd)
        finally:
            os.unlink(tmp_path)
    print("Done! D1 updated and bc_taxa_fts rebuilt.")


if __name__ == "__main__":
    main()
