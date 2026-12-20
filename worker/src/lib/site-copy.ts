export type LayoutBlockOverride = {
  colStart?: number;
  span?: number;
  rowStart?: number;
  rowSpan?: number;
  zIndex?: number;
  gridCols?: number;
  order?: number;
  hidden?: boolean;
  hideMobile?: boolean;
  hideDesktop?: boolean;
};

export type LayoutInsertedBlock = {
  id: string;
  type: "text" | "image" | "cta" | "spacer" | "divider" | "plant";
  sectionId: string;
  colStart?: number;
  span?: number;
  rowStart?: number;
  rowSpan?: number;
  zIndex?: number;
  gridCols?: number;
  order?: number;
  hidden?: boolean;
  hideMobile?: boolean;
  hideDesktop?: boolean;
  data: Record<string, string | number | boolean>;
};

export type LayoutSectionOverride = {
  order?: number;
  hidden?: boolean;
  hideMobile?: boolean;
  hideDesktop?: boolean;
  gridEnabled?: boolean;
  rows?: number;
  gapPx?: number;
  blockOrder?: string[];
  blocks?: Record<string, LayoutBlockOverride>;
};

export type LayoutCustomSection = {
  id: string;
  title?: string;
  order?: number;
  hidden?: boolean;
  hideMobile?: boolean;
  hideDesktop?: boolean;
  gridEnabled?: boolean;
  rows?: number;
  gapPx?: number;
  blockOrder?: string[];
  blocks?: Record<string, LayoutBlockOverride>;
};

export type LayoutImageOverride = {
  dx?: number;
  dy?: number;
  w?: number;
  h?: number;
  fit?: string;
  rotate?: number;
  zIndex?: number;
  opacity?: number;
  borderRadius?: number;
  hidden?: boolean;
};

export type SiteLayoutOverride = {
  version?: number;
  sectionOrder?: string[];
  sections?: Record<string, LayoutSectionOverride>;
  customSections?: LayoutCustomSection[];
  insertedBlocks?: LayoutInsertedBlock[];
  images?: Record<string, LayoutImageOverride>;
  sidebarOverride?: SiteLayoutOverride;
};

export type SiteCopyPageOverride = {
  title?: string;
  metaDescription?: string;
  h1?: string;
  subtitle?: string;
  navLabel?: string;
  headings?: Record<string, string>;
  blocks?: Record<string, string>;
  richBlocks?: Record<string, string>;
  styles?: Record<string, Record<string, string | number | boolean>>;
  layout?: SiteLayoutOverride;
};

export type SiteCopyClientPayload = {
  path: string;
  page: SiteCopyPageOverride | null;
  sidebar?: SiteLayoutOverride | null;
  nav: Record<string, string>;
};

export function normalizeSiteCopyPath(rawPath: string): string {
  const cleaned = String(rawPath || "/").split("?")[0].split("#")[0].trim();
  if (!cleaned || cleaned === "/" || cleaned === "/index.html" || cleaned === "index.html") {
    return "/";
  }
  const withSlash = cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
  return withSlash.length > 1 && withSlash.endsWith("/")
    ? withSlash.slice(0, -1)
    : withSlash;
}

function cleanStr(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const t = val.trim();
  return t ? t : undefined;
}

function clampInt(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== "number" || !Number.isFinite(val)) return undefined;
  return Math.max(min, Math.min(max, Math.round(val)));
}

const VALID_BLOCK_TYPES = new Set(["text", "image", "cta", "spacer", "divider", "plant"]);

function parseBlockOverride(raw: unknown): LayoutBlockOverride | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: LayoutBlockOverride = {};
  const colStart = clampInt(r.colStart, 1, 12);
  if (colStart !== undefined) out.colStart = colStart;
  const span = clampInt(r.span, 1, 12);
  if (span !== undefined) out.span = span;
  const rowStart = clampInt(r.rowStart, 1, 60);
  if (rowStart !== undefined) out.rowStart = rowStart;
  const rowSpan = clampInt(r.rowSpan, 1, 24);
  if (rowSpan !== undefined) out.rowSpan = rowSpan;
  const zIndex = clampInt(r.zIndex, 1, 50);
  if (zIndex !== undefined) out.zIndex = zIndex;
  const gridCols = clampInt(r.gridCols, 1, 8);
  if (gridCols !== undefined) out.gridCols = gridCols;
  const order = clampInt(r.order, -100, 500);
  if (order !== undefined) out.order = order;
  if (r.hidden === true) out.hidden = true;
  if (r.hideMobile === true) out.hideMobile = true;
  if (r.hideDesktop === true) out.hideDesktop = true;
  return Object.keys(out).length > 0 ? out : null;
}

