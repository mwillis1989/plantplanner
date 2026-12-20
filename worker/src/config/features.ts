// Plan feature registry: code defaults per tier; D1 `plan_feature_overrides` rows override.
// Number features use -1 to mean "unlimited". Add a tier by appending to PLAN_TIERS and
// giving each feature a default for it (missing defaults fall back to the "free" value).
import { PLANS } from "./plans";

export type FeatureType = "bool" | "number" | "enum";
export type FeatureValue = boolean | number;

export type FeatureDef = {
  key: string;
  label: string;
  description: string;
  group: string;
  type: FeatureType;
  unit?: string;
  min?: number;
  max?: number;
  allowUnlimited?: boolean;
  allowed?: number[];
  defaults: Record<string, FeatureValue>;
  adminValue: FeatureValue;
  note?: string;
};

export const PLAN_TIERS: ReadonlyArray<{ id: string; name: string }> = [
  { id: "free", name: "Free" },
  { id: "pro", name: "Pro" },
  { id: "lifetime", name: "Lifetime" },
];

export const FEATURE_GROUPS = ["Account limits", "Garden tools", "Climate & sensors"];

const lim = (n: number) => (Number.isFinite(n) ? n : -1);
const E = PLANS;

export const FEATURE_REGISTRY: ReadonlyArray<FeatureDef> = [
  { key: "maxSavedPlants", label: "Saved plants", description: "How many plants a gardener can keep in their saved list.", group: "Account limits", type: "number", min: 0, max: 100000, allowUnlimited: true,
    defaults: { free: lim(E.free.entitlements.maxSavedPlants), pro: lim(E.pro.entitlements.maxSavedPlants), lifetime: lim(E.lifetime.entitlements.maxSavedPlants) }, adminValue: -1 },
  { key: "maxSavedGardenBeds", label: "Saved garden beds", description: "How many bed designs can be saved at once.", group: "Account limits", type: "number", min: 0, max: 10000, allowUnlimited: true,
    defaults: { free: lim(E.free.entitlements.maxSavedGardenBeds), pro: lim(E.pro.entitlements.maxSavedGardenBeds), lifetime: lim(E.lifetime.entitlements.maxSavedGardenBeds) }, adminValue: -1 },
  { key: "canDuplicateGardenBeds", label: "Duplicate beds", description: "Copy an existing bed design as a starting point.", group: "Garden tools", type: "bool",
    defaults: { free: E.free.entitlements.canDuplicateGardenBeds, pro: E.pro.entitlements.canDuplicateGardenBeds, lifetime: E.lifetime.entitlements.canDuplicateGardenBeds }, adminValue: true },
  { key: "canExportGardenPlan", label: "Export garden plan", description: "Download or print a finished garden plan.", group: "Garden tools", type: "bool",
    defaults: { free: E.free.entitlements.canExportGardenPlan, pro: E.pro.entitlements.canExportGardenPlan, lifetime: E.lifetime.entitlements.canExportGardenPlan }, adminValue: true },
  { key: "canUseSolarShadeMap", label: "Solar & shade map", description: "Sun-path and shade overlay in the bed designer.", group: "Garden tools", type: "bool",
    defaults: { free: E.free.entitlements.canUseSolarShadeMap, pro: E.pro.entitlements.canUseSolarShadeMap, lifetime: E.lifetime.entitlements.canUseSolarShadeMap }, adminValue: true },
  { key: "climatePanel", label: "Climate Zone panel", description: "The floating Climate Zone panel with live readings on every page.", group: "Climate & sensors", type: "bool",
    defaults: { free: false, pro: true, lifetime: true }, adminValue: true },
  { key: "deviceGroups", label: "Device groups", description: "Organise sensors into named groups with their own ranges.", group: "Climate & sensors", type: "bool",
    defaults: { free: false, pro: true, lifetime: true }, adminValue: true },
  { key: "maxDeviceGroups", label: "Max device groups", description: "Most groups a gardener can create.", group: "Climate & sensors", type: "number", min: 0, max: 20,
    defaults: { free: 0, pro: 10, lifetime: 10 }, adminValue: 20 },
  { key: "backgroundSync", label: "Background sync", description: "Server pulls sensor readings on a schedule, even with the page closed.", group: "Climate & sensors", type: "bool",
    defaults: { free: false, pro: true, lifetime: true }, adminValue: true },
  { key: "backgroundMinInterval", label: "Fastest background interval", description: "Shortest background sync interval a gardener may choose.", group: "Climate & sensors", type: "enum", unit: "min", allowed: [15, 30, 60],
    defaults: { free: 60, pro: 30, lifetime: 30 }, adminValue: 15 },
  { key: "maxDevicesPerSync", label: "Devices per sync", description: "Most devices read in a single sync (protects Govee quota).", group: "Climate & sensors", type: "number", min: 1, max: 24,
    defaults: { free: 12, pro: 12, lifetime: 12 }, adminValue: 24 },
  { key: "telemetryHistoryDays", label: "Reading history", description: "Days of sensor readings kept before older ones are pruned.", group: "Climate & sensors", type: "number", unit: "days", min: 1, max: 3650,
    defaults: { free: 7, pro: 90, lifetime: 365 }, adminValue: 3650, note: "Readings are also capped at the latest 200 per user." },
  { key: "liveAutoRefresh", label: "Live auto-refresh", description: "Live Sensors table refreshes itself while open.", group: "Climate & sensors", type: "bool",
    defaults: { free: true, pro: true, lifetime: true }, adminValue: true },
];

export const FEATURE_BY_KEY: Record<string, FeatureDef> = Object.fromEntries(FEATURE_REGISTRY.map((f) => [f.key, f]));

export function featureDefault(def: FeatureDef, planId: string): FeatureValue {
  return def.defaults[planId] ?? def.defaults.free;
}

/** Validate/normalise an admin-submitted value. Returns null when invalid. */
export function validateFeatureValue(def: FeatureDef, raw: unknown): FeatureValue | null {
  if (def.type === "bool") return typeof raw === "boolean" ? raw : null;
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n) || Math.floor(n) !== n) return null;
  if (def.type === "enum") return def.allowed?.includes(n) ? n : null;
  if (n === -1 && def.allowUnlimited) return -1;
  if (def.min !== undefined && n < def.min) return null;
  if (def.max !== undefined && n > def.max) return null;
  return n;
}
