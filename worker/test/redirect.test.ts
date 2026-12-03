import { describe, expect, it } from "vitest";
import { sanitizeCallbackUrl } from "../src/lib/redirect";

describe("sanitizeCallbackUrl", () => {
  it("returns fallback for null, undefined, or empty input", () => {
    expect(sanitizeCallbackUrl(undefined)).toBe("/profile");
    expect(sanitizeCallbackUrl(null)).toBe("/profile");
    expect(sanitizeCallbackUrl("")).toBe("/profile");
    expect(sanitizeCallbackUrl("", "/dashboard")).toBe("/dashboard");
  });

  it("allows valid single-slash relative paths and query strings", () => {
    expect(sanitizeCallbackUrl("/")).toBe("/");
    expect(sanitizeCallbackUrl("/profile")).toBe("/profile");
    expect(sanitizeCallbackUrl("/dashboard/beds")).toBe("/dashboard/beds");
    expect(sanitizeCallbackUrl("/garden?zone=8b&sun=full")).toBe(
      "/garden?zone=8b&sun=full",
    );
    expect(sanitizeCallbackUrl("/profile?tab=saved#top")).toBe(
      "/profile?tab=saved#top",
    );
  });

  it.each([
    ["protocol-relative //evil.com", "//evil.com"],
    ["protocol-relative with path", "//evil.com/phish"],
    ["backslash prefix /\\evil.com", "/\\evil.com"],
    ["embedded backslash", "/profile\\@evil.com"],
    ["http absolute URL", "http://evil.com/profile"],
    ["https absolute URL", "https://evil.com/profile"],
    ["javascript scheme", "javascript:alert(1)"],
    ["CRLF injection", "/profile\r\nSet-Cookie: evil=1"],
    ["LF injection", "/profile\nLocation: https://evil.com"],
    ["null byte injection", "/profile\u0000//evil.com"],
    ["single URL-encoded double slash", "/%2f%2fevil.com"],
    ["raw encoded double slash", "%2f%2fevil.com"],
    ["double URL-encoded double slash", "%252f%252fevil.com"],
    ["leading slash + double-encoded slash", "/%252f%252fevil.com"],
    ["URL-encoded backslash", "/%5cevil.com"],
    ["double URL-encoded backslash", "/%255cevil.com"],
    ["encoded CRLF", "/profile%0d%0aSet-Cookie:a=b"],
    ["encoded null byte", "/profile%00evil"],
    ["bare relative path without leading slash", "profile/settings"],
    ["malformed percent encoding", "/%E0%A4%A"],
  ])("rejects hostile payload: %s", (_label, payload) => {
    expect(sanitizeCallbackUrl(payload)).toBe("/profile");
  });
});
