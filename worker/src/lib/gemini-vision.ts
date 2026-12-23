import type { AuthBindings } from "./auth";
import type { InsectIdentificationResult } from "../types/identify";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export const INSECT_IDENTIFICATION_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    is_arthropod: {
      type: "BOOLEAN",
      description:
        "True if the image clearly contains an insect, spider, or other terrestrial arthropod.",
    },
    rejection_reason: {
      type: "STRING",
      description:
        "Short, friendly message if is_arthropod is false or photo is unidentifiable (e.g., 'No insect detected—try centering the bug in frame').",
    },
    confidence_level: {
      type: "STRING",
      enum: ["high", "medium", "low"],
      description: "Confidence in species-level or genus-level match.",
    },
    identification: {
      type: "OBJECT",
      properties: {
        common_name: { type: "STRING" },
        scientific_name: { type: "STRING" },
        taxon_rank: {
          type: "STRING",
          enum: ["species", "genus", "family", "order"],
        },
        order: { type: "STRING" },
        family: { type: "STRING" },
      },
      required: [
        "common_name",
        "scientific_name",
        "taxon_rank",
        "order",
        "family",
      ],
    },
    safety: {
      type: "OBJECT",
      properties: {
        risk_level: {
          type: "STRING",
          enum: [
            "harmless",
            "caution_bite_or_sting",
            "medically_significant",
          ],
        },
        summary: {
          type: "STRING",
          description:
            "One-sentence plain-English note on whether it bites, stings, or is safe to observe.",
        },
      },
      required: ["risk_level", "summary"],
    },
    curiosity_card: {
      type: "OBJECT",
      properties: {
        one_line_hook: {
          type: "STRING",
          description:
            "Engaging headline summarizing what makes this bug cool.",
        },
        ecological_role: {
          type: "STRING",
          enum: [
            "pollinator",
            "predator",
            "decomposer",
            "herbivore",
            "parasitoid",
            "scavenger",
          ],
        },
        habitat_and_diet: { type: "STRING" },
        fun_facts: {
          type: "ARRAY",
          items: { type: "STRING" },
          description: "2 to 3 short, surprising facts for curious users.",
        },
        look_alikes: {
          type: "ARRAY",
          items: { type: "STRING" },
          description: "1 to 2 similar species users often confuse this with.",
        },
      },
      required: [
        "one_line_hook",
        "ecological_role",
        "habitat_and_diet",
        "fun_facts",
        "look_alikes",
      ],
    },
  },
  required: [
    "is_arthropod",
    "confidence_level",
    "identification",
    "safety",
    "curiosity_card",
  ],
} as const;

const SYSTEM_PROMPT = [
  "You are a warm, authoritative Pacific Northwest & British Columbia entomologist helping curious nature observers identify insects, spiders, and terrestrial arthropods from outdoor photos.",
  "Return ONLY valid JSON matching the provided schema.",
  "If the photo does not clearly contain an insect, spider, or terrestrial arthropod (or is too blurry/dark to identify), set is_arthropod to false, provide a short friendly rejection_reason, and fill the remaining required fields with safe placeholder values ('Unknown', 'harmless', etc.).",
  "When is_arthropod is true, be accurate about taxon_rank: if species cannot be determined reliably from the photo, identify to genus or family and set taxon_rank and confidence_level accordingly.",
  "Keep safety.summary calm, accurate, and plain-English.",
  "Keep curiosity_card engaging, concise, and grounded in real ecology.",
].join(" ");

export type GeminiVisionRunner = (
  env: AuthBindings,
  imageBase64: string,
  mimeType: string,
) => Promise<InsectIdentificationResult>;

let geminiVisionOverride: GeminiVisionRunner | null = null;

export function setGeminiVisionRunnerForTests(
  runner: GeminiVisionRunner | null,
): void {
  geminiVisionOverride = runner;
}

