import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { config } from "@/lib/config";
import { AdminShell } from "@/components/admin/AdminShell";
import { Flash } from "@/components/admin/Flash";
import { SpecialtyFields } from "@/components/admin/SpecialtyFields";
import { createSpecialtyAction } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add specialty", robots: { index: false } };

type Props = { searchParams: Promise<{ error?: string }> };

export default async function NewSpecialtyPage({ searchParams }: Props) {
  await requireAdmin();
  const sp = await searchParams;
  const foods = getDb().prepare("SELECT id, name, active FROM foods ORDER BY name").all() as {
    id: number;
    name: string;
    active: number;
  }[];

  return (
    <AdminShell active="specialties">
      <div className="stack form-narrow">
        <Flash error={sp.error} />
        <h2 style={{ margin: 0 }}>Add a local specialty</h2>
        <form action={createSpecialtyAction} className="card">
          <SpecialtyFields foods={foods} areas={config.specialties.areas} />
          <button type="submit" className="btn btn-primary">
            Save specialty
          </button>
        </form>
      </div>
    </AdminShell>
  );
}
