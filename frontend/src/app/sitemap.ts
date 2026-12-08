import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { listLocations } from "@/lib/api";
import { SITE_URL } from "@/lib/site";

/** Every page a search engine should know about, including all 564 town reports. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Built per request (and cached by the API client) so a build never needs the API.
  await connection();
  const pages: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: "monthly", priority: 1 },
    ...["/places", "/rankings", "/compare", "/ask", "/about"].map((path) => ({
      url: `${SITE_URL}${path}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
  ];
  const towns = await listLocations().catch(() => []);
  return [
    ...pages,
    ...towns.map((town) => ({
      url: `${SITE_URL}/report/${town.fips}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
