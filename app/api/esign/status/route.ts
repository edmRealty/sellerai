import { NextResponse } from "next/server";
import { getEsignPackage } from "@/lib/esign-adapter";
import { getClientId, guardRateLimit, RateLimitError, rateLimitResponse } from "@/lib/api-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    guardRateLimit({ bucket: "esign-status", id: getClientId(req), maxCalls: 60, windowMs: 60_000, blockMs: 30_000 });
  } catch (error) {
    if (error instanceof RateLimitError) {
      const { headers } = rateLimitResponse(error);
      return NextResponse.json({ success: false, error: "Please wait a moment." }, { status: 429, headers });
    }
    throw error;
  }
  const id = new URL(req.url).searchParams.get("id")?.trim() || "";
  const pkg = id ? getEsignPackage(id) : null;
  if (!pkg) return NextResponse.json({ success: false, error: "not_found" }, { status: 404 });
  return NextResponse.json(
    {
      success: true,
      id: pkg.id,
      kind: pkg.kind,
      status: pkg.status,
      archived: pkg.archived,
      archiveRef: pkg.archiveRef || null,
      signedAt: pkg.signedAt || null,
      message: pkg.status === "signed" ? "Signed, thank you." : null
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
