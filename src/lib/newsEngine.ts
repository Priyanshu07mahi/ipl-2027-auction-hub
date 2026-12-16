import {
  collection,
  deleteDoc,
  doc,
  Firestore,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { NewsCategory, NewsItem } from "@/types/ipl";

export async function publishManualNews(
  db: Firestore,
  params: {
    category: NewsCategory;
    title: string;
    body: string;
  }
): Promise<NewsItem> {
  const title = params.title.trim();
  const body = params.body.trim();
  if (!title) {
    throw new Error("News headline is required.");
  }
  if (!body) {
    throw new Error("News message body is required.");
  }

  const newsRef = doc(collection(db, "news_feed"));
  const item: NewsItem = {
    id: newsRef.id,
    category: params.category,
    title,
    body,
    createdAt: Date.now(),
    isManual: true,
  };

  await setDoc(newsRef, item);
  return item;
}

export async function updateNewsItem(
  db: Firestore,
  newsId: string,
  params: {
    title: string;
    body: string;
    category?: NewsCategory;
  }
): Promise<void> {
  const title = params.title.trim();
  const body = params.body.trim();
  if (!title) {
    throw new Error("News headline cannot be empty.");
  }
  if (!body) {
    throw new Error("News message body cannot be empty.");
  }

  const updates: {
    title: string;
    body: string;
    updatedAt: number;
    category?: NewsCategory;
  } = {
    title,
    body,
    updatedAt: Date.now(),
  };

  if (params.category) {
    updates.category = params.category;
  }

  await updateDoc(doc(db, "news_feed", newsId), updates);
}

export async function deleteNewsItem(
  db: Firestore,
  newsId: string
): Promise<void> {
  await deleteDoc(doc(db, "news_feed", newsId));
}

export async function clearAllNews(
  db: Firestore
): Promise<{ deletedCount: number }> {
  const snap = await getDocs(collection(db, "news_feed"));
  const docs = snap.docs;
  const CHUNK_SIZE = 450;

  for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
    const chunk = docs.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const d of chunk) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }

  return { deletedCount: docs.length };
}

export async function publishMatchResultNews(
  db: Firestore,
  params: {
    matchId?: string;
    title: string;
    body: string;
  }
): Promise<NewsItem> {
  const title = params.title.trim();
  const body = params.body.trim();
  if (!title || !body) {
    throw new Error("Match result title and summary are required.");
  }

  const docId = params.matchId ? `match-${params.matchId}` : undefined;
  const newsRef = docId
    ? doc(db, "news_feed", docId)
    : doc(collection(db, "news_feed"));

  const item: NewsItem = {
    id: newsRef.id,
    category: "MATCH_RESULT",
    title,
    body,
    createdAt: Date.now(),
    ...(params.matchId ? { sourceRefId: params.matchId } : {}),
    isManual: false,
  };

  await setDoc(newsRef, item, { merge: true });
  return item;
}
