import { Suspense } from "react";
import { SeriesDetailClient } from "@/components/SeriesDetailClient";

export default function SeriesDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-slate-400">
          Loading series schedule...
        </div>
      }
    >
      <SeriesDetailClient />
    </Suspense>
  );
}
