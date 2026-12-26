import React, { Suspense } from "react";
import { TeamHubClient } from "@/components/TeamHubClient";

export default function TeamHubPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-slate-400">
          Loading team hub...
        </div>
      }
    >
      <TeamHubClient />
    </Suspense>
  );
}
