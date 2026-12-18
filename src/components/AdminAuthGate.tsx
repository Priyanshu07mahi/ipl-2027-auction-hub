"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Gavel,
  LayoutGrid,
  Lock,
  LogOut,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  User,
} from "firebase/auth";
import { auth, isFirebaseConfigured } from "@/lib/firebase";

interface AdminAuthGateProps {
  activeDesk: "hub" | "matches" | "auction";
  children: (user: User) => React.ReactNode;
}

export function AdminAuthGate({ activeDesk, children }: AdminAuthGateProps) {
  const configured = isFirebaseConfigured();

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(() =>
    Boolean(configured && auth)
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    if (!configured || !auth) return;
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return () => unsub();
  }, [configured]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!auth) return;
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setPassword("");
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "Failed to sign in."
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    if (!auth) return;
    await signOut(auth);
  }

  if (!configured) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-amber-500/40 bg-slate-900/80 p-6">
          <div className="flex items-center gap-3 text-amber-300">
            <AlertTriangle className="h-5 w-5" />
            <h1 className="text-lg font-bold">Firebase Not Configured</h1>
          </div>
          <p className="mt-2 text-sm text-slate-300">
            Add your <code>NEXT_PUBLIC_FIREBASE_*</code> variables to{" "}
            <code>.env.local</code> (based on <code>.env.example</code>) and
            restart Next.js before signing into the Admin Console.
          </p>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-slate-400">
        Checking admin session...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-6 shadow-2xl sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">
                Cricket &amp; IPL 2027 Admin Login
              </h1>
              <p className="text-xs text-slate-400">
                Sign in once to access both Matches Desk &amp; IPL 2027 Auction
                Desk
              </p>
            </div>
          </div>

          <form onSubmit={handleSignIn} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300">
                Admin Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@ipl2027hub.com"
                className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-amber-500/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-amber-500/60 focus:outline-none"
              />
            </div>

            {authError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="w-full rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              {signingIn ? "Signing In..." : "Sign In to Admin"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl overflow-x-clip px-3 py-4 sm:px-6 sm:py-6">
      {/* Shared Admin Desk Switcher Bar */}
      <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#0a1020]/90 p-3.5 shadow-[0_8px_28px_rgba(0,0,0,0.45)] backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span className="max-w-[180px] truncate">{user.email}</span>
          </div>

          <Link
            href="/admin"
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
              activeDesk === "hub"
                ? "border-amber-400 bg-amber-500/20 text-amber-200"
                : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 hover:text-white"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Admin Hub</span>
          </Link>

          <Link
            href="/admin/matches"
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
              activeDesk === "matches"
                ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 hover:text-white"
            }`}
          >
            <Trophy className="h-3.5 w-3.5 text-emerald-400" />
            <span>Live &amp; Upcoming Matches Desk</span>
          </Link>

          <Link
            href="/admin/auction"
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
              activeDesk === "auction"
                ? "border-amber-400 bg-amber-500/20 text-amber-200"
                : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 hover:text-white"
            }`}
          >
            <Gavel className="h-3.5 w-3.5 text-amber-400" />
            <span>IPL 2027 Auction Desk</span>
          </Link>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      {children(user)}
    </div>
  );
}
