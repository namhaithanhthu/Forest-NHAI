import Link from "next/link";
import { logoutAction } from "@/app/admin/actions";

export function AdminShell({
  active,
  children,
}: {
  active: "links" | "new" | "foods" | "coverage" | "specialties";
  children: React.ReactNode;
}) {
  const tab = (key: typeof active, href: string, label: string) => (
    <Link href={href} className={`chip ${active === key ? "active" : ""}`} aria-current={active === key ? "page" : undefined}>
      {label}
    </Link>
  );
  return (
    <div>
      <div className="spread" style={{ marginBottom: "0.75rem" }}>
        <h1 style={{ fontSize: "1.5rem", margin: 0 }}>Admin</h1>
        <form action={logoutAction}>
          <button type="submit" className="btn btn-sm">
            Sign out
          </button>
        </form>
      </div>
      <nav className="admin-nav" aria-label="Admin">
        {tab("links", "/admin", "Restaurant–food links")}
        {tab("new", "/admin/links/new", "+ Add link")}
        {tab("foods", "/admin/foods", "Foods")}
        {tab("coverage", "/admin/coverage", "Coverage")}
        {tab("specialties", "/admin/specialties", "Specialties")}
      </nav>
      {children}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    verified: ["badge-ok", "Verified"],
    unverified: ["badge-warn", "Unverified"],
    rejected: ["badge-danger", "Rejected"],
    expired: ["badge-neutral", "Needs recheck"],
  };
  const [cls, label] = map[status] ?? ["badge-neutral", status];
  return <span className={`badge ${cls}`}>{label}</span>;
}
