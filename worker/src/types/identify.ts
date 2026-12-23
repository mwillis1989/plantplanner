export type IdentificationConfidence = "high" | "medium" | "low";

export type IdentificationTaxonRank = "species" | "genus" | "family" | "order";

export type IdentificationRiskLevel =
  | "harmless"
  | "caution_bite_or_sting"
  | "medically_significant";

export type IdentificationEcologicalRole =
  | "pollinator"
  | "predator"
  | "decomposer"
  | "herbivore"
  | "parasitoid"
  | "scavenger";

export interface IdentificationTaxon {
  common_name: string;
  scientific_name: string;
  taxon_rank: IdentificationTaxonRank;
  order: string;
  family: string;
}

export interface IdentificationSafety {
  risk_level: IdentificationRiskLevel;
  summary: string;
}

export interface CuriosityCard {
  one_line_hook: string;
  ecological_role: IdentificationEcologicalRole;
  habitat_and_diet: string;
  fun_facts: string[];
  look_alikes: string[];
}

export interface InsectIdentificationResult {
  is_arthropod: boolean;
  rejection_reason?: string;
  confidence_level: IdentificationConfidence;
  identification: IdentificationTaxon;
  safety: IdentificationSafety;
  curiosity_card: CuriosityCard;
}

export interface IdentifyQuotaStatus {
  used: number;
  limit: number;
  remaining: number;
  dayUtc: string;
  isPro: boolean;
  canSaveHistory: boolean;
}

export interface SavedIdentificationRecord {
  id: string;
  subjectType: "insect" | "plant";
  photoUrl: string | null;
  locationLabel: string | null;
  matchedTaxaUrl: string | null;
  createdAt: string;
  result: InsectIdentificationResult;
}
