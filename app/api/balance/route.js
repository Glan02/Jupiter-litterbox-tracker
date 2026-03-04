import { NextResponse } from "next/server";
import { getJupBalance, getCache, setCache } from "../rpc";
import { storeBalanceSnapshot } from "../kv";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export async function GET(request) {
  const force = new URL(request.url).searchParams.has("force");
  if (!force) {
    const hit = getCache("bal");
    if (hit) return NextResponse.json(hit, {
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  }

  try {
    const { balance, tokenAccount } = await getJupBalance();
    const data = { balance, tokenAccount, ts: Date.now() };
    setCache("bal", data, 3 * 60 * 1000);

    // Persist to KV (non-blocking)
    storeBalanceSnapshot(balance).catch(() => {});
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  } catch (e) {
    return NextResponse.json({ error: e.message, ts: Date.now() }, { status: 502 });
  }
}