function parseSectionOverride(raw: unknown): LayoutSectionOverride | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: LayoutSectionOverride = {};
  const order = clampInt(r.order, -100, 500);
  if (order !== undefined) out.order = order;
  if (r.hidden === true) out.hidden = true;
  if (r.hideMobile === true) out.hideMobile = true;
  if (r.hideDesktop === true) out.hideDesktop = true;
  if (typeof r.gridEnabled === "boolean") out.gridEnabled = r.gridEnabled;
  const rows = clampInt(r.rows, 1, 60);
  if (rows !== undefined) out.rows = rows;
  const gapPx = clampInt(r.gapPx, 0, 64);
  if (gapPx !== undefined) out.gapPx = gapPx;
  if (Array.isArray(r.blockOrder)) {
    const bo = r.blockOrder.map((x) => cleanStr(x)).filter((x): x is string => Boolean(x));
    if (bo.length > 0) out.blockOrder = bo;
  }
  if (r.blocks && typeof r.blocks === "object" && !Array.isArray(r.blocks)) {
    const blocks: Record<string, LayoutBlockOverride> = {};
    for (const [bk, bv] of Object.entries(r.blocks as Record<string, unknown>)) {
      const parsed = parseBlockOverride(bv);
      if (parsed) blocks[bk] = parsed;
    }
    if (Object.keys(blocks).length > 0) out.blocks = blocks;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function parseLayoutOverride(raw: unknown, allowNestedSidebar = true): SiteLayoutOverride | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: SiteLayoutOverride = {};
  if (typeof r.version === "number" && Number.isFinite(r.version)) {
    out.version = Math.round(r.version);
  }
  if (Array.isArray(r.sectionOrder)) {
    const so = r.sectionOrder.map((x) => cleanStr(x)).filter((x): x is string => Boolean(x));
    if (so.length > 0) out.sectionOrder = so;
  }
  if (r.sections && typeof r.sections === "object" && !Array.isArray(r.sections)) {
    const secs: Record<string, LayoutSectionOverride> = {};
    for (const [sk, sv] of Object.entries(r.sections as Record<string, unknown>)) {
      const parsed = parseSectionOverride(sv);
      if (parsed) secs[sk] = parsed;
    }
    if (Object.keys(secs).length > 0) out.sections = secs;
  }
  if (Array.isArray(r.customSections)) {
    const csecs: LayoutCustomSection[] = [];
    for (const item of r.customSections) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const cs = item as Record<string, unknown>;
      const id = cleanStr(cs.id);
      if (!id) continue;
      const base = parseSectionOverride(cs) || {};
      const entry: LayoutCustomSection = { id, ...base };
      const title = cleanStr(cs.title);
      if (title) entry.title = title;
      csecs.push(entry);
    }
    if (csecs.length > 0) out.customSections = csecs;
  }
  if (Array.isArray(r.insertedBlocks)) {
    const ibs: LayoutInsertedBlock[] = [];
    for (const item of r.insertedBlocks) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const b = item as Record<string, unknown>;
      const id = cleanStr(b.id);
      const type = cleanStr(b.type);
      const sectionId = cleanStr(b.sectionId);
      if (!id || !type || !VALID_BLOCK_TYPES.has(type) || !sectionId) continue;
      const dataObj: Record<string, string | number | boolean> = {};
      if (b.data && typeof b.data === "object" && !Array.isArray(b.data)) {
        for (const [dk, dv] of Object.entries(b.data as Record<string, unknown>)) {
          if (typeof dv === "string") dataObj[dk] = dv;
          else if (typeof dv === "number" && Number.isFinite(dv)) dataObj[dk] = dv;
          else if (typeof dv === "boolean") dataObj[dk] = dv;
        }
      }
      const entry: LayoutInsertedBlock = {
        id,
        type: type as LayoutInsertedBlock["type"],
        sectionId,
        data: dataObj,
      };
      const colStart = clampInt(b.colStart, 1, 12);
      if (colStart !== undefined) entry.colStart = colStart;
      const span = clampInt(b.span, 1, 12);
      if (span !== undefined) entry.span = span;
      const rowStart = clampInt(b.rowStart, 1, 60);
      if (rowStart !== undefined) entry.rowStart = rowStart;
      const rowSpan = clampInt(b.rowSpan, 1, 24);
      if (rowSpan !== undefined) entry.rowSpan = rowSpan;
      const zIndex = clampInt(b.zIndex, 1, 50);
      if (zIndex !== undefined) entry.zIndex = zIndex;
      const order = clampInt(b.order, -100, 500);
      if (order !== undefined) entry.order = order;
      if (b.hidden === true) entry.hidden = true;
      if (b.hideMobile === true) entry.hideMobile = true;
      if (b.hideDesktop === true) entry.hideDesktop = true;
      ibs.push(entry);
    }
    if (ibs.length > 0) out.insertedBlocks = ibs;
  }
  if (r.images && typeof r.images === "object" && !Array.isArray(r.images)) {
    const imgs: Record<string, LayoutImageOverride> = {};
    for (const [ik, iv] of Object.entries(r.images as Record<string, unknown>)) {
      const key = cleanStr(ik);
      if (!key || !iv || typeof iv !== "object" || Array.isArray(iv)) continue;
      const im = iv as Record<string, unknown>;
      const entry: LayoutImageOverride = {};
      const dx = clampInt(im.dx, -2000, 2000);
      if (dx !== undefined) entry.dx = dx;
      const dy = clampInt(im.dy, -2000, 2000);
      if (dy !== undefined) entry.dy = dy;
      const w = clampInt(im.w, 16, 2400);
      if (w !== undefined) entry.w = w;
      const h = clampInt(im.h, 16, 2400);
      if (h !== undefined) entry.h = h;
      const fit = cleanStr(im.fit);
      if (fit && (fit === "contain" || fit === "cover" || fit === "fill" || fit === "none")) entry.fit = fit;
      const rotate = clampInt(im.rotate, -360, 360);
      if (rotate !== undefined) entry.rotate = rotate;
      const zIndex = clampInt(im.zIndex, 1, 50);
      if (zIndex !== undefined) entry.zIndex = zIndex;
      if (typeof im.opacity === "number" && Number.isFinite(im.opacity)) {
        entry.opacity = Math.max(0, Math.min(1, im.opacity));
      }
      const borderRadius = clampInt(im.borderRadius, 0, 200);
      if (borderRadius !== undefined) entry.borderRadius = borderRadius;
      if (im.hidden === true) entry.hidden = true;
      if (Object.keys(entry).length > 0) imgs[key] = entry;
    }
    if (Object.keys(imgs).length > 0) out.images = imgs;
  }
  if (allowNestedSidebar && r.sidebarOverride) {
    const sb = parseLayoutOverride(r.sidebarOverride, false);
    if (sb) out.sidebarOverride = sb;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function parsePageOverride(raw: unknown): SiteCopyPageOverride | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: SiteCopyPageOverride = {};
  const title = cleanStr(r.title ?? r.Page_Title);
  const metaDescription = cleanStr(r.metaDescription ?? r.Meta_Description);
  const h1 = cleanStr(r.h1 ?? r.H1_Heading);
  const subtitle = cleanStr(r.subtitle ?? r.Subtitle);
  const navLabel = cleanStr(r.navLabel ?? r.Nav_Label);
  if (title) out.title = title;
  if (metaDescription) out.metaDescription = metaDescription;
  if (h1) out.h1 = h1;
  if (subtitle) out.subtitle = subtitle;
  if (navLabel) out.navLabel = navLabel;

  const rawHeadings = r.headings ?? r.Heading_Overrides;
  if (rawHeadings) {
    let parsed: unknown = rawHeadings;
    if (typeof rawHeadings === "string") {
      try {
        parsed = JSON.parse(rawHeadings);
      } catch {
        parsed = null;
      }
    }
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const cleanHeadings: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        const s = cleanStr(v);
        if (s) cleanHeadings[k] = s;
      }
      if (Object.keys(cleanHeadings).length > 0) {
        out.headings = cleanHeadings;
      }
    }
  }

  const rawBlocks = r.blocks;
  if (rawBlocks && typeof rawBlocks === "object" && !Array.isArray(rawBlocks)) {
    const cleanBlocks: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawBlocks as Record<string, unknown>)) {
      const s = cleanStr(v);
      if (s) cleanBlocks[k] = s;
    }
    if (Object.keys(cleanBlocks).length > 0) {
      out.blocks = cleanBlocks;
    }
  }

  const rawRichBlocks = r.richBlocks;
  if (rawRichBlocks && typeof rawRichBlocks === "object" && !Array.isArray(rawRichBlocks)) {
    const cleanRich: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawRichBlocks as Record<string, unknown>)) {
      const s = cleanStr(v);
      if (s) cleanRich[k] = s;
    }
    if (Object.keys(cleanRich).length > 0) {
      out.richBlocks = cleanRich;
    }
  }

  const rawStyles = r.styles;
  if (rawStyles && typeof rawStyles === "object" && !Array.isArray(rawStyles)) {
    const cleanStyles: Record<string, Record<string, string | number | boolean>> = {};
    for (const [sel, styleVal] of Object.entries(rawStyles as Record<string, unknown>)) {
      if (!styleVal || typeof styleVal !== "object" || Array.isArray(styleVal)) continue;
      const entry: Record<string, string | number | boolean> = {};
      for (const [prop, pv] of Object.entries(styleVal as Record<string, unknown>)) {
        if (typeof pv === "string") {
          const t = pv.trim();
          if (t) entry[prop] = t;
        } else if (typeof pv === "number" && Number.isFinite(pv)) {
          entry[prop] = pv;
        } else if (typeof pv === "boolean") {
          entry[prop] = pv;
        }
      }
      if (Object.keys(entry).length > 0) {
        cleanStyles[sel] = entry;
      }
    }
    if (Object.keys(cleanStyles).length > 0) {
      out.styles = cleanStyles;
    }
  }

  if (r.layout) {
    const parsedLayout = parseLayoutOverride(r.layout, true);
    if (parsedLayout) {
      out.layout = parsedLayout;
    }
  }

  return Object.keys(out).length > 0 ? out : null;
}

