import { NextResponse } from "next/server";
import { rpc, getJupBalance, WALLET, JUP_MINT, getCache, setCache } from "../rpc";
import { storeTransfers } from "../kv";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 25;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function GET(request) {
  const force = new URL(request.url).searchParams.has("force");
  if (!force) {
    const hit = getCache("tx");
    if (hit) return NextResponse.json(hit, {
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  }

  try {
    const { tokenAccount } = await getJupBalance();
    const sigs = await rpc("getSignaturesForAddress", [tokenAccount, { limit: 30 }]);

    if (!sigs?.length) {
      const d = { transfers: [], tokenAccount, ts: Date.now() };
      setCache("tx", d, 5 * 60 * 1000);
      return NextResponse.json(d, {
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
      });
    }

    const transfers = [];
    for (let i = 0; i < Math.min(sigs.length, 15); i++) {
      try {
        if (i > 0) await wait(200);
        const tx = await rpc("getTransaction", [
          sigs[i].signature,
          { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 },
        ]);
        if (!tx?.meta) continue;
        const pre = tx.meta.preTokenBalances || [];
        const post = tx.meta.postTokenBalances || [];
        const preE = pre.find((b) => b.mint === JUP_MINT && b.owner === WALLET);
        const postE = post.find((b) => b.mint === JUP_MINT && b.owner === WALLET);
        const p0 = preE ? parseFloat(preE.uiTokenAmount.uiAmountString || "0") : 0;
        const p1 = postE ? parseFloat(postE.uiTokenAmount.uiAmountString || "0") : 0;
        const d = p1 - p0;
        if (d !== 0) {
          transfers.push({
            signature: sigs[i].signature,
            time: (sigs[i].blockTime || 0) * 1000,
            amount: d,
            balance: p1,
            type: d > 0 ? "IN" : "OUT",
          });
        }
      } catch (_) {}
    }

    transfers.sort((a, b) => a.time - b.time);

    // Persist to KV (non-blocking)
    storeTransfers(transfers).catch(() => {});

    const data = { transfers, tokenAccount, ts: Date.now() };
    setCache("tx", data, 5 * 60 * 1000);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  } catch (e) {
    return NextResponse.json({ error: e.message, transfers: [], ts: Date.now() }, { status: 502 });
  }
}
