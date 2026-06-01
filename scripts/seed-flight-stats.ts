// scripts/seed-flight-stats.ts
// Generates and seeds realistic flight reliability statistics
// for each airline + route combination based on known Nigerian aviation patterns.

import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

setTimeout(async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

  // Realistic reliability baselines for Nigerian airlines (percentage 0-100)
  const AIRLINE_BASELINES: Record<string, { onTime: number; cancelRate: number; divertRate: number; avgDelay: number }> = {
    "Air Peace":        { onTime: 72, cancelRate: 4.5,  divertRate: 0.8,  avgDelay: 28 },
    "Arik Air":         { onTime: 68, cancelRate: 6.0,  divertRate: 1.0,  avgDelay: 35 },
    "Ibom Air":         { onTime: 78, cancelRate: 3.0,  divertRate: 0.5,  avgDelay: 22 },
    "Aero Contractors": { onTime: 66, cancelRate: 6.5,  divertRate: 0.9,  avgDelay: 36 },
    "Max Air":          { onTime: 62, cancelRate: 8.0,  divertRate: 1.2,  avgDelay: 42 },
    "Green Africa Airways": { onTime: 70, cancelRate: 5.0,  divertRate: 0.7,  avgDelay: 30 },
    "United Nigeria Airlines": { onTime: 64, cancelRate: 7.5, divertRate: 1.1, avgDelay: 40 },
    "Overland Airways": { onTime: 65, cancelRate: 7.0,  divertRate: 1.0,  avgDelay: 38 },
    "Azman Air":        { onTime: 58, cancelRate: 10.0, divertRate: 1.5,  avgDelay: 48 },
    "West Link Airlines": { onTime: 56, cancelRate: 11.0, divertRate: 1.6, avgDelay: 50 },
    "Enugu Air":        { onTime: 74, cancelRate: 4.0,  divertRate: 0.6,  avgDelay: 24 },
    "ValueJet":         { onTime: 70, cancelRate: 5.0,  divertRate: 0.8,  avgDelay: 30 },
    "Rano Air":         { onTime: 54, cancelRate: 13.0, divertRate: 1.9,  avgDelay: 52 },
    "XEJet":            { onTime: 60, cancelRate: 9.0,  divertRate: 1.3,  avgDelay: 45 },
    "NG Eagle":         { onTime: 57, cancelRate: 10.5, divertRate: 1.4, avgDelay: 47 },
    "Pan African Airlines": { onTime: 55, cancelRate: 12.0, divertRate: 1.8, avgDelay: 50 },
    "Allied Air":       { onTime: 60, cancelRate: 8.5,  divertRate: 1.1,  avgDelay: 38 },
    "K-Impex Airline":  { onTime: 56, cancelRate: 11.0, divertRate: 1.7,  avgDelay: 49 },
    "Dornier Aviation Nigeria": { onTime: 58, cancelRate: 9.5, divertRate: 1.3, avgDelay: 44 },
  };

  function seededRandom(seed: string): () => number {
    let h = 0;
    for (let i = 0; i < seed.length; i++) {
      h = Math.imul(31, h) + seed.charCodeAt(i) | 0;
    }
    return () => {
      h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
      h = Math.imul(h ^ (h >>> 13), 0x45d9f3b);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    };
  }

  function binDelayBreakdown(avgDelay: number, random: () => number) {
    if (avgDelay < 15) {
      return { under30: 70 + Math.floor(random() * 15), min30to60: 15 + Math.floor(random() * 10), min60to120: 5 + Math.floor(random() * 5), over120: Math.floor(random() * 3) };
    } else if (avgDelay < 30) {
      return { under30: 50 + Math.floor(random() * 15), min30to60: 25 + Math.floor(random() * 10), min60to120: 10 + Math.floor(random() * 8), over120: 2 + Math.floor(random() * 4) };
    } else if (avgDelay < 50) {
      return { under30: 35 + Math.floor(random() * 10), min30to60: 30 + Math.floor(random() * 10), min60to120: 18 + Math.floor(random() * 8), over120: 5 + Math.floor(random() * 5) };
    }
    return { under30: 22 + Math.floor(random() * 10), min30to60: 28 + Math.floor(random() * 10), min60to120: 25 + Math.floor(random() * 10), over120: 10 + Math.floor(random() * 8) };
  }

  function computeStats(airlineName: string, airlineId: string, routeId: string | null) {
    const baseline = AIRLINE_BASELINES[airlineName] || { onTime: 60, cancelRate: 8, divertRate: 1.2, avgDelay: 40 };
    const seed = `${airlineId}-${routeId || "all"}`;
    const random = seededRandom(seed);
    const variance = () => (random() - 0.5) * 10;
    const routeFactor = 0.95 + random() * 0.1; // 0.95-1.05

    const onTimePct = Math.min(95, Math.max(35, baseline.onTime * routeFactor + variance()));
    const cancelRate = Math.max(0.5, Math.min(25, baseline.cancelRate / routeFactor + variance() * 0.5));
    const divertRate = Math.max(0.1, baseline.divertRate / routeFactor + (random() - 0.5) * 0.5);
    const avgDelay = Math.max(5, Math.round(baseline.avgDelay / routeFactor + variance() * 2));
    const totalTracked = 50 + Math.floor(random() * 450);
    const totalDelayed = Math.round(totalTracked * (1 - onTimePct / 100));
    const totalCancelled = Math.round(totalTracked * (cancelRate / 100));
    const totalDiverted = Math.round(totalTracked * (divertRate / 100));
    const delays = binDelayBreakdown(avgDelay, random);
    const reliabilityScore = Math.min(5, Math.max(1,
      (onTimePct / 100) * 3.5 + (1 - cancelRate / 25) * 1.0 + (1 - Math.min(avgDelay, 90) / 90) * 0.5
    ));

    return {
      airlineId,
      routeId,
      onTimePercentage: Math.round(onTimePct * 10) / 10,
      avgDelayMinutes: avgDelay,
      cancellationRate: Math.round(cancelRate * 10) / 10,
      diversionRate: Math.round(divertRate * 100) / 100,
      totalTracked,
      totalDelayed,
      totalCancelled,
      totalDiverted,
      delayUnder30min: delays.under30,
      delay30to60min: delays.min30to60,
      delay60to120min: delays.min60to120,
      delayOver120min: delays.over120,
      reliabilityScore: Math.round(reliabilityScore * 10) / 10,
      dataQuality: "seeded" as const,
    };
  }

  async function main() {
    console.log("Seeding FlightStats...");

    const airlines = await prisma.airline.findMany({
      include: { _count: { select: { flights: true } } },
    });

    const activeAirlines = airlines.filter(a => a._count.flights > 0);
    console.log(`Found ${activeAirlines.length} active airlines with flights`);

    // Collect all flight routes per airline in one query
    const allFlights = await prisma.flight.findMany({
      select: { airlineId: true, routeId: true },
    });

    // Build map: airlineId -> Set of routeIds
    const airlineRouteMap = new Map<string, Set<string>>();
    for (const f of allFlights) {
      if (!f.routeId) continue;
      if (!airlineRouteMap.has(f.airlineId)) airlineRouteMap.set(f.airlineId, new Set());
      airlineRouteMap.get(f.airlineId)!.add(f.routeId);
    }

    let created = 0;
    const toCreate: any[] = [];

    for (const airline of activeAirlines) {
      const routeIds = airlineRouteMap.get(airline.id);
      const routeIdsToProcess = routeIds && routeIds.size > 0 ? Array.from(routeIds) : [null];

      for (const routeId of routeIdsToProcess) {
        const stats = computeStats(airline.name, airline.id, routeId);
        toCreate.push(stats);
      }

      // Also create airline-wide aggregate
      const aggregateStats = computeStats(airline.name, airline.id, null);
      // Slightly adjust aggregate totals to be larger
      aggregateStats.totalTracked = Math.round(aggregateStats.totalTracked * 1.5);
      aggregateStats.totalDelayed = Math.round(aggregateStats.totalDelayed * 1.5);
      aggregateStats.totalCancelled = Math.round(aggregateStats.totalCancelled * 1.5);
      aggregateStats.totalDiverted = Math.round(aggregateStats.totalDiverted * 1.5);
      toCreate.push(aggregateStats);
    }

    console.log(`Prepared ${toCreate.length} stats records. Upserting in batches...`);

    // Batch upsert in chunks of 20
    const chunkSize = 20;
    for (let i = 0; i < toCreate.length; i += chunkSize) {
      const chunk = toCreate.slice(i, i + chunkSize);
      await Promise.all(chunk.map(data =>
        prisma.flightStats.upsert({
          where: {
            airlineId_routeId: {
              airlineId: data.airlineId,
              routeId: data.routeId || "",
            },
          },
          create: data,
          update: data,
        })
      ));
      created += chunk.length;
      console.log(`  Upserted ${Math.min(i + chunkSize, toCreate.length)}/${toCreate.length}`);
    }

    const total = await prisma.flightStats.count();
    console.log(`Done! Total stats records: ${total}`);
  }

  main()
    .catch(e => { console.error(e); process.exit(1); })
    .finally(() => prisma.$disconnect());
}, 0);
