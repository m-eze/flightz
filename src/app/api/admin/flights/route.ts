// src/app/api/admin/flights/route.ts
// List and manage flights

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// GET /api/admin/flights — list flights with filters
export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (session?.user?.role !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "50");
    const airline = searchParams.get("airline");
    const origin = searchParams.get("origin");
    const destination = searchParams.get("destination");
    const fromDate = searchParams.get("fromDate");
    const toDate = searchParams.get("toDate");

    const where: Prisma.FlightWhereInput = {};
    if (airline) where.airline = { name: { contains: airline, mode: "insensitive" } };
    if (origin) where.origin = { code: origin.toUpperCase() };
    if (destination) where.destination = { code: destination.toUpperCase() };
    if (fromDate || toDate) {
      where.departureTime = {
        ...(fromDate && { gte: new Date(fromDate) }),
        ...(toDate && { lte: new Date(toDate) }),
      };
    }

    const [flights, total] = await Promise.all([
      prisma.flight.findMany({
        where,
        include: {
          airline: { select: { name: true, iata: true, logo: true } },
          origin: { select: { code: true, city: true } },
          destination: { select: { code: true, city: true } },
        },
        orderBy: { departureTime: "asc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.flight.count({ where }),
    ]);

    return NextResponse.json({
      flights,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("List flights error:", error);
    return NextResponse.json({ error: "Failed to list flights" }, { status: 500 });
  }
}

// DELETE /api/admin/flights — bulk delete flights
export async function DELETE(req: NextRequest) {
  try {
    const session = await auth();
    if (session?.user?.role !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { ids, olderThan } = body as { ids?: string[]; olderThan?: string };

    let deleted = 0;
    if (ids && ids.length > 0) {
      const result = await prisma.flight.deleteMany({
        where: { id: { in: ids } },
      });
      deleted = result.count;
    } else if (olderThan) {
      const result = await prisma.flight.deleteMany({
        where: { departureTime: { lt: new Date(olderThan) } },
      });
      deleted = result.count;
    }

    return NextResponse.json({ success: true, deleted });
  } catch (error) {
    console.error("Delete flights error:", error);
    return NextResponse.json({ error: "Failed to delete flights" }, { status: 500 });
  }
}
