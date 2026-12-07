import type { MetadataRoute } from "next";
import { appBaseUrl } from "@/lib/seo-pages";
const SITEMAP_ROUTES: { path: string; priority: number }[] = [
  { path: "", priority: 1 },
  { path: "/about", priority: 0.8 },
  { path: "/seller-tools", priority: 0.75 },
  { path: "/seller-report-vs-cma", priority: 0.75 },
  { path: "/seller-tools/philadelphia", priority: 0.75 },
  { path: "/fair-housing", priority: 0.4 }
];

export default function sitemap(): MetadataRoute.Sitemap {
  return SITEMAP_ROUTES.map((route) => ({
    url: `${appBaseUrl}${route.path}`,
    lastModified: new Date("2026-12-07T00:00:00.000Z"),
    changeFrequency: "monthly",
    priority: route.priority
  }));
}
