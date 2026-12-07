import { NextResponse } from "next/server";
import { createBrokerReview } from "@/lib/seller-confirm";
import { brokerFeeAmount, finalConsentText } from "@/lib/seller-journey";
import { readListingCharges } from "@/lib/listing-charges";
import { getClientId, guardRateLimit, RateLimitError, rateLimitResponse } from "@/lib/api-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    guardRateLimit({ bucket: "broker-review", id: getClientId(req), maxCalls: 6, windowMs: 60_000, blockMs: 60_000 });
  } catch (error) {
    if (error instanceof RateLimitError) {
      const { headers } = rateLimitResponse(error);
      return NextResponse.json({ success: false, error: "Please wait a minute and try again." }, { status: 429, headers });
    }
    throw error;
  }
  const body = await req.json().catch(() => null);
  const price = Number(body?.price);
  const percent = Number(body?.commissionPercent ?? readListingCharges().commissionPercent);
  const feeAmount = brokerFeeAmount(price, percent);
  const consentText = finalConsentText(feeAmount);
  const result = createBrokerReview({
    address: String(body?.address || ""),
    sellerName: String(body?.sellerName || ""),
    sellerEmail: String(body?.sellerEmail || ""),
    price,
    commissionPercent: percent,
    feeAmount,
    consent: body?.consent === true,
    consentText,
    liveNotify: false
  });
  if (!result.ok) return NextResponse.json({ success: false, error: result.error }, { status: 400 });
  const live = process.env.BROKER_REVIEW_LIVE_NOTIFY?.trim().toLowerCase() === "true";
  if (live) {
    try {
      const { sendAgentNotification } = await import("@/lib/zoho-notify");
      await sendAgentNotification({
        subject: "SellerAI: listing package ready for broker review",
        lines: [
          result.review.address,
          `${result.review.sellerName} <${result.review.sellerEmail}>`,
          `Price ${result.review.price}`,
          `Broker fee ${result.review.feeAmount} (${result.review.commissionPercent}%)`,
          result.review.consentText
        ]
      });
      result.review.delivered = true;
      result.review.mode = "live";
    } catch (error) {
      console.warn("Broker review mail failed:", error instanceof Error ? error.message : "unavailable");
    }
  }
  return NextResponse.json(
    {
      success: true,
      id: result.review.id,
      feeAmount: result.review.feeAmount,
      mode: result.review.mode,
      delivered: result.review.delivered,
      message: "Your package is with your broker for review."
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
