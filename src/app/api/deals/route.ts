import { NextResponse } from "next/server";
import { liveDeals } from "@/lib/deals-server";

export const dynamic = "force-dynamic";

/** Deals running today, for labels on search results. */
export async function GET() {
  return NextResponse.json(await liveDeals(), { headers: { "Cache-Control": "public, max-age=0, s-maxage=60" } });
}
