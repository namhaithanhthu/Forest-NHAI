// Local specialty rules (US-019, BR-047, BR-048). Pure functions, no database.

import { config } from "./config";

export const SPECIALTY_STATUSES = ["unverified", "verified", "rejected"] as const;
export type SpecialtyStatus = (typeof SPECIALTY_STATUSES)[number];

/**
 * BR-048: keep historical origin apart from current local popularity.
 * - origin: sources say the dish comes from this area.
 * - local_popularity: sources say the dish is widely eaten or known here today,
 *   without claiming where it started.
 */
export const CLAIM_TYPES = ["origin", "local_popularity"] as const;
export type ClaimType = (typeof CLAIM_TYPES)[number];

export type SpecialtyInput = {
  name: string;
  description: string;
  area: string;
  claimType: ClaimType;
  sourceTitle: string;
  sourceUrl: string | null;
  status: SpecialtyStatus;
  notes: string | null;
  foodIds: number[];
};

export class SpecialtyInputError extends Error {}

function text(form: FormData, key: string, max: number, label: string, required: boolean): string | null {
  const v = form.get(key);
  const t = typeof v === "string" ? v.trim() : "";
  if (!t) {
    if (required) throw new SpecialtyInputError(`${label} is required.`);
    return null;
  }
  if (t.length > max) throw new SpecialtyInputError(`${label} is too long (max ${max} characters).`);
  return t;
}

/** Only http(s) links, so a source can never be a javascript: or data: URL. */
export function parseSourceUrl(raw: string | null): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SpecialtyInputError("Source link must be a full web address starting with https://");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new SpecialtyInputError("Source link must start with https:// or http://");
  }
  return url.toString();
}

/** Server-side validation of the admin form (BR-059). */
export function parseSpecialtyInput(form: FormData, areas: readonly string[] = config.specialties.areas): SpecialtyInput {
  const name = text(form, "name", 100, "Name", true)!;
  const description = text(form, "description", 1000, "Description", true)!;

  const area = form.get("area");
  if (typeof area !== "string" || !areas.includes(area)) throw new SpecialtyInputError("Choose a supported area.");

  const claimType = form.get("claimType");
  if (!(CLAIM_TYPES as readonly unknown[]).includes(claimType)) {
    throw new SpecialtyInputError("Say whether the source supports the origin or current local popularity.");
  }

  // BR-048: no claim without a source, whatever the status.
  const sourceTitle = text(form, "sourceTitle", 300, "Source", true)!;
  const sourceUrl = parseSourceUrl(text(form, "sourceUrl", 500, "Source link", false));

  const status = form.get("status");
  if (!(SPECIALTY_STATUSES as readonly unknown[]).includes(status)) throw new SpecialtyInputError("Choose a valid status.");

  const foodIds = [
    ...new Set(
      form
        .getAll("foodIds")
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ];
  if (foodIds.length === 0) throw new SpecialtyInputError("Choose at least one related food.");
  if (foodIds.length > 20) throw new SpecialtyInputError("Choose at most 20 related foods.");

  return {
    name,
    description,
    area,
    claimType: claimType as ClaimType,
    sourceTitle,
    sourceUrl,
    status: status as SpecialtyStatus,
    notes: text(form, "notes", 1000, "Notes", false),
    foodIds,
  };
}

/** Only verified specialties are shown to users. */
export function isPublicSpecialty(status: SpecialtyStatus): boolean {
  return status === "verified";
}

/** Public wording for a claim. It never says more than the claim type allows. */
export function claimLabel(claimType: ClaimType, area: string): string {
  return claimType === "origin" ? `Originated in ${area}, according to the source` : `Popular in ${area} today`;
}
