import { prisma } from "@/lib/prisma";

export interface PlanConfig {
  id: string;
  name: string;
  duration: string;
  durationShort: string;
  price: number;
  priceDisplay: string;
  savings?: string;
  features: string[];
  popular?: boolean;
}

export const PLANS: PlanConfig[] = [
  {
    id: "daily",
    name: "Daily Pass",
    duration: "1 day",
    durationShort: "1 day",
    price: 500,
    priceDisplay: "₦500",
    features: [
      "Unlimited flight searches",
      "Price drop alerts",
      "Reliability scores",
      "Priority support",
      "No booking fees",
    ],
  },
  {
    id: "weekly",
    name: "Weekly Pass",
    duration: "7 days",
    durationShort: "1 week",
    price: 2500,
    priceDisplay: "₦2,500",
    savings: "Save ₦1,000",
    features: [
      "Unlimited flight searches",
      "Price drop alerts",
      "Reliability scores",
      "Priority support",
      "No booking fees",
      "Multi-city search",
    ],
  },
  {
    id: "monthly",
    name: "Monthly Pass",
    duration: "30 days",
    durationShort: "1 month",
    price: 8000,
    priceDisplay: "₦8,000",
    savings: "Save ₦12,000",
    popular: true,
    features: [
      "Unlimited flight searches",
      "Price drop alerts",
      "Reliability scores",
      "Priority support",
      "No booking fees",
      "Multi-city search",
      "Early access to deals",
    ],
  },
  {
    id: "yearly",
    name: "Yearly Pass",
    duration: "365 days",
    durationShort: "1 year",
    price: 70000,
    priceDisplay: "₦70,000",
    savings: "Save ₦74,000",
    features: [
      "Unlimited flight searches",
      "Price drop alerts",
      "Reliability scores",
      "Priority support",
      "No booking fees",
      "Multi-city search",
      "Early access to deals",
      "VIP customer service",
      "Exclusive airline promos",
    ],
  },
];

export function getPlanConfig(planId: string): PlanConfig | undefined {
  return PLANS.find((p) => p.id === planId);
}

export function getPlanDurationDays(planId: string): number {
  switch (planId) {
    case "daily": return 1;
    case "weekly": return 7;
    case "monthly": return 30;
    case "yearly": return 365;
    default: return 0;
  }
}

export async function ensureSubscription(userId: string) {
  let sub = await prisma.subscription.findUnique({ where: { userId } });
  if (!sub) {
    const endDate = new Date();
    endDate.setFullYear(endDate.getFullYear() + 10);
    sub = await prisma.subscription.create({
      data: {
        userId,
        plan: "free",
        status: "active",
        autoRenew: false,
        currentStart: new Date(),
        currentEnd: endDate,
      },
    });
  }
  return sub;
}

export async function activatePlan(userId: string, planId: string, paymentRef?: string) {
  const days = getPlanDurationDays(planId);
  const existing = await prisma.subscription.findUnique({ where: { userId } });

  let start: Date;
  let end: Date;

  if (existing && existing.status === "active" && existing.autoRenew && existing.plan !== "free") {
    start = existing.currentStart;
    end = new Date(existing.currentEnd);
    end.setDate(end.getDate() + days);
  } else {
    start = new Date();
    end = new Date();
    end.setDate(end.getDate() + days);
  }

  return prisma.subscription.upsert({
    where: { userId },
    update: {
      plan: planId,
      status: "active",
      autoRenew: true,
      currentStart: start,
      currentEnd: end,
      paymentRef: paymentRef || undefined,
    },
    create: {
      userId,
      plan: planId,
      status: "active",
      autoRenew: true,
      currentStart: start,
      currentEnd: end,
      paymentRef: paymentRef || undefined,
    },
  });
}

export async function toggleAutoRenew(userId: string, autoRenew: boolean) {
  return prisma.subscription.update({
    where: { userId },
    data: { autoRenew },
  });
}

export async function cancelSubscription(userId: string) {
  return prisma.subscription.update({
    where: { userId },
    data: { autoRenew: false, status: "cancelled" },
  });
}

export async function downgradeToFree(userId: string) {
  const endDate = new Date();
  endDate.setFullYear(endDate.getFullYear() + 10);
  return prisma.subscription.upsert({
    where: { userId },
    update: {
      plan: "free",
      status: "active",
      autoRenew: false,
      currentEnd: endDate,
    },
    create: {
      userId,
      plan: "free",
      status: "active",
      autoRenew: false,
      currentStart: new Date(),
      currentEnd: endDate,
    },
  });
}
