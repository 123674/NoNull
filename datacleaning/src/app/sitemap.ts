import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/constants";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: new URL("/", SITE_URL).toString(),
      changeFrequency: "monthly",
      priority: 1,
    },
    {
      url: new URL("/about", SITE_URL).toString(),
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: new URL("/usage", SITE_URL).toString(),
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: new URL("/usage", SITE_URL).toString(),
      changeFrequency: "monthly",
      priority: 0.6,
    },
  ];
}
