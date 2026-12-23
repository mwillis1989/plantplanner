#!/usr/bin/env node
/**
 * enrich-fungi-tags.mjs
 *
 * Non-destructively cleans E-Flora BC / MatchMaker fungi prose artifacts
 * (`Section ...`, `[See ... Table]`, `Not available`, literal `n` newlines)
 * and extracts structured morphology, ecology, seasonality, growth habit,
 * chemical reaction, and toxicity sub-tags into `bc_taxa`.
 *
 * Usage:
 *   node scripts/enrich-fungi-tags.mjs <fungi_dump.json> [--out-dir <dir>] [--dry-run]
 */

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const dumpPath = args.find((a) => !a.startsWith('--'));
const outDirIdx = args.indexOf('--out-dir');
const outDir = outDirIdx !== -1 ? args[outDirIdx + 1] : null;
const dryRun = args.includes('--dry-run');

if (!dumpPath || !fs.existsSync(dumpPath)) {
  console.error('Usage: node scripts/enrich-fungi-tags.mjs <fungi_dump.json> [--out-dir <dir>] [--dry-run]');
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(dumpPath, 'utf8'));
const rows = Array.isArray(raw) && raw[0]?.results ? raw[0].results : raw;
console.log(`Loaded ${rows.length} fungi rows from ${dumpPath}`);

