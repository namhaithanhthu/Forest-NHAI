import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { coverageReport } from "@/lib/admin-data";
import type { FoodCoverage } from "@/lib/coverage";
import { AdminShell } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Coverage admin", robots: { index: false } };

type Props = { searchParams: Promise<{ show?: string }> };

function linksHref(food: string, filter: string) {
  return `/admin?filter=${filter}&q=${encodeURIComponent(food)}`;
}

function Count({ n, food, filter, tone }: { n: number; food: string; filter: string; tone?: string }) {
  if (n === 0) return <span className="muted">0</span>;
  return (
    <Link href={linksHref(food, filter)} style={tone ? { color: tone } : undefined}>
      {n}
    </Link>
  );
}

function Row({ f, target }: { f: FoodCoverage; target: number }) {
  const total = f.verified + f.unverified + f.expired;
  let state: React.ReactNode;
  if (!f.active) state = <span className="badge badge-neutral">Inactive</span>;
  else if (f.meetsTarget) state = <span className="badge badge-ok">Ready</span>;
  else if (total === 0) state = <span className="badge badge-danger">No restaurants</span>;
  else state = <span className="badge badge-warn">Needs {f.missing} more</span>;

  return (
    <tr>
      <td>
        <Link href={`/foods/${f.slug}`} target="_blank">
          {f.name}
        </Link>
        {f.isLaunchFood && <div className="small muted">Launch food</div>}
      </td>
      <td>
        <strong style={{ color: f.meetsTarget ? "var(--ok)" : undefined }}>{f.verified}</strong>
        <span className="muted"> / {target}</span>
      </td>
      <td>
        <Count n={f.unverified} food={f.name} filter="unverified" />
      </td>
      <td>
        <Count n={f.expired} food={f.name} filter="needs-recheck" tone="var(--warn)" />
      </td>
      <td>{f.verifiedPrices || <span className="muted">0</span>}</td>
      <td>{state}</td>
    </tr>
  );
}

export default async function AdminCoveragePage({ searchParams }: Props) {
  await requireAdmin();
  const sp = await searchParams;
  const showAll = sp.show === "all";
  const report = coverageReport();
  const rows = showAll ? report.foods : report.foods.filter((f) => f.isLaunchFood);

  return (
    <AdminShell active="coverage">
      <div className="stack">
        <div className={`notice ${report.ready ? "notice-ok" : "notice-warn"}`}>
          <strong>
            {report.launchFoodsReady} of {report.launchFoodsTotal} launch foods are ready.
          </strong>{" "}
          {report.ready
            ? "Every launch food has enough verified restaurants (BR-063)."
            : `Each launch food needs at least ${report.target} verified restaurants before public launch (BR-063).`}
        </div>

        {report.unknownLaunchFoods.length > 0 && (
          <div className="notice notice-error">
            These launch foods are not in the catalog: {report.unknownLaunchFoods.join(", ")}. Add them on the Foods
            page or fix <code>coverage.launchFoods</code> in <code>src/lib/config.ts</code>.
          </div>
        )}

        <p className="muted small" style={{ margin: 0 }}>
          Verified counts only links checked within the verification period. Links past it are listed under{" "}
          <em>Needs recheck</em>. Click a number to open those links.
        </p>

        <div className="chips">
          <Link href="/admin/coverage" className={`chip ${showAll ? "" : "active"}`}>
            Launch foods <span className="muted">({report.foods.filter((f) => f.isLaunchFood).length})</span>
          </Link>
          <Link href="/admin/coverage?show=all" className={`chip ${showAll ? "active" : ""}`}>
            All foods <span className="muted">({report.foods.length})</span>
          </Link>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Food</th>
                <th>Verified</th>
                <th>Unverified</th>
                <th>Needs recheck</th>
                <th>Verified prices</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <Row key={f.id} f={f} target={report.target} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
