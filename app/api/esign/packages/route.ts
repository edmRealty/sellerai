import { NextResponse } from "next/server";
import { createEsignPackage, esignLiveNotifyEnabled, isEsignTestMode } from "@/lib/esign-adapter";
import { getClientId, guardRateLimit, RateLimitError, rateLimitResponse } from "@/lib/api-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    guardRateLimit({ bucket: "esign-package", id: getClientId(req), maxCalls: 12, windowMs: 60_000, blockMs: 60_000 });
  } catch (error) {
    if (error instanceof RateLimitError) {
      const { headers } = rateLimitResponse(error);
      return NextResponse.json({ success: false, error: "Please wait a minute and try again." }, { status: 429, headers });
    }
    throw error;
  }
  const body = await req.json().catch(() => null);
  const kind = body?.kind === "listing_agreement" ? "listing_agreement" : body?.kind === "consumer_notice" ? "consumer_notice" : null;
  const sellerEmail = String(body?.sellerEmail || "").trim();
  const address = String(body?.address || "").trim();
  if (!kind || !sellerEmail.includes("@") || address.length < 5) {
    return NextResponse.json({ success: false, error: "A property address and email are required." }, { status: 400 });
  }
  const pkg = createEsignPackage({
    kind,
    sellerName: String(body?.sellerName || "Seller").slice(0, 160),
    sellerEmail: sellerEmail.slice(0, 180),
    address: address.slice(0, 300),
    listingId: typeof body?.listingId === "string" ? body.listingId.slice(0, 80) : undefined,
    reusePackageId: typeof body?.reusePackageId === "string" ? body.reusePackageId : undefined,
    idempotencyKey: typeof body?.idempotencyKey === "string" ? body.idempotencyKey.slice(0, 180) : undefined,
    testMode: isEsignTestMode()
  });
  if (esignLiveNotifyEnabled()) {
    try {
      const { sendAgentNotification } = await import("@/lib/zoho-notify");
      await sendAgentNotification({
        subject: `SellerAI: ${kind === "consumer_notice" ? "Consumer Notice" : "Listing Agreement"} package needs sending`,
        lines: [
          `${pkg.sellerName} <${pkg.sellerEmail}>`,
          pkg.address,
          `Package ${pkg.id}`,
          "Send this package from zipForms. SellerAI does not call zipForms directly."
        ]
      });
      pkg.brokerDelivered = true;
    } catch (error) {
      console.warn("E-sign broker notification failed:", error instanceof Error ? error.message : "unavailable");
    }
  }
  return NextResponse.json(
    {
      success: true,
      package: {
        id: pkg.id,
        sessionId: pkg.sessionId,
        kind: pkg.kind,
        status: pkg.status,
        listingId: pkg.listingId,
        parentPackageId: pkg.parentPackageId || null
      }
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
