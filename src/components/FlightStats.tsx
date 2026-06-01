import { formatDuration } from "@/lib/utils";

export interface FlightStatsData {
  onTimePercentage: number | null;
  avgDelayMinutes: number | null;
  cancellationRate: number | null;
  diversionRate: number | null;
  reliabilityScore: number | null;
  dataQuality?: string;
}

// Color-coded reliability indicator
function getReliabilityColor(pct: number | null): string {
  if (pct === null) return "text-gray-400";
  if (pct >= 75) return "text-green-600";
  if (pct >= 60) return "text-yellow-600";
  if (pct >= 45) return "text-orange-600";
  return "text-red-600";
}

function getReliabilityBg(pct: number | null): string {
  if (pct === null) return "bg-gray-100";
  if (pct >= 75) return "bg-green-50 border-green-200";
  if (pct >= 60) return "bg-yellow-50 border-yellow-200";
  if (pct >= 45) return "bg-orange-50 border-orange-200";
  return "bg-red-50 border-red-200";
}

function getReliabilityLabel(pct: number | null): string {
  if (pct === null) return "No data";
  if (pct >= 80) return "Excellent";
  if (pct >= 70) return "Good";
  if (pct >= 55) return "Fair";
  if (pct >= 40) return "Poor";
  return "Very Poor";
}

// Inline badge for FlightCard (compact)
export function ReliabilityBadge({ stats }: { stats: FlightStatsData | null }) {
  if (!stats || stats.onTimePercentage === null) {
    return (
      <span className="text-[10px] text-gray-400 italic">No reliability data</span>
    );
  }

  const pct = stats.onTimePercentage;
  const color = getReliabilityColor(pct);

  return (
    <span className={`text-[10px] font-medium ${color} flex items-center gap-0.5`}>
      <span className={`inline-block w-1.5 h-1.5 rounded-full ${
        pct >= 75 ? "bg-green-500" :
        pct >= 60 ? "bg-yellow-500" :
        pct >= 45 ? "bg-orange-500" : "bg-red-500"
      }`} />
      {pct}% on-time
    </span>
  );
}

// Detailed stats card for route comparison panel
export function StatsDetailCard({
  airlineName,
  airlineLogo,
  airlineIata,
  stats,
}: {
  airlineName: string;
  airlineLogo: string | null;
  airlineIata: string | null;
  stats: FlightStatsData;
}) {
  const pct = stats.onTimePercentage ?? 0;
  const bg = getReliabilityBg(pct);
  const label = getReliabilityLabel(pct);
  const avgDelay = stats.avgDelayMinutes ?? 0;
  const cancelRate = stats.cancellationRate ?? 0;
  const divertRate = stats.diversionRate ?? 0;

  // Progress bar width
  const barWidth = Math.min(100, Math.max(0, pct));

  return (
    <div className={`rounded-lg border p-3 ${bg}`}>
      {/* Airline header */}
      <div className="flex items-center gap-2 mb-2">
        {airlineLogo ? (
          <img src={airlineLogo} alt="" className="w-5 h-5 object-contain" />
        ) : (
          <div className="w-5 h-5 rounded bg-gray-200 flex items-center justify-center text-[8px] font-bold text-gray-500">
            {airlineIata || "?"}
          </div>
        )}
        <span className="font-medium text-sm">{airlineName}</span>
      </div>

      {/* On-time bar */}
      <div className="mb-2">
        <div className="flex justify-between items-baseline mb-1">
          <span className="text-xs text-gray-600">On-time</span>
          <span className={`text-sm font-bold ${getReliabilityColor(pct)}`}>{pct}%</span>
        </div>
        <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              pct >= 75 ? "bg-green-500" :
              pct >= 60 ? "bg-yellow-500" :
              pct >= 45 ? "bg-orange-500" : "bg-red-500"
            }`}
            style={{ width: `${barWidth}%` }}
          />
        </div>
        <span className="text-[10px] text-gray-500 mt-0.5">{label}</span>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-3 gap-1 mt-2">
        <div className="text-center p-1">
          <p className="text-[10px] text-gray-500">Avg delay</p>
          <p className="text-xs font-semibold">{formatDuration(avgDelay)}</p>
        </div>
        <div className="text-center p-1">
          <p className="text-[10px] text-gray-500">Cancels</p>
          <p className="text-xs font-semibold">{cancelRate}%</p>
        </div>
        <div className="text-center p-1">
          <p className="text-[10px] text-gray-500">Diverts</p>
          <p className="text-xs font-semibold">{divertRate}%</p>
        </div>
      </div>

      {stats.dataQuality === "seeded" && (
        <p className="text-[9px] text-gray-400 mt-1 italic">
          Estimated from industry data
        </p>
      )}
    </div>
  );
}

// Route comparison panel -- shown on search results
export function RouteStatsPanel({
  from,
  to,
  stats,
}: {
  from: string;
  to: string;
  stats: Array<{
    airlineId: string;
    airlineName: string;
    airlineLogo: string | null;
    airlineIata: string | null;
    stats: FlightStatsData;
  }>;
}) {
  if (!stats || stats.length === 0) return null;

  return (
    <div className="mb-6">
      <div className="bg-white rounded-xl shadow-md border border-gray-100 overflow-hidden">
        <div className="px-5 py-3 bg-gradient-to-r from-gray-50 to-white border-b">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <svg className="w-4 h-4 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
            Flight Reliability: {from} → {to}
          </h3>
          <p className="text-[10px] text-gray-500 mt-0.5">
            On-time performance, delays & cancellation rates by airline
          </p>
        </div>
        <div className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {stats.map(s => (
              <StatsDetailCard
                key={s.airlineId}
                airlineName={s.airlineName}
                airlineLogo={s.airlineLogo}
                airlineIata={s.airlineIata}
                stats={s.stats}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
