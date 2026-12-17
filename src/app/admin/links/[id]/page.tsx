import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { getLink, queueIds } from "@/lib/admin-data";
import { nextInQueue, parseQueueParams, queueQuery } from "@/lib/queue";
import { AdminShell, StatusBadge } from "@/components/admin/AdminShell";
import { Flash } from "@/components/admin/Flash";
import { LinkFields } from "@/components/admin/LinkFields";
import { deleteLinkAction, updateLinkAction } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Edit link", robots: { index: false } };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string; filter?: string; foodId?: string; q?: string; sort?: string }>;
};

export default async function EditLinkPage({ params, searchParams }: Props) {
  await requireAdmin();
  const link = getLink(Number((await params).id));
  if (!link) notFound();
  const sp = await searchParams;
  // Opened from the list: keep the admin's place in the verification queue (US-025).
  const inQueue = !!sp.filter;
  const queue = parseQueueParams(sp);
  const qs = queueQuery(queue);
  const ids = inQueue ? queueIds(queue) : [];
  const position = ids.indexOf(link.id);
  const nextId = inQueue ? nextInQueue(ids, link.id) : null;

  return (
    <AdminShell active="links">
      <div className="stack form-narrow">
        <Flash error={sp.error} ok={sp.ok} />
        {inQueue && (
          <div className="spread small">
            <Link href={`/admin?${qs}`}>← Back to list</Link>
            <span className="row">
              <span className="muted">
                {position >= 0 ? `${position + 1} of ${ids.length} in this list` : `${ids.length} left in this list`}
              </span>
              {nextId && (
                <Link href={`/admin/links/${nextId}?${qs}`} className="btn btn-sm">
                  Skip →
                </Link>
              )}
            </span>
          </div>
        )}
        <div>
          <h2 style={{ marginBottom: "0.25rem" }}>
            {link.restaurantName} → {link.foodName}
          </h2>
          <div className="row small muted">
            <StatusBadge status={link.effectiveStatus} />
            <span>Last checked: {link.lastCheckedAt?.slice(0, 10) ?? "never"}</span>
            <Link href={`/restaurants/${link.restaurantId}`} target="_blank">
              View public page
            </Link>
          </div>
        </div>
        <form action={updateLinkAction} className="card">
          <input type="hidden" name="id" value={link.id} />
          {inQueue && <input type="hidden" name="queue" value={qs} />}
          <LinkFields link={link} />
          <div className="row">
            {inQueue && (
              <button type="submit" name="intent" value="next" className="btn btn-primary">
                {nextId ? "Save and next" : "Save and finish"}
              </button>
            )}
            <button type="submit" name="intent" value="stay" className={`btn ${inQueue ? "" : "btn-primary"}`}>
              Save changes
            </button>
          </div>
        </form>
        <form action={deleteLinkAction}>
          <input type="hidden" name="id" value={link.id} />
          <button type="submit" className="btn btn-danger btn-sm">
            Delete link
          </button>
          <span className="hint" style={{ marginLeft: "0.5rem" }}>
            Prefer “Rejected” to keep a record that this restaurant does not serve the dish.
          </span>
        </form>
      </div>
    </AdminShell>
  );
}