export async function getSiteCopyPayload(
  db: D1Database,
  pathname: string,
): Promise<SiteCopyClientPayload> {
  const normPath = normalizeSiteCopyPath(pathname);
  const empty: SiteCopyClientPayload = { path: normPath, page: null, sidebar: null, nav: {} };
  try {
    const row = await db
      .prepare("SELECT bucket_json FROM curator_overrides WHERE dataset_key = 'site_copy'")
      .first<{ bucket_json: string }>();
    if (!row?.bucket_json) return empty;
    const bucket = JSON.parse(row.bucket_json) as { patches?: Record<string, unknown> };
    const patches = bucket?.patches && typeof bucket.patches === "object" ? bucket.patches : {};

    const nav: Record<string, string> = {};
    let page: SiteCopyPageOverride | null = null;
    let sidebar: SiteLayoutOverride | null = null;

    for (const [rawKey, rawVal] of Object.entries(patches)) {
      if (rawKey === "__sidebar__") {
        const parsedSb = parsePageOverride(rawVal);
        if (parsedSb?.layout) sidebar = parsedSb.layout;
        continue;
      }
      const key = normalizeSiteCopyPath(rawKey);
      const parsed = parsePageOverride(rawVal);
      if (!parsed) continue;
      if (parsed.navLabel) {
        nav[key] = parsed.navLabel;
      }
      if (key === normPath) {
        page = parsed;
      }
    }

    return { path: normPath, page, sidebar, nav };
  } catch {
    return empty;
  }
}

