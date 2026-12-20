import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const dataDir = path.join(rootDir, "data");

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(dataDir, relPath), "utf8"));
}

const master = readJson("plants_master.json");
const masterCols = master.columns || [];
const masterRows = master.rows || [];
const originIdx = masterCols.findIndex((c) => /^Origin_BC$/i.test(c));

let bcNativeCount = 0;
let bcIntroducedCount = 0;
for (const row of masterRows) {
  const origin = originIdx >= 0 ? String(row[originIdx] || "").trim().toLowerCase() : "";
  if (origin === "native") bcNativeCount++;
  else if (origin === "introduced") bcIntroducedCount++;
}

const extraManifest = readJson("extra/manifest.json");
const extraTotal = Number(extraManifest.total || 0);
const extraSpeciesCount = Number(extraManifest.speciesCount || 0);
const extraVariantCount = Number(extraManifest.variantCount || 0);

const gardenCrops = readJson("garden_crops.json");
const gardenCropsCount = Array.isArray(gardenCrops)
  ? gardenCrops.length
  : (gardenCrops.rows || []).length;

const simCrops = readJson("bed_simulator_crops.json");
const simulatorBaseCropsCount = Array.isArray(simCrops)
  ? simCrops.length
  : (simCrops.crops || []).length;

const bcFloraTotal = masterRows.length;

// Build compact unified search index (all ~20,000+ plants) for /api/plants/search
// Tuple: [common, latin, family, type, light, spreadCm, heightCm, src, originBC, cdcStatus, moisture, bloom, zone, features, soil, maint]
const searchRows = [];
const rowByNormLatin = new Map();
const seenFallbackKey = new Set();

