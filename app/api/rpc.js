export const WALLET = "6tZT9AUcQn4iHMH79YZEXSy55kDLQ4VbA3PMtfLVNsFX";
export const JUP_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

const FALLBACKS = [
  "https://api.mainnet-beta.solana.com",
  "https://rpc.ankr.com/solana",
  "https://solana-rpc.publicnode.com",
];

function endpoints() {
  const c = (process.env.SOLANA_RPC_URL || "").trim();
  if (c && c.startsWith("http")) return [c, ...FALLBACKS];
  return FALLBACKS;
}

export async function rpc(method, params, timeout = 15000) {
  const urls = endpoints();
  const trail = [];
  for (const url of urls) {
    let host;
    try { host = new URL(url).hostname; } catch { host = "unknown"; }
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeout);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (!res.ok) {
        let b = ""; try { b = (await res.text()).slice(0, 200); } catch {}
        trail.push(`[${host}] HTTP ${res.status}: ${b}`);
        continue;
      }
      const json = await res.json();
      if (json.error) {
        trail.push(`[${host}] RPC ${json.error.code}: ${json.error.message}`);
        continue;
      }
      return json.result;
    } catch (e) {
      trail.push(`[${host}] ${e.name === "AbortError" ? "timeout" : e.message}`);
      continue;
    }
  }
  throw new Error(trail.join(" | "));
}

export async function getJupBalance() {
  const result = await rpc("getTokenAccountsByOwner", [
    WALLET, { mint: JUP_MINT }, { encoding: "jsonParsed" },
  ]);
  if (!result?.value?.length) throw new Error("No JUP token account found");
  const account = result.value[0];
  const info = account.account.data.parsed.info;
  return {
    balance: parseFloat(info.tokenAmount.uiAmountString),
    tokenAccount: account.pubkey,
  };
}

const _c = new Map();
export function getCache(k) {
  const e = _c.get(k);
  if (!e || Date.now() > e.x) { _c.delete(k); return null; }
  return e.d;
}
export function setCache(k, d, ttl) {
  _c.set(k, { d, x: Date.now() + ttl });
}

export function envStatus() {
  const raw = process.env.SOLANA_RPC_URL;
  if (!raw) return { ok: false, reason: "SOLANA_RPC_URL not set" };
  const v = raw.trim();
  if (!v.startsWith("http")) return { ok: false, reason: "Doesn't start with http" };
  try { return { ok: true, host: new URL(v).hostname }; }
  catch { return { ok: false, reason: "Not a valid URL" }; }
}