const SAFE_CSS_ID_RE = /^#[a-zA-Z_][a-zA-Z0-9_-]{0,80}$/;
const SAFE_MAIN_NTH_RE = /^sec:(\d{1,3})$/;
const SAFE_SIDEBAR_NTH_RE = /^sidebar:(\d{1,3})$/;

function layoutKeyToEarlySelector(key: string): string | null {
  if (SAFE_CSS_ID_RE.test(key)) return key;
  const mainMatch = key.match(SAFE_MAIN_NTH_RE);
  if (mainMatch) {
    const n = Number(mainMatch[1]);
    return `main.main-content > :nth-child(${n}), main > :nth-child(${n})`;
  }
  const sbMatch = key.match(SAFE_SIDEBAR_NTH_RE);
  if (sbMatch) {
    const n = Number(sbMatch[1]);
    return `#sidebar-container .gh-sidebar-list > .sidebar-card:nth-child(${n})`;
  }
  if (key === "hero") {
    return `.wcpp-dynamic-hero, .hero-card, .wcpp-page-banner, .plant-hero-banner`;
  }
  return null;
}

export function buildLayoutEarlyPaintCss(payload: SiteCopyClientPayload): string {
  const rulesAll: string[] = [];
  const rulesMobile: string[] = [];
  const rulesDesktop: string[] = [];

  const collectFromLayout = (layout: SiteLayoutOverride | null | undefined) => {
    if (!layout?.sections) return;
    for (const [key, sec] of Object.entries(layout.sections)) {
      const sel = layoutKeyToEarlySelector(key);
      if (!sel) continue;
      const scoped = sel
        .split(",")
        .map((s) => `body:not(.wcpp-layout-editing) ${s.trim()}`)
        .join(", ");
      if (sec.hidden) {
        rulesAll.push(`${scoped} { display: none !important; }`);
      } else {
        if (sec.hideMobile) rulesMobile.push(`${scoped} { display: none !important; }`);
        if (sec.hideDesktop) rulesDesktop.push(`${scoped} { display: none !important; }`);
      }
    }
  };

  collectFromLayout(payload.page?.layout);
  const activeSidebar = payload.page?.layout?.sidebarOverride || payload.sidebar;
  collectFromLayout(activeSidebar);

  if (rulesAll.length === 0 && rulesMobile.length === 0 && rulesDesktop.length === 0) {
    return "";
  }
  const chunks: string[] = [];
  if (rulesAll.length > 0) chunks.push(rulesAll.join("\n"));
  if (rulesMobile.length > 0) {
    chunks.push(`@media (max-width: 768px) {\n${rulesMobile.join("\n")}\n}`);
  }
  if (rulesDesktop.length > 0) {
    chunks.push(`@media (min-width: 769px) {\n${rulesDesktop.join("\n")}\n}`);
  }
  return `<style id="wcpp-layout-early-css">${chunks.join("\n")}</style>`;
}

