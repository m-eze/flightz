"use client";

import { useState } from "react";

// Airline logos are mostly wide wordmarks: give them a 2:1 slot so they stay legible.
// Falls back to the airline code on a neutral tile when there's no logo or it fails to load.
export default function AirlineLogo({ logo, name, code, className = "h-8 w-16" }: {
  logo: string | null | undefined; name: string; code?: string | null; className?: string;
}) {
  const [broken, setBroken] = useState(false);
  if (!logo || broken) {
    const label = (code || name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2)).toUpperCase();
    return (
      <span aria-hidden="true" className={`${className} shrink-0 rounded-md bg-gray-100 text-gray-600 text-xs font-semibold flex items-center justify-center`}>
        {label}
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- small logos from many hosts, with our own fallback
  return <img src={logo} alt="" onError={() => setBroken(true)} className={`${className} shrink-0 object-contain`} />;
}
