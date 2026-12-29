import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { routePath } from "@/lib/route-pages";
import { AIRPORTS } from "@/lib/nigeria";
import { SITE_URL } from "@/lib/site";

export const revalidate = 3600;

/** The home page, the list of routes, the pages about us, and a page for each route with flights coming up. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const routes = await prisma.flight.findMany({
    where: { departureTime: { gte: new Date() }, status: "scheduled" },
    distinct: ["originId", "destinationId"], select: { origin: { select: { code: true } }, destination: { select: { code: true } } },
  });
  const paths = routes.filter((r) => AIRPORTS[r.origin.code] && AIRPORTS[r.destination.code]).map((r) => routePath(r.origin.code, r.destination.code)).sort();
  return [
    ...["/", "/routes", ...paths].map((path) => ({ url: SITE_URL + path, changeFrequency: "daily" as const })),
    ...["/about", "/privacy"].map((path) => ({ url: SITE_URL + path, changeFrequency: "monthly" as const })),
  ];
}
