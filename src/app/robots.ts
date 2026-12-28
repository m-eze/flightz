import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

const PRIVATE = ["/api/", "/admin", "/auth/", "/dashboard", "/payment"];

/** Search results stay out: opening one runs a live search, and crawlers would use up our Google searches. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", disallow: ["/flights", ...PRIVATE] },
      // Apps that show a preview of a shared link only read the page; they never run the search.
      { userAgent: ["Twitterbot", "facebookexternalhit", "WhatsApp", "LinkedInBot", "TelegramBot", "Slackbot"], disallow: PRIVATE },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
