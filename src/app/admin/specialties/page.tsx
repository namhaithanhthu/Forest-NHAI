import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { listSpecialtiesAdmin } from "@/lib/specialties";
import { AdminShell } from "@/components/admin/AdminShell";
import { Flash } from "@/components/admin/Flash";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Specialties admin", robots: { index: false } };

type Props = { searchParams: Promise<{ error?: string; ok?: string }> };

const STATUS: Record<string, [string, string]> = {
  verified: ["badge-ok", "Verified"],
  unverified: ["badge-warn", "Unverified"],
  rejected: ["badge-danger", "Rejected"],
};

export default async function AdminSpecialtiesPage({ searchParams }: Props) {
  await requireAdmin();
  const sp = await searchParams;
  const specialties = listSpecialtiesAdmin();

  return (
    <AdminShell active="specialties">
      <div className="stack">
        <Flash error={sp.error} ok={sp.ok} />
        <div className="spread">
          <p className="muted small" style={{ margin: 0 }}>
            Every specialty needs a source. Only <strong>verified</strong> ones are shown at{" "}
            <Link href="/specialties" target="_blank">
              /specialties
            </Link>
            .
          </p>
          <Link href="/admin/specialties/new" className="btn btn-primary btn-sm">
            + Add specialty
          </Link>
        </div>

        {specialties.length === 0 ? (
          <div className="card empty">No specialties yet. Add one with its source.</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Specialty</th>
                  <th>Area</th>
                  <th>Claim</th>
                  <th>Foods</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {specialties.map((s) => {
                  const [cls, label] = STATUS[s.status];
                  return (
                    <tr key={s.id}>
                      <td>
                        {s.name}
                        <div className="small muted">{s.sourceTitle}</div>
                      </td>
                      <td>{s.area}</td>
                      <td className="small">{s.claimType === "origin" ? "Origin" : "Popular today"}</td>
                      <td className="small">{s.foods.map((f) => f.name).join(", ")}</td>
                      <td>
                        <span className={`badge ${cls}`}>{label}</span>
                      </td>
                      <td>
                        <Link href={`/admin/specialties/${s.id}`} className="btn btn-sm">
                          Edit
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
