// scripts/seed-flights.ts
import { PrismaClient, type Prisma } from "@prisma/client";

// Use a fixed seed for reproducibility
function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const rand = seededRandom(2026);

function pick<T>(arr: T[]): T {
  return arr[Math.floor(rand() * arr.length)];
}

function randInt(min: number, max: number): number {
  return Math.floor(rand() * (max - min + 1)) + min;
}

async function main() {
  const prisma = new PrismaClient();

  const existing = await prisma.flight.count();
  if (existing > 500) {
    console.log(`Already have ${existing} flights. Skipping.`);
    await prisma.$disconnect();
    return;
  }

  const airlines = await prisma.airline.findMany();
  const routes = await prisma.route.findMany();

  const major = new Set([
    "Air Peace", "Arik Air", "Aero Contractors", "Max Air",
    "Ibom Air", "United Nigeria Airlines", "Green Africa Airways", "ValueJet"
  ]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let total = 0;
  const BATCH = 3000;
  const batch: Prisma.FlightCreateManyInput[] = [];

  for (const airline of airlines) {
    const isMajor = major.has(airline.name);
    const fraction = isMajor ? 0.30 : 0.10;

    for (const route of routes) {
      if (rand() >= fraction) continue;

      const dist = route.distance || 500;

      // Realistic 2026 Nigeria domestic pricing
      let basePrice: number;
      if (dist < 400) {
        basePrice = 25000 + (dist / 400) * 20000;
      } else if (dist < 800) {
        basePrice = 40000 + ((dist - 400) / 400) * 35000;
      } else {
        basePrice = 60000 + Math.min((dist - 800) / 800, 1) * 60000;
      }

      const duration = Math.max(35, Math.round((dist / 750) * 60) + 20);
      const flightsPerDay = randInt(1, 3);

      for (let day = 0; day < 30; day++) {
        const date = new Date(today);
        date.setDate(date.getDate() + day);

        for (let f = 0; f < flightsPerDay; f++) {
          const hour = 6 + randInt(0, 15);
          const minute = pick([0, 15, 30, 45]);
          const departure = new Date(date);
          departure.setHours(hour, minute, 0, 0);
          const arrival = new Date(departure.getTime() + duration * 60000);

          const priceVar = 0.85 + rand() * 0.30;
          const price = Math.max(15000, Math.round((basePrice * priceVar) / 500) * 500);

          const flightNum = `${airline.iata}${1000 + total}`;
          const seats = pick([80, 96, 120, 150, 180]);

          batch.push({
            flightNumber: flightNum,
            airlineId: airline.id,
            routeId: route.id,
            originId: route.originId,
            destinationId: route.destinationId,
            departureTime: departure,
            arrivalTime: arrival,
            duration,
            price,
            availableSeats: seats,
            status: "scheduled",
          });
          total++;

          if (batch.length >= BATCH) {
            await prisma.flight.createMany({ data: batch });
            console.log(`Inserted ${total.toLocaleString()} flights...`);
            batch.length = 0;
          }
        }
      }
    }
  }

  if (batch.length > 0) {
    await prisma.flight.createMany({ data: batch });
  }

  const final = await prisma.flight.count();
  console.log(`\nDone! Total flights: ${final.toLocaleString()}`);

  const stats = await prisma.flight.aggregate({
    _min: { price: true },
    _max: { price: true },
    _avg: { price: true },
  });
  const future = await prisma.flight.count({
    where: { departureTime: { gte: new Date() } },
  });

  console.log(`Price range: ₦${stats._min.price!.toLocaleString()} - ₦${stats._max.price!.toLocaleString()} (avg ₦${Math.round(stats._avg.price!).toLocaleString()})`);
  console.log(`Future flights: ${future.toLocaleString()}`);

  const perAirline = await prisma.airline.findMany({
    select: { name: true, _count: { select: { flights: true } } },
    orderBy: { flights: { _count: "desc" } },
  });
  for (const a of perAirline) {
    console.log(`  ${a.name}: ${a._count.flights.toLocaleString()} flights`);
  }

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
