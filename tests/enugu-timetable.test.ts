// Enugu Air's timetable page is sometimes slow; one timeout must not fail the daily update.
import { describe, expect, it, vi } from "vitest";
import { fetchReport, parseReport } from "../scripts/enugu-air-importer.mjs";

const report = `<h4>From Lagos (LOS) to Enugu (ENU)</h4><div class="row reportrow">${
  ["EE101", "07:00", "08:10", "Mon Tue", "0", "01/12/2026", "31/01/2027"].map((c) => `<div>${c}</div>`).join("")}</div>`;
const answer = () => new Response(report, { status: 302 }); // how the real page answers
// Like a server that never answers: only the time limit ends it.
const hang = (_: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_ok, fail) => init!.signal!.addEventListener("abort", () => fail(init!.signal!.reason)));
const quick = { timeoutMs: 30, delays: [1, 1], log: () => {} };

describe("Enugu Air timetable request", () => {
  it("tries again after a timeout, in a new session, and returns the report", async () => {
    const fetchImpl = vi.fn(hang).mockImplementationOnce(hang).mockImplementationOnce(async () => answer());
    const flights = parseReport(await fetchReport("2026-12-29", "2027-01-27", { ...quick, fetchImpl }));
    expect(flights).toMatchObject([{ fn: "EE101", from: "LOS", to: "ENU", dep: "07:00" }]);
    const [first, second] = fetchImpl.mock.calls.map(([url]) => new URL(String(url)).searchParams);
    expect(second.get("VARSSessionID")).not.toBe(first.get("VARSSessionID"));
    expect([second.get("fromdate"), second.get("todate")]).toEqual(["29/Dec/2026", "27/Jan/2027"]);
  });
  it("asks once when the page answers", async () => {
    const fetchImpl = vi.fn(async () => answer());
    await fetchReport("2026-12-29", "2027-01-27", { ...quick, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it("stops after three timeouts and says why", async () => {
    const fetchImpl = vi.fn(hang);
    await expect(fetchReport("2026-12-29", "2027-01-27", { ...quick, fetchImpl })).rejects.toThrow("unreachable after 3 attempts (last: timed out)");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});
