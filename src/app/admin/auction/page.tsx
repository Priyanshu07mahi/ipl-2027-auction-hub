"use client";

import React from "react";
import { AdminAuthGate } from "@/components/AdminAuthGate";
import { AdminAuctionDeskClient } from "@/components/AdminAuctionDeskClient";

export default function AdminAuctionPage() {
  return (
    <AdminAuthGate activeDesk="auction">
      {(user) => <AdminAuctionDeskClient user={user} />}
    </AdminAuthGate>
  );
}
