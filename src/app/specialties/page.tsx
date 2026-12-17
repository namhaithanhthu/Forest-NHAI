import Link from "next/link";
import type { Metadata } from "next";
import { listPublicSpecialties } from "@/lib/specialties";
import { claimLabel } from "@/lib/specialty";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Local specialties" };

type Props = { searchParams: Promise<{ area?: string }> };

export default async function SpecialtiesPage({ searchParams }: Props) {
  const sp = await searchParams;
  const areas = config.specialties.areas as readonly string[];
  const area = sp.area && areas.includes(sp.area) ? sp.area : undefined;
  const specialties = listPublicSpecialties(area);

  return (
    <div className="stack">
      <div>
        <h1>Local specialties</h1>
        <p className="muted">
          Dishes that a published source links to an area. Each one shows its source, and whether the source talks
          about where the dish started or about how popular it is there today.
        </p>
      </div>

      <nav className="chips" aria-label="Filter by area">
        <Link href="/specialties" className={`chip ${!area ? "active" : ""}`} aria-current={!area ? "page" : undefined}>
          All areas
        </Link>
        {areas.map((a) => (
          <Link
            key={a}
            href={`/specialties?area=${encodeURIComponent(a)}`}
            className={`chip ${area === a ? "active" : ""}`}
            aria-current={area === a ? "page" : undefined}
          >
            {a}
          </Link>
        ))}
      </nav>

      {specialties.length === 0 ? (
        <div className="card empty">
          <div className="empty-icon" aria-hidden>
            📚
          </div>
          <p style={{ marginBottom: "0.5rem" }}>
            <strong>No local specialties {area ? `for ${area} ` : ""}yet.</strong>
          </p>
          <p className="small">
            We only list a specialty once we have checked a source for it. Meanwhile, you can{" "}
            <Link href="/foods">browse all foods</Link>.
          </p>
        </div>
      ) : (
        <div className="grid grid-3">
          {specialties.map((s) => (
            <Link key={s.id} href={`/specialties/${s.slug}`} className="card" style={{ color: "inherit" }}>
              <div className="small muted">{s.area}</div>
              <h2 style={{ fontSize: "1.15rem", margin: "0.2rem 0 0.4rem" }}>{s.name}</h2>
              <p className="small" style={{ margin: "0 0 0.5rem" }}>
                {s.description.length > 140 ? `${s.description.slice(0, 140)}…` : s.description}
              </p>
              <div className="small muted">{claimLabel(s.claimType, s.area)}</div>
              {s.foods.length > 0 && (
                <div className="small" style={{ marginTop: "0.4rem" }}>
                  {s.foods.map((f) => `${f.categoryEmoji} ${f.name}`).join(" · ")}
                </div>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