// --- Normalization helpers ---
function uniqSorted(arr) {
  const seen = new Map();
  for (const item of arr) {
    const clean = String(item || '').trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) seen.set(key, clean);
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

function splitTags(str) {
  return String(str || '')
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function dedupeNearHabitat(tags) {
  const sorted = uniqSorted(tags);
  const lower = new Set(sorted.map((s) => s.toLowerCase()));
  return sorted.filter((item) => {
    const l = item.toLowerCase();
    if (l === 'lawn' && lower.has('lawn / turf')) return false;
    if (l === 'dung' && lower.has('dung / coprophilous')) return false;
    if (l === 'forest' && (lower.has('conifer') || lower.has('hardwood') || lower.has('woodland / forest'))) return false;
    return true;
  });
}

function cleanProse(text) {
  let s = String(text || '');
  // Fix literal ."nCapital or .nCapital newline glitches
  s = s.replace(/([.!?]["'”’]?)\s*n([A-Z])/g, '$1 $2');
  // Strip [See ... Table] or [See ...] legacy MatchMaker cross-refs
  s = s.replace(/\[See\s+[^\]]+\]\s*/gi, '');
  // Strip leading "Not available" placeholder
  s = s.replace(/^\s*Not\s+available\.?\s*/i, '');
  // Extract & strip leading "Section <Name>." (mycological infrageneric rank)
  let section = '';
  const secMatch = s.match(/^\s*Section\s+([A-Z][A-Za-z-]+(?:\s+[A-Za-z-]+)?)\s*[.:;–—-]?\s*/);
  if (secMatch) {
    section = secMatch[1].trim();
    s = s.slice(secMatch[0].length);
  }
  s = s.replace(/\s{2,}/g, ' ').trim();
  return { cleaned: s, section };
}

function matchRules(text, rules) {
  if (!text) return [];
  const out = [];
  for (const [label, re] of rules) {
    if (re.test(text)) out.push(label);
  }
  return out;
}

// --- Extraction Rule Tables ---
const FRUITING_FORM_RULES = [
  ['Bolete / Pored', /\b(bolete|tubes?\s+and\s+pores|spongy\s+pore|pore\s+surface)\b/i],
  ['Polypore / Bracket', /\b(polypore|bracket|conk|shelf[- ]like|hoof[- ]shaped)\b/i],
  ['Coral / Club', /\b(coral[- ]like|club[- ]shaped|clavarioid|branched\s+fruiting|antler[- ]?like)\b/i],
  ['Cup / Disc', /\b(cup[- ]shaped|saucer[- ]shaped|disc[- ]shaped|apotheci|discomycete)\b/i],
  ['Puffball / Earthstar', /\b(puffball|earthstar|gleba|peridium|spore\s+sac)\b/i],
  ['Jelly Fungus', /\b(jelly\s+fungus|gelatinous\s+(fruiting|body|cap|flesh)|tremelloid|wobbly)\b/i],
  ['Tooth / Spine', /\b(teeth|spines?\s+on\s+underside|hydnoid|icicle[- ]like)\b/i],
  ['Truffle / False Truffle', /\b(truffle|hypogeous|underground\s+fruiting)\b/i],
  ['Crust / Resupinate', /\b(crust[- ]like|resupinate|effused|corticioid)\b/i],
  ['Morel / Saddle', /\b(morel|honeycomb\s+cap|elfin\s+saddle|brain[- ]like\s+cap|helvella)\b/i],
  ['Flask / Stroma', /\b(peritheci|stroma|stromata|pyrenomycete|xylaria|carbonaceous|conidia)\b/i],
  ['Bird\'s Nest', /\b(bird'?s[- ]nest|peridioles)\b/i],
  ['Chanterelle / Ridged', /\b(chanterelle|false\s+gills|blunt\s+ridges|forked\s+folds)\b/i],
];

const CAP_RULES = [
  ['Convex', /\bconvex\b/i],
  ['Flat / Plane', /\b(becoming\s+flat|plane|flattened)\b/i],
  ['Conic', /\bconic(al)?\b/i],
  ['Bell-Shaped', /\b(bell[- ]shaped|campanulate)\b/i],
  ['Umbonate', /\b(umbonate|umbo|central\s+knob)\b/i],
  ['Funnel / Depressed', /\b(funnel[- ]shaped|infundibuliform|depressed\s+center|umbilicate)\b/i],
  ['Fan / Shell-Shaped', /\b(fan[- ]shaped|shell[- ]shaped|kidney[- ]shaped|flabelliform|conchate|petaloid)\b/i],
  ['Viscid / Slimy', /\b(viscid|slimy|glutinous|sticky|gelatinous)\b/i],
  ['Dry Cap', /\bdry\b/i],
  ['Scaly / Fibrillose', /\b(scaly|scales|fibrillose|fibrils|squamulose|shaggy)\b/i],
  ['Velvety / Tomentose', /\b(velvety|tomentose|felty|woolly|hairy|villose|pubescent)\b/i],
  ['Smooth / Bald', /\b(smooth|glabrous|bald)\b/i],
  ['Hygrophanous', /\bhygrophanous\b/i],
  ['Striate Margin', /\b(striate|translucent[- ]striate|grooved\s+margin|plicate)\b/i],
  ['Inrolled Margin', /\b(inrolled|incurved\s+margin)\b/i],
];

const HYMENIUM_RULES = [
  ['Free Gills', /\bfree\b/i],
  ['Adnate / Attached', /\b(adnate|broadly\s+attached)\b/i],
  ['Adnexed / Notched', /\b(adnexed|notched|sinuate|emarginate)\b/i],
  ['Decurrent', /\bdecurrent\b/i],
  ['Close / Crowded', /\b(close|crowded)\b/i],
  ['Distant / Subdistant', /\b(distant|subdistant|well[- ]spaced)\b/i],
  ['Forked / Anastomosing', /\b(forked|anastomosing|interveined)\b/i],
];

const STEM_VEIL_RULES = [
  ['Ring / Annulus', /\b(ring|annulus|annular\s+zone)\b/i],
  ['Volva / Cup Base', /\b(volva|cup[- ]like\s+base|saccate)\b/i],
  ['Cortina / Cobweb Veil', /\b(cortina|cobwebby\s+veil)\b/i],
  ['Bulbous Base', /\b(bulbous|swollen\s+base|abrupt\s+bulb)\b/i],
  ['Equal Stem', /\bequal\b/i],
  ['Tapered Stem', /\btaper(ed|ing)\b/i],
  ['Lateral / Eccentric', /\b(lateral|eccentric|off[- ]center|pseudostem)\b/i],
  ['Stemless / Sessile', /\b(stemless|sessile|absent|lacking\s+stem)\b/i],
  ['Hollow Stem', /\bhollow\b/i],
  ['Hairy / Scaly Stem', /\b(hairy|shaggy|scaly|fibrillose|scabers|reticulate)\b/i],
  ['Rooting / Pseudorhiza', /\b(rooting|pseudorhiza|taproot)\b/i],
];

const FLESH_BRUISING_RULES = [
  ['Bruises Yellow', /\b(bruis\w*|stain\w*|turn\w*)\s+(?:\w+\s+){0,3}(yellow|yellowish|chrome)\b/i],
  ['Bruises Blue', /\b(bruis\w*|stain\w*|turn\w*)\s+(?:\w+\s+){0,3}(blue|bluish|indigo)\b/i],
  ['Bruises Red / Pink', /\b(bruis\w*|stain\w*|turn\w*)\s+(?:\w+\s+){0,3}(red|reddish|pink|pinkish|vinaceous)\b/i],
  ['Bruises Brown / Black', /\b(bruis\w*|stain\w*|turn\w*)\s+(?:\w+\s+){0,3}(brown|brownish|black|blackish|grayish)\b/i],
  ['Exudes Latex / Milk', /\b(latex|milky\s+juice|exudes?\s+milk)\b/i],
  ['Tough / Woody Flesh', /\b(tough|woody|corky|leathery|fibrous)\b/i],
  ['Fragile / Brittle Flesh', /\b(fragile|brittle|chalky)\b/i],
  ['Gelatinous Flesh', /\bgelatinous\b/i],
];

const CHEMICAL_RULES = [
  ['KOH Yellow', /\bKOH\b[^.;]{0,40}\byellow/i],
  ['KOH Red / Purple', /\bKOH\b[^.;]{0,40}\b(red|pink|purple|violet|magenta)/i],
  ['KOH Dark / Black', /\bKOH\b[^.;]{0,40}\b(black|dark\s+brown|olive)/i],
  ['FeSO4 Green / Gray', /\b(FeSO4|iron\s+salts)\b[^.;]{0,40}\b(green|gray|olive|pink)/i],
  ['Amyloid Spores', /\bamyloid\b/i],
  ['Inamyloid Spores', /\b(inamyloid|non[- ]?amyloid)\b/i],
  ['Dextrinoid Spores', /\bdextrinoid\b/i],
];

const ODOR_TASTE_RULES = [
  ['Anise / Almond Odor', /\b(anise|almond|marzipan|sweet\s+odor)\b/i],
  ['Phenol / Chemical Odor', /\b(phenol|phenolic|chemical|inky|creosote|iodine|coal\s+tar)\b/i],
  ['Farinaceous / Mealy', /\b(farinaceous|mealy|cucumber|watermelon\s+rind)\b/i],
  ['Fruity / Apricot Odor', /\b(fruity|apricot|fragrant|floral|cinnamon)\b/i],
  ['Garlic / Onion Odor', /\b(garlic|onion)\b/i],
  ['Fishy / Shellfish Odor', /\b(fishy|shellfish|crab|shrimp)\b/i],
  ['Foul / Rotting Odor', /\b(foul|fetid|rotting|carrion|unpleasant|disagreeable|spermatic)\b/i],
  ['Radish / Earthy Odor', /\b(radish|raphanoid|earthy|musty)\b/i],
  ['Acrid / Peppery Taste', /\b(acrid|peppery|hot|burning|pungent)\b/i],
  ['Bitter Taste', /\bbitter\b/i],
  ['Mild Taste', /\b(mild|sweet|pleasant|nutty)\b/i],
];

const SPORE_PRINT_RULES = [
  ['White Spore Print', /\bwhite\b/i],
  ['Cream / Buff Spore Print', /\b(cream|buff|pale\s+yellowish|ivory)\b/i],
  ['Yellow / Ochre Spore Print', /\b(yellow|ochre|ochraceous)\b/i],
  ['Pink / Salmon Spore Print', /\b(pink|pinkish|salmon|flesh[- ]colored)\b/i],
  ['Rust / Cinnamon Spore Print', /\b(rust|rusty|cinnamon|ferruginous|orange[- ]brown)\b/i],
  ['Brown Spore Print', /\b(brown|tobacco|cigar|clay|umber|olive[- ]brown)\b/i],
  ['Dark Brown / Chocolate Spore Print', /\b(dark\s+brown|chocolate|deep\s+brown|blackish[- ]brown)\b/i],
  ['Purple-Brown Spore Print', /\b(purple[- ]brown|purplish[- ]brown|violaceous[- ]brown)\b/i],
  ['Black Spore Print', /\bblack\b/i],
  ['Greenish Spore Print', /\bgreen(ish)?\b/i],
];

const SEASON_RULES = [
  ['Spring', /\b(spring|april|may|march)\b/i],
  ['Summer', /\b(summer|june|july|august)\b/i],
  ['Fall', /\b(fall|autumn|september|october|november)\b/i],
  ['Winter', /\b(winter|december|january|february)\b/i],
  ['Year-Round', /\b(all\s+year|year[- ]round|throughout\s+the\s+year)\b/i],
];

const GROWTH_HABIT_RULES = [
  ['Solitary', /\bsolitary\b/i],
  ['Scattered', /\bscattered\b/i],
  ['Gregarious', /\bgregarious\b/i],
  ['Clustered / Cespitose', /\b(clustered|clusters|cespitose|caespitose|tufted|bunched)\b/i],
  ['Fairy Rings', /\b(fairy\s+ring|arcs?\s+or\s+rings)\b/i],
];

const ECOLOGY_SUBSTRATE_RULES = [
  ['Saprobic', /\b(saprob|saprophyt|decaying|rotting|decompos)\b/i],
  ['Mycorrhizal', /\b(mycorrhizal|ectomycorrhizal)\b/i],
  ['Parasitic / Fungicolous', /\b(parasit|fungicolous|growing\s+on\s+other\s+mushrooms|host\b)/i],
  ['Dung / Coprophilous', /\b(dung|manure|coprophilous|excrement)\b/i],
  ['Conifer', /\b(conifer|pine|spruce|fir|hemlock|cedar|douglas[- ]fir|larch)\b/i],
  ['Hardwood', /\b(hardwood|deciduous|oak|alder|birch|maple|cottonwood|poplar|aspen|willow|beech)\b/i],
  ['Rotting Logs / Stumps', /\b(logs?|stumps?|fallen\s+(branches|trees|wood)|dead\s+wood|buried\s+sticks)\b/i],
  ['Bark', /\bbark\b/i],
  ['Litter', /\b(litter|duff|needles|fallen\s+leaves|debris)\b/i],
  ['Soil', /\b(soil|humus|ground|earth)\b/i],
  ['Moss / Sphagnum', /\b(moss|mossy|sphagnum|bog)\b/i],
  ['Lawn / Turf', /\b(lawn|turf|parks|gardens?)\b/i],
  ['Grassland', /\b(grassland|meadow|pasture|fields?|grassy)\b/i],
  ['Compost / Woodchips', /\b(compost|wood\s*chips?|mulch|sawdust)\b/i],
  ['Burned Ground / Post-Fire', /\b(burn(ed|t)\s+ground|charred|fireplace|post[- ]fire|campfire)\b/i],
  ['Woodland / Forest', /\b(woodland|woods|forest)\b/i],
];

const TOXICITY_RULES = [
  ['Choice Edible', /\b(choice|excellent|delicious)\b/i],
  ['Gastrointestinal Irritant', /\b(gastrointestinal|gi\s+irritant|stomach\s+upset|nausea|vomiting)\b/i],
  ['Deadly', /\b(deadly|fatal|lethal|amatoxin|amatoxins)\b/i],
  ['Psychoactive', /\b(psychoactive|hallucinogen|psilocybin|muscimol)\b/i],
  ['Cultivated', /\b(cultivated|commercially\s+grown|supermarket)\b/i],
];

// --- Process all rows ---
const stats = {
  total: rows.length,
  sectionsExtracted: 0,
  seeTableStripped: 0,
  notAvailStripped: 0,
  speciesComplexes: 0,
  avgMorphBefore: 0,
  avgMorphAfter: 0,
  avgHabBefore: 0,
  avgHabAfter: 0,
};

const updates = [];

for (const row of rows) {
  let details = {};
  try {
    details = row.details_json ? JSON.parse(row.details_json) : {};
  } catch {
    details = {};
  }

  const rawSummary = String(row.summary || '');
  const rawDetailSummary = String(details.Summary || '');

  if (/\[See\s+[^\]]+\]/i.test(rawSummary) || /\[See\s+[^\]]+\]/i.test(rawDetailSummary)) {
    stats.seeTableStripped++;
  }
  if (/^\s*Not\s+available/i.test(rawSummary) || /^\s*Not\s+available/i.test(rawDetailSummary)) {
    stats.notAvailStripped++;
  }

  const cSum = cleanProse(rawSummary);
  const cDet = cleanProse(rawDetailSummary);
  const taxSection = cSum.section || cDet.section || details['Taxonomic Section'] || '';
  if (taxSection) {
    details['Taxonomic Section'] = taxSection;
    stats.sectionsExtracted++;
  }

  const isComplex = /\s+(?:group|complex)$/i.test(String(row.scientific_name || '').trim());
  if (isComplex) {
    details['Taxonomic Rank'] = 'Species Complex';
    stats.speciesComplexes++;
  }

  if (cDet.cleaned) details.Summary = cDet.cleaned;
  const newSummary = cSum.cleaned || cDet.cleaned || rawSummary;

  const capText = [details.Cap, cDet.cleaned].filter(Boolean).join(' ');
  const hymText = [details.Gills, details.Pores, details.Teeth, details['Pores / Tubes'], cDet.cleaned].filter(Boolean).join(' ');
  const stemText = [details.Stem, cDet.cleaned].filter(Boolean).join(' ');
  const fleshText = [details.Flesh, cDet.cleaned].filter(Boolean).join(' ');
  const chemText = [details.Flesh, details.Cap, details.Microscopic, cDet.cleaned].filter(Boolean).join(' ');
  const odorText = [details.Odor, details.Taste, cDet.cleaned].filter(Boolean).join(' ');
  const sporeText = [details['Spore Deposit'], cDet.cleaned].filter(Boolean).join(' ');
  const habText = [details['Habitat / Range'], cDet.cleaned].filter(Boolean).join(' ');
  const edibText = [details.Edibility, row.edibility_tag, cDet.cleaned].filter(Boolean).join(' ');
  const allText = [cDet.cleaned, details.Cap, details.Gills, details.Pores, details.Stem, details.Flesh].filter(Boolean).join(' ');

  const fruitingForm = matchRules(allText, FRUITING_FORM_RULES);
  if (!fruitingForm.length && details.Gills && !/^(none|absent|n\/a)$/i.test(String(details.Gills).trim())) {
    fruitingForm.push('Gilled Mushroom');
  }
  const capTags = matchRules(capText, CAP_RULES);
  const hymTags = matchRules(hymText, HYMENIUM_RULES);
  const stemTags = matchRules(stemText, STEM_VEIL_RULES);
  const fleshTags = matchRules(fleshText, FLESH_BRUISING_RULES);
  const chemTags = matchRules(chemText, CHEMICAL_RULES);
  const odorTags = matchRules(odorText, ODOR_TASTE_RULES);
  const sporeTags = matchRules(sporeText, SPORE_PRINT_RULES);
  const seasonTags = matchRules(habText, SEASON_RULES);
  const habitTags = matchRules(habText, GROWTH_HABIT_RULES);
  const ecoTags = matchRules(habText, ECOLOGY_SUBSTRATE_RULES);
  const toxTags = matchRules(edibText, TOXICITY_RULES);

  const traitGroups = {};
  if (fruitingForm.length) traitGroups['Fruiting Form'] = uniqSorted(fruitingForm);
  if (capTags.length) traitGroups['Cap'] = uniqSorted(capTags);
  if (hymTags.length) traitGroups['Gills & Underside'] = uniqSorted(hymTags);
  if (stemTags.length) traitGroups['Stem & Veil'] = uniqSorted(stemTags);
  if (fleshTags.length) traitGroups['Flesh & Bruising'] = uniqSorted(fleshTags);
  if (chemTags.length) traitGroups['Chemical Reactions'] = uniqSorted(chemTags);
  if (odorTags.length) traitGroups['Odor & Taste'] = uniqSorted(odorTags);
  if (sporeTags.length) traitGroups['Spore Print'] = uniqSorted(sporeTags);
  if (seasonTags.length) traitGroups['Fruiting Season'] = uniqSorted(seasonTags);
  if (habitTags.length) traitGroups['Growth Habit'] = uniqSorted(habitTags);
  if (toxTags.length) traitGroups['Edibility Notes'] = uniqSorted(toxTags);

  details['Trait Groups'] = traitGroups;

  const existingMorph = splitTags(row.morphology_tags);
  const existingHab = splitTags(row.habitat_tags);
  stats.avgMorphBefore += existingMorph.length;
  stats.avgHabBefore += existingHab.length;

  const mergedMorph = uniqSorted([
    ...existingMorph,
    ...fruitingForm,
    ...capTags,
    ...hymTags,
    ...stemTags,
    ...fleshTags,
    ...chemTags,
    ...odorTags,
    ...sporeTags,
  ]);

  const mergedHab = dedupeNearHabitat([
    ...existingHab,
    ...ecoTags,
    ...seasonTags,
    ...habitTags,
  ]);

  stats.avgMorphAfter += mergedMorph.length;
  stats.avgHabAfter += mergedHab.length;

  updates.push({
    id: row.id,
    summary: newSummary,
    morphology_tags: mergedMorph.join(', '),
    habitat_tags: mergedHab.join(', '),
    details_json: JSON.stringify(details),
  });
}

stats.avgMorphBefore = +(stats.avgMorphBefore / rows.length).toFixed(1);
stats.avgMorphAfter = +(stats.avgMorphAfter / rows.length).toFixed(1);
stats.avgHabBefore = +(stats.avgHabBefore / rows.length).toFixed(1);
stats.avgHabAfter = +(stats.avgHabAfter / rows.length).toFixed(1);

console.log('Enrichment Summary:', JSON.stringify(stats, null, 2));

if (dryRun || !outDir) {
  console.log('Dry-run complete (no SQL files written).');
  process.exit(0);
}

fs.mkdirSync(outDir, { recursive: true });
const BATCH_SIZE = 250;
const escSql = (s) => "'" + String(s ?? '').replace(/'/g, "''") + "'";
let batchNum = 0;

for (let i = 0; i < updates.length; i += BATCH_SIZE) {
  batchNum++;
  const slice = updates.slice(i, i + BATCH_SIZE);
  const sql = slice
    .map(
      (u) =>
        `UPDATE bc_taxa SET summary = ${escSql(u.summary)}, morphology_tags = ${escSql(u.morphology_tags)}, habitat_tags = ${escSql(u.habitat_tags)}, details_json = ${escSql(u.details_json)} WHERE id = ${Number(u.id)};`,
    )
    .join('\n');
  const filePath = path.join(outDir, `fungi_batch_${String(batchNum).padStart(2, '0')}.sql`);
  fs.writeFileSync(filePath, sql, 'utf8');
}

console.log(`Wrote ${batchNum} SQL batch files to ${outDir}`);