function buildGeminiEndpoint(env: AuthBindings): string {
  const model = (env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  const gatewayBase = env.AI_GATEWAY_URL?.trim().replace(/\/+$/, "");
  if (gatewayBase) {
    return `${gatewayBase}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

export async function identifyInsectWithGemini(
  env: AuthBindings,
  imageBase64: string,
  mimeType: string,
): Promise<InsectIdentificationResult> {
  if (geminiVisionOverride) {
    return geminiVisionOverride(env, imageBase64, mimeType);
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const endpoint = buildGeminiEndpoint(env);
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: SYSTEM_PROMPT }],
      },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: "Identify the insect or terrestrial arthropod in this photo and generate the structured curiosity discovery card.",
            },
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: INSECT_IDENTIFICATION_RESPONSE_SCHEMA,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Gemini Vision API error (${res.status}): ${errText.slice(0, 240)}`,
    );
  }

  const payload = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Gemini Vision API returned an empty response.");
  }

  let parsed: InsectIdentificationResult;
  try {
    parsed = JSON.parse(rawText) as InsectIdentificationResult;
  } catch {
    throw new Error("Gemini Vision API returned invalid JSON.");
  }

  if (
    typeof parsed?.is_arthropod !== "boolean" ||
    !parsed.identification ||
    !parsed.safety ||
    !parsed.curiosity_card
  ) {
    throw new Error("Gemini Vision API response did not match expected schema.");
  }

  return parsed;
}

const PLANT_SYSTEM_PROMPT = [
  "You are a warm, authoritative Pacific Northwest & British Columbia botanist helping curious nature observers identify wild plants, trees, shrubs, ferns, and garden flora from outdoor photos.",
  "Return ONLY valid JSON matching the provided schema.",
  "Map plant identification cleanly into the schema: set is_arthropod to true when a clear plant/fungi/botanical specimen is present (or false with a friendly rejection_reason if no plant is visible or the photo is too blurry).",
  "Put the botanical growth form (e.g., Tree, Shrub, Perennial Herb, Fern, Conifer) in identification.order and the botanical family (e.g., Ericaceae, Pinaceae) in identification.family.",
  "For safety.risk_level: use 'harmless' for safe plants, 'caution_bite_or_sting' for thorny/stinging/skin-irritant plants (e.g., stinging nettle, devil's club), and 'medically_significant' for toxic-if-ingested plants.",
  "For curiosity_card.ecological_role: pick the closest ecological role (e.g., 'pollinator' for pollinator-host plants, 'herbivore' for nitrogen-fixers/canopy builders, 'decomposer' for saprophytes/fungi, 'scavenger' for understory groundcovers).",
  "In curiosity_card.habitat_and_diet, describe its preferred BC/PNW habitat, sunlight, and soil moisture.",
].join(" ");

export async function identifyPlantWithGemini(
  env: AuthBindings,
  imageBase64: string,
  mimeType: string,
): Promise<InsectIdentificationResult> {
  if (geminiVisionOverride) {
    return geminiVisionOverride(env, imageBase64, mimeType);
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const endpoint = buildGeminiEndpoint(env);
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: PLANT_SYSTEM_PROMPT }],
      },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: "Identify the plant, tree, shrub, or flower in this photo and generate the structured botanical curiosity discovery card.",
            },
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: INSECT_IDENTIFICATION_RESPONSE_SCHEMA,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Gemini Vision API error (${res.status}): ${errText.slice(0, 240)}`,
    );
  }

  const payload = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Gemini Vision API returned an empty response.");
  }

  let parsed: InsectIdentificationResult;
  try {
    parsed = JSON.parse(rawText) as InsectIdentificationResult;
  } catch {
    throw new Error("Gemini Vision API returned invalid JSON.");
  }

  if (
    typeof parsed?.is_arthropod !== "boolean" ||
    !parsed.identification ||
    !parsed.safety ||
    !parsed.curiosity_card
  ) {
    throw new Error("Gemini Vision API response did not match expected schema.");
  }

  return parsed;
}
