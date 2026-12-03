const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const ENCODED_BYPASS_RE =
  /(?:%2f%2f|%252f|%5c|%255c|%0d|%0a|%00|^\/%2f|^\/%5c)/i;

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Sanitizes a post-auth redirect target so it can only resolve to a safe,
 * single-slash relative path on the current origin.
 */
export function sanitizeCallbackUrl(
  raw?: string | null,
  fallback = "/profile",
): string {
  if (typeof raw !== "string" || raw.length === 0) {
    return fallback;
  }

  if (hasControlChar(raw) || raw.includes("\\")) {
    return fallback;
  }

  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return fallback;
  }

  if (ENCODED_BYPASS_RE.test(raw)) {
    return fallback;
  }

  // Decode up to 3 layers to catch single/double/triple-encoded bypasses.
  let current = raw;
  for (let i = 0; i < 3; i++) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      return fallback;
    }

    if (
      hasControlChar(decoded) ||
      decoded.includes("\\") ||
      decoded.startsWith("//") ||
      decoded.startsWith("/\\") ||
      SCHEME_RE.test(decoded)
    ) {
      return fallback;
    }

    if (decoded === current) {
      break;
    }
    current = decoded;
  }

  try {
    const parsed = new URL(raw, "https://plantproject.invalid");
    if (
      parsed.origin !== "https://plantproject.invalid" ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//")
    ) {
      return fallback;
    }
  } catch {
    return fallback;
  }

  return raw;
}
