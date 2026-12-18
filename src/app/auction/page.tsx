import { Suspense } from "react";
import { AuctionHubClient } from "@/components/AuctionHubClient";

export default function AuctionPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 text-center text-sm text-slate-400">
          Loading IPL 2027 Auction Hub...
        </div>
      }
    >
      <AuctionHubClient />
    </Suspense>
  );
}