function normLatinKey(latin) {
  return String(latin || "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/[’'`]/g, "'")
    .replace(/\bsubsp\./g, "ssp.")
    .replace(/\s+/g, " ")
    .trim();
}

function pushSearchRow(common, latin, family, type, light, spreadCm, heightCm, src, originBC = "", cdcStatus = "", moisture = "", bloom = "", zone = "", features = "", soil = "", maint = "", drought = "", flowerColor = "", lifecycle = "", growthRate = "", salinity = "", drainage = "", deer = "", propagation = "", site = "", ph = "") {
  const c = String(common || "").trim().replace(/`/g, "'");
  const l = String(latin || "").trim();
  if (!c && !l) return;

  const incoming = [
    c,
    l,
    String(family || "").trim(),
    String(type || "").trim(),
    String(light || "").trim(),
    Number(spreadCm) > 0 ? Math.round(Number(spreadCm)) : 0,
    Number(heightCm) > 0 ? Math.round(Number(heightCm)) : 0,
    src,
    String(originBC || "").trim(),
    String(cdcStatus || "").trim(),
    String(moisture || "").trim(),
    String(bloom || "").trim(),
    String(zone || "").trim(),
    String(features || "").trim(),
    String(soil || "").trim(),
    String(maint || "").trim(),
    String(drought || "").trim(),
    String(flowerColor || "").trim(),
    String(lifecycle || "").trim(),
    String(growthRate || "").trim(),
    String(salinity || "").trim(),
    String(drainage || "").trim(),
    String(deer || "").trim(),
    String(propagation || "").trim(),
    String(site || "").trim(),
    String(ph || "").trim(),
  ];

  const latKey = normLatinKey(l);
  if (latKey) {
    const existing = rowByNormLatin.get(latKey);
    if (existing) {
      // Enrich blank metadata cells on canonical row from duplicate without adding a second card
      for (let i = 0; i < incoming.length; i++) {
        if (i === 1 || i === 7) continue; // keep canonical latin & source scope
        const cur = existing[i];
        const next = incoming[i];
        if ((i === 5 || i === 6) ? (!cur && next > 0) : (!cur && next)) {
          existing[i] = next;
        }
      }
      return;
    }
    rowByNormLatin.set(latKey, incoming);
  } else {
    const fb = c.toLowerCase();
    if (seenFallbackKey.has(fb)) return;
    seenFallbackKey.add(fb);
  }

  searchRows.push(incoming);
}

const mIdx = (name) => masterCols.findIndex((c) => c.toLowerCase() === name.toLowerCase());
const mCommon = mIdx("Common_Name_Primary");
const mLatin = mIdx("Latin_Name");
const mFamily = mIdx("Family");
const mType = mIdx("Plant_Type_Tags");
const mLight = mIdx("Light_Tags");
const mSpread = mIdx("Spread_Max_cm");
const mHeight = mIdx("Height_Max_cm");
const mOrigin = mIdx("Origin_BC");
const mCdc = mIdx("BC_CDC_Status");
const mMoist = mIdx("Moisture_Tags");
const mBloom = mIdx("Bloom_Months");
const mZone = mIdx("Canadian_Hardiness_Zone");
const mDeer = mIdx("Deer_Resistant");
const mFoliage = mIdx("Foliage_Persistence");
const mSoil = mIdx("Soil_Texture_Tags");
const mMaint = mIdx("Maintenance_Level");
const mDrought = mIdx("Drought_Tolerance");
const mColor = mIdx("Flower_Colour");
const mLifecycle = mIdx("Lifecycle");
const mGrowth = mIdx("Growth_Rate");
const mSalinity = mIdx("Salinity_Coastal_Tolerance");
const mDrainage = mIdx("Soil_Drainage");
const mProp = mIdx("Propagation_Methods_Cultivars");
const mPh = mIdx("pH_Range");
const BOTANICAL_TRAIT_DEFS = [
  // Leaf Shape
  ["Lance-shaped", /\blance[-–]?(?:shaped|egg[-–]?shaped)\b|\blanceolate\b/i],
  ["Egg-shaped", /\begg[-–]?shaped\b|\bovate\b|\bobovate\b|\boval\b/i],
  ["Rounded", /\brounded\b|\borbicular\b/i],
  ["Oblong", /\boblong\b/i],
  ["Cylindric", /\bcylindric(?:al)?\b/i],
  ["Linear", /\blinear\b/i],
  ["Elliptic", /\belliptic(?:al)?\b/i],
  ["Heart-shaped", /\bheart[-–]?shaped\b|\bcordate\b/i],
  ["Kidney-shaped", /\bkidney[-–]?shaped\b|\breniform\b/i],
  ["Arrow-shaped", /\barrow[-–]?shaped\b|\bsagittate\b|\bhastate\b/i],
  ["Palmate", /\bpalmate(?:ly)?\b/i],
  ["Pinnate", /\bpinnate(?:ly)?\b/i],
  ["Bipinnate", /\b(?:bi[-–]?pinnate|2[-–]?pinnate|twice[-–]?pinnate)\b/i],
  ["Tripinnate", /\b(?:tri[-–]?pinnate|3[-–]?pinnate|thrice[-–]?\s*pinnate)\b/i],
  ["Trifoliate", /\btrifoliate\b|\bthree[-–]?leaflet|\b3[-–]?leaflet/i],
  ["Spoon-shaped", /\bspoon[-–]?shaped\b|\bspatulate\b/i],
  ["Wedge-shaped", /\bwedge[-–]?shaped\b|\bcuneate\b/i],
  ["Needle-like", /\bneedle[-–]?like\b|\bneedles?\b/i],
  ["Scale-like", /\bscale[-–]?like\b/i],
  ["Sword-shaped", /\bsword[-–]?shaped\b/i],
  ["Fern-like", /\bfern[-–]?like\b|\bfronds?\b/i],
  ["Lobed", /(?<!un)\blobed\b/i],
  ["Compound", /\bcompound\b/i],
  // Leaf Arrangement, Base & Venation
  ["Whorled", /\bwhorls?\b|\bwhorled\b/i],
  ["Opposite", /\bopposite\b/i],
  ["Alternate", /\balternate\b/i],
  ["Basal rosette", /\bbasal\s+(?:rosette|leaves|tuft)\b/i],
  ["Clasping", /\bclasping\b/i],
  ["Short-stalked", /\bshort[-–]?stalked\b/i],
  ["Unstalked", /\bunstalked\b|\bsessile\b/i],
  ["Wing-margined", /\bwing[-–]?margined\b/i],
  ["Sheathing", /\bsheath(?:s|ing)?\b/i],
  ["3-veined", /\b3\s+major\s+veins\b|\b3[-–]?veined\b/i],
  // Leaf Margin
  ["Toothed", /(?<!not\s)\b(?:toothed|serrated?|dentate|crenate|scalloped)\b/i],
  ["Smooth-edged", /\bentire\b|\bsmooth[-–]?edged\b/i],
  ["Spiny", /\b(?:spiny|prickly|spined)\b/i],
  ["Wavy", /\bwavy\b|\bundulate\b/i],
  // Leaf Texture
  ["Smooth", /\bsmooth\b|\bglabrous\b|\bhairless\b/i],
  ["Hairy", /\b(?:hairy|fuzzy|pubescent|woolly|downy|villous|hirsute)\b/i],
  ["Rough", /\bsand[-–]?papery\b|\bscabrous\b|\brough\b/i],
  ["Glandular", /\bglandular[-–]?dotted\b|\bglandular\b/i],
  ["Glossy", /\b(?:glossy|shiny|lustrous)\b/i],
  ["Waxy", /\b(?:waxy|glaucous)\b/i],
  ["Leathery", /\bleathery\b|\bcoriaceous\b/i],
  ["Aromatic", /(?<!not\s(?:very\s)?)\b(?:aromatic|fragrant|resinous)\b/i],
  ["Succulent", /\b(?:fleshy|succulent)\b/i],
  // Fern Traits
  ["Fiddleheads", /\bfiddleheads?\b/i],
  ["Spore-bearing", /\bsori\b|\bspores?\b/i],
  ["Papery scales", /\bpapery\s+scales?\b/i],
  ["Grooved rachis", /\bgrooved\s+rachis\b/i],
  ["Vase-like", /\bvase[-–]?like\b/i],
  // Flower Form
  ["Solitary", /\bsolitary\b|\bsingle\s+(?:nodding\s+)?flower/i],
  ["Nodding", /\bnodding\b|\bdrooping\b/i],
  ["Long-stalked", /(?<!un)\blong[-–]?stalked\b/i],
  ["Terminal clusters", /\bterminal\s+clusters?\b/i],
  ["Axillary", /\baxillary\b/i],
  ["Bell-shaped", /\bbell[-–]?shaped\b|\bcampanulate\b/i],
  ["Top-shaped", /\btop[-–]?shaped\b|\bturbinate\b/i],
  ["Tubular", /\btrumpet[-–]?shaped\b|\btubular\b/i],
  ["Star-shaped", /\bstar[-–]?shaped\b/i],
  ["Cup-shaped", /\bcup[-–]?shaped\b/i],
  ["Urn-shaped", /\burn[-–]?shaped\b|\burceolate\b/i],
  ["Spikes", /\bspikes?\b|\bspike[-–]?like\b/i],
  ["Umbels", /\bumbels?\b/i],
  ["Racemes", /\bracemes?\b/i],
  ["Panicles", /\bpanicles?\b/i],
  ["Corymbs", /\bcorymbs?\b/i],
  ["Cymes", /\bcymes?\b|\bcymose\b/i],
  ["Catkins", /\bcatkins?\b/i],
  ["Flower heads", /\bflower\s+heads?\b|\bheads?\b/i],
  ["Daisy-like", /\bdaisy[-–]?like\b|\bray\s+florets?\b|\bdisk\s+florets?\b|\bcomposite\s+heads?\b/i],
  ["Spurred", /\bspurred\b|\bnectar\s+spurs?\b/i],
  ["Two-lipped", /\btwo[-–]?lipped\b|\bbilabiate\b/i],
  ["Pea-like", /\bpea[-–]?like\b|\bpapilionaceous\b/i],
  // Flower Features
  ["Mottled", /\bmottled\b|\bcheckered\b|\bspotted\b/i],
  ["Nectar gland", /\bnectar\s+gland/i],
  ["Showy bracts", /\bshowy\s+bracts?\b/i],
  ["Numerous stamens", /\bstamens\s+(?:\w+,?\s+)?numerous\b|\bnumerous\s+stamens\b/i],
  // Stems, Bark, Habit & Winter ID
  ["Flaking", /\b(?:flaking|peeling|shredding)\b/i],
  ["Furrowed", /\b(?:furrowed|fissured)\b/i],
  ["Smooth bark", /\bsmooth\s+bark\b|\bbark\s+(?:is\s+)?smooth\b/i],
  ["Thorny", /(?<!without\s)(?<!no\s)\b(?:thorny|thorns?|prickles?|prickly)\b/i],
  ["Square stems", /\bsquare\s+stems?\b|\b4[-–]?angled\s+stems?\b/i],
  ["Hollow stems", /\bhollow\s+stems?\b/i],
  ["Upright", /\b(?:upright|erect)\b/i],
  ["Spreading", /\bspreading\b/i],
  ["Loosely branched", /\bloosely\s+branched\b/i],
  ["Arching", /\barching\b/i],
  ["Trailing", /\btrailing\b/i],
  ["Floppy", /\bfloppy\b/i],
  ["Clumping", /\b(?:clump(?:ing|s)?|tufts?|tufted)\b/i],
  ["Rhizomatous", /(?<!not\s(?:along\s+a\s+)?)(?<!without\s)\brhizom(?:atous|es?)\b/i],
  ["Persistent fruit", /\bpersist(?:s|ent)?\s+in\s+winter\b/i],
  ["Heart-shaped leaf scar", /\bheart[-–]?shaped\s+leaf\s+scars?\b/i],
  // Fruit & Seed
  ["Berry", /\bberr(?:y|ies)\b/i],
  ["Drupe", /\bdrupes?\b/i],
  ["Capsule", /\bcapsules?\b/i],
  ["Achene", /\bachenes?\b/i],
  ["Pod", /\bpods?\b|\blegumes?\b/i],
  ["Nut", /\bnuts?\b|\bnutlets?\b|\bacorns?\b/i],
  ["Cone", /\bcones?\b/i],
  ["Winged", /\bsamaras?\b|\bwinged\b/i],
  ["Follicle", /\bfollicles?\b/i],
  ["Pome", /\bpomes?\b/i],
  ["Perigynia", /\bperigyni(?:a|um)\b/i],
  ["Plumed", /\bpappus\b|\bplumed\b/i],
  ["Beaked", /\bbeak(?:s|ed)?\b/i],
  ["Fleshy", /\bfleshy\b/i],
  ["Erect", /\berect\b/i],
  ["Angled", /\b(?:\d+[-–]?)?angled\b/i],
  ["Flattened seeds", /\bflattened\s+seeds?\b/i],
];

function extractBotanicalTraitTags(text) {
  if (!text) return [];
  const out = [];
  for (const [label, re] of BOTANICAL_TRAIT_DEFS) {
    if (re.test(text) && !out.includes(label)) out.push(label);
  }
  const tepalM = text.match(/\b(\d+(?:[-–]\d+)?)\s+(?:similar,?\s+)?(?:distinct\s+)?tepals?\b/i);
  const petalM = text.match(/\b(\d+(?:[-–]\d+)?)\s+(?:distinct\s+)?petals?\b/i);
  const sepalM = text.match(/\b(\d+(?:[-–]\d+)?)\s+(?:distinct\s+)?sepals?\b/i);
  const stamenM = text.match(/\bstamens?\s+(\d+(?:[-–]\d+)?)\b|\b(\d+(?:[-–]\d+)?)\s+stamens?\b/i);
  const pistilM = text.match(/\bpistils?\s+(\d+(?:[-–]\d+)?)\b|\b(\d+(?:[-–]\d+)?)\s+pistils?\b/i);
  const lobedM = text.match(/\b(\d+)[-–]?lobed\b/i);
  const chamberM = text.match(/\b(\d+)[-–]?chambered\b/i);
  if (tepalM) out.push(`Tepals: ${tepalM[1].replace("-", "–")}`);
  if (petalM) out.push(`Petals: ${petalM[1].replace("-", "–")}`);
  if (sepalM) out.push(`Sepals: ${sepalM[1].replace("-", "–")}`);
  if (stamenM) out.push(`Stamens: ${(stamenM[1] || stamenM[2]).replace("-", "–")}`);
  if (pistilM) out.push(`Pistils: ${(pistilM[1] || pistilM[2]).replace("-", "–")}`);
  if (lobedM) out.push(`${lobedM[1]}-lobed`);
  if (chamberM) out.push(`${chamberM[1]}-chambered`);
  return out;
}

const ALL_RICH_TAG_COLS = [
  "Key_Features_Tags",
  "Garden_Use_Tags",
  "Habitat_Tags",
  "Biogeoclimatic_Zone",
  "BC_Regional_Range",
  "Canopy_Layer",
  "Growth_Form",
  "Foliage_Persistence",
  "Foliage_Texture",
  "Summer_Foliage_Colour",
  "Fall_Foliage_Colour",
  "Fall_Winter_Interest",
  "Leaf_Type_Arrangement",
  "Leaf_Morphology_Details",
  "Stems_Bark_Morphology",
  "Bark_Twig_ID",
  "Flower_Inflorescence_Type",
  "Flower_Anatomy_Details",
  "Fruit_Seed_Type_Dimensions",
  "Scent_Profile",
  "Root_Formation",
  "Spread_Behavior",
  "Organ_Modifications",
  "Allelopathy_Competition_Notes",
  "Name_Etymology",
  "CaCO3_Tolerance",
  "Pollinators",
  "Common_Bee_Visitors",
  "Host_Butterflies_Common",
  "Host_Butterflies_Scientific",
  "Host_Moths_Common",
  "Host_Moths_Scientific",
  "Lepidoptera_Host_Genera",
  "Host_Bees_Insects_Damage",
  "Bird_Interactions",
  "Mammals_Wildlife_Browse",
  "Edible_Parts_Flavor",
  "Ethno_Culinary_Food",
  "Ethno_Medicinal",
  "Ethno_Material_Tech",
  "Ethno_Ceremonial_Spiritual",
  "Warnings_Toxicity_Pests",
];

const MASTER_RICH_TAG_IDXS = ALL_RICH_TAG_COLS.map(mIdx).filter((i) => i >= 0);
const MASTER_TRAIT_PROSE_IDXS = [
  "Description_Botanical",
  "Ecological_Notes",
  "Description",
  "Key_ID_Features",
  "Leaf_Type_Arrangement",
  "Leaf_Morphology_Details",
  "Stems_Bark_Morphology",
  "Bark_Twig_ID",
  "Flower_Inflorescence_Type",
  "Flower_Anatomy_Details",
  "Fruit_Seed_Type_Dimensions",
].map(mIdx).filter((i) => i >= 0);

for (const row of masterRows) {
  const feats = [];
  if (mDeer >= 0 && /^yes|high|deer/i.test(String(row[mDeer] || ""))) feats.push("Deer Resistant");
  if (mFoliage >= 0 && row[mFoliage]) feats.push(String(row[mFoliage]).trim());
  for (const idx of MASTER_RICH_TAG_IDXS) {
    const val = String(row[idx] || "").trim();
    if (val && !/^n\/?a$|^none$|^unknown$/i.test(val)) feats.push(val);
  }
  const mProse = MASTER_TRAIT_PROSE_IDXS.map((idx) => String(row[idx] || "").trim()).filter(Boolean).join(" ");
  const mTraits = extractBotanicalTraitTags(mProse);
  if (mTraits.length) feats.push(mTraits.join("; "));
  pushSearchRow(
    mCommon >= 0 ? row[mCommon] : "",
    mLatin >= 0 ? row[mLatin] : "",
    mFamily >= 0 ? row[mFamily] : "",
    mType >= 0 ? row[mType] : "",
    mLight >= 0 ? row[mLight] : "",
    mSpread >= 0 ? row[mSpread] : 0,
    mHeight >= 0 ? row[mHeight] : 0,
    "bc",
    mOrigin >= 0 ? row[mOrigin] : "",
    mCdc >= 0 ? row[mCdc] : "",
    mMoist >= 0 ? row[mMoist] : "",
    mBloom >= 0 ? row[mBloom] : "",
    mZone >= 0 ? row[mZone] : "",
    feats.join("; "),
    mSoil >= 0 ? row[mSoil] : "",
    mMaint >= 0 ? row[mMaint] : "",
    mDrought >= 0 ? row[mDrought] : "",
    mColor >= 0 ? row[mColor] : "",
    mLifecycle >= 0 ? row[mLifecycle] : "",
    mGrowth >= 0 ? row[mGrowth] : "",
    mSalinity >= 0 ? row[mSalinity] : "",
    mDrainage >= 0 ? row[mDrainage] : "",
    mDeer >= 0 ? row[mDeer] : "",
    mProp >= 0 ? row[mProp] : "",
    "",
    mPh >= 0 ? row[mPh] : ""
  );
}

for (const [rel, src] of [
  ["extra/species_index.json", "sp"],
  ["extra/variants_index.json", "var"],
]) {
  const idxData = readJson(rel);
  const cols = idxData.columns || [];
  const rows = idxData.rows || [];
  const cIdx = (name) => cols.findIndex((c) => c.toLowerCase() === name.toLowerCase());
  const iCommon = cIdx("Common_Name_Primary");
  const iLatin = cIdx("Latin_Name");
  const iType = cIdx("Plant_Type_Tags");
  const iLight = cIdx("Light_Tags");
  const iSpread = cIdx("Spread_Max_cm");
  const iHeight = cIdx("Height_Max_cm");
  const iMoist = cIdx("Moisture_Tags");
  const iBloom = cIdx("Bloom_Months");
  const iZone = cIdx("Canadian_Hardiness_Zone");
  const iFeats = cIdx("Key_Features_Tags");
  for (const row of rows) {
    pushSearchRow(
      iCommon >= 0 ? row[iCommon] : "",
      iLatin >= 0 ? row[iLatin] : "",
      "",
      iType >= 0 ? row[iType] : "",
      iLight >= 0 ? row[iLight] : "",
      iSpread >= 0 ? row[iSpread] : 0,
      iHeight >= 0 ? row[iHeight] : 0,
      src,
      "",
      "",
      iMoist >= 0 ? row[iMoist] : "",
      iBloom >= 0 ? row[iBloom] : "",
      iZone >= 0 ? row[iZone] : "",
      iFeats >= 0 ? row[iFeats] : "",
      "",
      ""
    );
  }
}

// Fold plants_bc_native.json (rich BC native profiles) into the unified search index
const plants212Data = readJson("plants_bc_native.json");
const p212Arr = Array.isArray(plants212Data) ? plants212Data : Object.values(plants212Data || {});
for (const rec of p212Arr) {
  if (!rec || !rec.Latin_Name) continue;
  const traitProse = [rec.Description_Botanical, rec.Ecological_Notes, rec.Description, rec.Key_ID_Features, rec.Leaf_Type_Arrangement, rec.Leaf_Morphology_Details, rec.Stems_Bark_Morphology, rec.Bark_Twig_ID, rec.Flower_Inflorescence_Type, rec.Flower_Anatomy_Details, rec.Fruit_Seed_Type_Dimensions].filter(Boolean).join(" ");
  const inferredTraits = extractBotanicalTraitTags(traitProse);
  const richParts = ALL_RICH_TAG_COLS
    .map((k) => String(rec[k] || "").trim())
    .filter((v) => v && !/^n\/?a$|^none$|^unknown$/i.test(v));
  if (inferredTraits.length) richParts.push(inferredTraits.join("; "));
  const richTags = richParts.join("; ");
  const siteTags = [];
  if (String(rec.Container_Suitability || "").trim()) siteTags.push("Container-friendly");
  if (String(rec.Erosion_Slope_Control || "").trim()) siteTags.push("Slope & Bank Stabilization");
  const ft = String(rec.Foot_Traffic_Lawn_Use || "").trim();
  if (ft) {
    if (/tolerates\s+light|turf\s+alternative/i.test(ft)) {
      siteTags.push("Light Foot Traffic", "Turf Alternative");
    } else if (/not\s+suited\s+for\s+heavy\s+foot\s+traffic/i.test(ft)) {
      siteTags.push("Low Foot Traffic", "Beds, Meadows & Borders");
    }
  }
  const siteStr = siteTags.join("; ");
  pushSearchRow(
    rec.Common_Name_Primary || rec.Common_Name || "",
    rec.Latin_Name || "",
    rec.Plant_Family || rec.Family || "",
    rec.Plant_Type_Tags || "",
    rec.Light_Tags || "",
    0,
    0,
    "bc212",
    rec.Origin_BC || "Native",
    rec.BC_CDC_Status || "",
    rec.Moisture_Tags || "",
    rec.Bloom_Months || "",
    rec.Canadian_Hardiness_Zone || "",
    richTags,
    rec.Soil_Texture_Tags || "",
    rec.Maintenance_Level || "",
    rec.Drought_Tolerance || "",
    rec.Flower_Colour || "",
    rec.Lifecycle || "",
    rec.Growth_Rate || "",
    rec.Salinity_Coastal_Tolerance || "",
    rec.Soil_Drainage || "",
    rec.Deer_Resistant || "",
    rec.Propagation_Methods_Cultivars || "",
    siteStr,
    rec.pH_Range || ""
  );
  const latKey = normLatinKey(rec.Latin_Name);
  if (latKey && rowByNormLatin.has(latKey)) {
    const existing = rowByNormLatin.get(latKey);
    existing[7] = "bc212";
    if (richTags) {
      const prev = String(existing[13] || "").trim();
      existing[13] = prev ? `${prev}; ${richTags}` : richTags;
    }
    if (siteStr && !existing[24]) {
      existing[24] = siteStr;
    }
    if (rec.pH_Range && !existing[25]) {
      existing[25] = String(rec.pH_Range).trim();
    }
  }
}

// Fold garden_crops.json into the unified search index
const gcCols = gardenCrops.columns || [];
const gcRows = gardenCrops.rows || [];
const gcLatin = gcCols.indexOf("Latin Name");
const gcCommon = gcCols.indexOf("Common Name");
const gcFamily = gcCols.indexOf("Family");
const gcLight = gcCols.findIndex((c) => /sun|light/i.test(c));
const gcDrought = gcCols.indexOf("Drought Tolerance");
const gcColor = gcCols.findIndex((c) => /flower colou?r/i.test(c));
const gcLifecycle = gcCols.findIndex((c) => /lifecycle|lifespan/i.test(c));
const gcGrowth = gcCols.findIndex((c) => /growth rate/i.test(c));
const gcDrainage = gcCols.indexOf("Drainage");
const gcDeer = gcCols.indexOf("Deer Resistance");
const gcProp = gcCols.indexOf("Propagation Methods and Time");
const gcCoverCrop = gcCols.indexOf("Cover Crop Use");
const gcPh = gcCols.findIndex((c) => /soil\s*ph|^ph$/i.test(c));
for (const row of gcRows) {
  if (!Array.isArray(row)) continue;
  const lat = (row[gcLatin >= 0 ? gcLatin : 0] || "").trim();
  const com = (row[gcCommon >= 0 ? gcCommon : 1] || "").trim();
  if (!lat && !com) continue;
  const ccVal = gcCoverCrop >= 0 ? String(row[gcCoverCrop] || "").trim() : "";
  pushSearchRow(
    com || lat,
    lat || com,
    gcFamily >= 0 ? row[gcFamily] : "",
    "Garden Crop / Herb",
    gcLight >= 0 ? row[gcLight] : "",
    0,
    0,
    "crop",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    gcDrought >= 0 ? row[gcDrought] : "",
    gcColor >= 0 ? row[gcColor] : "",
    gcLifecycle >= 0 ? row[gcLifecycle] : "",
    gcGrowth >= 0 ? row[gcGrowth] : "",
    "",
    gcDrainage >= 0 ? row[gcDrainage] : "",
    gcDeer >= 0 ? row[gcDeer] : "",
    gcProp >= 0 ? row[gcProp] : "",
    ccVal ? "Cover Crop" : "",
    gcPh >= 0 ? row[gcPh] : ""
  );
}

// Trim trailing empty columns after enrichment pass
for (const row of searchRows) {
  while (row.length > 8 && row[row.length - 1] === "") row.pop();
}

const searchIndexPath = path.join(dataDir, "plants_search_index.json");
fs.writeFileSync(searchIndexPath, JSON.stringify({ total: searchRows.length, rows: searchRows }), "utf8");
const kb = Math.round(fs.statSync(searchIndexPath).size / 1024);
console.log(`Generated data/plants_search_index.json: ${searchRows.length} records (${kb} KB)`);

const unifiedBcNativeCount = searchRows.filter((r) => String(r[8] || "").toLowerCase() === "native").length;

// Preserve/refresh BC Taxa counts (from /home/willismdr/taxa flora TSVs if available, else existing site_stats.json)
let prevStats = {};
const outPath = path.join(dataDir, "site_stats.json");
if (fs.existsSync(outPath)) {
  try {
    prevStats = JSON.parse(fs.readFileSync(outPath, "utf8")) || {};
  } catch {
    prevStats = {};
  }
}
const taxaDir = "/home/willismdr/taxa flora";
const countTsvRows = (prefix) => {
  if (!fs.existsSync(taxaDir)) return null;
  const files = fs.readdirSync(taxaDir).filter((f) => f.startsWith(prefix) && f.endsWith(".tsv")).sort();
  if (!files.length) return null;
  const fullPath = path.join(taxaDir, files[0]);
  try {
    const out = execSync(
      `python3 -c 'import csv, sys; r = csv.reader(open(sys.argv[1], encoding="utf-8", errors="replace"), delimiter="\\t"); next(r, None); print(sum(1 for row in r if row and row[0].strip()))' ${JSON.stringify(fullPath)}`,
      { encoding: "utf8" },
    ).trim();
    const n = Number.parseInt(out, 10);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
};
const fungiCount = countTsvRows("eflora_bc_fungi") ?? Number(prevStats.fungiCount) ?? 0;
const algaeCount = countTsvRows("eflora_bc_algae") ?? Number(prevStats.algaeCount) ?? 0;
const bryophytesCount = countTsvRows("eflora_bc_liverworts_hornworts") ?? Number(prevStats.bryophytesCount) ?? 0;
const slimeMoldsCount = countTsvRows("eflora_bc_slime_molds") ?? Number(prevStats.slimeMoldsCount) ?? 0;
const faunaCount = countTsvRows("efauna_bc_all_species") ?? Number(prevStats.faunaCount) ?? 0;
const bcTaxaTotal = fungiCount + algaeCount + bryophytesCount + slimeMoldsCount + faunaCount;

const stats = {
  generatedAt: new Date().toISOString(),
  bcFloraTotal,
  bcNativeCount: unifiedBcNativeCount,
  bcIntroducedCount,
  extraTotal,
  extraSpeciesCount,
  extraVariantCount,
  totalPlantRecords: searchRows.length,
  fungiCount,
  algaeCount,
  bryophytesCount,
  slimeMoldsCount,
  faunaCount,
  bcTaxaTotal,
  totalCatalogRecords: searchRows.length + bcTaxaTotal,
  gardenCropsCount,
  simulatorBaseCropsCount,
};

fs.writeFileSync(outPath, `${JSON.stringify(stats, null, 2)}\n`, "utf8");
console.log("Generated data/site_stats.json:", stats);

// Auto-update data/site_updates.json on deploy when public pages or datasets changed
(function syncSiteUpdates() {
  try {
    const updatesPath = path.join(dataDir, "site_updates.json");
    if (!fs.existsSync(updatesPath)) return;
    const raw = JSON.parse(fs.readFileSync(updatesPath, "utf8"));
    if (!Array.isArray(raw)) return;

    const statusOut = execSync("git status --porcelain", { cwd: rootDir, encoding: "utf8" });
    const changedFiles = statusOut
      .split(/\r?\n/)
      .map((line) => line.slice(3).trim().replace(/^"|"$/g, ""))
      .filter(Boolean);

    const IGNORE_FILES = new Set([
      "data/site_stats.json",
      "data/plants_search_index.json",
      "data/site_updates.json",
      "sitemap.xml",
      "sw.js",
    ]);

    const FILE_TO_PAGE = {
      "plants.html": "plants.html",
      "js/flora-explorer.js": "plants.html",
      "data/plants_bc_native.json": "plants.html",
      "data/plants_master.json": "plants.html",
      "plant-planner.html": "plant-planner.html",
      "garden.html": "garden.html",
      "greenhouse.html": "greenhouse.html",
      "calendar.html": "calendar.html",
      "bios.html": "bios.html",
      "orders.html": "orders.html",
      "articles.html": "articles.html",
      "latin.html": "latin.html",
      "calculators.html": "calculators.html",
      "updates.html": "updates.html",
    };

    const touchedPages = new Set();
    let hasSitewide = false;
    let hasPlantData = false;
    let hasMeaningfulChange = false;

    for (const file of changedFiles) {
      if (IGNORE_FILES.has(file)) continue;
      if (file.startsWith("scripts/") || file.startsWith("migrations/")) continue;
      hasMeaningfulChange = true;
      if (FILE_TO_PAGE[file]) {
        touchedPages.add(FILE_TO_PAGE[file]);
        if (file.startsWith("data/plants_")) hasPlantData = true;
      } else if (file.includes("greenhouse")) {
        touchedPages.add("greenhouse.html");
      } else if (file.includes("bed-simulator") || file.includes("garden")) {
        touchedPages.add("garden.html");
      } else if (file.includes("plant-planner")) {
        touchedPages.add("plant-planner.html");
      } else if (file.startsWith("css/") || file.startsWith("js/") || file.startsWith("worker/") || file === "header.html" || file === "footer.html" || file === "sidebar.html") {
        hasSitewide = true;
      }
    }

    if (!hasMeaningfulChange) return;

    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Vancouver",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const getPart = (t) => parts.find((p) => p.type === t)?.value || "00";
    const dateStr = `${getPart("year")}-${getPart("month")}-${getPart("day")}`;
    const timeStr = `${getPart("hour")}:${getPart("minute")}`;
    const autoId = `auto-deploy-${dateStr.replace(/-/g, "")}`;

    const pageList = Array.from(touchedPages);
    if (!pageList.length || hasSitewide) {
      if (!pageList.includes("Sitewide")) pageList.push("Sitewide");
    }

    const summaryBits = [];
    if (hasPlantData || touchedPages.has("plants.html")) summaryBits.push("BC Native Plant Field Guide profiles & botanical trait filters");
    if (touchedPages.has("updates.html")) summaryBits.push("What’s New mobile layout & automatic changelog sync");
    if (touchedPages.has("greenhouse.html")) summaryBits.push("Greenhouse Designer tools");
    if (touchedPages.has("garden.html")) summaryBits.push("Garden Bed Designer");
    if (touchedPages.has("plant-planner.html")) summaryBits.push("Companion & Crop Planner");
    if (touchedPages.has("bios.html")) summaryBits.push("Beneficials & Biocontrol Guide");
    if (touchedPages.has("calendar.html")) summaryBits.push("Planting Calendar");
    if (touchedPages.has("orders.html")) summaryBits.push("Plant Shop");
    if (touchedPages.has("articles.html")) summaryBits.push("Field Notes & Research");
    if (touchedPages.has("calculators.html")) summaryBits.push("Grower Calculators");
    if (!summaryBits.length) summaryBits.push("sitewide layout, performance, and data improvements");

    const summary = `Published updates to ${summaryBits.join(", ")}.`;

    const existingIdx = raw.findIndex((u) => u && u.id === autoId);
    const entry = {
      id: autoId,
      Date: dateStr,
      Time: timeStr,
      Page: pageList.join(", "),
      Summary: summary,
    };

    if (existingIdx >= 0) {
      raw[existingIdx] = entry;
    } else {
      raw.unshift(entry);
    }

    fs.writeFileSync(updatesPath, `${JSON.stringify(raw, null, 2)}\n`, "utf8");
    console.log(`Synced data/site_updates.json (${autoId}: ${entry.Page})`);
  } catch (err) {
    console.warn("Skipped auto-sync of data/site_updates.json:", err?.message || err);
  }
})();

// Bake latest 12 public changelog rows into updates.html for instant paint & SEO crawlability
(function bakeStaticUpdatesHtml() {
  try {
    const updatesPath = path.join(dataDir, "site_updates.json");
    const htmlPath = path.join(rootDir, "updates.html");
    if (!fs.existsSync(updatesPath) || !fs.existsSync(htmlPath)) return;
    const html = fs.readFileSync(htmlPath, "utf8");
    const startMarker = "<!-- STATIC_UPDATES_START -->";
    const endMarker = "<!-- STATIC_UPDATES_END -->";
    const sIdx = html.indexOf(startMarker);
    const eIdx = html.indexOf(endMarker);
    if (sIdx < 0 || eIdx < 0 || eIdx <= sIdx) return;

    const raw = JSON.parse(fs.readFileSync(updatesPath, "utf8"));
    if (!Array.isArray(raw) || !raw.length) return;
    const escHtml = (v) =>
      String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    const sorted = raw
      .filter((u) => u && (u.Date || u.Summary))
      .slice()
      .sort((a, b) => {
        const d = String(b.Date || "").localeCompare(String(a.Date || ""));
        return d !== 0 ? d : String(b.Time || "").localeCompare(String(a.Time || ""));
      })
      .slice(0, 12);
    const rowsHtml = sorted
      .map(
        (u) =>
          `                        <tr><td data-label="Date">${escHtml(u.Date || "")}</td><td data-label="Time">${escHtml(u.Time || "")}</td><td data-label="Page / Feature">${escHtml(u.Page || "Sitewide")}</td><td data-label="Summary">${escHtml(u.Summary || "")}</td><td class="curator-only"></td></tr>`
      )
      .join("\n");
    const nextHtml =
      html.slice(0, sIdx + startMarker.length) +
      "\n" +
      rowsHtml +
      "\n                        " +
      html.slice(eIdx);
    if (nextHtml !== html) {
      fs.writeFileSync(htmlPath, nextHtml, "utf8");
      console.log(`Baked ${sorted.length} static changelog rows into updates.html`);
    }
  } catch (err) {
    console.warn("Skipped baking static updates.html rows:", err?.message || err);
  }
})();
