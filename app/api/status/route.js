import { NextResponse } from "next/server";
import { getJupBalance, envStatus } from "../rpc";

export const dynamic = "force-dynamic";

export async function GET() {
  const env = envStatus();
  let result = null, error = null;
  try { result = await getJupBalance(); } catch (e) { error = e.message; }
  return NextResponse.json({
    env, rpc: { ok: !!result, balance: result?.balance, tokenAccount: result?.tokenAccount, error },
    ts: new Date().toISOString(),
  });
}
