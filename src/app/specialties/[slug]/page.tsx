import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPublicSpecialty } from "@/lib/specialties";
import { claimLabel } from "@/lib/specialty";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = getPublicSpecialty((await params).slug);
  return { title: s?.name ?? "Specialty not found" };
}

export default async function SpecialtyPage({ params }: Props) {
  const s = getPublicSpecialty((await params).slug);
  if (!s) notFound();

  return (
    <div className="stack">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/specialties">Local specialties</Link> ›{" "}
        <Link href={`/specialties?area=${encodeURIComponent(s.area)}`}>{s.area}</Link> › {s.name}
      </nav>

      <section>
        <h1 style={{ marginBottom: "0.25rem" }}>{s.name}</h1>
        <p className="muted" style={{ marginTop: 0 }}>
          {claimLabel(s.claimType, s.area)}
        </p>
        <p>{s.description}</p>
      </section>

      <section className="card" aria-labelledby="source">
        <h2 id="source" style={{ fontSize: "1rem", marginTop: 0 }}>
          Source
        </h2>
        <p style={{ margin: 0 }}>
          {s.sourceUrl ? (
            <a href={s.sourceUrl} target="_blank" rel="noreferrer noopener">
              {s.sourceTitle}
            </a>
          ) : (
            s.sourceTitle
          )}
        </p>
        <p className="small muted" style={{ marginBottom: 0 }}>
          {s.claimType === "origin"
            ? "The source describes where this dish comes from."
            : "The source describes the dish as popular here today. It does not say where the dish started."}
          {s.verifiedAt && ` Checked by our team on ${s.verifiedAt.slice(0, 10)}.`}
        </p>
      </section>

      <section aria-labelledby="foods">
        <h2 id="foods">Related foods</h2>
        {s.foods.length === 0 ? (
          <div className="card empty">
            <p className="small" style={{ margin: 0 }}>
              No related foods are listed right now. <Link href="/foods">Browse all foods</Link>.
            </p>
          </div>
        ) : (
          <div className="grid grid-foods">
            {s.foods.map((f) => (
              <div key={f.id} className="card stack" style={{ gap: "0.5rem" }}>
                <Link href={`/foods/${f.slug}`} style={{ fontWeight: 600 }}>
                  {f.categoryEmoji} {f.name}
                </Link>
                <Link href={`/restaurants?food=${encodeURIComponent(f.slug)}`} className="btn btn-sm">
                  Find places nearby
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
