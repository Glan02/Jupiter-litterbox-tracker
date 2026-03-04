import { NextResponse } from "next/server";
import { getTransfers, getBalanceSnapshots, kvAvailable } from "../kv";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export async function GET(request) {
  const url = new URL(request.url);
  const range = url.searchParams.get("range") || "24h";

  const now = Date.now();
  const ranges = {
    "24h": 24 * 60 * 60 * 1000,
    "7d": 7 * 24 * 60 * 60 * 1000,
    "30d": 30 * 24 * 60 * 60 * 1000,
  };
  const ms = ranges[range] || ranges["24h"];
  const from = now - ms;

  const hasKv = kvAvailable();
  if (!hasKv) {
    return NextResponse.json(
      { transfers: [], balances: [], kvAvailable: false, range, ts: now },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const [transfers, balances] = await Promise.all([
      getTransfers(from, now),
      getBalanceSnapshots(from, now),
    ]);

    return NextResponse.json(
      {
        transfers: transfers || [],
        balances: balances || [],
        kvAvailable: true,
        range,
        ts: now,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (e) {
    return NextResponse.json(
      { error: e.message, transfers: [], balances: [], kvAvailable: true, range, ts: now },
      { status: 500 }
    );
  }
}
