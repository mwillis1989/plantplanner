import { describe, expect, it } from "vitest";
import {
  isProtectedLockPath,
  normalizeLockPath,
  serializeLocksForClient,
  toClientLockPayload,
} from "./locks";

describe("content locks helpers", () => {
  it("normalizes paths consistently", () => {
    expect(normalizeLockPath("/greenhouse.html?foo=1#bar")).toBe(
      "/greenhouse.html",
    );
    expect(normalizeLockPath("calculators.html/")).toBe("/calculators.html");
    expect(normalizeLockPath("*")).toBe("*");
    expect(normalizeLockPath("")).toBe("/");
  });

  it("protects critical auth, billing, admin, and API routes from page locks", () => {
    expect(isProtectedLockPath("/")).toBe(true);
    expect(isProtectedLockPath("/login")).toBe(true);
    expect(isProtectedLockPath("/pricing")).toBe(true);
    expect(isProtectedLockPath("/admin")).toBe(true);
    expect(isProtectedLockPath("/admin/locks")).toBe(true);
    expect(isProtectedLockPath("/api/admin/locks")).toBe(true);
    expect(isProtectedLockPath("/auth/google")).toBe(true);
    expect(isProtectedLockPath("/greenhouse.html")).toBe(false);
    expect(isProtectedLockPath("/calculators.html")).toBe(false);
    expect(isProtectedLockPath("/garden.html")).toBe(false);
    expect(isProtectedLockPath("*")).toBe(false);
  });

  it("serializes client lock payloads safely without raw script-breaking chars", () => {
    const payload = toClientLockPayload(
      "/garden.html",
      [
        {
          id: "lck_1",
          scope: "element",
          path: "/garden.html",
          selector: "#solar-panel",
          label: "Solar <Pro>",
          message: "Upgrade & unlock",
          display_mode: "overlay",
          enabled: 1,
          created_by: null,
          created_at: "2026-12-04",
          updated_at: "2026-12-04",
        },
      ],
      false,
      false,
    );
    const json = serializeLocksForClient(payload);
    expect(json).not.toContain("<");
    expect(json).not.toContain(">");
    expect(json).toContain("\\u003cPro\\u003e");
  });
});
