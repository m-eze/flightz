"use client";
import { useSyncExternalStore } from "react";
import { lagosToday } from "@/lib/trip";

const never = () => () => {};
/** Today in Lagos. `rendered` is the day the page was built, so cached pages still hydrate cleanly. */
export const useToday = (rendered: string) => useSyncExternalStore(never, lagosToday, () => rendered);
