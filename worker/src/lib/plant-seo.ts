import { PLANTS_SEO_INDEX } from "../data/plants-seo-index";

const BASE_URL = "https://www.plantproject.ca";

export interface PlantSeoPayload {
  slug: string;
  title: string;
  description: string;
  canonicalUrl: string;
  jsonLdScript: string;
}

function escapeAttr(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function buildPlantSeoMeta(rawSlug: string | null | undefined): PlantSeoPayload | null {
  if (!rawSlug) return null;
  const slug = rawSlug.trim().toLowerCase();
  const entry = PLANTS_SEO_INDEX[slug];
  if (!entry) return null;

  const common = entry.commonName || entry.latinName;
  const latin = entry.latinName;
  const title = `${common} (${latin}) – BC Native Plant Profile | West Coast Plant Project`;
  const description = entry.description;
  const canonicalUrl = `${BASE_URL}/plants.html?plant=${encodeURIComponent(slug)}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: title,
        description,
        isPartOf: { "@id": `${BASE_URL}/#website` },
        inLanguage: "en-CA",
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${BASE_URL}/` },
          {
            "@type": "ListItem",
            position: 2,
            name: "BC Native Plant Field Guide",
            item: `${BASE_URL}/plants.html`,
          },
          { "@type": "ListItem", position: 3, name: `${common} (${latin})`, item: canonicalUrl },
        ],
      },
      {
        "@type": "Taxon",
        "@id": `${canonicalUrl}#taxon`,
        name: common,
        scientificName: latin,
        alternateName: common !== latin ? [common, latin] : [latin],
        ...(entry.family
          ? {
              parentTaxon: {
                "@type": "Taxon",
                name: entry.family,
                taxonRank: "family",
              },
            }
          : {}),
        taxonRank: "species",
        description,
        url: canonicalUrl,
      },
    ],
  };

  const jsonLdScript = `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>`;

  return {
    slug,
    title,
    description,
    canonicalUrl,
    jsonLdScript,
  };
}

export function applyPlantSeoRewriter(rewriter: HTMLRewriter, meta: PlantSeoPayload): HTMLRewriter {
  return rewriter
    .on("title", {
      element(el) {
        el.setInnerContent(meta.title);
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute("content", meta.description);
      },
    })
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute("href", meta.canonicalUrl);
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute("content", meta.title);
      },
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute("content", meta.description);
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute("content", meta.canonicalUrl);
      },
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute("content", meta.title);
      },
    })
    .on('meta[name="twitter:description"]', {
      element(el) {
        el.setAttribute("content", meta.description);
      },
    })
    .on("head", {
      element(el) {
        el.append(meta.jsonLdScript, { html: true });
      },
    });
}

export { escapeAttr };
