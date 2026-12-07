import { NextResponse } from "next/server";
import { isEsignTestMode, practiceSignPackage } from "@/lib/esign-adapter";
import { getClientId, guardRateLimit, RateLimitError, rateLimitResponse } from "@/lib/api-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    guardRateLimit({ bucket: "esign-practice", id: getClientId(req), maxCalls: 8, windowMs: 60_000, blockMs: 60_000 });
  } catch (error) {
    if (error instanceof RateLimitError) {
      const { headers } = rateLimitResponse(error);
      return NextResponse.json({ success: false, error: "Please wait a minute and try again." }, { status: 429, headers });
    }
    throw error;
  }
  if (!isEsignTestMode()) {
    return NextResponse.json({ success: false, error: "practice_sign_disabled" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  const result = await practiceSignPackage({
    packageId: String(body?.packageId || ""),
    signatureDataUrl: String(body?.signatureDataUrl || ""),
    testMode: true
  });
  if (!result.ok) return NextResponse.json({ success: false, error: result.error }, { status: result.status });
  return NextResponse.json(
    {
      success: true,
      signed: true,
      message: "Signed, thank you.",
      packageId: result.pkg.id,
      archiveRef: result.pkg.archiveRef,
      listingId: result.pkg.listingId,
      status: result.pkg.status
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
