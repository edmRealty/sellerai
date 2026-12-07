import { NextResponse } from "next/server";
import { recordEmailConfirmation } from "@/lib/seller-confirm";
import { getClientId, guardRateLimit, RateLimitError, rateLimitResponse } from "@/lib/api-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    guardRateLimit({ bucket: "seller-confirm", id: getClientId(req), maxCalls: 8, windowMs: 60_000, blockMs: 60_000 });
  } catch (error) {
    if (error instanceof RateLimitError) {
      const { headers } = rateLimitResponse(error);
      return NextResponse.json({ success: false, error: "Please wait a minute and try again." }, { status: 429, headers });
    }
    throw error;
  }
  const body = await req.json().catch(() => null);
  const live = process.env.SELLER_CONFIRM_EMAIL_LIVE?.trim().toLowerCase() === "true";
  const result = recordEmailConfirmation({
    name: String(body?.name || ""),
    email: String(body?.email || ""),
    phone: String(body?.phone || ""),
    address: String(body?.address || ""),
    consent: body?.consent === true,
    liveEmail: false
  });
  if (!result.ok) return NextResponse.json({ success: false, error: result.error }, { status: 400 });
  if (live) {
    try {
      const { sendAgentNotification } = await import("@/lib/zoho-notify");
      await sendAgentNotification({
        subject: "SellerAI: seller confirmed email and consent",
        lines: [result.confirmation.name, result.confirmation.email, result.confirmation.phone, result.confirmation.address]
      });
      result.confirmation.emailed = true;
      result.confirmation.mode = "live";
    } catch (error) {
      console.warn("Seller confirmation mail failed:", error instanceof Error ? error.message : "unavailable");
    }
  }
  return NextResponse.json(
    { success: true, id: result.confirmation.id, mode: result.confirmation.mode, emailed: result.confirmation.emailed },
    { headers: { "Cache-Control": "no-store" } }
  );
}
