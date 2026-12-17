"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function SpecialtiesError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="card empty" role="alert">
      <div className="empty-icon" aria-hidden>
        😕
      </div>
      <h1 style={{ fontSize: "1.4rem" }}>Local specialties could not be loaded</h1>
      <p>Please try again. You can still browse foods and nearby places.</p>
      <div className="row" style={{ justifyContent: "center" }}>
        <button type="button" className="btn btn-primary" onClick={reset}>
          Try again
        </button>
        <Link href="/foods" className="btn">
          Browse foods
        </Link>
      </div>
    </div>
  );
}
