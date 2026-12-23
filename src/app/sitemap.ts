import { MetadataRoute } from "next";
import { getLibraryArticlesForSitemap } from "@/lib/library-articles";
import { getLibraryDateTimestamp } from "@/utils/libraryDate";

const BASE_URL = "https://www.upskilleveryday.com";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPages: MetadataRoute.Sitemap = [
    { url: BASE_URL,                                   lastModified: new Date(), changeFrequency: "weekly",  priority: 1.0 },
    { url: `${BASE_URL}/library`,                      lastModified: new Date(), changeFrequency: "weekly",  priority: 0.9 },
    { url: `${BASE_URL}/tools/wheel-of-life`,          lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE_URL}/tools/disc`,                   lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE_URL}/tools/money-avatar`,           lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE_URL}/tools/library-of-souls`,       lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE_URL}/tools/khomsatsat`,             lastModified: new Date(), changeFrequency: "monthly", priority: 0.6 },
  ];

  const articles = await getLibraryArticlesForSitemap();
  const articlePages: MetadataRoute.Sitemap = articles.map((article) => {
    const dateTimestamp = getLibraryDateTimestamp(article.date);
    return {
      url:             `${BASE_URL}/library/${article.slug}`,
      ...(dateTimestamp ? { lastModified: new Date(dateTimestamp) } : {}),
      changeFrequency: "monthly",
      priority:        0.8,
    };
  });

  return [...staticPages, ...articlePages];
}
