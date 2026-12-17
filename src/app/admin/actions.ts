"use server";

// Admin server actions. Every action re-checks the admin session on the
// server (BR-057, BR-058) and validates input on the server (BR-059).

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { checkPassword, createSession, destroySession, requireAdmin, adminEnabled } from "@/lib/auth";
import {
  createFood,
  createLink,
  deleteLink,
  parseLinkInput,
  queueIds,
  setFoodActive,
  updateLink,
  ValidationError,
} from "@/lib/admin-data";
import { nextInQueue, parseQueueParams, queueQuery } from "@/lib/queue";
import { parseSpecialtyInput, SpecialtyInputError } from "@/lib/specialty";
import { createSpecialty, deleteSpecialty, updateSpecialty } from "@/lib/specialties";

function back(path: string, key: "error" | "ok", message: string): never {
  const sep = path.includes("?") ? "&" : "?";
  redirect(`${path}${sep}${key}=${encodeURIComponent(message)}`);
}

function errorMessage(err: unknown): string {
  if (err instanceof ValidationError || err instanceof SpecialtyInputError) return err.message;
  console.error("[admin]", err);
  return "Something went wrong. Please try again.";
}

// Very small in-memory limiter for login attempts (per server process).
const attempts = new Map<string, { n: number; until: number }>();

export async function loginAction(formData: FormData) {
  if (!adminEnabled()) back("/admin/login", "error", "Admin is disabled. Set ADMIN_PASSWORD in .env.local.");
  const key = "global";
  const a = attempts.get(key);
  if (a && a.until > Date.now() && a.n >= 5) back("/admin/login", "error", "Too many attempts. Wait a minute and try again.");
  const password = String(formData.get("password") ?? "");
  if (!checkPassword(password)) {
    const cur = a && a.until > Date.now() ? a : { n: 0, until: Date.now() + 60_000 };
    attempts.set(key, { n: cur.n + 1, until: cur.until });
    back("/admin/login", "error", "Wrong password.");
  }
  attempts.delete(key);
  await createSession();
  redirect("/admin");
}

export async function logoutAction() {
  await destroySession();
  redirect("/admin/login");
}

function id(v: FormDataEntryValue | null): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new ValidationError("Invalid id.");
  return n;
}

export async function createLinkAction(formData: FormData) {
  await requireAdmin();
  let linkId: number;
  try {
    linkId = createLink(id(formData.get("restaurantId")), id(formData.get("foodId")), parseLinkInput(formData));
  } catch (err) {
    const rq = String(formData.get("rq") ?? "");
    back(`/admin/links/new?rq=${encodeURIComponent(rq)}&restaurantId=${formData.get("restaurantId") ?? ""}`, "error", errorMessage(err));
  }
  revalidatePath("/", "layout");
  back(`/admin/links/${linkId}`, "ok", "Link saved.");
}

export async function updateLinkAction(formData: FormData) {
  await requireAdmin();
  const linkId = Number(formData.get("id"));
  // Queue context from the list page, re-parsed so only known values reach the redirect.
  const rawQueue = formData.get("queue");
  const queue = typeof rawQueue === "string" && rawQueue ? parseQueueParams(Object.fromEntries(new URLSearchParams(rawQueue))) : null;
  const qs = queue ? `?${queueQuery(queue)}` : "";
  // Work out the next link before saving: a verified link leaves the unverified queue.
  const nextId = queue && formData.get("intent") === "next" ? nextInQueue(queueIds(queue), linkId) : undefined;
  try {
    updateLink(id(formData.get("id")), parseLinkInput(formData));
  } catch (err) {
    back(`/admin/links/${linkId}${qs}`, "error", errorMessage(err));
  }
  revalidatePath("/", "layout");
  if (queue && nextId) back(`/admin/links/${nextId}${qs}`, "ok", "Saved. Here is the next link.");
  if (queue && nextId === null) back(`/admin${qs}`, "ok", "Saved. You reached the end of this list.");
  back(`/admin/links/${linkId}${qs}`, "ok", "Changes saved.");
}

export async function deleteLinkAction(formData: FormData) {
  await requireAdmin();
  try {
    deleteLink(id(formData.get("id")));
  } catch (err) {
    back("/admin", "error", errorMessage(err));
  }
  revalidatePath("/", "layout");
  back("/admin", "ok", "Link deleted.");
}

export async function createFoodAction(formData: FormData) {
  await requireAdmin();
  let name: string;
  try {
    name = createFood(formData);
  } catch (err) {
    back("/admin/foods", "error", errorMessage(err));
  }
  revalidatePath("/", "layout");
  back("/admin/foods", "ok", `Added ${name}.`);
}

export async function toggleFoodAction(formData: FormData) {
  await requireAdmin();
  try {
    setFoodActive(id(formData.get("id")), formData.get("active") === "1");
  } catch (err) {
    back("/admin/foods", "error", errorMessage(err));
  }
  revalidatePath("/", "layout");
  back("/admin/foods", "ok", "Food updated.");
}

// Local specialties (US-019, BR-047, BR-048)

export async function createSpecialtyAction(formData: FormData) {
  await requireAdmin();
  let specialtyId: number;
  try {
    specialtyId = createSpecialty(parseSpecialtyInput(formData));
  } catch (err) {
    back("/admin/specialties/new", "error", errorMessage(err));
  }
  revalidatePath("/", "layout");
  back(`/admin/specialties/${specialtyId}`, "ok", "Specialty saved.");
}

export async function updateSpecialtyAction(formData: FormData) {
  await requireAdmin();
  const specialtyId = Number(formData.get("id"));
  try {
    updateSpecialty(id(formData.get("id")), parseSpecialtyInput(formData));
  } catch (err) {
    back(`/admin/specialties/${Number.isInteger(specialtyId) && specialtyId > 0 ? specialtyId : ""}`, "error", errorMessage(err));
  }
  revalidatePath("/", "layout");
  back(`/admin/specialties/${specialtyId}`, "ok", "Changes saved.");
}

export async function deleteSpecialtyAction(formData: FormData) {
  await requireAdmin();
  try {
    deleteSpecialty(id(formData.get("id")));
  } catch (err) {
    back("/admin/specialties", "error", errorMessage(err));
  }
  revalidatePath("/", "layout");
  back("/admin/specialties", "ok", "Specialty deleted.");
}
