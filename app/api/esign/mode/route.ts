import { NextResponse } from "next/server";
import { esignLiveNotifyEnabled, isEsignTestMode } from "@/lib/esign-adapter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Staff surfaces use this to show TEST MODE. Seller pages do not call it. */
export async function GET() {
  const testMode = isEsignTestMode() || !esignLiveNotifyEnabled();
  return NextResponse.json(
    {
      testMode,
      liveNotify: esignLiveNotifyEnabled(),
      note: testMode ? "TEST MODE — no live email, sign orders, photographer orders, or payments." : null
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
