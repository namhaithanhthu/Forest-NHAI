import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { linkCounts, listFoodOptions, listLinks } from "@/lib/admin-data";
import { formatPrice } from "@/lib/price";
import { isWorkFilter, parseQueueParams, priorityLabel, priorityTier, queueQuery, type LinkFilter } from "@/lib/queue";
import { AdminShell, StatusBadge } from "@/components/admin/AdminShell";
import { Flash } from "@/components/admin/Flash";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false } };

const FILTERS: { key: LinkFilter; label: string }[] = [
  { key: "unverified", label: "Unverified" },
  { key: "needs-recheck", label: "Needs recheck" },
  { key: "verified", label: "Verified" },
  { key: "rejected", label: "Rejected" },
  { key: "all", label: "All" },
];

type Props = {
  searchParams: Promise<{ filter?: string; foodId?: string; q?: string; sort?: string; error?: string; ok?: string }>;
};

export default async function AdminPage({ searchParams }: Props) {
  await requireAdmin();
  const sp = await searchParams;
  const p = parseQueueParams(sp);
  const counts = linkCounts(p.foodId);
  const foods = listFoodOptions();
  const { total, links, coverage } = listLinks({ ...p, limit: 100 });
  const qs = queueQuery(p);

  return (
    <AdminShell active="links">
      <div className="stack">
        <Flash error={sp.error} ok={sp.ok} />
        <p className="muted small" style={{ margin: 0 }}>
          Links connect a restaurant to a dish. Only <strong>verified</strong> links are shown publicly as “serves this
          dish”. Automatically inferred links start as unverified.
          {isWorkFilter(p.filter) && p.sort === "priority" && (
            <> Launch foods that still need verified restaurants are listed first (see Coverage).</>
          )}
        </p>
        <div className="chips">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={`/admin?${queueQuery(p, { filter: f.key, sort: isWorkFilter(f.key) ? "priority" : "recent" })}`}
              className={`chip ${p.filter === f.key ? "active" : ""}`}
            >
              {f.label} <span className="muted">({counts[f.key]})</span>
            </Link>
          ))}
        </div>
        <form method="get" className="controls-row" role="search">
          <input type="hidden" name="filter" value={p.filter} />
          <div className="control">
            <label htmlFor="foodId">Dish</label>
            <select id="foodId" name="foodId" defaultValue={p.foodId ?? ""}>
              <option value="">All dishes</option>
              {foods.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div className="control">
            <label htmlFor="q">Restaurant or dish name</label>
            <input id="q" type="search" name="q" defaultValue={p.q} placeholder="Search" />
          </div>
          <div className="control" style={{ flex: "0 1 170px" }}>
            <label htmlFor="sort">Order</label>
            <select id="sort" name="sort" defaultValue={p.sort}>
              <option value="priority">Priority</option>
              <option value="recent">Recently updated</option>
            </select>
          </div>
          <button type="submit" className="btn">
            Apply
          </button>
          {(p.foodId || p.q) && (
            <Link href={`/admin?${queueQuery(p, { foodId: null, q: "" })}`} className="btn btn-sm">
              Clear
            </Link>
          )}
        </form>

        {links.length === 0 ? (
          <div className="card empty">No links match.</div>
        ) : (
          <>
            <div className="spread">
              <div className="small muted">
                Showing {links.length} of {total}
              </div>
              {isWorkFilter(p.filter) && (
                <Link href={`/admin/links/${links[0].id}?${qs}`} className="btn btn-primary btn-sm">
                  Start reviewing ({total})
                </Link>
              )}
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Restaurant</th>
                    <th>Dish</th>
                    <th>Status</th>
                    <th>Price</th>
                    <th>Last checked</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {links.map((l) => {
                    const c = coverage.get(l.foodId);
                    const label = priorityLabel(c);
                    return (
                      <tr key={l.id}>
                        <td>
                          <Link href={`/restaurants/${l.restaurantId}`} target="_blank">
                            {l.restaurantName}
                          </Link>
                          {l.restaurantAddress && <div className="small muted">{l.restaurantAddress}</div>}
                        </td>
                        <td>
                          {l.foodName}
                          {label && (
                            <div className="small" style={{ color: priorityTier(c) === 0 ? "var(--warn)" : "var(--muted)" }}>
                              {label}
                            </div>
                          )}
                        </td>
                        <td>
                          <StatusBadge status={l.effectiveStatus} />
                        </td>
                        <td>
                          {l.priceAmount ? (
                            <>
                              {formatPrice(l.priceAmount, l.priceCurrency ?? undefined)}
                              {l.priceVerification === "estimated" && <span className="muted small"> est.</span>}
                            </>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td className="small">
                          {l.lastCheckedAt ? l.lastCheckedAt.slice(0, 10) : <span className="muted">Never</span>}
                        </td>
                        <td>
                          <Link href={`/admin/links/${l.id}?${qs}`} className="btn btn-sm">
                            Review
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </AdminShell>
  );
}
