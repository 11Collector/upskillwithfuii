import { cache } from "react";
import { adminDb } from "@/lib/firebase-admin";
import { mockArticles, type Article } from "@/constants/article";

function toArticle(data: Record<string, unknown>, fallbackId = 0): Article | null {
  const slug = typeof data.slug === "string" ? data.slug.trim() : "";
  if (!slug) return null;

  const rawDate = data.date;
  const date = typeof rawDate === "string"
    ? rawDate
    : rawDate && typeof rawDate === "object" && "toDate" in rawDate && typeof rawDate.toDate === "function"
      ? rawDate.toDate().toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" })
      : "";

  return {
    id: typeof data.id === "number" ? data.id : fallbackId,
    slug,
    title: typeof data.title === "string" ? data.title : "บทความ",
    excerpt: typeof data.excerpt === "string" ? data.excerpt : typeof data.description === "string" ? data.description : "",
    summary: typeof data.summary === "string" ? data.summary : "",
    category: (typeof data.category === "string" ? data.category : "พัฒนาตัวเอง") as Article["category"],
    readTime: typeof data.readTime === "string" ? data.readTime : "5 นาที",
    date,
    content: typeof data.content === "string" ? data.content : "",
  };
}

export const getLibraryArticleBySlug = cache(async (slug: string): Promise<Article | null> => {
  try {
    const snapshot = await adminDb.collection("articles").where("slug", "==", slug).orderBy("slug").limit(1).get();
    if (!snapshot.empty) {
      const article = toArticle(snapshot.docs[0].data(), Number(snapshot.docs[0].data().id) || 0);
      if (article) return article;
    }
  } catch {
    // Static articles remain available if Firestore is temporarily unavailable.
  }

  return mockArticles.find((article) => article.slug === slug) ?? null;
});

export async function getLibraryArticlesForSitemap(): Promise<Article[]> {
  const articles = new Map(mockArticles.map((article) => [article.slug, article]));

  try {
    const snapshot = await adminDb.collection("articles").orderBy("slug").limit(1000).get();
    for (const doc of snapshot.docs) {
      const article = toArticle(doc.data(), Number(doc.data().id) || 0);
      if (article) articles.set(article.slug, article);
    }
  } catch {
    // Keep static article URLs available if Firestore cannot be reached.
  }

  return [...articles.values()];
}
