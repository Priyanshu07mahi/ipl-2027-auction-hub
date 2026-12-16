"use client";

import React, { useState } from "react";
import {
  ArrowLeftRight,
  Check,
  Edit3,
  HeartPulse,
  Megaphone,
  Newspaper,
  Send,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { db } from "@/lib/firebase";
import {
  clearAllNews,
  deleteNewsItem,
  publishManualNews,
  updateNewsItem,
} from "@/lib/newsEngine";
import { NewsCategory, NewsItem } from "@/types/ipl";

interface AdminNewsDeskProps {
  newsItems: NewsItem[];
  onNotice?: (notice: { kind: "success" | "error"; text: string }) => void;
}

export const NEWS_CATEGORY_META: Record<
  NewsCategory,
  { label: string; badgeClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  TRADE_ALERT: {
    label: "Trade Alert",
    badgeClass: "border-indigo-500/40 bg-indigo-500/15 text-indigo-300",
    icon: ArrowLeftRight,
  },
  REPLACEMENT_ALERT: {
    label: "Replacement Alert",
    badgeClass: "border-rose-500/40 bg-rose-500/15 text-rose-300",
    icon: HeartPulse,
  },
  MATCH_RESULT: {
    label: "Match Result",
    badgeClass: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    icon: Trophy,
  },
  IPL_UPDATE: {
    label: "IPL Update",
    badgeClass: "border-sky-500/40 bg-sky-500/15 text-sky-300",
    icon: Newspaper,
  },
  ADMIN_NOTE: {
    label: "Admin Note",
    badgeClass: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    icon: Megaphone,
  },
};

const CATEGORIES: NewsCategory[] = [
  "IPL_UPDATE",
  "ADMIN_NOTE",
  "TRADE_ALERT",
  "REPLACEMENT_ALERT",
  "MATCH_RESULT",
];

export function AdminNewsDesk({ newsItems, onNotice }: AdminNewsDeskProps) {
  const [category, setCategory] = useState<NewsCategory>("IPL_UPDATE");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState<NewsCategory>("IPL_UPDATE");
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [resettingAll, setResettingAll] = useState(false);

  async function handleSendNews(e: React.FormEvent) {
    e.preventDefault();
    if (!db) return;
    setSending(true);
    try {
      const created = await publishManualNews(db, { category, title, body });
      setTitle("");
      setBody("");
      onNotice?.({
        kind: "success",
        text: `News published live: "${created.title}"`,
      });
    } catch (err) {
      onNotice?.({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to publish news.",
      });
    } finally {
      setSending(false);
    }
  }

  function startEdit(item: NewsItem) {
    setConfirmDeleteId(null);
    setEditingId(item.id);
    setEditCategory(item.category);
    setEditTitle(item.title);
    setEditBody(item.body);
  }

  async function handleSaveEdit(newsId: string) {
    if (!db) return;
    setSavingEdit(true);
    try {
      await updateNewsItem(db, newsId, {
        category: editCategory,
        title: editTitle,
        body: editBody,
      });
      setEditingId(null);
      onNotice?.({ kind: "success", text: "News entry updated live." });
    } catch (err) {
      onNotice?.({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to update news item.",
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(newsId: string) {
    if (!db) return;
    setDeletingId(newsId);
    try {
      await deleteNewsItem(db, newsId);
      setConfirmDeleteId(null);
      onNotice?.({ kind: "success", text: "News entry deleted." });
    } catch (err) {
      onNotice?.({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to delete news item.",
      });
    } finally {
      setDeletingId(null);
    }
  }

  async function handleResetAllNews() {
    if (!db) return;
    setResettingAll(true);
    try {
      const { deletedCount } = await clearAllNews(db);
      setConfirmResetAll(false);
      setEditingId(null);
      setConfirmDeleteId(null);
      onNotice?.({
        kind: "success",
        text: `Cleared ${deletedCount} news item${deletedCount === 1 ? "" : "s"}. Users' live News feed is now empty.`,
      });
    } catch (err) {
      onNotice?.({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to clear all news.",
      });
    } finally {
      setResettingAll(false);
    }
  }

  return (
    <div className="mt-5 space-y-6 overflow-x-hidden">
      {/* NEWS ENTRY COMPOSER */}
      <section className="rounded-2xl border border-amber-500/25 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Newspaper className="h-4 w-4 text-amber-400" />
            <h2 className="text-base font-bold text-white">
              Broadcast News Entry
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            Publishes immediately to the public News section on /
          </span>
        </div>

        <form onSubmit={handleSendNews} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-300">
              Tag / Category
            </label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => {
                const meta = NEWS_CATEGORY_META[cat];
                const Icon = meta.icon;
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
                      active
                        ? `${meta.badgeClass} ring-1 ring-white/20`
                        : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="news-headline-input"
              className="block text-[11px] font-semibold text-slate-300"
            >
              Headline *
            </label>
            <input
              id="news-headline-input"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Auction Set 3 begins shortly • Top keepers coming up!"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none sm:min-h-0"
            />
          </div>

          <div>
            <label
              htmlFor="news-body-input"
              className="block text-[11px] font-semibold text-slate-300"
            >
              Message * (Press Ctrl+Enter or tap Send to News)
            </label>
            <textarea
              id="news-body-input"
              rows={3}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void handleSendNews(e as unknown as React.FormEvent);
                }
              }}
              placeholder="Type announcement, match update, trade note, or breaking IPL alert..."
              className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={sending || !title.trim() || !body.trim()}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? "Sending..." : "Send to News"}
            </button>
          </div>
        </form>
      </section>

      {/* PUBLISHED NEWS FEED MANAGER */}
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md sm:p-5">
        <div className="flex flex-col gap-3 border-b border-slate-800 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-sky-400" />
              <h2 className="text-base font-bold text-white">
                Live News &amp; Alerts Feed ({newsItems.length})
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Auto-alerts + manual news posts with instant Edit &amp; Delete
            </p>
          </div>

          {newsItems.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {!confirmResetAll ? (
                <button
                  type="button"
                  disabled={resettingAll}
                  onClick={() => {
                    setConfirmDeleteId(null);
                    setConfirmResetAll(true);
                  }}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-40 sm:min-h-0 sm:w-auto"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Reset All News
                </button>
              ) : (
                <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/15 p-2 sm:w-auto sm:px-3 sm:py-1.5">
                  <span className="text-[11px] font-bold text-rose-200">
                    Clear all {newsItems.length} news posts?
                  </span>
                  <button
                    type="button"
                    disabled={resettingAll}
                    onClick={handleResetAllNews}
                    className="min-h-[44px] flex-1 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-black text-white hover:bg-rose-400 disabled:opacity-50 sm:min-h-0 sm:flex-none sm:px-2.5 sm:py-1"
                  >
                    {resettingAll ? "Clearing..." : "Confirm Clear"}
                  </button>
                  <button
                    type="button"
                    disabled={resettingAll}
                    onClick={() => setConfirmResetAll(false)}
                    className="min-h-[44px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 sm:min-h-0 sm:flex-none sm:px-2.5 sm:py-1"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {newsItems.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">
            No news items posted yet. Use the composer above or execute a trade /
            replacement to publish live alerts.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {newsItems.map((item) => {
              const meta =
                NEWS_CATEGORY_META[item.category] ??
                NEWS_CATEGORY_META.IPL_UPDATE;
              const Icon = meta.icon;
              const isEditing = editingId === item.id;
              const isConfirmingDel = confirmDeleteId === item.id;
              const isDeleting = deletingId === item.id;

              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5"
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-amber-300">
                          Editing News Post
                        </span>
                        <select
                          value={editCategory}
                          onChange={(e) =>
                            setEditCategory(e.target.value as NewsCategory)
                          }
                          aria-label="Edit news category"
                          className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none sm:min-h-0"
                        >
                          {CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {NEWS_CATEGORY_META[cat].label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        aria-label="Edit news headline"
                        className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white focus:border-amber-400 focus:outline-none sm:min-h-0"
                      />

                      <textarea
                        rows={3}
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                        aria-label="Edit news body"
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                      />

                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => setEditingId(null)}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 sm:min-h-0 sm:flex-none"
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => handleSaveEdit(item.id)}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 sm:min-h-0 sm:flex-none"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {savingEdit ? "Saving..." : "Save Changes"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${meta.badgeClass}`}
                          >
                            <Icon className="h-2.5 w-2.5" />
                            {meta.label}
                          </span>
                          {item.updatedAt && (
                            <span className="rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                              Edited
                            </span>
                          )}
                          <span className="text-[11px] text-slate-500">
                            {new Date(item.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <h3 className="mt-1.5 text-sm font-bold text-white">
                          {item.title}
                        </h3>
                        <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
                          {item.body}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-500/50 hover:text-amber-300 sm:min-h-0 sm:flex-none"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>

                        {!isConfirmingDel ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 sm:min-h-0 sm:flex-none"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        ) : (
                          <div className="flex w-full items-center gap-1.5 sm:w-auto">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleDelete(item.id)}
                              className="min-h-[44px] flex-1 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-400 disabled:opacity-50 sm:min-h-0 sm:flex-none"
                            >
                              {isDeleting ? "Deleting..." : "Confirm"}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[44px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 sm:min-h-0 sm:flex-none"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
