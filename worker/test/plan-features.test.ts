import { describe, expect, it } from "vitest";
import { getEffectiveFeatures, invalidateFeatureMatrix, loadFeatureMatrix, resolvePlanFeatures } from "../src/lib/entitlements";
import { validatePlanFeatureChanges } from "../src/routes/admin";

function db(rows: Array<{ plan_id: string; feature_key: string; value_json: string }>): D1Database {
  return {
    prepare() {
      return {
        async all() { return { results: rows }; },
        bind() { return { async first() { return null; } }; },
      };
    },
  } as unknown as D1Database;
}

describe("plan features", () => {
  it("uses registry defaults per tier", () => {
    const free = resolvePlanFeatures({}, "free");
    const pro = resolvePlanFeatures({}, "pro");
    expect(free.maxSavedPlants).toBe(25);
    expect(free.climatePanel).toBe(false);
    expect(pro.climatePanel).toBe(true);
    expect(pro.maxDeviceGroups).toBe(10);
    expect(free.backgroundMinInterval).toBe(60);
  });

  it("applies D1 overrides and ignores type mismatches", async () => {
    invalidateFeatureMatrix();
    const m = await loadFeatureMatrix(db([
      { plan_id: "free", feature_key: "climatePanel", value_json: "true" },
      { plan_id: "free", feature_key: "maxDeviceGroups", value_json: "\"x\"" },
      { plan_id: "free", feature_key: "bogus", value_json: "1" },
    ]), true);
    const f = resolvePlanFeatures(m, "free");
    expect(f.climatePanel).toBe(true);
    expect(f.maxDeviceGroups).toBe(0);
    expect((f as Record<string, unknown>).bogus).toBeUndefined();
    invalidateFeatureMatrix();
  });

  it("gives ADMIN everything", async () => {
    const f = await getEffectiveFeatures({ DB: db([]) }, { id: "a", role: "ADMIN" });
    expect(f.climatePanel).toBe(true);
    expect(f.backgroundMinInterval).toBe(15);
    expect(f.maxSavedPlants).toBe(-1);
  });

  it("validates admin PUT changes", () => {
    expect(validatePlanFeatureChanges([{ planId: "pro", key: "climatePanel", value: false }]).ok).toBe(true);
    expect(validatePlanFeatureChanges([{ planId: "pro", key: "backgroundMinInterval", value: 20 }]).ok).toBe(false);
    expect(validatePlanFeatureChanges([{ planId: "pro", key: "climatePanel", value: 1 }]).ok).toBe(false);
    expect(validatePlanFeatureChanges([{ planId: "gold", key: "climatePanel", value: true }]).ok).toBe(false);
    expect(validatePlanFeatureChanges([{ planId: "free", key: "maxSavedPlants", value: -1 }]).ok).toBe(true);
    expect(validatePlanFeatureChanges([{ planId: "free", key: "maxDeviceGroups", value: -1 }]).ok).toBe(false);
    expect(validatePlanFeatureChanges([]).ok).toBe(false);
  });
});
