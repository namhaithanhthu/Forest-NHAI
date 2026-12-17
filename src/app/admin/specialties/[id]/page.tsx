import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { config } from "@/lib/config";
import { getSpecialtyAdmin } from "@/lib/specialties";
import { AdminShell } from "@/components/admin/AdminShell";
import { Flash } from "@/components/admin/Flash";
import { SpecialtyFields } from "@/components/admin/SpecialtyFields";
import { deleteSpecialtyAction, updateSpecialtyAction } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Edit specialty", robots: { index: false } };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> };

export default async function EditSpecialtyPage({ params, searchParams }: Props) {
  await requireAdmin();
  const s = getSpecialtyAdmin(Number((await params).id));
  if (!s) notFound();
  const sp = await searchParams;
  const foods = getDb().prepare("SELECT id, name, active FROM foods ORDER BY name").all() as {
    id: number;
    name: string;
    active: number;
  }[];

  return (
    <AdminShell active="specialties">
      <div className="stack form-narrow">
        <Flash error={sp.error} ok={sp.ok} />
        <div>
          <Link href="/admin/specialties" className="small">
            ← All specialties
          </Link>
          <h2 style={{ margin: "0.25rem 0" }}>{s.name}</h2>
          <div className="row small muted">
            <span>Verified: {s.verifiedAt?.slice(0, 10) ?? "not yet"}</span>
            {s.status === "verified" && (
              <Link href={`/specialties/${s.slug}`} target="_blank">
                View public page
              </Link>
            )}
          </div>
        </div>
        <form action={updateSpecialtyAction} className="card">
          <input type="hidden" name="id" value={s.id} />
          <SpecialtyFields specialty={s} foods={foods} areas={config.specialties.areas} />
          <button type="submit" className="btn btn-primary">
            Save changes
          </button>
        </form>
        <form action={deleteSpecialtyAction}>
          <input type="hidden" name="id" value={s.id} />
          <button type="submit" className="btn btn-danger btn-sm">
            Delete specialty
          </button>
          <span className="hint" style={{ marginLeft: "0.5rem" }}>
            Prefer “Rejected” to keep a record of a source that did not hold up.
          </span>
        </form>
      </div>
    </AdminShell>
  );
}
