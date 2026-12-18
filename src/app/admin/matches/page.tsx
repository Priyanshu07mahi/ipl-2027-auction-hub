"use client";

import React from "react";
import { AdminAuthGate } from "@/components/AdminAuthGate";
import { AdminMatchesDeskClient } from "@/components/AdminMatchesDeskClient";

export default function AdminMatchesPage() {
  return (
    <AdminAuthGate activeDesk="matches">
      {() => <AdminMatchesDeskClient />}
    </AdminAuthGate>
  );
}
