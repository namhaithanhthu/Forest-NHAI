import type { Specialty } from "@/lib/specialties";

type FoodOption = { id: number; name: string; active: number };

// Shared fields for creating and editing a local specialty (BR-047, BR-048).
export function SpecialtyFields({
  specialty,
  foods,
  areas,
}: {
  specialty?: Specialty;
  foods: FoodOption[];
  areas: readonly string[];
}) {
  const selected = new Set(specialty?.foods.map((f) => f.id) ?? []);
  return (
    <>
      <div className="field">
        <label htmlFor="name">Name</label>
        <input id="name" name="name" type="text" required maxLength={100} defaultValue={specialty?.name ?? ""} />
      </div>
      <div className="field">
        <label htmlFor="description">Description</label>
        <textarea id="description" name="description" required maxLength={1000} defaultValue={specialty?.description ?? ""} />
        <div className="hint">Say only what the source supports.</div>
      </div>
      <div className="controls-row">
        <div className="control">
          <label htmlFor="area">Area</label>
          <select id="area" name="area" required defaultValue={specialty?.area ?? areas[0]}>
            {areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
        <div className="control">
          <label htmlFor="claimType">The source says the dish…</label>
          <select id="claimType" name="claimType" required defaultValue={specialty?.claimType ?? ""}>
            <option value="" disabled>
              Choose…
            </option>
            <option value="origin">comes from this area (origin)</option>
            <option value="local_popularity">is popular here today (not its origin)</option>
          </select>
        </div>
      </div>
      <fieldset className="field" style={{ border: "1px solid var(--border)", borderRadius: 12, padding: "0.75rem 1rem" }}>
        <legend className="small" style={{ fontWeight: 600 }}>
          Source (required)
        </legend>
        <div className="field">
          <label htmlFor="sourceTitle">Title, author or publisher</label>
          <input
            id="sourceTitle"
            name="sourceTitle"
            type="text"
            required
            maxLength={300}
            defaultValue={specialty?.sourceTitle ?? ""}
            placeholder="e.g. Book title, author, year, page"
          />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="sourceUrl">Link (optional)</label>
          <input id="sourceUrl" name="sourceUrl" type="url" maxLength={500} defaultValue={specialty?.sourceUrl ?? ""} placeholder="https://" />
        </div>
      </fieldset>
      <fieldset className="field" style={{ border: "1px solid var(--border)", borderRadius: 12, padding: "0.75rem 1rem" }}>
        <legend className="small" style={{ fontWeight: 600 }}>
          Related foods
        </legend>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: "0.25rem 0.75rem" }}>
          {foods.map((f) => (
            <label key={f.id} style={{ fontWeight: 400, display: "flex", gap: "0.4rem", alignItems: "center" }}>
              <input type="checkbox" name="foodIds" value={f.id} defaultChecked={selected.has(f.id)} />
              {f.name}
              {!f.active && <span className="muted small">(inactive)</span>}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="status">Status</label>
        <select id="status" name="status" defaultValue={specialty?.status ?? "unverified"}>
          <option value="unverified">Unverified: not shown to users</option>
          <option value="verified">Verified: I checked the source supports this claim</option>
          <option value="rejected">Rejected: the source does not support it</option>
        </select>
        <div className="hint">Only verified specialties are shown to users. Changing the claim or source needs a new check.</div>
      </div>
      <div className="field">
        <label htmlFor="notes">Internal notes</label>
        <textarea id="notes" name="notes" maxLength={1000} defaultValue={specialty?.notes ?? ""} />
      </div>
    </>
  );
}
