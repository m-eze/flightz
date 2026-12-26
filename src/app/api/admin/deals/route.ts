import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { siteKey } from "@/lib/airline-sites";
import { auth } from "@/lib/auth";
import { parseDeal } from "@/lib/deals";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Runs `work` for admins only, and turns a surprise into a plain answer. */
async function asAdmin(work: () => Promise<NextResponse>) {
  const session = await auth();
  if ((session?.user as { role?: string } | undefined)?.role !== "admin") return no("Admin access required", 403);
  try { return await work(); } catch (e) {
    console.error("admin deals", e);
    return no("Something went wrong on our side. Try again.", 500);
  }
}

export const GET = () => asAdmin(async () => {
  const [deals, airlines, counts] = await Promise.all([
    prisma.deal.findMany({ orderBy: { createdAt: "desc" }, include: { airline: { select: { name: true, logo: true } } } }),
    prisma.airline.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, iata: true } }),
    prisma.dailyCount.groupBy({ by: ["kind", "site"], where: { kind: { startsWith: "deal_" } }, _sum: { n: true } }),
  ]);
  const total = (id: string, kind: string) => counts.find((c) => c.site === id && c.kind === kind)?._sum.n ?? 0;
  return NextResponse.json({
    airlines: airlines.filter((a) => siteKey(a)).map(({ id, name }) => ({ id, name })), // the ones search can match
    deals: deals.map((d) => ({ ...d, views: total(d.id, "deal_view"), copies: total(d.id, "deal_copy"), clicks: total(d.id, "deal_click") })),
  });
});

/** Adds a deal, or saves over one when the body has its id. */
export const POST = (req: NextRequest) => asAdmin(async () => {
  const body = await req.json().catch(() => null), got = parseDeal(body);
  if ("error" in got) return no(got.error);
  const airline = await prisma.airline.findUnique({ where: { id: got.deal.airlineId }, select: { name: true, iata: true } });
  if (!airline || !siteKey(airline)) return no("Choose an airline from the list.");
  if (body.id === undefined) await prisma.deal.create({ data: got.deal });
  else if (!(await prisma.deal.updateMany({ where: { id: String(body.id) }, data: got.deal })).count) return no("That deal has been deleted.", 404);
  revalidatePath("/"); // the home page is otherwise up to an hour old
  return NextResponse.json({ ok: true });
});

/** Deletes a deal and its counts. */
export const DELETE = (req: NextRequest) => asAdmin(async () => {
  const id = (await req.json().catch(() => null))?.id;
  if (typeof id !== "string" || !id) return no("Which deal?");
  await prisma.$transaction([
    prisma.dailyCount.deleteMany({ where: { kind: { startsWith: "deal_" }, site: id } }),
    prisma.deal.deleteMany({ where: { id } }),
  ]);
  revalidatePath("/");
  return NextResponse.json({ ok: true });
});
