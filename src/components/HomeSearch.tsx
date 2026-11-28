"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export const airportNames: Record<string, string> = {
  LOS: "Lagos (LOS)", ABV: "Abuja (ABV)", KAN: "Kano (KAN)",
  PHC: "Port Harcourt (PHC)", ENU: "Enugu (ENU)", QUO: "Uyo (QUO)",
  CBQ: "Calabar (CBQ)", BNI: "Benin City (BNI)", QOW: "Owerri (QOW)",
  ILR: "Ilorin (ILR)", IBA: "Ibadan (IBA)", JOS: "Jos (JOS)",
  KAD: "Kaduna (KAD)", AKR: "Akure (AKR)", ABB: "Asaba (ABB)",
  MIU: "Maiduguri (MIU)", SKO: "Sokoto (SKO)", YOL: "Yola (YOL)",
  QRW: "Warri (QRW)", GMO: "Gombe (GMO)", BCU: "Bauchi (BCU)", DKA: "Katsina (DKA)",
};

type TripType = "oneway" | "return" | "multistop";

interface Leg {
  from: string;
  to: string;
  date: string;
}

export default function HomeSearch() {
  const router = useRouter();
  const [tripType, setTripType] = useState<TripType>("oneway");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [departDate, setDepartDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [passengers, setPassengers] = useState(1);
  const [legs, setLegs] = useState<Leg[]>([
    { from: "", to: "", date: "" },
    { from: "", to: "", date: "" },
  ]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const today = new Date().toISOString().split("T")[0];

  const addLeg = () => {
    if (legs.length < 5) setLegs([...legs, { from: "", to: "", date: "" }]);
  };

  const removeLeg = (idx: number) => {
    if (legs.length > 2) setLegs(legs.filter((_, i) => i !== idx));
  };

  const updateLeg = (idx: number, field: keyof Leg, value: string) => {
    const updated = [...legs];
    updated[idx] = { ...updated[idx], [field]: value };
    setLegs(updated);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const newErrors: Record<string, string> = {};

    if (tripType === "oneway" || tripType === "return") {
      if (!from) newErrors.from = "Select departure city";
      if (!to) newErrors.to = "Select destination";
      if (from === to) newErrors.to = "Destination must be different";
      if (!departDate) newErrors.depart = "Select a date";
      if (tripType === "return" && !returnDate) newErrors.return = "Select return date";
    }

    if (tripType === "multistop") {
      legs.forEach((leg, i) => {
        if (!leg.from) newErrors[`leg${i}from`] = "Required";
        if (!leg.to) newErrors[`leg${i}to`] = "Required";
        if (leg.from === leg.to) newErrors[`leg${i}to`] = "Different city needed";
        if (!leg.date) newErrors[`leg${i}date`] = "Required";
      });
    }

    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    if (tripType === "oneway") {
      router.push(`/flights?trip=oneway&from=${from}&to=${to}&depart=${departDate}&pax=${passengers}`);
    } else if (tripType === "return") {
      router.push(`/flights?trip=return&from=${from}&to=${to}&depart=${departDate}&return=${returnDate}&pax=${passengers}`);
    } else {
      const legCodes = legs.map((l) => `${l.from}-${l.to}`).join(",");
      const legDates = legs.map((l) => l.date).join(",");
      router.push(`/flights?trip=multistop&legs=${legCodes}&dates=${legDates}&pax=${passengers}`);
    }
  };

  const tripTypes: { type: TripType; label: string; icon: string }[] = [
    { type: "oneway", label: "One Way", icon: "→" },
    { type: "return", label: "Return", icon: "⇄" },
    { type: "multistop", label: "Multi-City", icon: "↗" },
  ];

  const airportOptions = Object.entries(airportNames).map(([code, name]) => (
    <option key={code} value={code}>{name}</option>
  ));

  return (
    <form onSubmit={handleSearch} className="bg-white text-gray-900 rounded-2xl shadow-xl p-4 sm:p-6 text-left">
      {/* Trip Type Toggle */}
      <div className="flex gap-1 mb-4 sm:mb-5 bg-gray-100 rounded-lg p-1">
        {tripTypes.map((t) => (
          <button
            key={t.type}
            type="button"
            onClick={() => setTripType(t.type)}
            className={`flex-1 py-2 px-3 rounded-md text-sm font-medium transition ${
              tripType === t.type
                ? "bg-white text-indigo-600 shadow-sm"
                : "text-gray-500 hover:text-gray-700"
            }`}
          >
            <span className="mr-1 hidden sm:inline">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>

      {/* One Way / Return */}
      {(tripType === "oneway" || tripType === "return") && (
        <div className={`grid grid-cols-1 ${tripType === "return" ? "md:grid-cols-[1fr_1fr_1fr_1fr_auto]" : "md:grid-cols-[1fr_auto_1fr_1fr_auto]"} gap-4 items-end`}>
          <div className="md:col-span-1">
            <label className="block text-xs font-semibold text-gray-500 mb-1 text-left">From</label>
            <select value={from} onChange={(e) => setFrom(e.target.value)}
              className={`w-full rounded-lg border ${errors.from ? "border-red-400" : "border-gray-200"} bg-gray-50 px-3 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500`}>
              <option value="">Select city</option>
              {airportOptions}
            </select>
            {errors.from && <p className="text-red-500 text-xs mt-1">{errors.from}</p>}
          </div>

          {/* Swap button (one-way) */}
          {tripType === "oneway" && (
            <div className="hidden md:flex md:col-span-1 justify-center pb-1">
              <button type="button" onClick={() => { const t = from; setFrom(to); setTo(t); }}
                className="rounded-full border border-gray-200 bg-white p-2 hover:bg-gray-50 transition shadow-sm" title="Swap airports" aria-label="Swap airports">
                <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
                </svg>
              </button>
            </div>
          )}

          <div className="md:col-span-1">
            <label className="block text-xs font-semibold text-gray-500 mb-1 text-left">To</label>
            <select value={to} onChange={(e) => setTo(e.target.value)}
              className={`w-full rounded-lg border ${errors.to ? "border-red-400" : "border-gray-200"} bg-gray-50 px-3 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500`}>
              <option value="">Select city</option>
              {airportOptions}
            </select>
            {errors.to && <p className="text-red-500 text-xs mt-1">{errors.to}</p>}
          </div>

          <div className="md:col-span-1">
            <label className="block text-xs font-semibold text-gray-500 mb-1 text-left">
              {tripType === "return" ? "Depart" : "Departure"}
            </label>
            <input type="date" value={departDate} onChange={(e) => setDepartDate(e.target.value)} min={today}
              className={`w-full rounded-lg border ${errors.depart ? "border-red-400" : "border-gray-200"} bg-gray-50 px-3 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500`} />
            {errors.depart && <p className="text-red-500 text-xs mt-1">{errors.depart}</p>}
          </div>

          {tripType === "return" && (
            <div className="md:col-span-1">
              <label className="block text-xs font-semibold text-gray-500 mb-1 text-left">Return</label>
              <input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} min={departDate || today}
                className={`w-full rounded-lg border ${errors.return ? "border-red-400" : "border-gray-200"} bg-gray-50 px-3 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500`} />
              {errors.return && <p className="text-red-500 text-xs mt-1">{errors.return}</p>}
            </div>
          )}

          {/* Search button */}
          <div className={`${tripType === "oneway" ? "md:col-span-1" : "md:col-span-1"}`}>
            <button type="submit"
              className="w-full md:w-auto whitespace-nowrap bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 px-6 rounded-lg transition text-sm">
              Search Flights
            </button>
          </div>
        </div>
      )}

      {/* Multi-stop */}
      {tripType === "multistop" && (
        <div className="space-y-3">
          {legs.map((leg, i) => (
            <div key={i} className="flex items-end gap-3">
              <div className="flex-shrink-0 w-10 sm:w-16">
                <p className="text-xs text-gray-500 font-medium mb-1">Leg {i + 1}</p>
              </div>
              <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">From</label>
                  <select value={leg.from} onChange={(e) => updateLeg(i, "from", e.target.value)}
                    className={`w-full rounded-lg border ${errors[`leg${i}from`] ? "border-red-400" : "border-gray-200"} bg-gray-50 px-2 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500`}>
                    <option value="">City</option>
                    {airportOptions}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">To</label>
                  <select value={leg.to} onChange={(e) => updateLeg(i, "to", e.target.value)}
                    className={`w-full rounded-lg border ${errors[`leg${i}to`] ? "border-red-400" : "border-gray-200"} bg-gray-50 px-2 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500`}>
                    <option value="">City</option>
                    {airportOptions}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Date</label>
                  <input type="date" value={leg.date} onChange={(e) => updateLeg(i, "date", e.target.value)} min={today}
                    className={`w-full rounded-lg border ${errors[`leg${i}date`] ? "border-red-400" : "border-gray-200"} bg-gray-50 px-2 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500`} />
                </div>
              </div>
              {legs.length > 2 && (
                <button type="button" onClick={() => removeLeg(i)}
                  aria-label={`Remove leg ${i + 1}`} className="flex-shrink-0 size-8 rounded-full border border-red-200 text-red-400 hover:bg-red-50 text-sm flex items-center justify-center mb-0.5">
                  ✕
                </button>
              )}
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button type="button" onClick={addLeg}
              className="text-sm text-indigo-600 hover:text-indigo-700 font-medium">
              + Add another flight
            </button>
            <span className="text-xs text-gray-400">up to 5 legs</span>
            <div className="flex-1" />
            <button type="submit"
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 px-6 rounded-lg transition text-sm">
              Search All Flights
            </button>
          </div>
        </div>
      )}

      {/* Passengers */}
      <div className="mt-4 flex items-center gap-2">
        <span className="text-xs text-gray-500">{passengers} passenger{passengers > 1 ? "s" : ""}</span>
        <button type="button" onClick={() => setPassengers(Math.max(1, passengers - 1))} aria-label="Fewer passengers"
          className="size-7 rounded-full border border-gray-200 text-gray-500 hover:bg-gray-50 text-sm">−</button>
        <button type="button" onClick={() => setPassengers(Math.min(9, passengers + 1))} aria-label="More passengers"
          className="size-7 rounded-full border border-gray-200 text-gray-500 hover:bg-gray-50 text-sm">+</button>
      </div>
    </form>
  );
}
