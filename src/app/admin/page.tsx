"use client";

import { useEffect, useState, useCallback } from "react";
import { formatPrice, formatDate, formatTime } from "@/lib/utils";
import AirlineLogo from "@/components/AirlineLogo";

interface Stats { airlines: number; airports: number; flights: number; bookings: number }
interface User { id: string; name: string | null; email: string; role: string; createdAt: string; _count: { bookings: number } }
interface Booking {
  id: string; bookingReference: string; passengerName: string; passengerEmail: string;
  totalPrice: number; status: string; paymentStatus: string; tripType: string;
  createdAt: string; passengers: number;
  user: { name: string | null; email: string } | null;
  legs: Array<{ flight: { flightNumber: string; airline: { name: string }; origin: { code: string }; destination: { code: string }; departureTime: string; price: number } }>;
}
interface FlightRow {
  id: string; flightNumber: string; airline: { name: string; iata: string | null; logo: string | null };
  origin: { code: string; city: string }; destination: { code: string; city: string };
  departureTime: string; arrivalTime: string; duration: number; price: number;
  availableSeats: number; status: string;
}

export default function AdminPage() {
  const [tab, setTab] = useState("dashboard");
  const [stats, setStats] = useState<Stats | null>(null);
  const [airlines, setAirlines] = useState<any[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [bookingSearch, setBookingSearch] = useState("");
  const [bookingStatus, setBookingStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  // Flights tab state
  const [flights, setFlights] = useState<FlightRow[]>([]);
  const [flightsPage, setFlightsPage] = useState(1);
  const [flightsTotal, setFlightsTotal] = useState(0);
  const [flightsFilter, setFlightsFilter] = useState({ airline: "", origin: "", destination: "" });
  const [flightsLoading, setFlightsLoading] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [scraperRunning, setScraperRunning] = useState(false);
  const [activeFlightTab, setActiveFlightTab] = useState<"browse" | "import">("browse");

  useEffect(() => {
    async function load() {
      try {
        const [statsRes, airlineRes] = await Promise.all([
          fetch("/api/admin/stats"),
          fetch("/api/admin/airlines"),
        ]);
        const [s, a] = await Promise.all([statsRes.json(), airlineRes.json()]);
        setStats(s);
        setAirlines(a);
      } catch (e) { console.error(e); }
      finally { setLoading(false); }
    }
    load();
  }, []);

  useEffect(() => {
    if (tab === "users") fetch("/api/admin/users").then(r => r.json()).then(setUsers).catch(() => {});
    if (tab === "bookings") loadBookings();
  }, [tab]);

  const loadBookings = async (search?: string, status?: string) => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (status && status !== "all") params.set("status", status);
    try {
      const res = await fetch(`/api/admin/bookings?${params}`);
      const data = await res.json();
      setBookings(data.bookings || []);
    } catch { setBookings([]); }
  };

  const handleBookingSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadBookings(bookingSearch, bookingStatus);
  };

  // Flights management
  const loadFlights = useCallback(async (page = 1) => {
    setFlightsLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: "50" });
    if (flightsFilter.airline) params.set("airline", flightsFilter.airline);
    if (flightsFilter.origin) params.set("origin", flightsFilter.origin);
    if (flightsFilter.destination) params.set("destination", flightsFilter.destination);
    try {
      const res = await fetch(`/api/admin/flights?${params}`);
      const data = await res.json();
      setFlights(data.flights || []);
      setFlightsTotal(data.total || 0);
      setFlightsPage(page);
    } catch { setFlights([]); }
    setFlightsLoading(false);
  }, [flightsFilter]);

  useEffect(() => { if (tab === "flights") loadFlights(); }, [tab, loadFlights]);

  const handleDeleteOldFlights = async () => {
    if (!confirm("Delete all flights older than today?")) return;
    try {
      const res = await fetch("/api/admin/flights", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ olderThan: new Date().toISOString() }),
      });
      const data = await res.json();
      alert(`Deleted ${data.deleted} old flights`);
      loadFlights();
    } catch { alert("Failed"); }
  };

  const handleExportFlights = () => {
    window.open("/api/admin/import-flights", "_blank");
  };

  const handleImportFlights = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportStatus("Reading file...");
    try {
      const text = await file.text();
      let flights: any[];
      if (file.name.endsWith(".csv")) {
        // Simple CSV parse
        const lines = text.split("\n").filter(Boolean);
        const headers = lines[0].split(",").map(h => h.replace(/"/g, "").trim());
        flights = lines.slice(1).map(line => {
          const vals = line.split(",").map(v => v.replace(/"/g, "").trim());
          const obj: any = {};
          headers.forEach((h, i) => obj[h] = vals[i]);
          return {
            flightNumber: obj.flightNumber,
            airlineName: obj.airlineName,
            originCode: obj.originCode,
            destinationCode: obj.destinationCode,
            departureTime: obj.departureTime,
            arrivalTime: obj.arrivalTime,
            price: parseFloat(obj.price),
            aircraft: obj.aircraft || undefined,
            availableSeats: obj.availableSeats ? parseInt(obj.availableSeats) : undefined,
          };
        });
      } else {
        flights = JSON.parse(text);
      }

      setImportStatus(`Importing ${flights.length} flights...`);
      const res = await fetch("/api/admin/import-flights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flights, replaceExisting: true }),
      });
      const data = await res.json();
      setImportStatus(`Done! Imported: ${data.imported}, Updated: ${data.updated}, Errors: ${data.totalErrors}`);
      loadFlights();
    } catch (err: any) {
      setImportStatus(`Error: ${err.message}`);
    }
  };

  const handleRunScraper = async () => {
    setScraperRunning(true);
    setImportStatus("Scraper started...");
    try {
      // Trigger the scraper via the API (will run async)
      const res = await fetch("/api/scraper", {
        headers: { Authorization: `Bearer ${process.env.CRON_SECRET || ""}` },
      });
      if (res.ok) {
        const data = await res.json();
        setImportStatus(`Scraper complete! Created ${data.flightsCreated} flights. Total: ${data.totalFlights}`);
      } else {
        setImportStatus("Scraper triggered (running in background). Check back in a few minutes.");
      }
    } catch {
      setImportStatus("Scraper triggered (running in background).");
    }
    setScraperRunning(false);
    setTimeout(() => loadFlights(), 5000);
  };

  const handleCancelBooking = async (id: string) => {
    if (!confirm("Cancel this booking?")) return;
    try {
      await fetch("/api/bookings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "cancel" }),
      });
      loadBookings(bookingSearch, bookingStatus);
    } catch { alert("Failed to cancel"); }
  };

  const tabs = [
    { key: "dashboard", label: "Overview" },
    { key: "flights", label: "Flights" },
    { key: "bookings", label: "Bookings" },
    { key: "users", label: "Users" },
  ];

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center"><div className="animate-spin w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full" /></div>;
  }

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        <h1 className="text-2xl font-bold mb-6">Admin Panel</h1>

        {/* Tabs */}
        <div className="flex gap-1 mb-6 bg-gray-100 rounded-lg p-1 max-w-md">
          {tabs.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex-1 py-2 px-3 rounded-md text-sm font-medium transition ${
                tab === t.key ? "bg-white shadow-sm text-indigo-600" : "text-gray-500 hover:text-gray-700"
              }`}>
              {t.label}
            </button>
          ))}
        </div>

        {/* Dashboard */}
        {tab === "dashboard" && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
              {[
                { label: "Airlines", value: stats?.airlines || 0, icon: "✈️", color: "bg-blue-50 text-blue-700" },
                { label: "Airports", value: stats?.airports || 0, icon: "🛬", color: "bg-green-50 text-green-700" },
                { label: "Flights", value: stats?.flights || 0, icon: "🛫", color: "bg-purple-50 text-purple-700" },
                { label: "Bookings", value: stats?.bookings || 0, icon: "🎫", color: "bg-amber-50 text-amber-700" },
              ].map((s) => (
                <div key={s.label} className={`rounded-xl p-5 ${s.color}`}>
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{s.icon}</span>
                    <div>
                      <p className="text-2xl font-bold">{s.value.toLocaleString()}</p>
                      <p className="text-xs opacity-75">{s.label}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100">
                <h2 className="font-semibold">Airlines</h2>
              </div>
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500 uppercase">
                    <th className="px-5 py-3">Airline</th>
                    <th className="px-5 py-3">IATA</th>
                    <th className="px-5 py-3 text-right">Flights</th>
                  </tr>
                </thead>
                <tbody>
                  {airlines.map((a: any) => (
                    <tr key={a.id} className="border-b border-gray-50 hover:bg-gray-50">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <AirlineLogo logo={a.logo} name={a.name} className="h-6 w-12" />
                          <span className="font-medium text-sm">{a.name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-sm text-gray-500">{a.iata || "—"}</td>
                      <td className="px-5 py-3 text-sm text-right text-gray-500">{a._count.flights.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Flights */}
        {tab === "flights" && (
          <div className="space-y-6">
            {/* Action bar */}
            <div className="flex flex-wrap gap-3 items-center">
              <button
                onClick={handleRunScraper}
                disabled={scraperRunning}
                className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 transition disabled:bg-indigo-400"
              >
                {scraperRunning ? "Running..." : "Sync Flight Data"}
              </button>
              <button onClick={handleExportFlights} className="border border-gray-200 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition">
                Export CSV
              </button>
              <label className="border border-gray-200 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition cursor-pointer">
                Import CSV/JSON
                <input type="file" accept=".csv,.json" onChange={handleImportFlights} className="hidden" />
              </label>
              <button onClick={handleDeleteOldFlights} className="border border-red-200 text-red-600 px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-50 transition">
                Delete Old Flights
              </button>
              <div className="flex-1 text-right text-sm text-gray-500">
                {flightsTotal.toLocaleString()} total flights
              </div>
            </div>

            {/* Import/scraper status */}
            {importStatus && (
              <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-3 text-sm text-indigo-700">{importStatus}</div>
            )}

            {/* Sub-tabs */}
            <div className="flex gap-1 bg-gray-100 rounded-lg p-1 max-w-sm">
              {(["browse", "import"] as const).map((st) => (
                <button key={st} onClick={() => setActiveFlightTab(st)}
                  className={`flex-1 py-1.5 px-3 rounded-md text-xs font-medium transition ${activeFlightTab === st ? "bg-white shadow-sm text-indigo-600" : "text-gray-500 hover:text-gray-700"}`}>
                  {st === "browse" ? "Browse & Filter" : "Bulk Actions"}
                </button>
              ))}
            </div>

            {activeFlightTab === "browse" && (
              <>
                {/* Filters */}
                <div className="flex gap-3 flex-wrap">
                  <input type="text" placeholder="Airline name" value={flightsFilter.airline}
                    onChange={(e) => setFlightsFilter({ ...flightsFilter, airline: e.target.value })}
                    className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  <input type="text" placeholder="From (e.g. LOS)" value={flightsFilter.origin} maxLength={3}
                    onChange={(e) => setFlightsFilter({ ...flightsFilter, origin: e.target.value.toUpperCase() })}
                    className="w-24 rounded-lg border border-gray-200 px-3 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  <input type="text" placeholder="To (e.g. ABV)" value={flightsFilter.destination} maxLength={3}
                    onChange={(e) => setFlightsFilter({ ...flightsFilter, destination: e.target.value.toUpperCase() })}
                    className="w-24 rounded-lg border border-gray-200 px-3 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  <button onClick={() => loadFlights()} className="bg-gray-900 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-800 transition">
                    Apply
                  </button>
                </div>

                {/* Flights table */}
                {flightsLoading ? (
                  <div className="flex justify-center py-12"><div className="animate-spin w-6 h-6 border-2 border-indigo-200 border-t-indigo-600 rounded-full" /></div>
                ) : flights.length === 0 ? (
                  <div className="bg-white rounded-xl border p-12 text-center text-gray-500">No flights found</div>
                ) : (
                  <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500 uppercase">
                            <th className="px-4 py-3">Flight</th>
                            <th className="px-4 py-3">Route</th>
                            <th className="px-4 py-3">Departure</th>
                            <th className="px-4 py-3">Arrival</th>
                            <th className="px-4 py-3 text-right">Price</th>
                            <th className="px-4 py-3 text-right">Seats</th>
                            <th className="px-4 py-3">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {flights.map((f) => (
                            <tr key={f.id} className="border-b border-gray-50 hover:bg-gray-50">
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2">
                                  <AirlineLogo logo={f.airline.logo} name={f.airline.name} className="h-6 w-12" />
                                  <div>
                                    <p className="font-mono font-medium">{f.flightNumber}</p>
                                    <p className="text-xs text-gray-400">{f.airline.name}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 font-mono text-xs">{f.origin.code} {f.destination.code}</td>
                              <td className="px-4 py-3 text-xs">{formatDate(f.departureTime)} {formatTime(f.departureTime)}</td>
                              <td className="px-4 py-3 text-xs">{formatDate(f.arrivalTime)} {formatTime(f.arrivalTime)}</td>
                              <td className="px-4 py-3 text-right font-medium">{formatPrice(f.price)}</td>
                              <td className="px-4 py-3 text-right text-gray-500">{f.availableSeats}</td>
                              <td className="px-4 py-3">
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${f.status === "scheduled" ? "bg-green-50 text-green-700" : f.status === "cancelled" ? "bg-red-50 text-red-700" : "bg-gray-100 text-gray-600"}`}>
                                  {f.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {/* Pagination */}
                    <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between">
                      <span className="text-xs text-gray-500">
                        Page {flightsPage} of {Math.ceil(flightsTotal / 50)} ({flightsTotal.toLocaleString()} flights)
                      </span>
                      <div className="flex gap-2">
                        <button onClick={() => loadFlights(flightsPage - 1)} disabled={flightsPage <= 1}
                          className="px-3 py-1 text-xs border border-gray-200 rounded hover:bg-gray-50 disabled:opacity-50">Previous</button>
                        <button onClick={() => loadFlights(flightsPage + 1)} disabled={flightsPage >= Math.ceil(flightsTotal / 50)}
                          className="px-3 py-1 text-xs border border-gray-200 rounded hover:bg-gray-50 disabled:opacity-50">Next</button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {activeFlightTab === "import" && (
              <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-6">
                <div>
                  <h3 className="font-semibold mb-2">Import Flight Data</h3>
                  <p className="text-sm text-gray-500 mb-4">
                    Upload a CSV or JSON file with flight data. CSV should have headers:
                    flightNumber, airlineName, originCode, destinationCode, departureTime, arrivalTime, price, aircraft, availableSeats
                  </p>
                  <label className="inline-block bg-indigo-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-indigo-700 transition cursor-pointer">
                    Choose File
                    <input type="file" accept=".csv,.json" onChange={handleImportFlights} className="hidden" />
                  </label>
                </div>
                <div>
                  <h3 className="font-semibold mb-2">Sync from Airlines</h3>
                  <p className="text-sm text-gray-500 mb-4">
                    Run the data sync to refresh flight schedules and pricing based on known airline routes.
                  </p>
                  <button onClick={handleRunScraper} disabled={scraperRunning}
                    className="bg-green-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-green-700 transition disabled:bg-green-400">
                    {scraperRunning ? "Syncing..." : "Run Data Sync"}
                  </button>
                </div>
                {importStatus && (
                  <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-4 text-sm text-indigo-700">
                    {importStatus}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Bookings */}
        {tab === "bookings" && (
          <>
            <form onSubmit={handleBookingSearch} className="flex gap-3 mb-6 flex-wrap">
              <input type="text" value={bookingSearch} onChange={(e) => setBookingSearch(e.target.value)}
                placeholder="Search by ref, name, or email"
                className="flex-1 min-w-[200px] rounded-lg border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              <select value={bookingStatus} onChange={(e) => setBookingStatus(e.target.value)}
                className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm">
                <option value="all">All Status</option>
                <option value="confirmed">Confirmed</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <button type="submit" className="bg-indigo-600 text-white px-5 py-2.5 rounded-lg text-sm font-medium hover:bg-indigo-700 transition">
                Search
              </button>
            </form>

            {bookings.length === 0 ? (
              <div className="bg-white rounded-xl border p-12 text-center text-gray-500">No bookings found</div>
            ) : (
              <div className="space-y-3">
                {bookings.map((b) => {
                  const statusLabel = b.status === "cancelled" ? "Cancelled" : b.paymentStatus === "paid" ? "Paid" : "Unpaid";
                  const statusCls = b.status === "cancelled"
                    ? "bg-red-50 text-red-700 border-red-200"
                    : b.paymentStatus === "paid"
                    ? "bg-green-50 text-green-700 border-green-200"
                    : "bg-yellow-50 text-yellow-700 border-yellow-200";

                  return (
                    <div key={b.id} className="bg-white rounded-xl border border-gray-200 p-4">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-sm font-bold bg-gray-50 px-2 py-0.5 rounded">{b.bookingReference}</span>
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${statusCls}`}>{statusLabel}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-bold text-indigo-600">{formatPrice(b.totalPrice)}</span>
                          {b.status !== "cancelled" && (
                            <button onClick={() => handleCancelBooking(b.id)} className="text-xs text-red-500 hover:underline">Cancel</button>
                          )}
                        </div>
                      </div>
                      <div className="text-xs text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
                        <span>{b.passengerName} · {b.passengerEmail}</span>
                        <span>{b.passengers} pax</span>
                        <span>{b.legs[0]?.flight?.origin?.code} → {b.legs[b.legs.length - 1]?.flight?.destination?.code}</span>
                        <span>{formatDate(b.createdAt)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Users */}
        {tab === "users" && (
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500 uppercase">
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Email</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3 text-right">Bookings</th>
                  <th className="px-5 py-3">Joined</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-5 py-3 text-sm font-medium">{u.name || "—"}</td>
                    <td className="px-5 py-3 text-sm text-gray-500">{u.email}</td>
                    <td className="px-5 py-3 text-sm">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        u.role === "admin" ? "bg-purple-100 text-purple-700" : "bg-gray-100 text-gray-600"
                      }`}>{u.role}</span>
                    </td>
                    <td className="px-5 py-3 text-sm text-right text-gray-500">{u._count.bookings}</td>
                    <td className="px-5 py-3 text-xs text-gray-400">{formatDate(u.createdAt)}</td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr><td colSpan={5} className="px-5 py-12 text-center text-gray-500 text-sm">No users yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
