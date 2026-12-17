import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getFoodBySlug, listCategories } from "@/lib/queries";
import { FoodThumb } from "@/components/FoodCard";
import { RestaurantFinder } from "@/components/RestaurantFinder";
import { specialtiesForFood } from "@/lib/specialties";
import { claimLabel } from "@/lib/specialty";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const food = getFoodBySlug((await params).slug);
  return { title: food?.name ?? "Food not found" };
}

export default async function FoodDetailPage({ params }: Props) {
  const food = getFoodBySlug((await params).slug);
  if (!food) notFound();
  const specialties = specialtiesForFood(food.id);

  return (
    <div className="stack">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/foods">Foods</Link> › <Link href={`/foods?category=${food.categorySlug}`}>{food.categoryName}</Link> ›{" "}
        {food.name}
      </nav>

      <section className="detail-head">
        <FoodThumb food={food} large />
        <div style={{ flex: 1, minWidth: 240 }}>
          <h1>{food.name}</h1>
          <p className="muted" style={{ marginBottom: "0.5rem" }}>
            <Link href={`/foods?category=${food.categorySlug}`}>
              {food.categoryEmoji} {food.categoryName}
            </Link>
          </p>
          {food.description ? <p>{food.description}</p> : <p className="muted">No description yet.</p>}
          {specialties.length > 0 && (
            <p className="small" style={{ marginBottom: 0 }}>
              Local specialty:{" "}
              {specialties.map((s, i) => (
                <span key={s.slug}>
                  {i > 0 && " · "}
                  <Link href={`/specialties/${s.slug}`}>{s.name}</Link>{" "}
                  <span className="muted">({claimLabel(s.claimType, s.area)})</span>
                </span>
              ))}
            </p>
          )}
        </div>
      </section>

      <section aria-labelledby="where">
        <h2 id="where">Where to eat {food.name} nearby</h2>
        <p className="muted small">
          Places marked <strong>Verified</strong> have been confirmed by our team. Others may serve this dish, but it
          has not been confirmed.
        </p>
        <RestaurantFinder foodSlug={food.slug} foodName={food.name} categories={listCategories()} />
      </section>
    </div>
  );
}