export function serializeSiteCopyForClient(payload: SiteCopyClientPayload): string {
  return JSON.stringify(payload)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

export function applySiteCopyRewriter(
  rewriter: HTMLRewriter,
  payload: SiteCopyClientPayload,
): HTMLRewriter {
  const page = payload.page;
  if (!page) return rewriter;

  if (page.title) {
    const newTitle = page.title;
    rewriter.on("title", {
      element(el) {
        el.setInnerContent(newTitle);
      },
    });
    rewriter.on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute("content", newTitle);
      },
    });
    rewriter.on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute("content", newTitle);
      },
    });
  }

  if (page.metaDescription) {
    const newDesc = page.metaDescription;
    rewriter.on('meta[name="description"]', {
      element(el) {
        el.setAttribute("content", newDesc);
      },
    });
    rewriter.on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute("content", newDesc);
      },
    });
    rewriter.on('meta[name="twitter:description"]', {
      element(el) {
        el.setAttribute("content", newDesc);
      },
    });
  }

  if (page.h1) {
    const newH1 = page.h1;
    let seenH1 = false;
    rewriter.on("h1", {
      element(el) {
        if (seenH1) return;
        seenH1 = true;
        el.setInnerContent(newH1);
      },
    });
  }

  if (page.headings && Object.keys(page.headings).length > 0) {
    const headings = page.headings;
    let h2Idx = 0;
    let h3Idx = 0;
    rewriter.on("h2", {
      element(el) {
        const key = `h2:${h2Idx++}`;
        if (headings[key]) {
          el.setInnerContent(headings[key]);
        }
      },
    });
    rewriter.on("h3", {
      element(el) {
        const key = `h3:${h3Idx++}`;
        if (headings[key]) {
          el.setInnerContent(headings[key]);
        }
      },
    });
  }

  return rewriter;
}
