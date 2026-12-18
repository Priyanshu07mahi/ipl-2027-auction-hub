import React, { Suspense } from "react";
import { MatchDetailClient } from "@/components/MatchDetailClient";

export default function MatchDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 text-center text-sm text-slate-400">
          Loading match scorecard...
        </div>
      }
    >
      <MatchDetailClient />
    </Suspense>
  );
}
